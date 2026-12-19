import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Banknote,
  Building2,
  Calculator,
  Calendar,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  LogOut,
  Moon,
  ShieldCheck,
  Sun,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { api } from '../lib/api';
import { formatDate, formatDateTime, formatMoney } from '../lib/format';

const round2 = (n: number) => Math.round(n * 100) / 100;

const DENOMINATIONS = [
  { value: 200, label: 'GHS 200' },
  { value: 100, label: 'GHS 100' },
  { value: 50, label: 'GHS 50' },
  { value: 20, label: 'GHS 20' },
  { value: 10, label: 'GHS 10' },
  { value: 5, label: 'GHS 5' },
  { value: 2, label: 'GHS 2' },
  { value: 1, label: 'GHS 1' },
  { value: 0.5, label: '50p' },
  { value: 0.2, label: '20p' },
  { value: 0.1, label: '10p' },
];

export function OpeningWelcomePage({ onConfirmed }: { onConfirmed?: () => void }) {
  const {
    user,
    workspace,
    activeBusiness,
    setActiveBusinessId,
    dark,
    toggleDark,
    refreshWorkspace,
    signOut,
    navigate,
    toast,
  } = useApp();

  const isCeo = user?.role === 'ceo';
  const businesses = workspace?.businesses || [];
  const biz = activeBusiness || businesses[0] || null;
  const bizId = biz?.id || '';
  const currency = biz?.currency || 'GHS';
  const today = new Date().toISOString().slice(0, 10);

  const existingConfirmation = useMemo(
    () =>
      (workspace?.openingCashConfirmations || []).find(
        (o) => o.businessId === bizId && o.businessDate === today
      ) || null,
    [workspace?.openingCashConfirmations, bizId, today]
  );

  const previousClosing = useMemo(
    () =>
      (workspace?.dailyClosings || [])
        .filter((c) => c.businessId === bizId && (c.closingDate || '') < today)
        .sort(
          (a, b) =>
            (b.closingDate || '').localeCompare(a.closingDate || '') ||
            (b.createdAt || '').localeCompare(a.createdAt || '')
        )[0] || null,
    [workspace?.dailyClosings, bizId, today]
  );

  const hasPrevCashRef =
    isCeo &&
    previousClosing &&
    !previousClosing.redacted &&
    Number.isFinite(Number(previousClosing.actualCash));
  const previousClosingCash = hasPrevCashRef ? round2(Number(previousClosing!.actualCash)) : null;

  const [amountInput, setAmountInput] = useState('');
  const [notes, setNotes] = useState('');
  const [showDenomHelper, setShowDenomHelper] = useState(false);
  const [denomCounts, setDenomCounts] = useState<Record<string, string>>({});
  const [submitting, setSubmitting] = useState(false);

  const denomTotal = useMemo(() => {
    let sum = 0;
    for (const d of DENOMINATIONS) {
      const qty = Math.max(0, Math.floor(Number(denomCounts[String(d.value)] || 0)));
      if (Number.isFinite(qty) && qty > 0) sum += qty * d.value;
    }
    return round2(sum);
  }, [denomCounts]);

  const parsedAmount = amountInput.trim() !== '' ? Number(amountInput) : NaN;
  const hasValidAmount = Number.isFinite(parsedAmount) && parsedAmount >= 0;
  const variance =
    hasValidAmount && previousClosingCash !== null
      ? round2(round2(parsedAmount) - previousClosingCash)
      : null;

  const hour = new Date().getHours();
  const greeting = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';
  const groupName = workspace?.settings?.groupName || "G'GAP Multi-System";
  const logoUrl = workspace?.settings?.logoUrl || '/api/public/global-logo';

  function applyDenomTotal() {
    setAmountInput(denomTotal.toFixed(2));
  }

  async function handleConfirm(e: React.FormEvent) {
    e.preventDefault();
    if (!bizId) {
      toast('Please select a business before confirming opening cash.', 'error');
      return;
    }
    if (!hasValidAmount) {
      toast('Enter the physical cash amount left from the previous working day (0.00 if empty).', 'error');
      return;
    }
    if (isCeo && variance !== null && Math.abs(variance) >= 0.01 && !notes.trim()) {
      toast('There is a difference from the previous day closing cash. Add a brief note explaining why.', 'error');
      return;
    }

    setSubmitting(true);
    try {
      const res = await api.confirmOpeningCash({
        businessId: bizId,
        businessDate: today,
        confirmedAmount: round2(parsedAmount),
        notes: notes.trim() || undefined,
      });
      await refreshWorkspace({ silent: true });
      toast(
        `Opening cash of ${formatMoney(res.confirmation.confirmedAmount, currency)} confirmed. It will be deducted from today's closing balance.`
      );
      if (onConfirmed) {
        onConfirmed();
      } else {
        navigate('/hub', { replace: true });
      }
    } catch (err) {
      const msg = (err as Error).message || 'Failed to confirm opening cash.';
      toast(msg, 'error');
      if (msg.toLowerCase().includes('already confirmed')) {
        await refreshWorkspace({ silent: true });
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="min-h-screen bg-background text-foreground flex flex-col">
      {/* Subtle top bar */}
      <header className="border-b border-border/70 bg-card/80 backdrop-blur-xs">
        <div className="mx-auto flex max-w-4xl items-center justify-between gap-4 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-3 min-w-0">
            <img
              src={logoUrl}
              alt={groupName}
              className="size-9 rounded-lg object-contain border border-border/60 bg-background p-0.5 shrink-0"
            />
            <div className="min-w-0">
              <div className="truncate text-sm font-bold text-foreground">{groupName}</div>
              <div className="text-[11px] text-muted-foreground">Daily Opening Check-In</div>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={toggleDark}
              title={dark ? 'Switch to light mode' : 'Switch to dark mode'}
              className="inline-flex size-9 items-center justify-center rounded-lg border border-border bg-background text-muted-foreground hover:text-foreground hover:bg-muted cursor-pointer"
            >
              {dark ? <Sun className="size-4" /> : <Moon className="size-4" />}
            </button>
            <button
              type="button"
              onClick={() => void signOut()}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-border bg-background px-3 text-xs font-medium text-foreground hover:bg-muted cursor-pointer"
            >
              <LogOut className="size-3.5" />
              <span>Sign out</span>
            </button>
          </div>
        </div>
      </header>

      {/* Centered Welcome & Opening Cash Confirmation Card */}
      <main className="flex-1 flex items-center justify-center px-4 py-8 sm:px-6 sm:py-12">
        <div className="w-full max-w-xl space-y-5">
          {/* Welcome Header */}
          <div className="text-center space-y-2">
            <div className="inline-flex items-center gap-1.5 rounded-full border border-primary/25 bg-primary/8 px-3 py-1 text-xs font-semibold text-primary">
              <Calendar className="size-3.5" />
              <span>{formatDate(today)}</span>
            </div>
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-foreground">
              {greeting}, {user?.fullName?.split(' ')[0] || 'Welcome'}
            </h1>
            <p className="text-sm text-muted-foreground max-w-md mx-auto">
              Before starting today&apos;s work, count and confirm the physical cash left from the previous working day. Once confirmed, it will be deducted from today&apos;s closing balance.
            </p>
          </div>

          {/* Business Selector (only if user has access to > 1 business) */}
          {businesses.length > 1 && (
            <div className="rounded-xl border border-border bg-card p-3.5 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2 text-xs font-semibold text-muted-foreground">
                <Building2 className="size-4 text-primary" />
                <span>Business to open</span>
              </div>
              <select
                value={bizId}
                onChange={(e) => {
                  setActiveBusinessId(e.target.value);
                  setAmountInput('');
                  setNotes('');
                  setDenomCounts({});
                }}
                className="h-9 rounded-lg border border-input bg-background px-3 text-xs font-semibold text-foreground focus:outline-none focus:ring-2 focus:ring-primary/40"
              >
                {businesses.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
              </select>
            </div>
          )}

          {/* Already Confirmed View */}
          {existingConfirmation ? (
            <div className="rounded-2xl border border-emerald-500/35 bg-card p-6 sm:p-8 shadow-sm space-y-5 text-center">
              <div className="mx-auto flex size-14 items-center justify-center rounded-full bg-emerald-500/15 text-emerald-600 dark:text-emerald-400">
                <CheckCircle2 className="size-7" />
              </div>
              <div className="space-y-1.5">
                <h2 className="text-xl font-bold text-foreground">
                  Opening cash already confirmed
                </h2>
                <p className="text-sm text-muted-foreground">
                  Confirmed by <strong className="text-foreground">{existingConfirmation.confirmedBy}</strong> on{' '}
                  {formatDateTime(existingConfirmation.confirmedAt)} for{' '}
                  <strong className="text-foreground">{biz?.name}</strong>.
                </p>
              </div>
              <div className="rounded-xl border border-border bg-muted/35 p-4 tabular-nums">
                <div className="text-xs font-medium text-muted-foreground">
                  Confirmed money left from previous working day
                </div>
                <div className="mt-1 text-2xl font-bold text-foreground">
                  {formatMoney(existingConfirmation.confirmedAmount, currency)}
                </div>
                <div className="mt-1 text-[11px] text-emerald-700 dark:text-emerald-400">
                  Automatically deducted from today&apos;s closing balance
                </div>
              </div>
              <button
                type="button"
                onClick={() => (onConfirmed ? onConfirmed() : navigate('/hub', { replace: true }))}
                className="w-full h-11 rounded-xl bg-primary text-sm font-semibold text-primary-foreground hover:opacity-90 cursor-pointer"
              >
                Enter System
              </button>
            </div>
          ) : (
            <form
              onSubmit={handleConfirm}
              className="rounded-2xl border border-border bg-card p-5 sm:p-7 shadow-sm space-y-5"
            >
              {/* Active business & previous day strip */}
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border/70 bg-muted/30 px-4 py-3 text-xs">
                <div className="flex items-center gap-2 font-semibold text-foreground">
                  <Banknote className="size-4 text-primary shrink-0" />
                  <span>{biz?.name || 'Main Business'}</span>
                </div>
                <span className="text-muted-foreground">
                  {previousClosing?.closingDate
                    ? `Previous day: ${formatDate(previousClosing.closingDate)}`
                    : 'Opening cash count'}
                </span>
              </div>

              {/* CEO-only recorded previous working day cash reference */}
              {isCeo && previousClosingCash !== null && (
                <div className="rounded-xl border border-primary/25 bg-primary/5 px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs tabular-nums">
                  <div className="flex items-center gap-2 text-muted-foreground">
                    <ShieldCheck className="size-4 text-primary shrink-0" />
                    <span>
                      Recorded closing cash ({formatDate(previousClosing!.closingDate)}):{' '}
                      <strong className="text-foreground">
                        {formatMoney(previousClosingCash, currency)}
                      </strong>
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setAmountInput(previousClosingCash.toFixed(2))}
                    className="font-semibold text-primary hover:underline cursor-pointer"
                  >
                    Use recorded
                  </button>
                </div>
              )}

              {/* Primary Count Input */}
              <div className="space-y-2">
                <label
                  htmlFor="opening-cash-count"
                  className="block text-sm font-semibold text-foreground"
                >
                  Physical cash left from previous working day ({currency})
                </label>
                <div className="relative">
                  <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-sm font-semibold text-muted-foreground">
                    {currency}
                  </span>
                  <input
                    id="opening-cash-count"
                    type="number"
                    step="0.01"
                    min="0"
                    required
                    autoFocus
                    placeholder="0.00"
                    value={amountInput}
                    onChange={(e) => setAmountInput(e.target.value)}
                    className="h-13 w-full rounded-xl border border-input bg-background pl-14 pr-4 text-xl font-bold tabular-nums text-foreground focus:outline-none focus:ring-2 focus:ring-primary/40"
                  />
                </div>

                {/* Live CEO variance indicator */}
                {isCeo && variance !== null && (
                  <div
                    className={`flex items-center gap-2 rounded-lg px-3 py-2 text-xs font-medium tabular-nums ${
                      Math.abs(variance) < 0.01
                        ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400'
                        : 'bg-amber-500/12 text-amber-800 dark:text-amber-300'
                    }`}
                  >
                    {Math.abs(variance) < 0.01 ? (
                      <>
                        <CheckCircle2 className="size-4 shrink-0" />
                        <span>Matches previous working day closing cash exactly.</span>
                      </>
                    ) : (
                      <>
                        <AlertTriangle className="size-4 shrink-0" />
                        <span>
                          {variance < 0 ? 'Shortage' : 'Excess'} vs previous day closing:{' '}
                          <strong>
                            {variance >= 0 ? '+' : ''}
                            {formatMoney(variance, currency)}
                          </strong>
                        </span>
                      </>
                    )}
                  </div>
                )}

                <p className="text-[11px] text-muted-foreground">
                  Enter <strong>0.00</strong> if no physical cash was left in the drawer. Your confirmed amount will be deducted from today&apos;s closing cash balance.
                </p>
              </div>

              {/* Optional Denomination Helper */}
              <div className="rounded-xl border border-border overflow-hidden">
                <button
                  type="button"
                  onClick={() => setShowDenomHelper((v) => !v)}
                  className="w-full flex items-center justify-between gap-2 bg-muted/30 px-4 py-2.5 text-xs font-semibold text-foreground hover:bg-muted/50 cursor-pointer"
                >
                  <span className="inline-flex items-center gap-2">
                    <Calculator className="size-3.5 text-primary" />
                    Count by notes &amp; coins (optional)
                  </span>
                  <span className="inline-flex items-center gap-2 text-muted-foreground tabular-nums">
                    {denomTotal > 0 && (
                      <strong className="text-foreground">{formatMoney(denomTotal, currency)}</strong>
                    )}
                    {showDenomHelper ? <ChevronUp className="size-4" /> : <ChevronDown className="size-4" />}
                  </span>
                </button>
                {showDenomHelper && (
                  <div className="p-3.5 space-y-3 bg-background">
                    <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                      {DENOMINATIONS.map((d) => {
                        const qty = Math.max(0, Math.floor(Number(denomCounts[String(d.value)] || 0)));
                        return (
                          <label
                            key={d.value}
                            className="flex items-center justify-between gap-2 rounded-lg border border-border bg-card px-2.5 py-1.5 text-xs"
                          >
                            <span className="font-medium text-foreground whitespace-nowrap">{d.label}</span>
                            <input
                              type="number"
                              min="0"
                              step="1"
                              placeholder="0"
                              value={denomCounts[String(d.value)] ?? ''}
                              onChange={(e) =>
                                setDenomCounts((prev) => ({ ...prev, [String(d.value)]: e.target.value }))
                              }
                              className="h-7 w-14 rounded border border-input bg-background px-1.5 text-right text-xs tabular-nums"
                              title={qty > 0 ? formatMoney(qty * d.value, currency) : d.label}
                            />
                          </label>
                        );
                      })}
                    </div>
                    <div className="flex items-center justify-between gap-2 pt-2 border-t border-border text-xs tabular-nums">
                      <span className="text-muted-foreground">
                        Counted total: <strong className="text-foreground">{formatMoney(denomTotal, currency)}</strong>
                      </span>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setDenomCounts({})}
                          className="rounded-md border border-border px-2.5 py-1 text-[11px] font-medium hover:bg-muted cursor-pointer"
                        >
                          Clear
                        </button>
                        <button
                          type="button"
                          onClick={applyDenomTotal}
                          className="rounded-md bg-primary px-3 py-1 text-[11px] font-semibold text-primary-foreground hover:opacity-90 cursor-pointer"
                        >
                          Use total
                        </button>
                      </div>
                    </div>
                  </div>
                )}
              </div>

              {/* Optional Remarks */}
              <div className="space-y-1.5">
                <label
                  htmlFor="opening-cash-notes"
                  className="block text-xs font-semibold text-foreground"
                >
                  Notes / Remarks{' '}
                  {isCeo && variance !== null && Math.abs(variance) >= 0.01 ? (
                    <span className="text-destructive">* (required for difference)</span>
                  ) : (
                    <span className="font-normal text-muted-foreground">(optional)</span>
                  )}
                </label>
                <textarea
                  id="opening-cash-notes"
                  rows={2}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Any remark about the cash left from the previous working day..."
                  className="w-full rounded-xl border border-input bg-background px-3.5 py-2.5 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary/40 resize-none"
                />
              </div>

              {/* Confirm Button */}
              <button
                type="submit"
                disabled={submitting || !hasValidAmount}
                className="w-full h-12 rounded-xl bg-primary text-sm font-semibold text-primary-foreground shadow-xs hover:opacity-95 disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2 cursor-pointer transition"
              >
                <CheckCircle2 className="size-4" />
                <span>
                  {submitting
                    ? 'Confirming Opening Cash...'
                    : 'Confirm Opening Cash & Enter System'}
                </span>
              </button>
            </form>
          )}
        </div>
      </main>
    </div>
  );
}
