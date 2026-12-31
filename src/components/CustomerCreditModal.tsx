import React, { useEffect, useMemo, useState } from 'react';
import { RotateCcw, Wallet, X } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { api } from '../lib/api';
import { formatMoney } from '../lib/format';
import type { Customer, CustomerCreditEntry, MoneyAccount } from '../types/ggap';

interface CustomerCreditModalProps {
  open: boolean;
  businessId: string;
  currency: string;
  /** Pre-selected customer, or null/undefined to show a customer picker */
  customer?: Customer | null;
  onClose: () => void;
}

type PayMethod = 'mobile_money' | 'cash' | 'bank_transfer' | 'card';

function pickAccountForMethod(accounts: MoneyAccount[], method: PayMethod): string {
  const kind = method === 'cash' ? 'cash' : method === 'mobile_money' ? 'momo' : 'bank';
  return accounts.find((a) => a.kind === kind)?.id || accounts[0]?.id || '';
}

function entryTypeLabel(entry: CustomerCreditEntry): string {
  switch (entry.type) {
    case 'upfront_deposit':
      return entry.reversed ? 'Upfront Deposit (Reversed)' : 'Upfront Deposit';
    case 'overpayment':
      return 'Change Left as Credit';
    case 'applied_to_invoice':
      return 'Deducted on Invoice';
    case 'reversal':
      return 'Reversal';
    case 'adjustment':
      return 'Adjustment';
    default:
      return 'Credit Entry';
  }
}

export function CustomerCreditModal({
  open,
  businessId,
  currency,
  customer,
  onClose,
}: CustomerCreditModalProps) {
  const { workspace, isAdmin, refreshWorkspace, toast } = useApp();
  const bizCustomers = useMemo(
    () =>
      (workspace?.customers || [])
        .filter((c) => c.businessId === businessId)
        .sort((a, b) => a.name.localeCompare(b.name)),
    [workspace?.customers, businessId]
  );
  const moneyAccounts = useMemo(
    () => (workspace?.moneyAccounts || []).filter((m) => m.businessId === businessId),
    [workspace?.moneyAccounts, businessId]
  );

  const [selectedCustomerId, setSelectedCustomerId] = useState(
    customer?.id || bizCustomers[0]?.id || ''
  );
  const [amount, setAmount] = useState('');
  const [method, setMethod] = useState<PayMethod>('mobile_money');
  const [accountId, setAccountId] = useState(() =>
    pickAccountForMethod(moneyAccounts, 'mobile_money')
  );
  const [entryDate, setEntryDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [reference, setReference] = useState('');
  const [notes, setNotes] = useState('');
  const [sendSms, setSendSms] = useState(true);
  const [saving, setSaving] = useState(false);
  const [reversingId, setReversingId] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setSelectedCustomerId(customer?.id || bizCustomers[0]?.id || '');
    setAmount('');
    setReference('');
    setNotes('');
    setEntryDate(new Date().toISOString().slice(0, 10));
    setMethod('mobile_money');
    setAccountId(pickAccountForMethod(moneyAccounts, 'mobile_money'));
    setSendSms(true);
  }, [open, customer?.id]);

  if (!open) return null;

  const activeCust =
    bizCustomers.find((c) => c.id === selectedCustomerId) || customer || undefined;
  const currentCredit = Math.max(0, Math.round(Number(activeCust?.creditBalance || 0) * 100) / 100);
  const parsedAmount = Math.max(0, Math.round(Number(amount || 0) * 100) / 100);
  const projectedCredit = Math.round((currentCredit + parsedAmount) * 100) / 100;

  const history = (workspace?.customerCreditEntries || [])
    .filter((e) => e.businessId === businessId && activeCust && e.customerId === activeCust.id)
    .slice(0, 12);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!activeCust) {
      toast('Please select a customer.', 'error');
      return;
    }
    if (!Number.isFinite(parsedAmount) || parsedAmount <= 0) {
      toast('Enter an amount greater than zero.', 'error');
      return;
    }
    setSaving(true);
    try {
      const res = await api.addCustomerCredit(activeCust.id, {
        amount: parsedAmount,
        method,
        moneyAccountId: accountId || pickAccountForMethod(moneyAccounts, method),
        reference: reference.trim(),
        entryDate,
        notes: notes.trim(),
        sendSms,
      });
      await refreshWorkspace();
      toast(
        `Added ${formatMoney(parsedAmount, currency)} credit to ${activeCust.name}'s account. Available credit: ${formatMoney(res.creditBalance, currency)}.${res.smsSent ? ' SMS sent.' : ''}`
      );
      setAmount('');
      setReference('');
      setNotes('');
      onClose();
    } catch (err) {
      toast((err as Error).message, 'error');
    } finally {
      setSaving(false);
    }
  }

  async function handleReverse(entry: CustomerCreditEntry) {
    if (!activeCust || !isAdmin) return;
    setReversingId(entry.id);
    try {
      await api.reverseCustomerCredit(activeCust.id, entry.id);
      await refreshWorkspace();
      toast(`Reversed credit deposit ${entry.receiptNumber || ''}.`);
    } catch (err) {
      toast((err as Error).message, 'error');
    } finally {
      setReversingId(null);
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Credit customer account"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4"
      onClick={() => !saving && onClose()}
    >
      <div
        className="w-full max-w-xl max-h-[90vh] overflow-y-auto rounded-lg border border-border bg-card shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3 border-b border-border px-5 py-4">
          <div>
            <h2 className="text-base font-semibold text-foreground flex items-center gap-2">
              <Wallet className="size-4 text-primary" />
              Credit Customer Account (Upfront Payment)
            </h2>
            <p className="mt-0.5 text-xs text-muted-foreground">
              Save money paid ahead of time. It will be deducted automatically from the
              customer&apos;s next invoice.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="rounded-md p-1.5 text-muted-foreground hover:bg-muted cursor-pointer"
          >
            <X className="size-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          {!customer && (
            <label className="block space-y-1 text-xs font-medium text-foreground">
              <span>Customer *</span>
              <select
                required
                value={selectedCustomerId}
                onChange={(e) => setSelectedCustomerId(e.target.value)}
                className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
              >
                {bizCustomers.length === 0 ? (
                  <option value="">No customers yet</option>
                ) : (
                  bizCustomers.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                      {c.phone ? ` · ${c.phone}` : ''}
                    </option>
                  ))
                )}
              </select>
            </label>
          )}

          {activeCust && (
            <div className="grid grid-cols-2 divide-x divide-border rounded-lg border border-border bg-muted/20">
              <div className="px-4 py-3">
                <div className="text-[11px] text-muted-foreground">Customer</div>
                <div className="text-sm font-semibold text-foreground truncate">
                  {activeCust.name}
                </div>
                {activeCust.phone && (
                  <div className="text-[11px] text-muted-foreground">{activeCust.phone}</div>
                )}
              </div>
              <div className="px-4 py-3">
                <div className="text-[11px] text-muted-foreground">Current Credit Available</div>
                <div className="text-lg font-semibold tabular-nums text-emerald-700 dark:text-emerald-400">
                  {formatMoney(currentCredit, currency)}
                </div>
                {Number(activeCust.balance || 0) > 0.01 && (
                  <div className="text-[11px] text-destructive tabular-nums">
                    Owes {formatMoney(activeCust.balance, currency)} on old invoices
                  </div>
                )}
              </div>
            </div>
          )}

          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block space-y-1 text-xs font-medium text-foreground">
              <span>Amount Paid Upfront ({currency}) *</span>
              <input
                type="number"
                step="0.01"
                min="0.01"
                required
                placeholder="e.g. 200.00"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm tabular-nums"
              />
            </label>
            <label className="block space-y-1 text-xs font-medium text-foreground">
              <span>Payment Date</span>
              <input
                type="date"
                value={entryDate}
                onChange={(e) => setEntryDate(e.target.value)}
                className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm tabular-nums"
              />
            </label>
            <label className="block space-y-1 text-xs font-medium text-foreground">
              <span>Payment Method</span>
              <select
                value={method}
                onChange={(e) => {
                  const next = e.target.value as PayMethod;
                  setMethod(next);
                  setAccountId(pickAccountForMethod(moneyAccounts, next));
                }}
                className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
              >
                <option value="mobile_money">Mobile Money (MoMo)</option>
                <option value="cash">Cash</option>
                <option value="bank_transfer">Bank Transfer</option>
                <option value="card">Card</option>
              </select>
            </label>
            <label className="block space-y-1 text-xs font-medium text-foreground">
              <span>Paid Into Account</span>
              <select
                value={accountId || pickAccountForMethod(moneyAccounts, method)}
                onChange={(e) => setAccountId(e.target.value)}
                className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
              >
                {moneyAccounts.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="block space-y-1 text-xs font-medium text-foreground">
              <span>MoMo / Bank Ref (Optional)</span>
              <input
                placeholder="e.g. TXN123456"
                value={reference}
                onChange={(e) => setReference(e.target.value)}
                className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm font-mono"
              />
            </label>
            <label className="block space-y-1 text-xs font-medium text-foreground">
              <span>Note (Optional)</span>
              <input
                placeholder="e.g. Advance for next print job"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
              />
            </label>
          </div>

          {activeCust?.phone && (
            <label className="flex items-center gap-2 text-xs text-foreground cursor-pointer select-none">
              <input
                type="checkbox"
                checked={sendSms}
                onChange={(e) => setSendSms(e.target.checked)}
                className="size-4 accent-primary"
              />
              Send confirmation SMS to {activeCust.phone} with their new credit balance
            </label>
          )}

          {parsedAmount > 0 && activeCust && (
            <div className="rounded-md border border-emerald-500/40 bg-emerald-500/10 px-3.5 py-2.5 text-xs text-emerald-900 dark:text-emerald-200 tabular-nums">
              After saving, <strong>{activeCust.name}</strong> will have{' '}
              <strong>{formatMoney(projectedCredit, currency)}</strong> credit available. It will
              automatically come off their next invoice before you send the bill.
            </div>
          )}

          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              disabled={saving}
              className="h-9 rounded-md border border-border bg-background px-4 text-xs font-medium hover:bg-muted cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving || !activeCust || parsedAmount <= 0}
              className="h-9 rounded-md bg-emerald-700 px-4 text-xs font-semibold text-white hover:bg-emerald-800 disabled:opacity-50 cursor-pointer"
            >
              {saving ? 'Saving...' : 'Credit Customer Account'}
            </button>
          </div>
        </form>

        {history.length > 0 && (
          <div className="border-t border-border">
            <div className="px-5 py-3 text-xs font-semibold text-foreground bg-muted/20">
              Recent Credit Activity ({activeCust?.name})
            </div>
            <div className="divide-y divide-border max-h-56 overflow-y-auto">
              {history.map((h) => {
                const isAddition = h.type === 'upfront_deposit' || h.type === 'overpayment';
                const canReverse =
                  isAdmin &&
                  h.type === 'upfront_deposit' &&
                  !h.reversed &&
                  currentCredit >= h.amount - 0.01;
                return (
                  <div
                    key={h.id}
                    className="flex items-center justify-between gap-3 px-5 py-2.5 text-xs"
                  >
                    <div className="min-w-0">
                      <div className="font-medium text-foreground">
                        {entryTypeLabel(h)}
                        {h.receiptNumber ? (
                          <span className="ml-1.5 font-mono text-[11px] text-muted-foreground">
                            {h.receiptNumber}
                          </span>
                        ) : null}
                      </div>
                      <div className="text-[11px] text-muted-foreground truncate">
                        {h.entryDate} · {h.notes}
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <span
                        className={`font-semibold tabular-nums ${
                          h.reversed
                            ? 'line-through text-muted-foreground'
                            : isAddition
                              ? 'text-emerald-700 dark:text-emerald-400'
                              : 'text-foreground'
                        }`}
                      >
                        {isAddition ? '+' : '-'}
                        {formatMoney(h.amount, currency)}
                      </span>
                      {canReverse && (
                        <button
                          type="button"
                          disabled={reversingId === h.id}
                          onClick={() => void handleReverse(h)}
                          title="Reverse this upfront credit deposit"
                          className="inline-flex items-center gap-1 rounded border border-border px-1.5 py-0.5 text-[11px] text-muted-foreground hover:text-destructive hover:border-destructive/40 cursor-pointer"
                        >
                          <RotateCcw className="size-3" />
                          Reverse
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
