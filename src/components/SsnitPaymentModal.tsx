import React, { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, CheckCircle2, Lock, ShieldCheck, Wallet, X } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { api } from '../lib/api';
import { formatMoney } from '../lib/format';
import type { PayrollRun } from '../types/ggap';

interface SsnitPaymentModalProps {
  open: boolean;
  businessId: string;
  currency?: string;
  run: PayrollRun | null;
  allowMonthSelect?: boolean;
  onClose: () => void;
}

function computeRunSsnit(
  run: PayrollRun,
  employees: Array<{ id: string; onProbation?: boolean }>
) {
  let empSsnit = 0;
  let erSsnit = 0;
  let eligibleCount = 0;
  let probationCount = 0;
  for (const item of run.items) {
    const emp = employees.find((e) => e.id === item.employeeId);
    const isProbation = Boolean(item.onProbation ?? emp?.onProbation);
    if (isProbation) {
      probationCount += 1;
      continue;
    }
    const empShare = Math.max(0, Number(item.ssnitEmployee || 0));
    const erShare =
      empShare > 0
        ? Number(item.ssnitEmployer || 0) > 0
          ? Number(item.ssnitEmployer || 0)
          : Math.round((empShare / 0.055) * 0.13 * 100) / 100
        : 0;
    if (empShare > 0 || erShare > 0) {
      eligibleCount += 1;
      empSsnit += empShare;
      erSsnit += erShare;
    }
  }
  empSsnit = Math.round(empSsnit * 100) / 100;
  erSsnit = Math.round(erSsnit * 100) / 100;
  const fullTotal = Math.round((empSsnit + erSsnit) * 100) / 100;
  const paidSoFar = Math.max(0, Math.round(Number(run.ssnitPaidAmount || 0) * 100) / 100);
  const remaining = Math.max(0, Math.round((fullTotal - paidSoFar) * 100) / 100);
  return { empSsnit, erSsnit, fullTotal, paidSoFar, remaining, eligibleCount, probationCount };
}

export function SsnitPaymentModal({
  open,
  businessId,
  currency = 'GHS',
  run,
  allowMonthSelect = false,
  onClose,
}: SsnitPaymentModalProps) {
  const { user, workspace, refreshWorkspace, toast } = useApp();

  const moneyAccounts = useMemo(
    () => (workspace?.moneyAccounts || []).filter((m) => m.businessId === businessId),
    [workspace?.moneyAccounts, businessId]
  );

  const employees = useMemo(
    () => (workspace?.employees || []).filter((e) => e.businessId === businessId),
    [workspace?.employees, businessId]
  );

  const unpaidRuns = useMemo(() => {
    return (workspace?.payrollRuns || [])
      .filter((r) => r.businessId === businessId && r.ssnitStatus !== 'paid')
      .map((r) => ({ run: r, info: computeRunSsnit(r, employees) }))
      .filter((entry) => entry.info.remaining > 0.01);
  }, [workspace?.payrollRuns, businessId, employees]);

  const [selectedRunId, setSelectedRunId] = useState(
    run?.id || unpaidRuns[0]?.run.id || ''
  );

  const activeRun = useMemo(() => {
    if (allowMonthSelect) {
      return (
        unpaidRuns.find((e) => e.run.id === selectedRunId)?.run ||
        (run && selectedRunId === run.id ? run : null) ||
        unpaidRuns[0]?.run ||
        run
      );
    }
    return run;
  }, [allowMonthSelect, selectedRunId, unpaidRuns, run]);

  const summary = useMemo(() => {
    if (!activeRun) {
      return {
        empSsnit: 0,
        erSsnit: 0,
        fullTotal: 0,
        paidSoFar: 0,
        remaining: 0,
        eligibleCount: 0,
        probationCount: 0,
      };
    }
    return computeRunSsnit(activeRun, employees);
  }, [activeRun, employees]);

  const today = new Date().toISOString().slice(0, 10);
  const [paymentDate, setPaymentDate] = useState(today);
  const [paymentMethod, setPaymentMethod] = useState<'bank_transfer' | 'momo' | 'cash' | 'cheque'>(
    'bank_transfer'
  );
  const [moneyAccountId, setMoneyAccountId] = useState(
    moneyAccounts.find((m) => m.kind === 'bank')?.id || moneyAccounts[0]?.id || ''
  );
  const [amountInput, setAmountInput] = useState(summary.remaining > 0 ? summary.remaining.toFixed(2) : '');
  const [reference, setReference] = useState(
    `SSNIT-${today.replace(/-/g, '')}-${(activeRun?.monthLabel || '').slice(0, 3).toUpperCase() || 'PAY'}`
  );
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    if (summary.remaining > 0) {
      setAmountInput(summary.remaining.toFixed(2));
    } else {
      setAmountInput('');
    }
    if (activeRun) {
      setReference(
        `SSNIT-${paymentDate.replace(/-/g, '')}-${(activeRun.monthLabel || '').slice(0, 3).toUpperCase() || 'PAY'}`
      );
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeRun?.id, summary.remaining]);

  const selectedAccount = moneyAccounts.find((m) => m.id === moneyAccountId) || null;
  const parsedAmount = Number(amountInput);
  const validAmount =
    Number.isFinite(parsedAmount) && parsedAmount > 0 && parsedAmount <= summary.remaining + 0.01;
  const clampedPayAmount = validAmount
    ? Math.round(Math.min(parsedAmount, summary.remaining) * 100) / 100
    : 0;
  const ratio = summary.fullTotal > 0 ? clampedPayAmount / summary.fullTotal : 0;
  const payEmpShare = Math.round(summary.empSsnit * ratio * 100) / 100;
  const payErShare = Math.round((clampedPayAmount - payEmpShare) * 100) / 100;
  const isPartial = validAmount && clampedPayAmount + 0.01 < summary.remaining;
  const insufficientFunds = Boolean(
    selectedAccount && validAmount && Number(selectedAccount.balance || 0) + 0.005 < clampedPayAmount
  );

  if (!open || (!activeRun && !allowMonthSelect)) return null;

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
            Only the CEO can choose the SSNIT month, select which account pays, and approve SSNIT remittances.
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

  async function handleConfirm(e: React.FormEvent) {
    e.preventDefault();
    if (!activeRun || !validAmount || insufficientFunds) return;
    setErrorMsg('');
    setSaving(true);
    try {
      const res = await api.recordSsnitPayment({
        businessId,
        payrollRunId: activeRun.id,
        periodLabel: activeRun.monthLabel,
        amount: clampedPayAmount,
        paymentDate,
        paymentMethod,
        moneyAccountId: moneyAccountId || undefined,
        reference: reference.trim() || undefined,
        notes: notes.trim() || undefined,
      });
      await refreshWorkspace();
      toast(
        `SSNIT ${isPartial ? 'partial ' : ''}payment recorded (${formatMoney(res.payment.totalAmount, currency)}) from ${res.payment.moneyAccountName || 'selected account'} · Voucher ${res.journalEntry.entryNo}.`,
        'success'
      );
      onClose();
    } catch (err) {
      const msg = (err as Error).message || 'Could not record SSNIT payment.';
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
              CEO Only · Choose Month, Amount &amp; Account
            </p>
            <h2 className="mt-0.5 text-lg font-semibold text-foreground">
              Pay SSNIT {activeRun ? `— ${activeRun.monthLabel}` : ''}
            </h2>
            <p className="text-xs text-muted-foreground">
              Pick which month to settle, how much you can pay now (full or partial), and which money account funds it.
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

        {/* Month Selector when opened without a locked run */}
        {allowMonthSelect && (
          <div className="space-y-1 text-xs">
            <label className="block font-semibold text-foreground">
              Select Payroll Month to Pay
            </label>
            {unpaidRuns.length === 0 ? (
              <div className="rounded-md border border-dashed border-border bg-muted/30 px-3 py-3 text-muted-foreground">
                No unpaid or partial SSNIT balances are waiting for payment.
              </div>
            ) : (
              <select
                value={activeRun?.id || ''}
                onChange={(e) => setSelectedRunId(e.target.value)}
                className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm"
              >
                {unpaidRuns.map((entry) => (
                  <option key={entry.run.id} value={entry.run.id}>
                    {entry.run.monthLabel} — Remaining: {formatMoney(entry.info.remaining, currency)}
                    {entry.info.paidSoFar > 0 ? ' (Partial)' : ''}
                  </option>
                ))}
              </select>
            )}
          </div>
        )}

        {activeRun && (
          <>
            {/* Auto-computed Breakdown */}
            <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/5 p-3.5 text-xs space-y-1.5">
              <div className="flex justify-between">
                <span className="text-muted-foreground">
                  Employee SSNIT (5.5% · {summary.eligibleCount} eligible staff)
                </span>
                <span className="font-mono font-semibold tabular-nums">
                  {formatMoney(summary.empSsnit, currency)}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">
                  + Employer SSNIT (13.0%)
                </span>
                <span className="font-mono font-semibold tabular-nums">
                  {formatMoney(summary.erSsnit, currency)}
                </span>
              </div>
              <div className="flex justify-between border-t border-emerald-500/20 pt-1.5 font-semibold text-foreground">
                <span>Month Total SSNIT (18.5%)</span>
                <span className="font-mono tabular-nums">{formatMoney(summary.fullTotal, currency)}</span>
              </div>
              {summary.paidSoFar > 0 && (
                <div className="flex justify-between text-emerald-700 dark:text-emerald-400">
                  <span>Already Paid for {activeRun.monthLabel}</span>
                  <span className="font-mono tabular-nums">−{formatMoney(summary.paidSoFar, currency)}</span>
                </div>
              )}
              <div className="flex justify-between border-t border-emerald-500/30 pt-1.5 text-sm font-bold text-emerald-800 dark:text-emerald-300">
                <span>Remaining Balance Due</span>
                <span className="font-mono tabular-nums">{formatMoney(summary.remaining, currency)}</span>
              </div>
              {summary.probationCount > 0 && (
                <p className="pt-1 text-[11px] font-medium text-amber-800 dark:text-amber-300">
                  Note: {summary.probationCount} employee{summary.probationCount === 1 ? '' : 's'} on
                  probation {summary.probationCount === 1 ? 'is' : 'are'} excluded (0.00 SSNIT).
                </p>
              )}
            </div>

            {errorMsg && (
              <div className="rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs text-destructive">
                {errorMsg}
              </div>
            )}

            <form onSubmit={handleConfirm} className="space-y-3 text-xs">
              {/* Amount to Pay (Supports Partial Payment) */}
              <div className="rounded-lg border border-border bg-muted/25 p-3 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <label className="font-semibold text-foreground flex items-center gap-1.5">
                    <Wallet className="size-3.5 text-primary" />
                    Amount to Pay Now ({currency})
                  </label>
                  <button
                    type="button"
                    onClick={() => setAmountInput(summary.remaining.toFixed(2))}
                    className="text-[11px] font-semibold text-primary hover:underline cursor-pointer"
                  >
                    Pay full remaining
                  </button>
                </div>
                <input
                  type="number"
                  step="0.01"
                  min="0.01"
                  max={summary.remaining}
                  required
                  value={amountInput}
                  onChange={(e) => setAmountInput(e.target.value)}
                  className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm font-mono font-semibold tabular-nums"
                />
                {validAmount && (
                  <p className="text-[11px] text-muted-foreground">
                    {isPartial ? 'Partial payment split: ' : 'Full payment split: '}
                    <strong>Emp 5.5%: {formatMoney(payEmpShare, currency)}</strong> +{' '}
                    <strong>Er 13%: {formatMoney(payErShare, currency)}</strong>
                    {isPartial
                      ? ` · Leaves ${formatMoney(summary.remaining - clampedPayAmount, currency)} balance.`
                      : ''}
                  </p>
                )}
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block font-medium text-foreground">Payment Date</label>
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
                    onChange={(e) => {
                      const next = e.target.value as 'bank_transfer' | 'momo' | 'cash' | 'cheque';
                      setPaymentMethod(next);
                      const matching = moneyAccounts.find((m) =>
                        next === 'cash' ? m.kind === 'cash' : next === 'momo' ? m.kind === 'momo' : m.kind === 'bank'
                      );
                      if (matching) setMoneyAccountId(matching.id);
                    }}
                    className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm"
                  >
                    <option value="bank_transfer">Bank transfer (SSNIT)</option>
                    <option value="momo">Mobile Money</option>
                    <option value="cheque">Cheque</option>
                    <option value="cash">Cash at bank / SSNIT office</option>
                  </select>
                </div>
              </div>

              {moneyAccounts.length > 0 && (
                <div>
                  <label className="mb-1 block font-medium text-foreground">
                    Which Money Account Should Pay This?
                  </label>
                  <select
                    value={moneyAccountId}
                    onChange={(e) => setMoneyAccountId(e.target.value)}
                    className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm"
                  >
                    {moneyAccounts.map((acc) => (
                      <option key={acc.id} value={acc.id}>
                        {acc.name} ({acc.kind.toUpperCase()}) · Available:{' '}
                        {formatMoney(acc.balance, currency)}
                      </option>
                    ))}
                  </select>
                  {insufficientFunds && selectedAccount && (
                    <p className="mt-1.5 flex items-start gap-1.5 rounded-md border border-destructive/40 bg-destructive/10 px-2.5 py-1.5 text-[11px] text-destructive">
                      <AlertTriangle className="size-3.5 shrink-0 mt-0.5" />
                      <span>
                        Insufficient funds in <strong>{selectedAccount.name}</strong> (Available:{' '}
                        {formatMoney(selectedAccount.balance, currency)}). Choose another account or enter a smaller partial amount.
                      </span>
                    </p>
                  )}
                </div>
              )}

              <div>
                <label className="mb-1 block font-medium text-foreground">
                  SSNIT Receipt / Reference Number
                </label>
                <input
                  type="text"
                  required
                  value={reference}
                  onChange={(e) => setReference(e.target.value)}
                  className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm font-mono"
                />
              </div>

              <div>
                <label className="mb-1 block font-medium text-foreground">Notes (optional)</label>
                <input
                  type="text"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="e.g. Paid via SSNIT Employer Portal"
                  className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm"
                />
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
                  disabled={saving || !validAmount || insufficientFunds}
                  className="inline-flex items-center gap-1.5 rounded-md bg-emerald-700 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-800 disabled:opacity-50 cursor-pointer"
                >
                  <CheckCircle2 className="size-3.5" />
                  {saving
                    ? 'Recording SSNIT...'
                    : `Pay ${formatMoney(clampedPayAmount, currency)} to SSNIT`}
                </button>
              </div>
            </form>
          </>
        )}
      </div>
    </div>
  );
}
