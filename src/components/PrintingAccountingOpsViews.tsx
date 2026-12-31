import React, { useMemo, useState } from 'react';
import {
  ArrowRightLeft,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  HardDrive,
  Plus,
  RotateCcw,
  ShieldCheck,
  Upload,
  Wallet,
  XCircle,
} from 'lucide-react';
import { api } from '../lib/api';
import { formatDate, formatMoney } from '../lib/format';
import {
  ACCOUNTING_EXPLANATIONS,
  GGAP_PRINTING_COA_TEMPLATE,
  type PrintingAccountingReport,
} from '../lib/printingAccounting';
import type { AccountTransfer, ExpenseRecord, PayrollRun, Supplier, SupplierBill } from '../types/ggap';
import { ASSET_CATEGORY_LABELS, DEPRECIATION_METHOD_LABELS } from '../lib/assets';
import { SsnitPaymentModal } from './SsnitPaymentModal';
import { SsnitControlCard } from './SsnitControlCard';
import { AssetRegisterPage } from './AssetRegisterPage';
import { ConfirmDialog } from './UiPrimitives';

export interface OpsSharedProps {
  businessId: string;
  report: PrintingAccountingReport;
  currency: string;
  suppliers: Supplier[];
  accountTransfers: AccountTransfer[];
  canApproveExpenses: boolean;
  canReverseEntries: boolean;
  canManageAccounts: boolean;
  isCashierOnly: boolean;
  onRefresh: () => Promise<void>;
  onNavigate: (path: string) => void;
  toast: (msg: string, tone?: 'success' | 'error' | 'info') => void;
}

const EXPENSE_COA_OPTIONS = GGAP_PRINTING_COA_TEMPLATE.filter((a) => a.type === 'expense');

export function DailySalesAccountView({ report, currency }: Pick<OpsSharedProps, 'report' | 'currency'>) {
  const [search, setSearch] = useState('');
  const [filterStatus, setFilterStatus] = useState<'all' | 'paid' | 'unpaid'>('all');

  const rows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return report.dailySales.filter((r) => {
      if (filterStatus === 'paid' && r.amountPaid <= 0) return false;
      if (filterStatus === 'unpaid' && r.outstandingBalance <= 0.01) return false;
      if (!q) return true;
      return `${r.customerName} ${r.orderNumber} ${r.receiptNumber} ${r.serviceProvided} ${r.employeeResponsible}`
        .toLowerCase()
        .includes(q);
    });
  }, [report.dailySales, search, filterStatus]);

  const totals = useMemo(
    () =>
      rows.reduce(
        (acc, r) => ({
          total: acc.total + r.totalAmount,
          paid: acc.paid + r.amountPaid,
          balance: acc.balance + r.outstandingBalance,
        }),
        { total: 0, paid: 0, balance: 0 }
      ),
    [rows]
  );

  return (
    <div className="space-y-4">
      <div className="rounded-lg border border-primary/25 bg-primary/[0.04] p-3 text-xs text-foreground">
        <strong>Simple Guide:</strong> Every printing job invoiced or paid is automatically pulled here. Unpaid orders are recorded as <strong>customer balance owed</strong> — never counted as cash received.
      </div>

      <div className="grid gap-3 sm:grid-cols-3">
        <div className="rounded-xl border border-border bg-card p-4">
          <div className="text-xs text-muted-foreground">Total Sales Billed</div>
          <div className="mt-1 text-xl font-bold tabular-nums">{formatMoney(totals.total, currency)}</div>
        </div>
        <div className="rounded-xl border border-border bg-card p-4">
          <div className="text-xs text-muted-foreground">Money Actually Paid</div>
          <div className="mt-1 text-xl font-bold tabular-nums text-emerald-700 dark:text-emerald-400">
            {formatMoney(totals.paid, currency)}
          </div>
        </div>
        <div className="rounded-xl border border-border bg-card p-4">
          <div className="text-xs text-muted-foreground">Still Owed by Customers</div>
          <div className="mt-1 text-xl font-bold tabular-nums text-amber-700 dark:text-amber-400">
            {formatMoney(totals.balance, currency)}
          </div>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search customer, receipt #, order #, service..."
          className="h-9 flex-1 min-w-[220px] rounded-md border border-input bg-card px-3 text-xs"
        />
        <select
          value={filterStatus}
          onChange={(e) => setFilterStatus(e.target.value as 'all' | 'paid' | 'unpaid')}
          className="h-9 rounded-md border border-input bg-card px-2.5 text-xs"
        >
          <option value="all">All Sales ({report.dailySales.length})</option>
          <option value="paid">Has Payment Received</option>
          <option value="unpaid">Has Balance Owing</option>
        </select>
      </div>

      <div className="overflow-x-auto rounded-xl border border-border bg-card">
        <table className="w-full text-xs tabular-nums">
          <thead className="bg-muted/50 text-muted-foreground border-b border-border">
            <tr>
              <th className="px-3 py-2.5 text-left font-medium">Date</th>
              <th className="px-3 py-2.5 text-left font-medium">Receipt #</th>
              <th className="px-3 py-2.5 text-left font-medium">Order #</th>
              <th className="px-3 py-2.5 text-left font-medium">Customer</th>
              <th className="px-3 py-2.5 text-left font-medium">Service Provided</th>
              <th className="px-3 py-2.5 text-right font-medium">Total</th>
              <th className="px-3 py-2.5 text-right font-medium">Paid</th>
              <th className="px-3 py-2.5 text-right font-medium">Balance</th>
              <th className="px-3 py-2.5 text-left font-medium">Method</th>
              <th className="px-3 py-2.5 text-left font-medium">Staff</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {rows.length === 0 ? (
              <tr>
                <td colSpan={10} className="px-4 py-8 text-center text-muted-foreground">
                  No printing press sales recorded for the selected period.
                </td>
              </tr>
            ) : (
              rows.map((r) => (
                <tr key={r.id} className="hover:bg-muted/30">
                  <td className="px-3 py-2 whitespace-nowrap">{formatDate(r.date)}</td>
                  <td className="px-3 py-2 font-mono">{r.receiptNumber}</td>
                  <td className="px-3 py-2 font-mono font-medium">{r.orderNumber}</td>
                  <td className="px-3 py-2 font-medium">{r.customerName}</td>
                  <td className="px-3 py-2 max-w-[200px] truncate">{r.serviceProvided}</td>
                  <td className="px-3 py-2 text-right font-medium">{formatMoney(r.totalAmount, currency)}</td>
                  <td className="px-3 py-2 text-right text-emerald-700 dark:text-emerald-400">
                    {formatMoney(r.amountPaid, currency)}
                  </td>
                  <td className="px-3 py-2 text-right text-amber-700 dark:text-amber-400">
                    {r.outstandingBalance > 0.01 ? formatMoney(r.outstandingBalance, currency) : '—'}
                  </td>
                  <td className="px-3 py-2 capitalize">{r.paymentMethod.replace(/_/g, ' ')}</td>
                  <td className="px-3 py-2 text-muted-foreground">{r.employeeResponsible}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function DailyExpensesAccountView({
  businessId,
  report,
  currency,
  canApproveExpenses,
  canReverseEntries,
  onRefresh,
  toast,
}: OpsSharedProps) {
  const [showForm, setShowForm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [statusFilter, setStatusFilter] = useState<'all' | 'pending' | 'approved' | 'rejected' | 'reversed'>('all');
  const [date, setDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [accountCode, setAccountCode] = useState('5010');
  const [description, setDescription] = useState('');
  const [vendor, setVendor] = useState('');
  const [amount, setAmount] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<'cash' | 'bank_transfer' | 'mobile_money' | 'credit'>('cash');
  const [moneyAccountId, setMoneyAccountId] = useState(report.cashBankAccounts[0]?.id || '');
  const [responsiblePerson, setResponsiblePerson] = useState('');
  const [receiptUrl, setReceiptUrl] = useState('');
  const [receiptFileName, setReceiptFileName] = useState('');
  const [reasonModal, setReasonModal] = useState<{ mode: 'reject' | 'reverse'; exp: ExpenseRecord } | null>(null);
  const [reasonText, setReasonText] = useState('');

  const filtered = useMemo(
    () =>
      report.dailyExpenses.filter((e) => {
        const st = e.approvalStatus || 'approved';
        if (statusFilter !== 'all' && st !== statusFilter) return false;
        return true;
      }),
    [report.dailyExpenses, statusFilter]
  );

  function handleFileUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 1.5 * 1024 * 1024) {
      toast('Receipt file must be under 1.5 MB.', 'error');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      setReceiptUrl(String(reader.result || ''));
      setReceiptFileName(file.name);
    };
    reader.readAsDataURL(file);
  }

  async function submitExpense(e: React.FormEvent) {
    e.preventDefault();
    const amt = Number(amount || 0);
    if (!description.trim() || amt <= 0) {
      toast('Enter a description and positive amount.', 'error');
      return;
    }
    setBusy(true);
    try {
      const catMeta = EXPENSE_COA_OPTIONS.find((c) => c.code === accountCode);
      await api.createPrintingExpense({
        businessId,
        date,
        accountCode,
        category: catMeta?.name || 'Other Expenses',
        description: description.trim(),
        vendor: vendor.trim(),
        amount: amt,
        paymentMethod,
        moneyAccountId: paymentMethod === 'credit' ? '' : moneyAccountId,
        responsiblePerson: responsiblePerson.trim(),
        receiptUrl: receiptUrl || undefined,
        receiptFileName: receiptFileName || undefined,
      });
      setShowForm(false);
      setDescription('');
      setVendor('');
      setAmount('');
      setReceiptUrl('');
      setReceiptFileName('');
      await onRefresh();
      toast(
        canApproveExpenses
          ? 'Expense approved and posted to double-entry ledger.'
          : 'Expense submitted for CEO / Manager approval.'
      );
    } catch (err) {
      toast((err as Error).message, 'error');
    } finally {
      setBusy(false);
    }
  }

  async function handleApprove(exp: ExpenseRecord) {
    setBusy(true);
    try {
      await api.approvePrintingExpense(exp.id);
      await onRefresh();
      toast('Expense approved & posted.');
    } catch (err) {
      toast((err as Error).message, 'error');
    } finally {
      setBusy(false);
    }
  }

  function handleReject(exp: ExpenseRecord) {
    setReasonText('');
    setReasonModal({ mode: 'reject', exp });
  }

  function handleReverse(exp: ExpenseRecord) {
    setReasonText('');
    setReasonModal({ mode: 'reverse', exp });
  }

  async function submitReasonModal() {
    if (!reasonModal) return;
    const reason = reasonText.trim();
    if (!reason) {
      toast('Please enter a reason before continuing.', 'error');
      return;
    }
    setBusy(true);
    try {
      if (reasonModal.mode === 'reject') {
        await api.rejectPrintingExpense(reasonModal.exp.id, reason);
        toast('Expense rejected.');
      } else {
        await api.reversePrintingExpense(reasonModal.exp.id, reason);
        toast('Expense reversed via mirror journal entry. Original record preserved.');
      }
      setReasonModal(null);
      setReasonText('');
      await onRefresh();
    } catch (err) {
      toast((err as Error).message, 'error');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="rounded-lg border border-primary/25 bg-primary/[0.04] px-3 py-2 text-xs flex-1 min-w-[240px]">
          <strong>Approval Control:</strong> Staff submissions stay <em>Pending</em> until approved by the CEO / Manager. Posted expenses are never deleted — corrections use an authorized <strong>Reversal</strong>.
        </div>
        <button
          type="button"
          onClick={() => setShowForm((v) => !v)}
          className="inline-flex h-9 items-center gap-1.5 rounded-md bg-primary px-4 text-xs font-semibold text-primary-foreground cursor-pointer whitespace-nowrap"
        >
          <Plus className="size-3.5" />
          {showForm ? 'Close Form' : 'Record Expense'}
        </button>
      </div>

      {showForm && (
        <form onSubmit={submitExpense} className="rounded-xl border border-border bg-card p-5 space-y-4">
          <h3 className="text-sm font-semibold">Record Printing Press Expense</h3>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <label className="space-y-1 text-xs font-medium">
              <span>Expense Date</span>
              <input type="date" required value={date} onChange={(e) => setDate(e.target.value)} className="h-9 w-full rounded-md border border-input bg-background px-2.5 text-xs" />
            </label>
            <label className="space-y-1 text-xs font-medium">
              <span>Category (Cost of Sales / OpEx)</span>
              <select value={accountCode} onChange={(e) => setAccountCode(e.target.value)} className="h-9 w-full rounded-md border border-input bg-background px-2.5 text-xs">
                {EXPENSE_COA_OPTIONS.map((a) => (
                  <option key={a.code} value={a.code}>
                    {a.code} — {a.name} ({a.subtype === 'cost_of_sales' ? 'Direct Cost' : 'Running Exp'})
                  </option>
                ))}
              </select>
            </label>
            <label className="space-y-1 text-xs font-medium">
              <span>Amount ({currency})</span>
              <input type="number" required min="0.01" step="0.01" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="0.00" className="h-9 w-full rounded-md border border-input bg-background px-2.5 text-xs font-mono" />
            </label>
            <label className="space-y-1 text-xs font-medium">
              <span>Payment Method</span>
              <select value={paymentMethod} onChange={(e) => setPaymentMethod(e.target.value as typeof paymentMethod)} className="h-9 w-full rounded-md border border-input bg-background px-2.5 text-xs">
                <option value="cash">Cash in Hand</option>
                <option value="mobile_money">Mobile Money</option>
                <option value="bank_transfer">Bank Transfer</option>
                <option value="credit">On Credit (Outstanding)</option>
              </select>
            </label>
            <label className="space-y-1 text-xs font-medium sm:col-span-2">
              <span>Description</span>
              <input required value={description} onChange={(e) => setDescription(e.target.value)} placeholder="e.g. 4 rolls of 10ft Flexy banner material" className="h-9 w-full rounded-md border border-input bg-background px-2.5 text-xs" />
            </label>
            <label className="space-y-1 text-xs font-medium">
              <span>Supplier / Vendor</span>
              <input value={vendor} onChange={(e) => setVendor(e.target.value)} placeholder="Optional vendor name" className="h-9 w-full rounded-md border border-input bg-background px-2.5 text-xs" />
            </label>
            <label className="space-y-1 text-xs font-medium">
              <span>Person Responsible</span>
              <input value={responsiblePerson} onChange={(e) => setResponsiblePerson(e.target.value)} placeholder="Staff handling purchase" className="h-9 w-full rounded-md border border-input bg-background px-2.5 text-xs" />
            </label>
            {paymentMethod !== 'credit' && (
              <label className="space-y-1 text-xs font-medium sm:col-span-2">
                <span>Paid From Account</span>
                <select value={moneyAccountId} onChange={(e) => setMoneyAccountId(e.target.value)} className="h-9 w-full rounded-md border border-input bg-background px-2.5 text-xs">
                  {report.cashBankAccounts.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name} ({formatMoney(a.closingBalance, currency)})
                    </option>
                  ))}
                </select>
              </label>
            )}
            <label className="space-y-1 text-xs font-medium sm:col-span-2">
              <span>Receipt / Supporting Document (optional)</span>
              <div className="flex items-center gap-2">
                <label className="inline-flex h-9 items-center gap-1.5 rounded-md border border-input bg-background px-3 text-xs cursor-pointer hover:bg-muted">
                  <Upload className="size-3.5" />
                  {receiptFileName || 'Upload Receipt'}
                  <input type="file" accept="image/*,application/pdf" className="hidden" onChange={handleFileUpload} />
                </label>
                {receiptFileName && (
                  <button type="button" onClick={() => { setReceiptUrl(''); setReceiptFileName(''); }} className="text-[11px] text-destructive hover:underline cursor-pointer">
                    Remove
                  </button>
                )}
              </div>
            </label>
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setShowForm(false)} className="h-9 rounded-md border border-border px-4 text-xs cursor-pointer">Cancel</button>
            <button type="submit" disabled={busy} className="h-9 rounded-md bg-primary px-5 text-xs font-semibold text-primary-foreground cursor-pointer disabled:opacity-50">
              {busy ? 'Saving...' : canApproveExpenses ? 'Approve & Post Expense' : 'Submit for Approval'}
            </button>
          </div>
        </form>
      )}

      <div className="flex flex-wrap gap-1.5">
        {(['all', 'pending', 'approved', 'rejected', 'reversed'] as const).map((st) => (
          <button
            key={st}
            type="button"
            onClick={() => setStatusFilter(st)}
            className={`rounded-md border px-3 py-1.5 text-xs font-medium capitalize cursor-pointer ${
              statusFilter === st ? 'border-primary bg-primary/10 text-primary' : 'border-border bg-card text-muted-foreground'
            }`}
          >
            {st} ({report.dailyExpenses.filter((e) => st === 'all' || (e.approvalStatus || 'approved') === st).length})
          </button>
        ))}
      </div>

      <div className="overflow-x-auto rounded-xl border border-border bg-card">
        <table className="w-full text-xs tabular-nums">
          <thead className="bg-muted/50 text-muted-foreground border-b border-border">
            <tr>
              <th className="px-3 py-2.5 text-left font-medium">Date</th>
              <th className="px-3 py-2.5 text-left font-medium">Category</th>
              <th className="px-3 py-2.5 text-left font-medium">Description</th>
              <th className="px-3 py-2.5 text-left font-medium">Responsible</th>
              <th className="px-3 py-2.5 text-right font-medium">Amount</th>
              <th className="px-3 py-2.5 text-left font-medium">Status / Approved By</th>
              <th className="px-3 py-2.5 text-right font-medium">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {filtered.length === 0 ? (
              <tr>
                <td colSpan={7} className="px-4 py-8 text-center text-muted-foreground">No expenses match this filter.</td>
              </tr>
            ) : (
              filtered.map((exp) => {
                const st = exp.approvalStatus || 'approved';
                return (
                  <tr key={exp.id} className={st === 'reversed' ? 'opacity-60 line-through' : ''}>
                    <td className="px-3 py-2 whitespace-nowrap">{formatDate(exp.date)}</td>
                    <td className="px-3 py-2 font-medium">{exp.category}</td>
                    <td className="px-3 py-2 max-w-[230px]">
                      <div className="truncate">{exp.description}</div>
                      {exp.receiptFileName && (
                        <div className="text-[10px] text-primary">Receipt: {exp.receiptFileName}</div>
                      )}
                    </td>
                    <td className="px-3 py-2 text-muted-foreground">{exp.responsiblePerson || exp.recordedBy || '—'}</td>
                    <td className="px-3 py-2 text-right font-semibold">{formatMoney(exp.amount, currency)}</td>
                    <td className="px-3 py-2">
                      <span
                        className={`inline-flex rounded px-2 py-0.5 text-[10px] font-semibold capitalize ${
                          st === 'approved'
                            ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400'
                            : st === 'pending'
                            ? 'bg-amber-500/15 text-amber-800 dark:text-amber-300'
                            : 'bg-rose-500/15 text-rose-700 dark:text-rose-400'
                        }`}
                      >
                        {st}
                      </span>
                      {exp.approvedBy && <div className="text-[10px] text-muted-foreground mt-0.5">by {exp.approvedBy}</div>}
                    </td>
                    <td className="px-3 py-2 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1">
                        {st === 'pending' && canApproveExpenses && (
                          <>
                            <button type="button" disabled={busy} onClick={() => void handleApprove(exp)} className="inline-flex h-7 items-center gap-1 rounded border border-emerald-500/40 bg-emerald-500/10 px-2 text-[11px] font-medium text-emerald-700 cursor-pointer">
                              <CheckCircle2 className="size-3" /> Approve
                            </button>
                            <button type="button" disabled={busy} onClick={() => void handleReject(exp)} className="inline-flex h-7 items-center gap-1 rounded border border-rose-500/40 bg-rose-500/10 px-2 text-[11px] font-medium text-rose-700 cursor-pointer">
                              <XCircle className="size-3" /> Reject
                            </button>
                          </>
                        )}
                        {st === 'approved' && canReverseEntries && (
                          <button type="button" disabled={busy} onClick={() => void handleReverse(exp)} className="inline-flex h-7 items-center gap-1 rounded border border-border px-2 text-[11px] text-muted-foreground hover:text-destructive cursor-pointer">
                            <RotateCcw className="size-3" /> Reverse
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
      <ConfirmDialog
        open={Boolean(reasonModal)}
        title={reasonModal?.mode === 'reject' ? 'Reject Expense' : 'Reverse Posted Expense'}
        message={
          reasonModal?.mode === 'reject'
            ? `Provide a reason for rejecting "${reasonModal.exp.description}".`
            : `Provide an authorized reversal reason for "${reasonModal?.exp.description || ''}". A mirror journal entry will be recorded in the audit trail while preserving the original record.`
        }
        confirmLabel={reasonModal?.mode === 'reject' ? 'Reject Expense' : 'Reverse Expense'}
        busy={busy}
        onConfirm={() => void submitReasonModal()}
        onCancel={() => {
          if (!busy) {
            setReasonModal(null);
            setReasonText('');
          }
        }}
      >
        <textarea
          value={reasonText}
          onChange={(e) => setReasonText(e.target.value)}
          rows={3}
          placeholder="Enter reason..."
          className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
          autoFocus
        />
      </ConfirmDialog>
    </div>
  );
}

export function ReceivablesView({ report, currency, onRefresh, toast }: Pick<OpsSharedProps, 'report' | 'currency' | 'onRefresh' | 'toast'>) {
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [payingInvId, setPayingInvId] = useState<string | null>(null);
  const [payAmount, setPayAmount] = useState('');
  const [payMethod, setPayMethod] = useState<'cash' | 'mobile_money' | 'bank_transfer'>('cash');
  const [payAccountId, setPayAccountId] = useState(report.cashBankAccounts[0]?.id || '');
  const [payRef, setPayRef] = useState('');
  const [busy, setBusy] = useState(false);

  async function recordPartialPayment(e: React.FormEvent, invoiceId: string) {
    e.preventDefault();
    const amt = Number(payAmount || 0);
    if (amt <= 0) {
      toast('Enter a positive payment amount.', 'error');
      return;
    }
    setBusy(true);
    try {
      await api.recordPayment({
        invoiceId,
        amount: amt,
        paymentDate: new Date().toISOString().slice(0, 10),
        method: payMethod,
        moneyAccountId: payAccountId || report.cashBankAccounts[0]?.id || '',
        reference: payRef.trim() || undefined,
      });
      setPayingInvId(null);
      setPayAmount('');
      setPayRef('');
      await onRefresh();
      toast('Customer payment recorded and balance updated.');
    } catch (err) {
      toast((err as Error).message, 'error');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-4">
      <div className="rounded-lg border border-primary/25 bg-primary/[0.04] p-3 text-xs">
        <strong>Simple Guide:</strong> {ACCOUNTING_EXPLANATIONS.customerDebts} Total outstanding:{' '}
        <strong className="text-primary">{formatMoney(report.kpis.customerDebts, currency)}</strong> across {report.receivables.length} unpaid invoice(s).
      </div>

      <div className="overflow-x-auto rounded-xl border border-border bg-card">
        <table className="w-full text-xs tabular-nums">
          <thead className="bg-muted/50 text-muted-foreground border-b border-border">
            <tr>
              <th className="px-3 py-2.5 text-left font-medium">Customer</th>
              <th className="px-3 py-2.5 text-left font-medium">Invoice #</th>
              <th className="px-3 py-2.5 text-right font-medium">Total Invoice</th>
              <th className="px-3 py-2.5 text-right font-medium">Amount Paid</th>
              <th className="px-3 py-2.5 text-right font-medium">Outstanding</th>
              <th className="px-3 py-2.5 text-left font-medium">Due Date</th>
              <th className="px-3 py-2.5 text-right font-medium">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {report.receivables.length === 0 ? (
              <tr>
                <td colSpan={7} className="px-4 py-8 text-center text-muted-foreground">No outstanding customer debts. All invoices are settled.</td>
              </tr>
            ) : (
              report.receivables.map((r) => (
                <React.Fragment key={r.invoiceId}>
                  <tr className="hover:bg-muted/30">
                    <td className="px-3 py-2 font-medium">{r.customerName}</td>
                    <td className="px-3 py-2 font-mono">{r.invoiceNumber}</td>
                    <td className="px-3 py-2 text-right">{formatMoney(r.totalInvoice, currency)}</td>
                    <td className="px-3 py-2 text-right text-emerald-700 dark:text-emerald-400">{formatMoney(r.amountPaid, currency)}</td>
                    <td className="px-3 py-2 text-right font-bold text-amber-700 dark:text-amber-400">{formatMoney(r.outstandingBalance, currency)}</td>
                    <td className="px-3 py-2 whitespace-nowrap">
                      {formatDate(r.dueDate)}
                      {r.isOverdue && <span className="ml-1.5 rounded bg-rose-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-rose-700">Overdue</span>}
                    </td>
                    <td className="px-3 py-2 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            setPayingInvId(payingInvId === r.invoiceId ? null : r.invoiceId);
                            setPayAmount(String(r.outstandingBalance));
                            setPayAccountId(report.cashBankAccounts[0]?.id || '');
                          }}
                          className="h-7 rounded-md bg-primary px-2.5 text-[11px] font-semibold text-primary-foreground cursor-pointer"
                        >
                          Receive Payment
                        </button>
                        <button
                          type="button"
                          onClick={() => setExpandedId(expandedId === r.invoiceId ? null : r.invoiceId)}
                          className="inline-flex h-7 items-center gap-0.5 rounded-md border border-border px-2 text-[11px] cursor-pointer"
                        >
                          History ({r.paymentHistory.length})
                          {expandedId === r.invoiceId ? <ChevronUp className="size-3" /> : <ChevronDown className="size-3" />}
                        </button>
                      </div>
                    </td>
                  </tr>
                  {payingInvId === r.invoiceId && (
                    <tr className="bg-primary/[0.03]">
                      <td colSpan={7} className="p-3">
                        <form onSubmit={(e) => void recordPartialPayment(e, r.invoiceId)} className="flex flex-wrap items-end gap-2">
                          <label className="space-y-1 text-[11px] font-medium">
                            <span>Amount ({currency})</span>
                            <input type="number" step="0.01" min="0.01" max={r.outstandingBalance} required value={payAmount} onChange={(e) => setPayAmount(e.target.value)} className="h-8 w-28 rounded border border-input bg-card px-2 font-mono text-xs" />
                          </label>
                          <label className="space-y-1 text-[11px] font-medium">
                            <span>Method</span>
                            <select value={payMethod} onChange={(e) => setPayMethod(e.target.value as typeof payMethod)} className="h-8 rounded border border-input bg-card px-2 text-xs">
                              <option value="cash">Cash</option>
                              <option value="mobile_money">Mobile Money</option>
                              <option value="bank_transfer">Bank Transfer</option>
                            </select>
                          </label>
                          <label className="space-y-1 text-[11px] font-medium">
                            <span>Deposit To</span>
                            <select value={payAccountId} onChange={(e) => setPayAccountId(e.target.value)} className="h-8 rounded border border-input bg-card px-2 text-xs">
                              {report.cashBankAccounts.map((a) => (
                                <option key={a.id} value={a.id}>{a.name}</option>
                              ))}
                            </select>
                          </label>
                          <label className="space-y-1 text-[11px] font-medium">
                            <span>Reference</span>
                            <input value={payRef} onChange={(e) => setPayRef(e.target.value)} placeholder="Optional ref" className="h-8 w-32 rounded border border-input bg-card px-2 text-xs" />
                          </label>
                          <button type="submit" disabled={busy} className="h-8 rounded bg-primary px-3 text-xs font-semibold text-primary-foreground cursor-pointer">
                            Post Receipt
                          </button>
                          <button type="button" onClick={() => setPayingInvId(null)} className="h-8 rounded border border-border px-2.5 text-xs cursor-pointer">Cancel</button>
                        </form>
                      </td>
                    </tr>
                  )}
                  {expandedId === r.invoiceId && (
                    <tr className="bg-muted/20">
                      <td colSpan={7} className="p-3">
                        {r.paymentHistory.length === 0 ? (
                          <div className="text-xs text-muted-foreground">No payments recorded yet for this invoice.</div>
                        ) : (
                          <div className="space-y-1">
                            <div className="text-[11px] font-semibold">Payment History</div>
                            {r.paymentHistory.map((ph) => (
                              <div key={ph.id} className="flex flex-wrap items-center justify-between gap-2 text-xs border-b border-border/50 pb-1">
                                <span>{formatDate(ph.date)} · <span className="font-mono">{ph.receiptNumber}</span> · {ph.method.replace(/_/g, ' ')} {ph.reference ? `(${ph.reference})` : ''}</span>
                                <span className="font-semibold text-emerald-700">{formatMoney(ph.amount, currency)}</span>
                              </div>
                            ))}
                          </div>
                        )}
                      </td>
                    </tr>
                  )}
                </React.Fragment>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function PayablesView({
  businessId,
  report,
  currency,
  suppliers,
  canManageAccounts,
  onRefresh,
  toast,
}: OpsSharedProps) {
  const [showNew, setShowNew] = useState(false);
  const [busy, setBusy] = useState(false);
  const [supplierName, setSupplierName] = useState('');
  const [invoiceNumber, setInvoiceNumber] = useState('');
  const [description, setDescription] = useState('');
  const [accountCode, setAccountCode] = useState('5010');
  const [totalAmount, setTotalAmount] = useState('');
  const [billDate, setBillDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [dueDate, setDueDate] = useState(() => new Date().toISOString().slice(0, 10));

  const [payingBill, setPayingBill] = useState<SupplierBill | null>(null);
  const [payAmount, setPayAmount] = useState('');
  const [payAccountId, setPayAccountId] = useState(report.cashBankAccounts[0]?.id || '');
  const [payRef, setPayRef] = useState('');

  async function submitBill(e: React.FormEvent) {
    e.preventDefault();
    const amt = Number(totalAmount || 0);
    if (!supplierName.trim() || !description.trim() || amt <= 0) {
      toast('Complete supplier, description, and amount.', 'error');
      return;
    }
    setBusy(true);
    try {
      await api.createPrintingSupplierBill({
        businessId,
        supplierName: supplierName.trim(),
        invoiceNumber: invoiceNumber.trim() || undefined,
        description: description.trim(),
        accountCode,
        totalAmount: amt,
        billDate,
        dueDate,
      });
      setShowNew(false);
      setSupplierName('');
      setInvoiceNumber('');
      setDescription('');
      setTotalAmount('');
      await onRefresh();
      toast('Supplier credit bill recorded & posted to Accounts Payable.');
    } catch (err) {
      toast((err as Error).message, 'error');
    } finally {
      setBusy(false);
    }
  }

  async function submitBillPayment(e: React.FormEvent) {
    e.preventDefault();
    if (!payingBill) return;
    setBusy(true);
    try {
      await api.payPrintingSupplierBill(payingBill.id, {
        amount: Number(payAmount || 0),
        moneyAccountId: payAccountId,
        paymentDate: new Date().toISOString().slice(0, 10),
        reference: payRef.trim() || undefined,
      });
      setPayingBill(null);
      setPayAmount('');
      setPayRef('');
      await onRefresh();
      toast('Supplier payment posted & remaining balance updated.');
    } catch (err) {
      toast((err as Error).message, 'error');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="rounded-lg border border-primary/25 bg-primary/[0.04] px-3 py-2 text-xs flex-1">
          <strong>Simple Guide:</strong> {ACCOUNTING_EXPLANATIONS.supplierDebts} Current Supplier Debts:{' '}
          <strong className="text-rose-700 dark:text-rose-400">{formatMoney(report.kpis.supplierDebts, currency)}</strong>.
        </div>
        {canManageAccounts && (
          <button type="button" onClick={() => setShowNew((v) => !v)} className="inline-flex h-9 items-center gap-1.5 rounded-md bg-primary px-4 text-xs font-semibold text-primary-foreground cursor-pointer">
            <Plus className="size-3.5" /> Record Credit Purchase
          </button>
        )}
      </div>

      {showNew && (
        <form onSubmit={submitBill} className="rounded-xl border border-border bg-card p-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <label className="space-y-1 text-xs font-medium">
            <span>Supplier Name</span>
            <input required list="pp-suppliers-list" value={supplierName} onChange={(e) => setSupplierName(e.target.value)} placeholder="Type or pick supplier" className="h-9 w-full rounded-md border border-input bg-background px-2.5 text-xs" />
            <datalist id="pp-suppliers-list">
              {suppliers.map((s) => <option key={s.id} value={s.name} />)}
            </datalist>
          </label>
          <label className="space-y-1 text-xs font-medium">
            <span>Supplier Invoice #</span>
            <input value={invoiceNumber} onChange={(e) => setInvoiceNumber(e.target.value)} placeholder="Auto if blank" className="h-9 w-full rounded-md border border-input bg-background px-2.5 text-xs font-mono" />
          </label>
          <label className="space-y-1 text-xs font-medium">
            <span>Total Amount ({currency})</span>
            <input type="number" step="0.01" min="0.01" required value={totalAmount} onChange={(e) => setTotalAmount(e.target.value)} className="h-9 w-full rounded-md border border-input bg-background px-2.5 text-xs font-mono" />
          </label>
          <label className="space-y-1 text-xs font-medium">
            <span>Cost Account</span>
            <select value={accountCode} onChange={(e) => setAccountCode(e.target.value)} className="h-9 w-full rounded-md border border-input bg-background px-2.5 text-xs">
              {EXPENSE_COA_OPTIONS.map((a) => <option key={a.code} value={a.code}>{a.code} — {a.name}</option>)}
            </select>
          </label>
          <label className="space-y-1 text-xs font-medium sm:col-span-2">
            <span>Description</span>
            <input required value={description} onChange={(e) => setDescription(e.target.value)} placeholder="e.g. 20 reams A3 Art Card on credit" className="h-9 w-full rounded-md border border-input bg-background px-2.5 text-xs" />
          </label>
          <label className="space-y-1 text-xs font-medium">
            <span>Bill Date</span>
            <input type="date" value={billDate} onChange={(e) => setBillDate(e.target.value)} className="h-9 w-full rounded-md border border-input bg-background px-2.5 text-xs" />
          </label>
          <label className="space-y-1 text-xs font-medium">
            <span>Due Date</span>
            <input type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} className="h-9 w-full rounded-md border border-input bg-background px-2.5 text-xs" />
          </label>
          <div className="sm:col-span-2 lg:col-span-4 flex justify-end gap-2">
            <button type="button" onClick={() => setShowNew(false)} className="h-9 rounded-md border border-border px-4 text-xs cursor-pointer">Cancel</button>
            <button type="submit" disabled={busy} className="h-9 rounded-md bg-primary px-5 text-xs font-semibold text-primary-foreground cursor-pointer">Save Credit Bill</button>
          </div>
        </form>
      )}

      {payingBill && (
        <form onSubmit={submitBillPayment} className="rounded-xl border border-primary/40 bg-primary/[0.04] p-4 flex flex-wrap items-end gap-3">
          <div className="w-full text-xs font-semibold">Pay Supplier Bill: {payingBill.supplierName} ({payingBill.invoiceNumber}) — Remaining: {formatMoney(payingBill.totalAmount - payingBill.paidAmount, currency)}</div>
          <label className="space-y-1 text-xs font-medium">
            <span>Amount ({currency})</span>
            <input type="number" step="0.01" min="0.01" max={payingBill.totalAmount - payingBill.paidAmount} required value={payAmount} onChange={(e) => setPayAmount(e.target.value)} className="h-9 w-32 rounded-md border border-input bg-card px-2.5 font-mono text-xs" />
          </label>
          <label className="space-y-1 text-xs font-medium">
            <span>Pay From</span>
            <select value={payAccountId} onChange={(e) => setPayAccountId(e.target.value)} className="h-9 rounded-md border border-input bg-card px-2.5 text-xs">
              {report.cashBankAccounts.map((a) => <option key={a.id} value={a.id}>{a.name} ({formatMoney(a.closingBalance, currency)})</option>)}
            </select>
          </label>
          <label className="space-y-1 text-xs font-medium">
            <span>Reference</span>
            <input value={payRef} onChange={(e) => setPayRef(e.target.value)} placeholder="MoMo / bank ref" className="h-9 rounded-md border border-input bg-card px-2.5 text-xs" />
          </label>
          <button type="submit" disabled={busy} className="h-9 rounded-md bg-primary px-4 text-xs font-semibold text-primary-foreground cursor-pointer">Post Payment</button>
          <button type="button" onClick={() => setPayingBill(null)} className="h-9 rounded-md border border-border px-3 text-xs cursor-pointer">Cancel</button>
        </form>
      )}

      <div className="overflow-x-auto rounded-xl border border-border bg-card">
        <table className="w-full text-xs tabular-nums">
          <thead className="bg-muted/50 text-muted-foreground border-b border-border">
            <tr>
              <th className="px-3 py-2.5 text-left font-medium">Supplier</th>
              <th className="px-3 py-2.5 text-left font-medium">Description</th>
              <th className="px-3 py-2.5 text-left font-medium">Invoice #</th>
              <th className="px-3 py-2.5 text-right font-medium">Total</th>
              <th className="px-3 py-2.5 text-right font-medium">Paid</th>
              <th className="px-3 py-2.5 text-right font-medium">Balance</th>
              <th className="px-3 py-2.5 text-left font-medium">Due Date</th>
              <th className="px-3 py-2.5 text-right font-medium">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {report.payables.length === 0 ? (
              <tr>
                <td colSpan={8} className="px-4 py-8 text-center text-muted-foreground">No supplier credit bills recorded yet.</td>
              </tr>
            ) : (
              report.payables.map((b) => {
                const rem = Math.max(0, b.totalAmount - b.paidAmount);
                return (
                  <tr key={b.id}>
                    <td className="px-3 py-2 font-medium">{b.supplierName}</td>
                    <td className="px-3 py-2">{b.description}</td>
                    <td className="px-3 py-2 font-mono">{b.invoiceNumber}</td>
                    <td className="px-3 py-2 text-right">{formatMoney(b.totalAmount, currency)}</td>
                    <td className="px-3 py-2 text-right text-emerald-700">{formatMoney(b.paidAmount, currency)}</td>
                    <td className="px-3 py-2 text-right font-bold text-rose-700 dark:text-rose-400">{formatMoney(rem, currency)}</td>
                    <td className="px-3 py-2 whitespace-nowrap">{formatDate(b.dueDate)}</td>
                    <td className="px-3 py-2 text-right">
                      {rem > 0.01 && canManageAccounts ? (
                        <button
                          type="button"
                          onClick={() => {
                            setPayingBill(b);
                            setPayAmount(String(rem));
                            setPayAccountId(report.cashBankAccounts[0]?.id || '');
                          }}
                          className="h-7 rounded bg-primary px-2.5 text-[11px] font-semibold text-primary-foreground cursor-pointer"
                        >
                          Pay Bill
                        </button>
                      ) : (
                        <span className="text-[11px] font-semibold text-emerald-700">Paid</span>
                      )}
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function CashBankMomoView({
  businessId,
  report,
  currency,
  accountTransfers,
  canManageAccounts,
  onRefresh,
  toast,
}: OpsSharedProps) {
  const [showForm, setShowForm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [kind, setKind] = useState<AccountTransfer['kind']>('transfer');
  const [fromId, setFromId] = useState(report.cashBankAccounts[0]?.id || '');
  const [toId, setToId] = useState(report.cashBankAccounts[1]?.id || report.cashBankAccounts[0]?.id || '');
  const [amount, setAmount] = useState('');
  const [description, setDescription] = useState('');
  const [reference, setReference] = useState('');

  async function submitTransfer(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      await api.createPrintingTransfer({
        businessId,
        kind,
        fromAccountId: kind === 'capital_injection' ? undefined : fromId,
        toAccountId: kind === 'owner_drawings' ? undefined : toId,
        amount: Number(amount || 0),
        transferDate: new Date().toISOString().slice(0, 10),
        description: description.trim(),
        reference: reference.trim() || undefined,
      });
      setShowForm(false);
      setAmount('');
      setDescription('');
      setReference('');
      await onRefresh();
      toast('Account entry posted without affecting revenue or expenses.');
    } catch (err) {
      toast((err as Error).message, 'error');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="rounded-lg border border-primary/25 bg-primary/[0.04] px-3 py-2 text-xs flex-1">
          <strong>Important Rule:</strong> Moving money between Cash, Bank, and MoMo is <strong>never</strong> counted as sales revenue or an expense.
        </div>
        {canManageAccounts && (
          <button type="button" onClick={() => setShowForm((v) => !v)} className="inline-flex h-9 items-center gap-1.5 rounded-md bg-primary px-4 text-xs font-semibold text-primary-foreground cursor-pointer">
            <ArrowRightLeft className="size-3.5" /> Record Transfer / Capital
          </button>
        )}
      </div>

      {showForm && (
        <form onSubmit={submitTransfer} className="rounded-xl border border-border bg-card p-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <label className="space-y-1 text-xs font-medium">
            <span>Entry Type</span>
            <select value={kind} onChange={(e) => setKind(e.target.value as AccountTransfer['kind'])} className="h-9 w-full rounded-md border border-input bg-background px-2.5 text-xs">
              <option value="transfer">Internal Transfer</option>
              <option value="deposit">Cash Deposit to Bank/MoMo</option>
              <option value="withdrawal">Withdrawal to Cash</option>
              <option value="capital_injection">Owner Capital Added</option>
              <option value="owner_drawings">Owner Personal Drawings</option>
            </select>
          </label>
          {kind !== 'capital_injection' && (
            <label className="space-y-1 text-xs font-medium">
              <span>From Account</span>
              <select value={fromId} onChange={(e) => setFromId(e.target.value)} className="h-9 w-full rounded-md border border-input bg-background px-2.5 text-xs">
                {report.cashBankAccounts.map((a) => <option key={a.id} value={a.id}>{a.name} ({formatMoney(a.closingBalance, currency)})</option>)}
              </select>
            </label>
          )}
          {kind !== 'owner_drawings' && (
            <label className="space-y-1 text-xs font-medium">
              <span>To Account</span>
              <select value={toId} onChange={(e) => setToId(e.target.value)} className="h-9 w-full rounded-md border border-input bg-background px-2.5 text-xs">
                {report.cashBankAccounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
              </select>
            </label>
          )}
          <label className="space-y-1 text-xs font-medium">
            <span>Amount ({currency})</span>
            <input type="number" required step="0.01" min="0.01" value={amount} onChange={(e) => setAmount(e.target.value)} className="h-9 w-full rounded-md border border-input bg-background px-2.5 font-mono text-xs" />
          </label>
          <label className="space-y-1 text-xs font-medium sm:col-span-2">
            <span>Description</span>
            <input required value={description} onChange={(e) => setDescription(e.target.value)} placeholder="e.g. Daily bank deposit" className="h-9 w-full rounded-md border border-input bg-background px-2.5 text-xs" />
          </label>
          <label className="space-y-1 text-xs font-medium">
            <span>Reference</span>
            <input value={reference} onChange={(e) => setReference(e.target.value)} placeholder="Slip / txn ID" className="h-9 w-full rounded-md border border-input bg-background px-2.5 text-xs" />
          </label>
          <div className="flex items-end justify-end gap-2">
            <button type="button" onClick={() => setShowForm(false)} className="h-9 rounded-md border border-border px-3 text-xs cursor-pointer">Cancel</button>
            <button type="submit" disabled={busy} className="h-9 rounded-md bg-primary px-4 text-xs font-semibold text-primary-foreground cursor-pointer">Post</button>
          </div>
        </form>
      )}

      <div className="overflow-x-auto rounded-xl border border-border bg-card">
        <table className="w-full text-xs tabular-nums">
          <thead className="bg-muted/50 text-muted-foreground border-b border-border">
            <tr>
              <th className="px-3 py-2.5 text-left font-medium">Account</th>
              <th className="px-3 py-2.5 text-left font-medium">Type / Provider</th>
              <th className="px-3 py-2.5 text-right font-medium">Opening Balance</th>
              <th className="px-3 py-2.5 text-right font-medium">Money Received</th>
              <th className="px-3 py-2.5 text-right font-medium">Money Paid</th>
              <th className="px-3 py-2.5 text-right font-medium">Closing Balance</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {report.cashBankAccounts.map((a) => (
              <tr key={a.id}>
                <td className="px-3 py-2.5 font-medium">
                  <div className="flex items-center gap-1.5">
                    <Wallet className="size-3.5 text-primary" />
                    <span>{a.name}</span>
                    {a.isSalaryReserve && (
                      <span className="inline-flex items-center gap-1 rounded border border-primary/30 bg-primary/10 px-1.5 py-0.5 text-[10px] font-semibold text-primary">
                        <ShieldCheck className="size-3" /> Salary Reserve
                      </span>
                    )}
                  </div>
                </td>
                <td className="px-3 py-2.5 text-muted-foreground">{a.kind.toUpperCase()} · {a.provider}</td>
                <td className="px-3 py-2.5 text-right">{formatMoney(a.openingBalance, currency)}</td>
                <td className="px-3 py-2.5 text-right text-emerald-700 dark:text-emerald-400">+{formatMoney(a.moneyReceived, currency)}</td>
                <td className="px-3 py-2.5 text-right text-rose-700 dark:text-rose-400">−{formatMoney(a.moneyPaid, currency)}</td>
                <td className="px-3 py-2.5 text-right font-bold text-primary">{formatMoney(a.closingBalance, currency)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {accountTransfers.length > 0 && (
        <div className="rounded-xl border border-border bg-card overflow-x-auto">
          <div className="px-4 py-2.5 border-b border-border text-xs font-semibold">Recent Transfers, Deposits &amp; Capital Movements</div>
          <table className="w-full text-xs tabular-nums">
            <thead className="bg-muted/40 text-muted-foreground">
              <tr>
                <th className="px-3 py-2 text-left">Date</th>
                <th className="px-3 py-2 text-left">Ref #</th>
                <th className="px-3 py-2 text-left">Type</th>
                <th className="px-3 py-2 text-left">Flow</th>
                <th className="px-3 py-2 text-left">Description</th>
                <th className="px-3 py-2 text-right">Amount</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {accountTransfers.slice(0, 20).map((t) => (
                <tr key={t.id}>
                  <td className="px-3 py-2">{formatDate(t.transferDate)}</td>
                  <td className="px-3 py-2 font-mono">{t.transferNo}</td>
                  <td className="px-3 py-2 capitalize">{t.kind.replace(/_/g, ' ')}</td>
                  <td className="px-3 py-2">{[t.fromAccountName, t.toAccountName].filter(Boolean).join(' → ')}</td>
                  <td className="px-3 py-2 text-muted-foreground">{t.description}</td>
                  <td className="px-3 py-2 text-right font-semibold">{formatMoney(t.amount, currency)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

export function PayrollAccountView({
  businessId,
  report,
  payrollRuns,
  currency,
  canManageAccounts,
  isCeo,
  onRefresh,
  toast,
}: Pick<OpsSharedProps, 'businessId' | 'report' | 'currency' | 'canManageAccounts' | 'onRefresh' | 'toast'> & {
  payrollRuns: PayrollRun[];
  isCeo: boolean;
}) {
  const [expandedRun, setExpandedRun] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [ssnitTargetRun, setSsnitTargetRun] = useState<PayrollRun | null>(null);

  const ssnitTotals = useMemo(
    () =>
      report.payrollRows
        .filter((r) => r.status !== 'draft')
        .reduce(
          (acc, r) => ({
            emp: acc.emp + r.totalSsnitEmployee,
            er: acc.er + r.totalSsnitEmployer,
            total: acc.total + r.totalSsnit,
            unpaid: acc.unpaid + Math.max(0, r.totalSsnit - r.ssnitPaidAmount),
            payeUnpaid: acc.payeUnpaid + Math.max(0, r.totalPaye - r.payePaidAmount),
          }),
          { emp: 0, er: 0, total: 0, unpaid: 0, payeUnpaid: 0 }
        ),
    [report.payrollRows]
  );

  async function postRun(runId: string) {
    setBusy(true);
    try {
      await api.postPrintingPayrollRun(runId);
      await onRefresh();
      toast('Payroll run posted to double-entry accounting (incl. SSNIT 18.5% & PAYE).');
    } catch (err) {
      toast((err as Error).message, 'error');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-4">
      <div className="rounded-lg border border-primary/25 bg-primary/[0.04] p-3 text-xs">
        <strong>Connected to HR Payroll &amp; SSNIT:</strong> Salaries automatically post to double-entry accounting whenever marked paid (zero duplicates). Statutory <strong>SSNIT (5.5% Employee + 13.0% Employer = 18.5%)</strong> is tracked separately under liability <strong>2310</strong> and settled when remitted — probation staff remain exempt.
      </div>

      <SsnitControlCard businessId={businessId} compact />

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border border-border bg-card p-3.5">
          <div className="text-[11px] text-muted-foreground">SSNIT Employee (5.5%)</div>
          <div className="mt-1 text-lg font-bold tabular-nums">{formatMoney(ssnitTotals.emp, currency)}</div>
        </div>
        <div className="rounded-xl border border-border bg-card p-3.5">
          <div className="text-[11px] text-muted-foreground">SSNIT Employer (13%)</div>
          <div className="mt-1 text-lg font-bold tabular-nums">{formatMoney(ssnitTotals.er, currency)}</div>
        </div>
        <div className="rounded-xl border border-border bg-card p-3.5">
          <div className="text-[11px] text-muted-foreground">SSNIT Payable Balance (18.5%)</div>
          <div className={`mt-1 text-lg font-bold tabular-nums ${ssnitTotals.unpaid > 0.01 ? 'text-blue-700 dark:text-blue-400' : 'text-emerald-700 dark:text-emerald-400'}`}>
            {formatMoney(ssnitTotals.unpaid, currency)}
          </div>
        </div>
        <div className="rounded-xl border border-border bg-card p-3.5">
          <div className="text-[11px] text-muted-foreground">PAYE Payable Balance (GRA)</div>
          <div className={`mt-1 text-lg font-bold tabular-nums ${ssnitTotals.payeUnpaid > 0.01 ? 'text-amber-700 dark:text-amber-400' : 'text-emerald-700 dark:text-emerald-400'}`}>
            {formatMoney(ssnitTotals.payeUnpaid, currency)}
          </div>
        </div>
      </div>

      <div className="overflow-x-auto rounded-xl border border-border bg-card">
        <table className="w-full text-xs tabular-nums">
          <thead className="bg-muted/50 text-muted-foreground border-b border-border">
            <tr>
              <th className="px-3 py-2.5 text-left font-medium">Month</th>
              <th className="px-3 py-2.5 text-right font-medium">Staff</th>
              <th className="px-3 py-2.5 text-right font-medium">Gross</th>
              <th className="px-3 py-2.5 text-right font-medium">SSNIT (18.5%)</th>
              <th className="px-3 py-2.5 text-right font-medium">PAYE</th>
              <th className="px-3 py-2.5 text-right font-medium">Savings</th>
              <th className="px-3 py-2.5 text-right font-medium">Net Salary</th>
              <th className="px-3 py-2.5 text-left font-medium">Status</th>
              <th className="px-3 py-2.5 text-right font-medium">Accounting &amp; SSNIT</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {report.payrollRows.length === 0 ? (
              <tr>
                <td colSpan={9} className="px-4 py-8 text-center text-muted-foreground">No payroll runs created yet for G&apos;GAP Printing Press.</td>
              </tr>
            ) : (
              report.payrollRows.map((run) => {
                const rawRun = payrollRuns.find((p) => p.id === run.runId) || null;
                return (
                  <React.Fragment key={run.runId}>
                    <tr className="hover:bg-muted/30">
                      <td className="px-3 py-2 font-medium whitespace-nowrap">{run.monthLabel}</td>
                      <td className="px-3 py-2 text-right">{run.employeeCount}</td>
                      <td className="px-3 py-2 text-right">{formatMoney(run.totalGross, currency)}</td>
                      <td className="px-3 py-2 text-right whitespace-nowrap">
                        <div className="font-medium">{formatMoney(run.totalSsnit, currency)}</div>
                        {run.totalSsnit > 0 && (
                          <div
                            className={`text-[10px] font-semibold ${
                              run.ssnitStatus === 'paid'
                                ? 'text-emerald-700 dark:text-emerald-400'
                                : run.ssnitStatus === 'partial'
                                  ? 'text-amber-700 dark:text-amber-400'
                                  : 'text-blue-700 dark:text-blue-400'
                            }`}
                          >
                            {run.ssnitStatus === 'paid'
                              ? 'SSNIT Paid'
                              : run.ssnitStatus === 'partial'
                                ? 'SSNIT Partial'
                                : 'SSNIT Due'}
                          </div>
                        )}
                      </td>
                      <td className="px-3 py-2 text-right whitespace-nowrap">
                        <div>{formatMoney(run.totalPaye, currency)}</div>
                        {run.totalPaye > 0 && (
                          <div className={`text-[10px] font-semibold ${run.payeStatus === 'paid' ? 'text-emerald-700 dark:text-emerald-400' : 'text-amber-700 dark:text-amber-400'}`}>
                            {run.payeStatus === 'paid' ? 'Paid' : run.payeStatus === 'partial' ? 'Partial' : 'Due'}
                          </div>
                        )}
                      </td>
                      <td className="px-3 py-2 text-right">{formatMoney(run.totalSavings, currency)}</td>
                      <td className="px-3 py-2 text-right font-bold">{formatMoney(run.totalNet, currency)}</td>
                      <td className="px-3 py-2 capitalize">{run.status}</td>
                      <td className="px-3 py-2 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          {isCeo && rawRun && run.totalSsnit > 0 && run.ssnitStatus !== 'paid' && (
                            <button
                              type="button"
                              onClick={() => setSsnitTargetRun(rawRun)}
                              className="inline-flex h-7 items-center gap-1 rounded bg-blue-700 px-2.5 text-[11px] font-semibold text-white hover:bg-blue-800 cursor-pointer"
                            >
                              <ShieldCheck className="size-3" /> {run.ssnitStatus === 'partial' ? 'Pay Balance' : 'Pay SSNIT'}
                            </button>
                          )}
                          {run.isPosted ? (
                            <span className="inline-flex items-center gap-1 rounded bg-emerald-500/15 px-2 py-0.5 text-[10px] font-semibold text-emerald-700 dark:text-emerald-400">
                              <CheckCircle2 className="size-3" /> Posted
                            </span>
                          ) : run.status !== 'draft' && canManageAccounts ? (
                            <button type="button" disabled={busy} onClick={() => void postRun(run.runId)} className="h-7 rounded bg-primary px-2.5 text-[11px] font-semibold text-primary-foreground cursor-pointer">
                              Post to Ledger
                            </button>
                          ) : (
                            <span className="text-[10px] text-muted-foreground">Draft</span>
                          )}
                          <button type="button" onClick={() => setExpandedRun(expandedRun === run.runId ? null : run.runId)} className="h-7 rounded border border-border px-2 text-[11px] cursor-pointer">
                            Staff
                          </button>
                        </div>
                      </td>
                    </tr>
                    {expandedRun === run.runId && (
                      <tr className="bg-muted/20">
                        <td colSpan={9} className="p-3">
                          <div className="overflow-x-auto">
                            <table className="w-full text-[11px] tabular-nums">
                              <thead>
                                <tr className="text-muted-foreground">
                                  <th className="py-1 text-left">Employee</th>
                                  <th className="py-1 text-right">Basic</th>
                                  <th className="py-1 text-right">Allowances</th>
                                  <th className="py-1 text-right">SSNIT (5.5%)</th>
                                  <th className="py-1 text-right">Er. SSNIT (13%)</th>
                                  <th className="py-1 text-right">PAYE</th>
                                  <th className="py-1 text-right">Savings</th>
                                  <th className="py-1 text-right">Advances</th>
                                  <th className="py-1 text-right">Net Pay</th>
                                  <th className="py-1 text-left pl-3">Method</th>
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-border/50">
                                {run.employees.map((emp) => (
                                  <tr key={emp.employeeId}>
                                    <td className="py-1 font-medium">
                                      {emp.fullName} ({emp.staffNumber})
                                      {emp.onProbation && (
                                        <span className="ml-1.5 rounded bg-amber-500/15 px-1.5 py-0.5 text-[9px] font-semibold text-amber-800 dark:text-amber-300">
                                          Probation · SSNIT Exempt
                                        </span>
                                      )}
                                    </td>
                                    <td className="py-1 text-right">{formatMoney(emp.basicSalary, currency)}</td>
                                    <td className="py-1 text-right">{formatMoney(emp.allowances, currency)}</td>
                                    <td className="py-1 text-right">{formatMoney(emp.ssnitEmployee, currency)}</td>
                                    <td className="py-1 text-right text-blue-700 dark:text-blue-400">{formatMoney(emp.ssnitEmployer, currency)}</td>
                                    <td className="py-1 text-right">{formatMoney(emp.paye, currency)}</td>
                                    <td className="py-1 text-right">{formatMoney(emp.employeeSavings, currency)}</td>
                                    <td className="py-1 text-right">{formatMoney(emp.advances, currency)}</td>
                                    <td className="py-1 text-right font-semibold">{formatMoney(emp.netSalary, currency)}</td>
                                    <td className="py-1 pl-3 uppercase">{emp.paymentMethod}</td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                        </td>
                      </tr>
                    )}
                  </React.Fragment>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      <SsnitPaymentModal
        open={Boolean(ssnitTargetRun)}
        businessId={businessId}
        currency={currency}
        run={ssnitTargetRun}
        onClose={() => {
          setSsnitTargetRun(null);
          void onRefresh();
        }}
      />
    </div>
  );
}

export function FixedAssetsAccountingView({
  report,
  currency,
  onRefresh,
}: Pick<OpsSharedProps, 'report' | 'currency' | 'onRefresh'>) {
  const [mode, setMode] = useState<'summary' | 'register'>('summary');
  const totalCost = report.fixedAssetRows.reduce((s, a) => s + a.purchaseCost, 0);
  const totalDep = report.fixedAssetRows.reduce((s, a) => s + a.accumulatedDepreciation, 0);
  const totalNbv = report.fixedAssetRows.reduce((s, a) => s + a.currentBookValue, 0);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="rounded-lg border border-primary/25 bg-primary/[0.04] px-3 py-2 text-xs flex-1">
          <strong>Fixed Assets &amp; Register:</strong> View depreciation &amp; net book value or manage printing machines, computers, printers, and furniture directly inside Printing Press Accounting.
        </div>
        <div className="inline-flex rounded-lg border border-border bg-muted/60 p-1 gap-0.5 shrink-0">
          <button
            type="button"
            onClick={() => {
              setMode('summary');
              void onRefresh();
            }}
            className={`rounded-md px-3 py-1.5 text-xs font-medium cursor-pointer transition-colors ${
              mode === 'summary' ? 'bg-card text-foreground shadow-xs font-semibold' : 'text-muted-foreground hover:text-foreground'
            }`}
          >
            Depreciation View
          </button>
          <button
            type="button"
            onClick={() => setMode('register')}
            className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium cursor-pointer transition-colors ${
              mode === 'register' ? 'bg-card text-foreground shadow-xs font-semibold' : 'text-muted-foreground hover:text-foreground'
            }`}
          >
            <HardDrive className="size-3.5" /> Manage Assets Register
          </button>
        </div>
      </div>

      {mode === 'register' ? (
        <AssetRegisterPage />
      ) : (
        <>
          <div className="grid gap-3 sm:grid-cols-3">
            <div className="rounded-xl border border-border bg-card p-4">
              <div className="text-xs text-muted-foreground">Total Purchase Cost</div>
              <div className="mt-1 text-xl font-bold tabular-nums">{formatMoney(totalCost, currency)}</div>
            </div>
        <div className="rounded-xl border border-border bg-card p-4">
          <div className="text-xs text-muted-foreground">Accumulated Depreciation</div>
          <div className="mt-1 text-xl font-bold tabular-nums text-amber-700 dark:text-amber-400">−{formatMoney(totalDep, currency)}</div>
        </div>
        <div className="rounded-xl border border-border bg-card p-4">
          <div className="text-xs text-muted-foreground">Current Book Value</div>
          <div className="mt-1 text-xl font-bold tabular-nums text-primary">{formatMoney(totalNbv, currency)}</div>
        </div>
      </div>

      <div className="overflow-x-auto rounded-xl border border-border bg-card">
        <table className="w-full text-xs tabular-nums">
          <thead className="bg-muted/50 text-muted-foreground border-b border-border">
            <tr>
              <th className="px-3 py-2.5 text-left font-medium">Tag</th>
              <th className="px-3 py-2.5 text-left font-medium">Asset Name</th>
              <th className="px-3 py-2.5 text-left font-medium">Category</th>
              <th className="px-3 py-2.5 text-left font-medium">Purchased</th>
              <th className="px-3 py-2.5 text-right font-medium">Cost</th>
              <th className="px-3 py-2.5 text-right font-medium">Life (yrs)</th>
              <th className="px-3 py-2.5 text-left font-medium">Method</th>
              <th className="px-3 py-2.5 text-right font-medium">Accum. Dep.</th>
              <th className="px-3 py-2.5 text-right font-medium">Book Value</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {report.fixedAssetRows.length === 0 ? (
              <tr>
                <td colSpan={9} className="px-4 py-8 text-center text-muted-foreground">
                  No fixed assets registered yet. Click &ldquo;Manage Assets Register&rdquo; above to add printing machines, computers, or furniture.
                </td>
              </tr>
            ) : (
              report.fixedAssetRows.map((a) => (
                <tr key={a.id}>
                  <td className="px-3 py-2 font-mono">{a.assetTag}</td>
                  <td className="px-3 py-2 font-medium">{a.name}</td>
                  <td className="px-3 py-2">{ASSET_CATEGORY_LABELS[a.category as keyof typeof ASSET_CATEGORY_LABELS] || a.category}</td>
                  <td className="px-3 py-2 whitespace-nowrap">{formatDate(a.purchaseDate)}</td>
                  <td className="px-3 py-2 text-right">{formatMoney(a.purchaseCost, currency)}</td>
                  <td className="px-3 py-2 text-right">{a.usefulLifeYears}</td>
                  <td className="px-3 py-2">{DEPRECIATION_METHOD_LABELS[a.depreciationMethod as keyof typeof DEPRECIATION_METHOD_LABELS] || a.depreciationMethod}</td>
                  <td className="px-3 py-2 text-right text-amber-700 dark:text-amber-400">{formatMoney(a.accumulatedDepreciation, currency)}</td>
                  <td className="px-3 py-2 text-right font-bold text-primary">{formatMoney(a.currentBookValue, currency)}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
          </div>
        </>
      )}
    </div>
  );
}
