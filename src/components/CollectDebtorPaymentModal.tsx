import React, { useEffect, useMemo, useState } from 'react';
import { CheckCircle2, Wallet, X } from 'lucide-react';
import { api } from '../lib/api';
import { formatDate, formatMoney } from '../lib/format';
import { getInvoiceCollectibleBalance } from '../lib/writtenOffDebt';
import type { Customer, Invoice, MoneyAccount } from '../types/ggap';

interface CollectDebtorPaymentModalProps {
  open: boolean;
  onClose: () => void;
  customerName: string;
  customer?: Customer;
  invoices: Invoice[];
  moneyAccounts: MoneyAccount[];
  currency: string;
  onSuccess: (summary: string) => Promise<void> | void;
  toast: (msg: string, tone?: 'success' | 'error' | 'info') => void;
}

const round2 = (n: number) => Math.round((Number(n) || 0) * 100) / 100;

export function CollectDebtorPaymentModal({
  open,
  onClose,
  customerName,
  customer,
  invoices,
  moneyAccounts,
  currency,
  onSuccess,
  toast,
}: CollectDebtorPaymentModalProps) {
  const orderedInvoices = useMemo(() => {
    return [...invoices]
      .filter((i) => getInvoiceCollectibleBalance(i) > 0.01)
      .sort((a, b) => {
        const dueCmp = String(a.dueDate || a.issueDate || '').localeCompare(
          String(b.dueDate || b.issueDate || '')
        );
        if (dueCmp !== 0) return dueCmp;
        return `${a.issueDate || ''}|${a.invoiceNumber}`.localeCompare(
          `${b.issueDate || ''}|${b.invoiceNumber}`
        );
      });
  }, [invoices]);

  const totalDebt = useMemo(
    () => round2(orderedInvoices.reduce((s, inv) => s + getInvoiceCollectibleBalance(inv), 0)),
    [orderedInvoices]
  );

  const [amountStr, setAmountStr] = useState('');
  const [method, setMethod] = useState<'mobile_money' | 'cash' | 'bank_transfer' | 'card'>('mobile_money');
  const [moneyAccountId, setMoneyAccountId] = useState('');
  const [paymentDate, setPaymentDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [reference, setReference] = useState('');
  const [notes, setNotes] = useState('');
  const [keepChangeAsCredit, setKeepChangeAsCredit] = useState(true);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    setAmountStr(totalDebt > 0 ? totalDebt.toFixed(2) : '');
    setPaymentDate(new Date().toISOString().slice(0, 10));
    setReference('');
    setNotes('');
    setKeepChangeAsCredit(true);
    const defaultAcc =
      moneyAccounts.find((m) => m.kind === 'momo')?.id || moneyAccounts[0]?.id || '';
    setMoneyAccountId(defaultAcc);
  }, [open, totalDebt, moneyAccounts]);

  useEffect(() => {
    if (!open) return;
    const desiredKind =
      method === 'cash' ? 'cash' : method === 'mobile_money' ? 'momo' : 'bank';
    const match = moneyAccounts.find((m) => m.kind === desiredKind);
    if (match) setMoneyAccountId(match.id);
  }, [method, moneyAccounts, open]);

  const enteredAmount = useMemo(() => {
    const n = Number(amountStr);
    return Number.isFinite(n) && n > 0 ? round2(n) : 0;
  }, [amountStr]);

  const preview = useMemo(() => {
    let remainingMoney = enteredAmount;
    const rows = orderedInvoices.map((inv) => {
      const owed = getInvoiceCollectibleBalance(inv);
      const applied = remainingMoney > 0.005 ? round2(Math.min(owed, remainingMoney)) : 0;
      remainingMoney = round2(Math.max(0, remainingMoney - applied));
      const leftAfter = round2(Math.max(0, owed - applied));
      const statusLabel: 'Paid in full' | 'Partially paid' | 'Unchanged' =
        applied <= 0.005
          ? 'Unchanged'
          : leftAfter <= 0.01
          ? 'Paid in full'
          : 'Partially paid';
      return { inv, owed, applied, leftAfter, statusLabel };
    });
    const totalApplied = round2(rows.reduce((s, r) => s + r.applied, 0));
    const remainingDebtAfter = round2(Math.max(0, totalDebt - totalApplied));
    const excess = round2(Math.max(0, enteredAmount - totalApplied));
    const clearedCount = rows.filter((r) => r.statusLabel === 'Paid in full').length;
    const touchedCount = rows.filter((r) => r.applied > 0.005).length;
    return { rows, totalApplied, remainingDebtAfter, excess, clearedCount, touchedCount };
  }, [orderedInvoices, enteredAmount, totalDebt]);

  if (!open) return null;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (orderedInvoices.length === 0) {
      toast('No unpaid invoices left to collect.', 'error');
      return;
    }
    if (enteredAmount <= 0) {
      toast('Enter a payment amount greater than zero.', 'error');
      return;
    }
    setBusy(true);
    try {
      const res = await api.recordPayment({
        invoiceId: orderedInvoices[0].id,
        allocateAcrossUnpaid: orderedInvoices.length > 1,
        targetInvoiceIds: orderedInvoices.map((i) => i.id),
        amount: enteredAmount,
        method,
        moneyAccountId: moneyAccountId || undefined,
        paymentDate,
        reference: reference.trim() || undefined,
        notes: notes.trim() || undefined,
        keepChangeAsCredit,
      });

      const count = res.settledInvoices?.length || 1;
      const applied = Number(res.totalApplied ?? res.appliedAmount ?? enteredAmount);
      const credited = Number(res.creditedAmount || 0);
      const changeBack = Number(res.changeReturned || 0);
      const remDebt = Number(res.remainingCustomerDebt ?? Math.max(0, totalDebt - applied));

      let summary = `Recorded ${formatMoney(applied, currency)} across ${count} invoice${count === 1 ? '' : 's'} for ${customerName}.`;
      if (remDebt <= 0.01) {
        summary += ' All invoices cleared in full!';
      } else {
        summary += ` Remaining debt: ${formatMoney(remDebt, currency)}.`;
      }
      if (credited > 0.01) {
        summary += ` Excess ${formatMoney(credited, currency)} credited to account.`;
      } else if (changeBack > 0.01) {
        summary += ` Return ${formatMoney(changeBack, currency)} change.`;
      }

      await onSuccess(summary);
      onClose();
    } catch (err) {
      toast((err as Error).message || 'Could not record payment.', 'error');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
      onClick={() => !busy && onClose()}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-xl border border-border bg-card p-6 space-y-5 shadow-xl"
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold flex items-center gap-2">
              <Wallet className="size-5 text-primary" />
              Collect Payment — {customerName}
            </h2>
            <p className="text-xs text-muted-foreground mt-0.5">
              {orderedInvoices.length > 1
                ? `Payment automatically clears this customer's ${orderedInvoices.length} unpaid invoices (oldest due date first) to the exact value of the money paid.`
                : `Record full or partial payment against ${orderedInvoices[0]?.invoiceNumber || 'invoice'}.`}
            </p>
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={onClose}
            className="rounded p-1 text-muted-foreground hover:bg-secondary cursor-pointer"
          >
            <X className="size-4" />
          </button>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-xs">
          <div className="rounded-lg border border-border bg-muted/30 p-3">
            <div className="text-muted-foreground">Total Debt Owed</div>
            <div className="mt-0.5 text-base font-bold text-destructive tabular-nums">
              {formatMoney(totalDebt, currency)}
            </div>
          </div>
          <div className="rounded-lg border border-border bg-muted/30 p-3">
            <div className="text-muted-foreground">Unpaid Invoices</div>
            <div className="mt-0.5 text-base font-bold text-foreground tabular-nums">
              {orderedInvoices.length}
            </div>
          </div>
          <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/5 p-3 col-span-2 sm:col-span-1">
            <div className="text-emerald-700 dark:text-emerald-400">Existing Credit</div>
            <div className="mt-0.5 text-base font-bold text-emerald-700 dark:text-emerald-400 tabular-nums">
              {formatMoney(Number(customer?.creditBalance || 0), currency)}
            </div>
          </div>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="space-y-1 text-xs">
              <span className="font-medium text-foreground">Amount Paid ({currency})</span>
              <input
                type="number"
                step="0.01"
                min="0.01"
                required
                value={amountStr}
                onChange={(e) => setAmountStr(e.target.value)}
                placeholder="0.00"
                className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm font-semibold tabular-nums"
              />
              <div className="flex flex-wrap gap-1.5 pt-1">
                <button
                  type="button"
                  onClick={() => setAmountStr(totalDebt.toFixed(2))}
                  className="rounded border border-border bg-muted/50 px-2 py-0.5 text-[11px] font-medium hover:bg-muted cursor-pointer"
                >
                  Clear All ({formatMoney(totalDebt, currency)})
                </button>
                {orderedInvoices.length > 1 && (
                  <button
                    type="button"
                    onClick={() =>
                      setAmountStr(getInvoiceCollectibleBalance(orderedInvoices[0]).toFixed(2))
                    }
                    className="rounded border border-border bg-muted/50 px-2 py-0.5 text-[11px] font-medium hover:bg-muted cursor-pointer"
                  >
                    Oldest Only ({formatMoney(getInvoiceCollectibleBalance(orderedInvoices[0]), currency)})
                  </button>
                )}
              </div>
            </label>

            <label className="space-y-1 text-xs">
              <span className="font-medium text-foreground">Payment Method</span>
              <select
                value={method}
                onChange={(e) => setMethod(e.target.value as typeof method)}
                className="h-10 w-full rounded-md border border-input bg-background px-3 text-xs"
              >
                <option value="mobile_money">Mobile Money (MoMo)</option>
                <option value="cash">Cash</option>
                <option value="bank_transfer">Bank Transfer</option>
                <option value="card">Card / POS</option>
              </select>
            </label>

            <label className="space-y-1 text-xs">
              <span className="font-medium text-foreground">Deposit To Account</span>
              <select
                value={moneyAccountId}
                onChange={(e) => setMoneyAccountId(e.target.value)}
                className="h-10 w-full rounded-md border border-input bg-background px-3 text-xs"
              >
                {moneyAccounts.length === 0 ? (
                  <option value="">Default Account</option>
                ) : (
                  moneyAccounts.map((acc) => (
                    <option key={acc.id} value={acc.id}>
                      {acc.name} ({acc.kind.toUpperCase()})
                    </option>
                  ))
                )}
              </select>
            </label>

            <label className="space-y-1 text-xs">
              <span className="font-medium text-foreground">Payment Date</span>
              <input
                type="date"
                value={paymentDate}
                onChange={(e) => setPaymentDate(e.target.value)}
                className="h-10 w-full rounded-md border border-input bg-background px-3 text-xs"
              />
            </label>

            <label className="space-y-1 text-xs">
              <span className="font-medium text-foreground">Reference (Optional)</span>
              <input
                type="text"
                value={reference}
                onChange={(e) => setReference(e.target.value)}
                placeholder="MoMo ID, bank ref..."
                className="h-10 w-full rounded-md border border-input bg-background px-3 text-xs"
              />
            </label>

            <label className="space-y-1 text-xs">
              <span className="font-medium text-foreground">Notes (Optional)</span>
              <input
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Optional note..."
                className="h-10 w-full rounded-md border border-input bg-background px-3 text-xs"
              />
            </label>
          </div>

          {/* Live allocation preview */}
          <div className="rounded-lg border border-border overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-2 bg-muted/50 px-3 py-2 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
              <span>How this payment will clear invoices (Oldest first)</span>
              <span className="text-foreground normal-case font-medium">
                {preview.clearedCount} cleared · {preview.touchedCount - preview.clearedCount} partial
              </span>
            </div>
            <div className="max-h-48 overflow-y-auto divide-y divide-border text-xs">
              {preview.rows.map(({ inv, owed, applied, leftAfter, statusLabel }) => (
                <div
                  key={inv.id}
                  className="flex flex-wrap items-center justify-between gap-2 px-3 py-2"
                >
                  <div>
                    <span className="font-mono font-semibold text-primary">{inv.invoiceNumber}</span>
                    <span className="ml-2 text-muted-foreground">Due {formatDate(inv.dueDate)}</span>
                  </div>
                  <div className="flex items-center gap-3 tabular-nums">
                    <span className="text-muted-foreground">Owed: {formatMoney(owed, currency)}</span>
                    <span className={applied > 0 ? 'font-semibold text-emerald-700 dark:text-emerald-400' : 'text-muted-foreground'}>
                      Paid: {formatMoney(applied, currency)}
                    </span>
                    <span
                      className={`rounded px-1.5 py-0.5 text-[10px] font-medium ${
                        statusLabel === 'Paid in full'
                          ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                          : statusLabel === 'Partially paid'
                          ? 'bg-amber-500/15 text-amber-800 dark:text-amber-300'
                          : 'bg-muted text-muted-foreground'
                      }`}
                    >
                      {statusLabel === 'Paid in full'
                        ? 'Cleared'
                        : statusLabel === 'Partially paid'
                        ? `Left ${formatMoney(leftAfter, currency)}`
                        : 'Unchanged'}
                    </span>
                  </div>
                </div>
              ))}
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border bg-muted/30 px-3 py-2.5 text-xs tabular-nums">
              <span>
                Debt cleared: <strong className="text-emerald-700 dark:text-emerald-400">{formatMoney(preview.totalApplied, currency)}</strong>
              </span>
              <span>
                Remaining debt:{' '}
                <strong className={preview.remainingDebtAfter > 0.01 ? 'text-destructive' : 'text-emerald-700 dark:text-emerald-400'}>
                  {formatMoney(preview.remainingDebtAfter, currency)}
                </strong>
              </span>
            </div>
          </div>

          {preview.excess > 0.01 && (
            <div className="rounded-lg border border-emerald-500/35 bg-emerald-500/10 p-3 space-y-2 text-xs">
              <div className="font-semibold text-emerald-900 dark:text-emerald-200 flex items-center gap-1.5">
                <CheckCircle2 className="size-4 text-emerald-600" />
                Overpayment of {formatMoney(preview.excess, currency)} after clearing ALL invoices
              </div>
              <label className="flex items-start gap-2 cursor-pointer text-emerald-900 dark:text-emerald-200">
                <input
                  type="checkbox"
                  checked={keepChangeAsCredit}
                  onChange={(e) => setKeepChangeAsCredit(e.target.checked)}
                  className="mt-0.5 rounded border-emerald-600"
                />
                <span>
                  Customer did not take change — credit <strong>{formatMoney(preview.excess, currency)}</strong> to their account for future invoices.
                </span>
              </label>
            </div>
          )}

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-border">
            <button
              type="button"
              disabled={busy}
              onClick={onClose}
              className="min-h-[38px] rounded-md border border-border bg-card px-4 text-xs font-medium hover:bg-secondary cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={busy || enteredAmount <= 0}
              className="min-h-[38px] rounded-md bg-primary px-5 text-xs font-semibold text-primary-foreground hover:bg-primary/90 disabled:opacity-50 cursor-pointer"
            >
              {busy
                ? 'Recording payment...'
                : preview.excess > 0.01 && !keepChangeAsCredit
                ? `Collect ${formatMoney(preview.totalApplied, currency)}`
                : `Record ${formatMoney(enteredAmount, currency)} Payment`}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
