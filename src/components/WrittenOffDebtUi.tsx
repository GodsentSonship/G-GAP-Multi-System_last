import React, { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, CheckCircle2, FileWarning, X } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { api } from '../lib/api';
import { formatDate, formatMoney } from '../lib/format';
import {
  getInvoiceCollectibleBalance,
  type WrittenOffDebtMatchSummary,
} from '../lib/writtenOffDebt';
import type { Invoice } from '../types/ggap';

export function WrittenOffDebtInlineWarning({
  summary,
  currency,
  acknowledged,
  onToggleAcknowledge,
  onOpenInvoice,
  compact = false,
}: {
  summary: WrittenOffDebtMatchSummary | null;
  currency?: string;
  acknowledged?: boolean;
  onToggleAcknowledge?: (next: boolean) => void;
  onOpenInvoice?: (invoiceId: string) => void;
  compact?: boolean;
}) {
  if (!summary || summary.matches.length === 0) return null;

  const hasCustomerMatch = summary.matches.some((m) => m.matchedBy.includes('customer'));
  const hasPhoneMatch = summary.matches.some((m) => m.matchedBy.includes('phone'));
  const matchReasonText =
    hasCustomerMatch && hasPhoneMatch
      ? 'Matched by selected customer profile & telephone number'
      : hasPhoneMatch
      ? `Matched by telephone number (${summary.matchedPhones.join(', ') || 'same phone'})`
      : 'Matched by selected customer profile';

  return (
    <div
      role="alert"
      className="rounded-lg border border-amber-500/50 bg-amber-500/10 p-3.5 text-xs space-y-2.5"
    >
      <div className="flex items-start gap-2.5">
        <AlertTriangle className="size-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
        <div className="min-w-0 flex-1 space-y-1">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-semibold text-amber-900 dark:text-amber-200 text-sm">
              Old Written-Off Debt Reminder ({summary.matches.length} invoice
              {summary.matches.length === 1 ? '' : 's'})
            </span>
            <span className="font-bold tabular-nums text-destructive text-xs">
              Written off: {formatMoney(summary.totalWrittenOff, currency)}
            </span>
          </div>
          <p className="text-amber-900/90 dark:text-amber-200/90">
            {matchReasonText}. This customer previously had an unpaid debt that was formally written off.
          </p>

          {!compact && (
            <div className="mt-2 divide-y divide-amber-500/20 rounded-md border border-amber-500/30 bg-card/80">
              {summary.matches.map((m) => (
                <div
                  key={m.invoice.id}
                  className="flex flex-wrap items-center justify-between gap-2 px-3 py-2"
                >
                  <div className="min-w-0 space-y-0.5">
                    <div className="flex flex-wrap items-center gap-1.5">
                      {onOpenInvoice ? (
                        <button
                          type="button"
                          onClick={() => onOpenInvoice(m.invoice.id)}
                          className="font-mono font-semibold text-primary hover:underline cursor-pointer"
                        >
                          {m.invoice.invoiceNumber}
                        </button>
                      ) : (
                        <span className="font-mono font-semibold text-foreground">
                          {m.invoice.invoiceNumber}
                        </span>
                      )}
                      <span className="font-medium text-foreground">{m.invoice.customerName}</span>
                      {m.customerPhone && (
                        <span className="font-mono text-[11px] text-muted-foreground">
                          · {m.customerPhone}
                        </span>
                      )}
                    </div>
                    <div className="text-[11px] text-muted-foreground">
                      Written off {m.invoice.writtenOffAt ? formatDate(m.invoice.writtenOffAt) : formatDate(m.invoice.dueDate)}
                      {m.invoice.writeOffReason ? ` · Reason: ${m.invoice.writeOffReason}` : ''}
                    </div>
                  </div>
                  <span className="font-semibold tabular-nums text-destructive shrink-0">
                    {formatMoney(m.writtenOffAmount, currency)}
                  </span>
                </div>
              ))}
            </div>
          )}

          {onToggleAcknowledge && (
            <label className="mt-2 flex items-center gap-2 pt-1 font-medium text-foreground cursor-pointer">
              <input
                type="checkbox"
                checked={Boolean(acknowledged)}
                onChange={(e) => onToggleAcknowledge(e.target.checked)}
                className="size-4 accent-primary"
              />
              <span>
                I understand this customer/phone has a written-off old debt and still want to proceed
              </span>
            </label>
          )}
        </div>
      </div>
    </div>
  );
}

export function WrittenOffDebtProceedModal({
  open,
  summary,
  currency,
  busy,
  onConfirm,
  onCancel,
}: {
  open: boolean;
  summary: WrittenOffDebtMatchSummary | null;
  currency?: string;
  busy?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  if (!open || !summary) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
      onClick={() => !busy && onCancel()}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-lg rounded-xl border border-border bg-card p-6 shadow-xl space-y-4"
      >
        <div className="flex items-start gap-3">
          <div className="flex size-10 shrink-0 items-center justify-center rounded-full bg-amber-500/15 text-amber-600 dark:text-amber-400">
            <AlertTriangle className="size-5" />
          </div>
          <div className="min-w-0 flex-1">
            <h2 className="text-base font-semibold text-foreground">
              Reminder: Customer Has Old Written-Off Debt
            </h2>
            <p className="mt-1 text-xs text-muted-foreground">
              Before issuing this invoice, note that{' '}
              <strong className="text-foreground">
                {formatMoney(summary.totalWrittenOff, currency)}
              </strong>{' '}
              across {summary.matches.length} old invoice
              {summary.matches.length === 1 ? '' : 's'} matching this customer or telephone number was previously written off. Consider requesting full upfront payment.
            </p>
          </div>
        </div>

        <div className="max-h-52 overflow-y-auto divide-y divide-border rounded-lg border border-border bg-muted/20 text-xs">
          {summary.matches.map((m) => (
            <div key={m.invoice.id} className="flex items-center justify-between gap-2 px-3 py-2">
              <div className="min-w-0">
                <div className="font-mono font-semibold text-foreground">
                  {m.invoice.invoiceNumber} · {m.invoice.customerName}
                </div>
                <div className="text-[11px] text-muted-foreground truncate">
                  {m.customerPhone ? `${m.customerPhone} · ` : ''}
                  {m.invoice.writeOffReason || 'Written off'}
                </div>
              </div>
              <span className="font-semibold tabular-nums text-destructive shrink-0">
                {formatMoney(m.writtenOffAmount, currency)}
              </span>
            </div>
          ))}
        </div>

        <div className="flex flex-wrap justify-end gap-2 pt-2">
          <button
            type="button"
            disabled={busy}
            onClick={onCancel}
            className="min-h-[38px] rounded-md border border-border px-4 text-xs font-medium hover:bg-secondary cursor-pointer"
          >
            Go Back &amp; Review
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={onConfirm}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-md bg-primary px-4 text-xs font-semibold text-primary-foreground hover:bg-primary/90 cursor-pointer"
          >
            <CheckCircle2 className="size-3.5" />
            Acknowledge &amp; Create Invoice
          </button>
        </div>
      </div>
    </div>
  );
}

const WRITE_OFF_PRESETS = [
  'Uncollectible — customer unreachable / phone switched off',
  'Customer refused to pay / disputed balance closed',
  'Customer business closed or relocated',
  'Management approved bad debt write-off',
];

export function WriteOffDebtModal({
  open,
  invoices,
  customerName,
  currency,
  onClose,
  onSuccess,
}: {
  open: boolean;
  invoices: Invoice[];
  customerName: string;
  currency?: string;
  onClose: () => void;
  onSuccess?: (result: { count: number; totalAmount: number }) => void;
}) {
  const { refreshWorkspace, toast } = useApp();
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);

  const eligibleInvoices = useMemo(
    () => invoices.filter((inv) => getInvoiceCollectibleBalance(inv) > 0.01),
    [invoices]
  );

  useEffect(() => {
    if (open) {
      setSelectedIds(eligibleInvoices.map((i) => i.id));
      setReason('');
    }
  }, [open, eligibleInvoices]);

  const totalSelected = useMemo(
    () =>
      Math.round(
        eligibleInvoices
          .filter((inv) => selectedIds.includes(inv.id))
          .reduce((s, inv) => s + getInvoiceCollectibleBalance(inv), 0) * 100
      ) / 100,
    [eligibleInvoices, selectedIds]
  );

  if (!open) return null;

  function toggleId(id: string) {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  }

  async function handleConfirm(e: React.FormEvent) {
    e.preventDefault();
    const targets = eligibleInvoices.filter((inv) => selectedIds.includes(inv.id));
    if (targets.length === 0) {
      toast('Select at least one unpaid invoice to write off.', 'error');
      return;
    }
    const cleanReason = reason.trim() || 'Uncollectible debt written off';
    setBusy(true);
    try {
      let writtenTotal = 0;
      for (const inv of targets) {
        const res = await api.writeOffInvoice(inv.id, { reason: cleanReason });
        writtenTotal = Math.round((writtenTotal + Number(res.writtenOffAmount || 0)) * 100) / 100;
      }
      await refreshWorkspace();
      toast(
        targets.length === 1
          ? `Wrote off ${formatMoney(writtenTotal, currency)} on ${targets[0].invoiceNumber}.`
          : `Wrote off ${formatMoney(writtenTotal, currency)} across ${targets.length} invoices for ${customerName}.`
      );
      onSuccess?.({ count: targets.length, totalAmount: writtenTotal });
      onClose();
    } catch (err) {
      toast((err as Error).message, 'error');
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
      <form
        onSubmit={(e) => void handleConfirm(e)}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-lg max-h-[90vh] overflow-y-auto rounded-xl border border-border bg-card p-6 shadow-xl space-y-4"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <div className="flex size-9 shrink-0 items-center justify-center rounded-full bg-destructive/10 text-destructive">
              <FileWarning className="size-4" />
            </div>
            <div>
              <h2 className="text-lg font-semibold">Write Off Customer Debt</h2>
              <p className="text-xs text-muted-foreground mt-0.5">
                {customerName} · Moves unpaid receivable balance to Bad Debt Expense and keeps a permanent phone &amp; customer alert for future invoices.
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={onClose}
            aria-label="Close write-off modal"
            className="rounded p-1 text-muted-foreground hover:bg-secondary cursor-pointer"
          >
            <X className="size-4" />
          </button>
        </div>

        <div className="space-y-2">
          <div className="flex items-center justify-between text-xs font-medium">
            <span>Invoice(s) to write off ({selectedIds.length}/{eligibleInvoices.length})</span>
            <span className="font-bold text-destructive tabular-nums">
              Total: {formatMoney(totalSelected, currency)}
            </span>
          </div>
          <div className="max-h-48 overflow-y-auto divide-y divide-border rounded-lg border border-border bg-muted/20 text-xs">
            {eligibleInvoices.map((inv) => {
              const bal = getInvoiceCollectibleBalance(inv);
              const checked = selectedIds.includes(inv.id);
              return (
                <label
                  key={inv.id}
                  className="flex items-center justify-between gap-3 px-3 py-2.5 cursor-pointer hover:bg-muted/40"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleId(inv.id)}
                      className="size-4 accent-destructive shrink-0"
                    />
                    <div className="min-w-0">
                      <div className="font-mono font-semibold text-foreground">
                        {inv.invoiceNumber}
                      </div>
                      <div className="text-[11px] text-muted-foreground truncate">
                        Issued {formatDate(inv.issueDate)} · Due {formatDate(inv.dueDate)}
                      </div>
                    </div>
                  </div>
                  <span className="font-semibold tabular-nums text-destructive shrink-0">
                    {formatMoney(bal, currency)}
                  </span>
                </label>
              );
            })}
          </div>
        </div>

        <div className="space-y-2">
          <label className="block space-y-1 text-xs">
            <span className="font-medium text-foreground">Reason for Write-Off</span>
            <textarea
              rows={2}
              placeholder="e.g. Customer unreachable after repeated calls..."
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              className="w-full rounded-md border border-input bg-background px-3 py-2 text-xs"
            />
          </label>
          <div className="flex flex-wrap gap-1.5">
            {WRITE_OFF_PRESETS.map((preset) => (
              <button
                key={preset}
                type="button"
                onClick={() => setReason(preset)}
                className="rounded-md border border-border bg-muted/40 px-2 py-1 text-[11px] text-muted-foreground hover:bg-secondary hover:text-foreground cursor-pointer"
              >
                {preset}
              </button>
            ))}
          </div>
        </div>

        <div className="flex justify-end gap-2 border-t border-border pt-3">
          <button
            type="button"
            disabled={busy}
            onClick={onClose}
            className="min-h-[38px] rounded-md border border-border px-4 text-xs font-medium hover:bg-secondary cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={busy || selectedIds.length === 0}
            className="min-h-[38px] rounded-md bg-destructive px-4 text-xs font-semibold text-destructive-foreground hover:bg-destructive/90 disabled:opacity-50 cursor-pointer"
          >
            {busy
              ? 'Writing off...'
              : `Write Off ${formatMoney(totalSelected, currency)}`}
          </button>
        </div>
      </form>
    </div>
  );
}
