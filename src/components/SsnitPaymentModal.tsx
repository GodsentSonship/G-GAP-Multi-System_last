import React, { useMemo, useState } from 'react';
import { CheckCircle2, Lock, ShieldCheck, X } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { api } from '../lib/api';
import { formatMoney } from '../lib/format';
import type { PayrollRun } from '../types/ggap';

interface SsnitPaymentModalProps {
  open: boolean;
  businessId: string;
  currency?: string;
  run: PayrollRun | null;
  onClose: () => void;
}

export function SsnitPaymentModal({
  open,
  businessId,
  currency = 'GHS',
  run,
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

  const summary = useMemo(() => {
    if (!run) {
      return { empSsnit: 0, erSsnit: 0, total: 0, eligibleCount: 0, probationCount: 0 };
    }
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
    return {
      empSsnit,
      erSsnit,
      total: Math.round((empSsnit + erSsnit) * 100) / 100,
      eligibleCount,
      probationCount,
    };
  }, [run, employees]);

  const today = new Date().toISOString().slice(0, 10);
  const [paymentDate, setPaymentDate] = useState(today);
  const [paymentMethod, setPaymentMethod] = useState<'bank_transfer' | 'momo' | 'cash' | 'cheque'>(
    'bank_transfer'
  );
  const [moneyAccountId, setMoneyAccountId] = useState(
    moneyAccounts.find((m) => m.kind === 'bank')?.id || moneyAccounts[0]?.id || ''
  );
  const [reference, setReference] = useState(
    `SSNIT-${today.replace(/-/g, '')}-${(run?.monthLabel || '').slice(0, 3).toUpperCase() || 'PAY'}`
  );
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  if (!open || !run) return null;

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
            Only the CEO can approve and record SSNIT remittances into the company books.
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
    if (!run) return;
    setErrorMsg('');
    setSaving(true);
    try {
      const res = await api.recordSsnitPayment({
        businessId,
        payrollRunId: run.id,
        periodLabel: run.monthLabel,
        paymentDate,
        paymentMethod,
        moneyAccountId: moneyAccountId || undefined,
        reference: reference.trim() || undefined,
        notes: notes.trim() || undefined,
      });
      await refreshWorkspace();
      toast(
        `SSNIT paid (${formatMoney(res.payment.totalAmount, currency)} — includes 13% employer share) and posted to books (${res.journalEntry.entryNo}).`,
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
              CEO Only · Auto-Adds 13% Employer SSNIT
            </p>
            <h2 className="mt-0.5 text-lg font-semibold text-foreground">
              Confirm &amp; Pay SSNIT — {run.monthLabel}
            </h2>
            <p className="text-xs text-muted-foreground">
              Combines deducted employee SSNIT (5.5%) with employer SSNIT (13.0%) = 18.5% and posts
              directly to Expenses, Account Balance, and General Ledger.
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

        {/* Auto-computed Breakdown */}
        <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/5 p-3.5 text-xs space-y-1.5">
          <div className="flex justify-between">
            <span className="text-muted-foreground">
              Employee SSNIT Deducted (5.5% · {summary.eligibleCount} eligible staff)
            </span>
            <span className="font-mono font-semibold tabular-nums">
              {formatMoney(summary.empSsnit, currency)}
            </span>
          </div>
          <div className="flex justify-between">
            <span className="text-muted-foreground">
              + Employer SSNIT Added Automatically (13.0%)
            </span>
            <span className="font-mono font-semibold tabular-nums">
              {formatMoney(summary.erSsnit, currency)}
            </span>
          </div>
          <div className="flex justify-between border-t border-emerald-500/30 pt-1.5 text-sm font-bold text-emerald-800 dark:text-emerald-300">
            <span>Total Paid to SSNIT (18.5%)</span>
            <span className="font-mono tabular-nums">{formatMoney(summary.total, currency)}</span>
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
                onChange={(e) =>
                  setPaymentMethod(
                    e.target.value as 'bank_transfer' | 'momo' | 'cash' | 'cheque'
                  )
                }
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
              <label className="mb-1 block font-medium text-foreground">Paid From Account</label>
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
              disabled={saving || summary.total <= 0}
              className="inline-flex items-center gap-1.5 rounded-md bg-emerald-700 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-800 disabled:opacity-60 cursor-pointer"
            >
              <CheckCircle2 className="size-3.5" />
              {saving ? 'Recording SSNIT...' : `Mark Paid to SSNIT (${formatMoney(summary.total, currency)})`}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
