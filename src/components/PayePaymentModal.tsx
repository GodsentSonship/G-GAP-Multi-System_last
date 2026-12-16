import React, { useMemo, useState } from 'react';
import { CheckCircle2, Lock, ShieldCheck, X } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { api } from '../lib/api';
import { formatMoney } from '../lib/format';
import type { PayrollRun } from '../types/ggap';

interface PayePaymentModalProps {
  open: boolean;
  businessId: string;
  currency?: string;
  initialRun?: PayrollRun | null;
  onClose: () => void;
}

export function PayePaymentModal({
  open,
  businessId,
  currency = 'GHS',
  initialRun = null,
  onClose,
}: PayePaymentModalProps) {
  const { user, workspace, refreshWorkspace, toast } = useApp();

  const runs = useMemo(
    () => (workspace?.payrollRuns || []).filter((r) => r.businessId === businessId),
    [workspace?.payrollRuns, businessId]
  );

  const moneyAccounts = useMemo(
    () => (workspace?.moneyAccounts || []).filter((m) => m.businessId === businessId),
    [workspace?.moneyAccounts, businessId]
  );

  const initialRemaining = initialRun
    ? Math.max(
        0,
        Math.round((Number(initialRun.totalPaye || 0) - Number(initialRun.payePaidAmount || 0)) * 100) /
          100
      )
    : 0;

  const [payrollRunId, setPayrollRunId] = useState(initialRun?.id || '');
  const [periodLabel, setPeriodLabel] = useState(
    initialRun?.monthLabel ||
      new Date().toLocaleDateString('en-GH', { month: 'long', year: 'numeric' })
  );
  const [amount, setAmount] = useState(initialRemaining > 0 ? String(initialRemaining) : '');
  const [paymentDate, setPaymentDate] = useState(new Date().toISOString().slice(0, 10));
  const [paymentMethod, setPaymentMethod] = useState<'bank_transfer' | 'momo' | 'cash' | 'cheque'>(
    'bank_transfer'
  );
  const [moneyAccountId, setMoneyAccountId] = useState(
    moneyAccounts.find((m) => m.kind === 'bank')?.id || moneyAccounts[0]?.id || ''
  );
  const [reference, setReference] = useState('');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  if (!open) return null;

  if (user?.role !== 'ceo') {
    return (
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
        <div className="max-h-[90vh] w-full max-w-md overflow-y-auto rounded-xl border border-border bg-card p-5 sm:p-6 shadow-xl space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-2 text-destructive">
              <Lock className="size-5" />
              <h2 className="text-base font-semibold">CEO authorization required</h2>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close"
              className="rounded-md p-1 text-muted-foreground hover:bg-muted cursor-pointer"
            >
              <X className="size-4" />
            </button>
          </div>
          <p className="text-sm text-muted-foreground">
            Only the CEO is permitted to record GRA PAYE tax payments into the company books.
          </p>
          <div className="flex justify-end">
            <button
              type="button"
              onClick={onClose}
              className="rounded-md bg-primary px-4 py-2 text-xs font-medium text-primary-foreground cursor-pointer"
            >
              Close
            </button>
          </div>
        </div>
      </div>
    );
  }

  function handleSelectRun(nextRunId: string) {
    setPayrollRunId(nextRunId);
    const chosen = runs.find((r) => r.id === nextRunId);
    if (chosen) {
      setPeriodLabel(chosen.monthLabel);
      const rem = Math.max(
        0,
        Math.round((Number(chosen.totalPaye || 0) - Number(chosen.payePaidAmount || 0)) * 100) / 100
      );
      setAmount(rem > 0 ? String(rem) : String(chosen.totalPaye || 0));
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg('');
    const numAmount = Math.round(Number(amount || 0) * 100) / 100;
    if (!Number.isFinite(numAmount) || numAmount <= 0) {
      setErrorMsg('Enter a valid positive PAYE amount.');
      return;
    }
    if (!periodLabel.trim()) {
      setErrorMsg('Enter the tax period / month.');
      return;
    }
    if (!reference.trim()) {
      setErrorMsg('Enter the GRA receipt or payment reference number.');
      return;
    }

    setSaving(true);
    try {
      const res = await api.recordPayePayment({
        businessId,
        payrollRunId: payrollRunId || undefined,
        periodLabel: periodLabel.trim(),
        amount: numAmount,
        paymentDate,
        paymentMethod,
        moneyAccountId: moneyAccountId || undefined,
        reference: reference.trim(),
        notes: notes.trim() || undefined,
      });
      await refreshWorkspace();
      toast(
        `PAYE payment of ${formatMoney(numAmount, currency)} recorded and posted to the books (${res.journalEntry.entryNo}).`,
        'success'
      );
      onClose();
    } catch (err) {
      const msg = (err as Error).message || 'Could not record PAYE payment.';
      setErrorMsg(msg);
      toast(msg, 'error');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div className="w-full max-w-lg max-h-[90vh] overflow-y-auto rounded-xl border border-border bg-card p-6 shadow-xl space-y-4">
        <div className="flex items-start justify-between gap-3 border-b border-border pb-3">
          <div>
            <p className="inline-flex items-center gap-1 text-[11px] font-semibold uppercase tracking-wider text-primary">
              <ShieldCheck className="size-3.5" />
              CEO Only · Posts to Books
            </p>
            <h2 className="mt-0.5 text-lg font-semibold text-foreground">
              Record GRA PAYE Payment
            </h2>
            <p className="text-xs text-muted-foreground">
              Automatically logs a PAYE remittance expense, deducts from the selected account, and
              posts a double-entry journal voucher.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="rounded-md p-1 text-muted-foreground hover:bg-muted cursor-pointer"
          >
            <X className="size-4" />
          </button>
        </div>

        {errorMsg && (
          <div className="rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs text-destructive">
            {errorMsg}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-3.5 text-xs">
          {runs.length > 0 && (
            <div>
              <label className="mb-1 block font-medium text-foreground">
                Link to Payroll Run (optional)
              </label>
              <select
                value={payrollRunId}
                onChange={(e) => handleSelectRun(e.target.value)}
                className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm"
              >
                <option value="">— Standalone / custom period —</option>
                {runs.map((r) => {
                  const paid = Number(r.payePaidAmount || 0);
                  const rem = Math.max(0, Number(r.totalPaye || 0) - paid);
                  return (
                    <option key={r.id} value={r.id}>
                      {r.monthLabel} · PAYE {formatMoney(r.totalPaye, currency)}
                      {paid > 0
                        ? rem <= 0.01
                          ? ' (Paid)'
                          : ` (${formatMoney(rem, currency)} remaining)`
                        : ' (Unpaid)'}
                    </option>
                  );
                })}
              </select>
            </div>
          )}

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block font-medium text-foreground">
                Tax Period / Month <span className="text-destructive">*</span>
              </label>
              <input
                type="text"
                required
                value={periodLabel}
                onChange={(e) => setPeriodLabel(e.target.value)}
                placeholder="e.g. December 2026"
                className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm"
              />
            </div>
            <div>
              <label className="mb-1 block font-medium text-foreground">
                Amount Paid ({currency}) <span className="text-destructive">*</span>
              </label>
              <input
                type="number"
                required
                step="0.01"
                min="0.01"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                placeholder="0.00"
                className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm tabular-nums"
              />
            </div>
            <div>
              <label className="mb-1 block font-medium text-foreground">
                Payment Date <span className="text-destructive">*</span>
              </label>
              <input
                type="date"
                required
                value={paymentDate}
                onChange={(e) => setPaymentDate(e.target.value)}
                className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm"
              />
            </div>
            <div>
              <label className="mb-1 block font-medium text-foreground">Payment Method</label>
              <select
                value={paymentMethod}
                onChange={(e) =>
                  setPaymentMethod(
                    e.target.value as 'bank_transfer' | 'momo' | 'cash' | 'cheque'
                  )
                }
                className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm"
              >
                <option value="bank_transfer">Bank transfer (GRA)</option>
                <option value="momo">Mobile Money (Ghana.gov / MoMo)</option>
                <option value="cheque">Cheque</option>
                <option value="cash">Cash at bank / GRA office</option>
              </select>
            </div>
          </div>

          {moneyAccounts.length > 0 && (
            <div>
              <label className="mb-1 block font-medium text-foreground">
                Paid From Account (balance will be updated)
              </label>
              <select
                value={moneyAccountId}
                onChange={(e) => setMoneyAccountId(e.target.value)}
                className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm"
              >
                {moneyAccounts.map((acc) => (
                  <option key={acc.id} value={acc.id}>
                    {acc.name} ({acc.kind.toUpperCase()}) · Bal:{' '}
                    {formatMoney(acc.balance, currency)}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div>
            <label className="mb-1 block font-medium text-foreground">
              GRA Receipt / Payment Reference <span className="text-destructive">*</span>
            </label>
            <input
              type="text"
              required
              value={reference}
              onChange={(e) => setReference(e.target.value)}
              placeholder="e.g. GRA-RCP-2026-00412 or Ghana.gov slip no."
              className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm font-mono"
            />
          </div>

          <div>
            <label className="mb-1 block font-medium text-foreground">Notes (optional)</label>
            <textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="e.g. Paid via Ghana.gov GRA Taxpayers Portal"
              className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
            />
          </div>

          <div className="rounded-md border border-border bg-muted/40 p-3 text-[11px] text-muted-foreground space-y-0.5">
            <p className="font-semibold text-foreground">Accounting entry preview:</p>
            <p>
              Dr <span className="font-mono">2110 PAYE tax payable (GRA)</span> —{' '}
              {formatMoney(Number(amount || 0), currency)}
            </p>
            <p>
              Cr{' '}
              <span className="font-mono">
                {paymentMethod === 'cash'
                  ? '1000 Cash on hand'
                  : paymentMethod === 'momo'
                    ? '1030 Mobile money wallets'
                    : '1020 Bank accounts'}
              </span>{' '}
              — {formatMoney(Number(amount || 0), currency)}
            </p>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-md border border-border px-3.5 py-2 text-xs font-medium hover:bg-muted cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-1.5 rounded-md bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground hover:opacity-90 disabled:opacity-60 cursor-pointer"
            >
              <CheckCircle2 className="size-3.5" />
              {saving ? 'Posting to books...' : 'Record PAYE Paid'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
