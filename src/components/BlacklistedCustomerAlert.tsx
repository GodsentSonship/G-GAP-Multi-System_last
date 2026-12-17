import React, { useEffect, useMemo, useState } from 'react';
import {
  Ban,
  CheckCircle2,
  Copy,
  CreditCard,
  ExternalLink,
  ShieldAlert,
  ShieldCheck,
  X,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { api } from '../lib/api';
import {
  BLACKLIST_REASON_LABELS,
  findBlacklistedCustomerMatch,
  type BlacklistMatch,
} from '../lib/blacklist';
import { formatMoney, whatsappUrl } from '../lib/format';

export function BlacklistInlineWarning({
  match,
  currency,
  onReview,
}: {
  match: BlacklistMatch | null;
  currency?: string;
  onReview: () => void;
}) {
  if (!match) return null;

  return (
    <div
      role="alert"
      className="rounded-lg border border-destructive/40 bg-destructive/5 p-3.5 text-sm space-y-2"
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex items-start gap-2.5 min-w-0">
          <Ban className="size-4 text-destructive shrink-0 mt-0.5" />
          <div className="space-y-0.5 min-w-0">
            <div className="font-semibold text-destructive">
              Blacklisted Customer Detected
            </div>
            <p className="text-xs text-foreground">
              {match.matchSummary}
            </p>
            <p className="text-xs text-muted-foreground">
              <span className="font-medium text-foreground">Reason:</span>{' '}
              {BLACKLIST_REASON_LABELS[match.reasonType]} — {match.reason}
            </p>
            {match.isUnpaidJob && match.totalOwed > 0.01 && (
              <p className="text-xs font-semibold text-destructive tabular-nums">
                Outstanding unpaid job debt: {formatMoney(match.totalOwed, currency)}. Ask customer to pay right now before attending to their job.
              </p>
            )}
          </div>
        </div>
        <button
          type="button"
          onClick={onReview}
          className="inline-flex min-h-[34px] items-center gap-1.5 rounded-md bg-destructive px-3 py-1.5 text-xs font-medium text-destructive-foreground hover:bg-destructive/90 cursor-pointer shrink-0"
        >
          <CreditCard className="size-3.5" />
          {match.isUnpaidJob && match.totalOwed > 0.01
            ? 'Review & Collect Payment'
            : 'Review Blacklist Reason'}
        </button>
      </div>
    </div>
  );
}

export function BlacklistedCustomerModal({
  open,
  initialMatch,
  onClose,
  onResolved,
}: {
  open: boolean;
  initialMatch: BlacklistMatch | null;
  onClose: () => void;
  onResolved?: () => void;
}) {
  const { workspace, activeBusiness, isAdmin, refreshWorkspace, toast } = useApp();
  const [selectedInvoiceId, setSelectedInvoiceId] = useState('');
  const [payAmount, setPayAmount] = useState('');
  const [payMethod, setPayMethod] = useState<'cash' | 'mobile_money' | 'bank_transfer' | 'card'>('mobile_money');
  const [accountId, setAccountId] = useState('');
  const [reference, setReference] = useState('');
  const [busy, setBusy] = useState(false);
  const [clearedMessage, setClearedMessage] = useState('');
  const [adminNote, setAdminNote] = useState('');

  const bizId = activeBusiness?.id || initialMatch?.customer.businessId || '';
  const currency = activeBusiness?.currency || 'GHS';

  const moneyAccounts = useMemo(
    () => (workspace?.moneyAccounts || []).filter((m) => m.businessId === bizId),
    [workspace?.moneyAccounts, bizId]
  );

  // Re-evaluate against live workspace state so balances update immediately after a payment
  const liveMatch = useMemo(() => {
    if (!initialMatch) return null;
    const latestCust = (workspace?.customers || []).find(
      (c) => c.id === initialMatch.customer.id
    );
    if (latestCust && !latestCust.isBlacklisted) {
      return null;
    }
    const recomputed = findBlacklistedCustomerMatch({
      businessId: bizId,
      customers: workspace?.customers || [initialMatch.customer],
      invoices: workspace?.invoices || [],
      customerId: initialMatch.customer.id,
    });
    if (!recomputed) return initialMatch;
    return {
      ...recomputed,
      matchedBy: initialMatch.matchedBy,
      matchSummary: initialMatch.matchSummary,
    };
  }, [initialMatch, workspace?.customers, workspace?.invoices, bizId]);

  const activeInv = useMemo(() => {
    if (!liveMatch || liveMatch.unpaidInvoices.length === 0) return null;
    return (
      liveMatch.unpaidInvoices.find((i) => i.id === selectedInvoiceId) ||
      liveMatch.unpaidInvoices[0]
    );
  }, [liveMatch, selectedInvoiceId]);

  const pickAccountForMethod = (
    pm: 'cash' | 'mobile_money' | 'bank_transfer' | 'card'
  ) => {
    const desiredKind = pm === 'cash' ? 'cash' : pm === 'mobile_money' ? 'momo' : 'bank';
    return (
      moneyAccounts.find((a) => a.kind === desiredKind)?.id ||
      moneyAccounts[0]?.id ||
      ''
    );
  };

  useEffect(() => {
    if (!open) {
      setClearedMessage('');
      setReference('');
      setAdminNote('');
      return;
    }
    if (moneyAccounts.length > 0 && (!accountId || !moneyAccounts.some((m) => m.id === accountId))) {
      setAccountId(pickAccountForMethod(payMethod));
    }
  }, [open, moneyAccounts, accountId, payMethod]);

  useEffect(() => {
    if (activeInv) {
      setSelectedInvoiceId(activeInv.id);
      setPayAmount(String(activeInv.balanceOwed));
    }
  }, [activeInv?.id, activeInv?.balanceOwed]);

  if (!open || (!initialMatch && !clearedMessage)) return null;

  async function handleCollectPayment(e: React.FormEvent) {
    e.preventDefault();
    if (!activeInv) return;
    const amt = Math.round(Number(payAmount || 0) * 100) / 100;
    if (!Number.isFinite(amt) || amt <= 0) {
      toast('Enter a valid payment amount greater than zero.', 'error');
      return;
    }
    setBusy(true);
    try {
      const res = await api.recordPayment({
        invoiceId: activeInv.id,
        amount: amt,
        method: payMethod,
        moneyAccountId: accountId || moneyAccounts[0]?.id,
        reference: reference.trim() || 'Blacklist Counter Settlement',
        notes: 'Collected before attending to new job',
      });
      await refreshWorkspace();
      if (res.blacklistCleared) {
        setClearedMessage(
          `Full unpaid balance settled (${res.payment.receiptNumber}). Customer has been cleared from the unpaid-job blacklist so you can now proceed.${res.reviewUrl ? ` Service review link: ${res.reviewUrl}` : ''}`
        );
        toast('Unpaid balance cleared, customer unblacklisted & review link ready!');
      } else {
        toast(
          res.smsSent
            ? `Payment ${res.payment.receiptNumber} recorded (${formatMoney(amt, currency)}) · Receipt & review SMS sent.`
            : `Payment ${res.payment.receiptNumber} recorded (${formatMoney(amt, currency)}).`
        );
      }
      setReference('');
    } catch (err) {
      toast((err as Error).message, 'error');
    } finally {
      setBusy(false);
    }
  }

  async function handleAdminUnblacklist() {
    if (!liveMatch) return;
    setBusy(true);
    try {
      await api.setCustomerBlacklist(liveMatch.customer.id, {
        blacklisted: false,
        note: adminNote.trim() || 'Cleared by Administrator',
      });
      await refreshWorkspace();
      setClearedMessage(`"${liveMatch.customer.name}" has been removed from the blacklist by Administrator.`);
      toast('Customer unblacklisted.');
    } catch (err) {
      toast((err as Error).message, 'error');
    } finally {
      setBusy(false);
    }
  }

  function copyPaymentLink(invoiceId: string) {
    const origin =
      activeBusiness?.paymentSettings?.paymentLinkBaseUrl?.replace(/\/+$/, '') ||
      window.location.origin;
    const link = `${origin}/pay/${encodeURIComponent(invoiceId)}`;
    navigator.clipboard.writeText(link).then(
      () => toast('Payment link copied.'),
      () => toast('Could not copy link.', 'error')
    );
  }

  const cust = liveMatch?.customer || initialMatch?.customer;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="blacklist-modal-title"
    >
      <div className="w-full max-w-2xl rounded-xl border border-border bg-card shadow-xl overflow-hidden my-auto">
        <div
          className={`flex items-start justify-between gap-3 px-6 py-4 border-b border-border ${
            clearedMessage || !liveMatch ? 'bg-emerald-500/10' : 'bg-destructive/10'
          }`}
        >
          <div className="flex items-start gap-3">
            {clearedMessage || !liveMatch ? (
              <CheckCircle2 className="size-6 text-emerald-600 shrink-0 mt-0.5" />
            ) : (
              <ShieldAlert className="size-6 text-destructive shrink-0 mt-0.5" />
            )}
            <div>
              <h2 id="blacklist-modal-title" className="text-lg font-semibold tracking-tight">
                {clearedMessage || !liveMatch
                  ? 'Blacklist Cleared — Ready to Proceed'
                  : 'Blacklisted Customer Alert'}
              </h2>
              <p className="text-xs text-muted-foreground mt-0.5">
                {clearedMessage || !liveMatch
                  ? 'You can now continue saving or attending to this customer’s job.'
                  : liveMatch.matchSummary}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close blacklist review dialog"
            className="rounded-md p-1.5 text-muted-foreground hover:bg-muted cursor-pointer"
          >
            <X className="size-4" />
          </button>
        </div>

        <div className="p-6 space-y-5 max-h-[80vh] overflow-y-auto">
          {clearedMessage || !liveMatch ? (
            <div className="space-y-4">
              <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/5 p-4 text-sm text-foreground">
                {clearedMessage || 'This customer is no longer blacklisted.'}
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => {
                    onResolved?.();
                    onClose();
                  }}
                  className="min-h-[40px] rounded-md bg-primary px-5 text-sm font-medium text-primary-foreground hover:bg-primary/90 cursor-pointer"
                >
                  Continue to Job
                </button>
              </div>
            </div>
          ) : (
            <>
              {/* Customer identity & reason review */}
              <div className="rounded-lg border border-border bg-muted/30 p-4 space-y-3">
                <div className="grid gap-3 sm:grid-cols-3 text-xs">
                  <div>
                    <div className="text-muted-foreground">Blacklisted Profile</div>
                    <div className="font-semibold text-sm text-foreground mt-0.5">{cust?.name}</div>
                  </div>
                  <div>
                    <div className="text-muted-foreground">Telephone</div>
                    <div className="font-mono font-medium text-foreground mt-0.5">
                      {cust?.phone || 'Not recorded'}
                    </div>
                  </div>
                  <div>
                    <div className="text-muted-foreground">Email</div>
                    <div className="font-medium text-foreground truncate mt-0.5">
                      {cust?.email || 'Not recorded'}
                    </div>
                  </div>
                </div>

                <div className="border-t border-border/70 pt-3 grid gap-3 sm:grid-cols-2 text-xs">
                  <div>
                    <div className="text-muted-foreground">Blacklist Category</div>
                    <div className="font-semibold text-destructive mt-0.5">
                      {BLACKLIST_REASON_LABELS[liveMatch.reasonType]}
                    </div>
                  </div>
                  <div>
                    <div className="text-muted-foreground">Matched On</div>
                    <div className="font-medium text-foreground capitalize mt-0.5">
                      {liveMatch.matchedBy
                        .map((m) =>
                          m === 'account'
                            ? 'Customer Account'
                            : m === 'phone'
                            ? 'Telephone Number'
                            : m === 'email'
                            ? 'Email Address'
                            : 'Customer Name'
                        )
                        .join(', ')}
                    </div>
                  </div>
                </div>

                <div className="border-t border-border/70 pt-3 text-xs space-y-1">
                  <div className="text-muted-foreground font-medium">Reason for Blacklisting</div>
                  <p className="text-sm text-foreground font-medium leading-relaxed">
                    {liveMatch.reason}
                  </p>
                  {(liveMatch.blacklistedBy || liveMatch.blacklistedAt) && (
                    <p className="text-[11px] text-muted-foreground">
                      Blacklisted{liveMatch.blacklistedBy ? ` by ${liveMatch.blacklistedBy}` : ''}
                      {liveMatch.blacklistedAt
                        ? ` on ${new Date(liveMatch.blacklistedAt).toLocaleDateString()}`
                        : ''}
                    </p>
                  )}
                </div>
              </div>

              {/* Unpaid Job Immediate Payment Flow */}
              {liveMatch.isUnpaidJob && (
                <div className="rounded-lg border border-amber-500/40 bg-amber-500/5 p-4 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h3 className="text-sm font-semibold text-foreground">
                        Unpaid Job Balance — Ask Customer to Pay Right Here
                      </h3>
                      <p className="text-xs text-muted-foreground">
                        Payment must be settled in full before attending to any new job for this customer.
                      </p>
                    </div>
                    <div className="text-right">
                      <div className="text-[11px] text-muted-foreground">Total Balance Owed</div>
                      <div className="text-lg font-bold text-destructive tabular-nums">
                        {formatMoney(liveMatch.totalOwed, currency)}
                      </div>
                    </div>
                  </div>

                  {liveMatch.unpaidInvoices.length > 0 ? (
                    <>
                      <div className="rounded-md border border-border bg-card overflow-x-auto">
                        <table className="w-full text-xs">
                          <thead className="bg-muted/50 text-muted-foreground">
                            <tr>
                              <th className="px-3 py-2 text-left font-medium">Invoice</th>
                              <th className="px-3 py-2 text-left font-medium">Job / Subject</th>
                              <th className="px-3 py-2 text-left font-medium">Due Date</th>
                              <th className="px-3 py-2 text-right font-medium">Owed</th>
                              <th className="px-3 py-2 text-right font-medium">Pay Link</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-border">
                            {liveMatch.unpaidInvoices.map((inv) => {
                              const origin =
                                activeBusiness?.paymentSettings?.paymentLinkBaseUrl?.replace(/\/+$/, '') ||
                                window.location.origin;
                              const payUrl = `${origin}/pay/${encodeURIComponent(inv.id)}`;
                              const wa = whatsappUrl(
                                cust?.phone,
                                `Hello ${cust?.name}, please clear your unpaid balance of ${formatMoney(
                                  inv.balanceOwed,
                                  currency
                                )} on ${inv.invoiceNumber} before we proceed with your new job: ${payUrl}`
                              );
                              return (
                                <tr
                                  key={inv.id}
                                  className={
                                    activeInv?.id === inv.id ? 'bg-primary/5' : 'hover:bg-muted/30'
                                  }
                                >
                                  <td className="px-3 py-2 font-mono font-medium">
                                    <button
                                      type="button"
                                      onClick={() => setSelectedInvoiceId(inv.id)}
                                      className="text-primary hover:underline cursor-pointer"
                                    >
                                      {inv.invoiceNumber}
                                    </button>
                                  </td>
                                  <td className="px-3 py-2 max-w-[180px] truncate">
                                    {inv.subject || 'Job invoice'}
                                  </td>
                                  <td className="px-3 py-2 text-muted-foreground tabular-nums">
                                    {inv.dueDate}
                                  </td>
                                  <td className="px-3 py-2 text-right font-semibold text-destructive tabular-nums">
                                    {formatMoney(inv.balanceOwed, currency)}
                                  </td>
                                  <td className="px-3 py-2 text-right whitespace-nowrap space-x-1.5">
                                    <button
                                      type="button"
                                      onClick={() => copyPaymentLink(inv.id)}
                                      className="inline-flex items-center gap-1 rounded border border-border px-2 py-1 text-[11px] hover:bg-secondary cursor-pointer"
                                    >
                                      <Copy className="size-3" />
                                      Copy
                                    </button>
                                    {wa && (
                                      <a
                                        href={wa}
                                        target="_blank"
                                        rel="noreferrer"
                                        className="inline-flex items-center gap-1 rounded border border-border px-2 py-1 text-[11px] text-primary hover:bg-secondary"
                                      >
                                        <ExternalLink className="size-3" />
                                        WhatsApp
                                      </a>
                                    )}
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>

                      {activeInv && (
                        <form
                          onSubmit={handleCollectPayment}
                          className="rounded-md border border-border bg-card p-3.5 space-y-3"
                        >
                          <div className="flex items-center justify-between text-xs font-semibold">
                            <span>Collect Payment Now for {activeInv.invoiceNumber}</span>
                            <span className="text-muted-foreground tabular-nums">
                              Due: {formatMoney(activeInv.balanceOwed, currency)}
                            </span>
                          </div>
                          <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
                            <label className="space-y-1 text-xs">
                              <span className="text-muted-foreground">Amount ({currency})</span>
                              <input
                                type="number"
                                step="0.01"
                                min="0.01"
                                max={activeInv.balanceOwed}
                                required
                                value={payAmount}
                                onChange={(e) => setPayAmount(e.target.value)}
                                className="h-9 w-full rounded-md border border-input bg-background px-2.5 text-sm tabular-nums"
                              />
                            </label>
                            <label className="space-y-1 text-xs">
                              <span className="text-muted-foreground">Payment Method</span>
                              <select
                                value={payMethod}
                                onChange={(e) => {
                                  const nextMethod = e.target.value as
                                    | 'cash'
                                    | 'mobile_money'
                                    | 'bank_transfer'
                                    | 'card';
                                  setPayMethod(nextMethod);
                                  setAccountId(pickAccountForMethod(nextMethod));
                                }}
                                className="h-9 w-full rounded-md border border-input bg-background px-2.5 text-xs"
                              >
                                <option value="mobile_money">Mobile Money</option>
                                <option value="cash">Cash</option>
                                <option value="bank_transfer">Bank Transfer</option>
                                <option value="card">Card / POS</option>
                              </select>
                            </label>
                            <label className="space-y-1 text-xs">
                              <span className="text-muted-foreground">Deposit Account</span>
                              <select
                                value={accountId || pickAccountForMethod(payMethod)}
                                onChange={(e) => setAccountId(e.target.value)}
                                className="h-9 w-full rounded-md border border-input bg-background px-2.5 text-xs"
                              >
                                {moneyAccounts.map((acc) => (
                                  <option key={acc.id} value={acc.id}>
                                    {acc.name}
                                  </option>
                                ))}
                              </select>
                            </label>
                            <label className="space-y-1 text-xs">
                              <span className="text-muted-foreground">Ref / Receipt Note</span>
                              <input
                                placeholder="MoMo Txn ID / Cash"
                                value={reference}
                                onChange={(e) => setReference(e.target.value)}
                                className="h-9 w-full rounded-md border border-input bg-background px-2.5 text-xs"
                              />
                            </label>
                          </div>
                          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                            <span className="text-[11px] text-muted-foreground">
                              When the entire unpaid job balance reaches {formatMoney(0, currency)}, this unpaid-job blacklist clears automatically.
                            </span>
                            <button
                              type="submit"
                              disabled={busy}
                              className="inline-flex min-h-[36px] items-center gap-1.5 rounded-md bg-emerald-600 px-4 text-xs font-medium text-white hover:bg-emerald-700 disabled:opacity-50 cursor-pointer"
                            >
                              <CreditCard className="size-3.5" />
                              {busy ? 'Recording...' : 'Record Payment Now'}
                            </button>
                          </div>
                        </form>
                      )}
                    </>
                  ) : (
                    <div className="text-xs text-muted-foreground">
                      No open invoice record is linked to this customer profile yet. Ask the Administrator to verify settlement or clear the blacklist.
                    </div>
                  )}
                </div>
              )}

              {/* Administrator direct override / unblacklist */}
              {isAdmin ? (
                <div className="rounded-lg border border-border bg-card p-3.5 space-y-2.5">
                  <div className="flex items-center gap-2 text-xs font-semibold">
                    <ShieldCheck className="size-4 text-primary" />
                    Administrator Control — Lift Blacklist Restriction
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <input
                      placeholder="Optional note (e.g. Verified settlement / Approved by Admin)"
                      value={adminNote}
                      onChange={(e) => setAdminNote(e.target.value)}
                      className="h-9 w-full flex-1 sm:min-w-[220px] rounded-md border border-input bg-background px-3 text-xs"
                    />
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleAdminUnblacklist()}
                      className="min-h-[36px] rounded-md border border-border bg-secondary px-3.5 text-xs font-medium hover:bg-secondary/80 disabled:opacity-50 cursor-pointer"
                    >
                      Remove from Blacklist
                    </button>
                  </div>
                </div>
              ) : (
                !liveMatch.isUnpaidJob && (
                  <div className="rounded-lg border border-border bg-muted/30 p-3 text-xs text-muted-foreground">
                    This customer cannot patronize the business until the Administrator reviews the reason above and lifts the blacklist.
                  </div>
                )
              )}

              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={onClose}
                  className="min-h-[38px] rounded-md border border-border px-4 text-sm font-medium hover:bg-secondary cursor-pointer"
                >
                  Close
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
