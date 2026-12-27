import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  Archive,
  Banknote,
  Building2,
  CheckCircle2,
  Clock,
  CreditCard,
  MapPin,
  MessageSquare,
  Phone,
  Plus,
  Printer,
  RotateCcw,
  Search,
  Send,
  ShieldAlert,
  Shirt,
  Tag,
  Trash2,
  Truck,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { api } from '../lib/api';
import { formatDate, formatMoney } from '../lib/format';
import {
  LAUNDRY_CASHOUT_TYPES,
  LAUNDRY_CUSTOMER_TYPES,
  statusBadgeTone,
} from '../lib/laundryConfig';
import type { ExpenseRecord, Invoice } from '../types/ggap';

const round2 = (n: number) => Math.round((Number(n) || 0) * 100) / 100;

function todayIso() {
  return new Date().toISOString().slice(0, 10);
}

function daysBetween(fromIso: string, toIso: string): number {
  const a = new Date(fromIso.slice(0, 10) + 'T00:00:00Z').getTime();
  const b = new Date(toIso.slice(0, 10) + 'T00:00:00Z').getTime();
  if (!Number.isFinite(a) || !Number.isFinite(b)) return 0;
  return Math.round((b - a) / 86400000);
}

function invoiceBalanceDue(inv: Invoice): number {
  if (inv.status === 'written_off') return 0;
  return Math.max(0, round2((inv.total || 0) - (inv.creditApplied || 0) - (inv.paidAmount || 0)));
}

function parseCashoutTag(description: string): { isCashout: boolean; typeLabel: string; cleanDesc: string } {
  const m = description.match(/^\[Cashout(?:\s*·\s*([^\]]+))?\]\s*(.*)$/i);
  if (m) {
    return { isCashout: true, typeLabel: (m[1] || 'Cashout').trim(), cleanDesc: (m[2] || '').trim() };
  }
  return { isCashout: false, typeLabel: '', cleanDesc: description };
}

/* Shared compact payment collector modal for Rack & Delivery screens */
function QuickCollectModal({
  invoice,
  onClose,
  onDone,
}: {
  invoice: Invoice;
  onClose: () => void;
  onDone: () => Promise<void>;
}) {
  const { workspace, activeBusiness, toast } = useApp();
  const bizId = activeBusiness?.id || invoice.businessId;
  const currency = activeBusiness?.currency || 'GHS';
  const accounts = useMemo(
    () => (workspace?.moneyAccounts || []).filter((m) => m.businessId === bizId && m.status !== 'inactive'),
    [workspace?.moneyAccounts, bizId]
  );

  const due = invoiceBalanceDue(invoice);
  const [amount, setAmount] = useState(due > 0 ? due.toFixed(2) : '');
  const [method, setMethod] = useState<'cash' | 'mobile_money' | 'bank_transfer' | 'card'>('cash');
  const [accountId, setAccountId] = useState(
    accounts.find((a) => a.kind === 'cash')?.id || accounts[0]?.id || ''
  );
  const [reference, setReference] = useState('');
  const [busy, setBusy] = useState(false);

  const num = Math.max(0, Number(amount) || 0);
  const overpay = Math.max(0, round2(num - due));

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (num <= 0) {
      toast('Enter an amount greater than zero.', 'error');
      return;
    }
    setBusy(true);
    try {
      const res = await api.recordPayment({
        invoiceId: invoice.id,
        amount: num,
        method,
        moneyAccountId: accountId || undefined,
        reference: reference.trim() || undefined,
        paymentDate: todayIso(),
      });
      toast(
        res.creditedAmount && res.creditedAmount > 0.01
          ? `Paid! Excess ${formatMoney(res.creditedAmount, currency)} credited to ${invoice.customerName}.`
          : `Payment of ${formatMoney(num, currency)} recorded.`,
        'success'
      );
      await onDone();
      onClose();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Payment failed.', 'error');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs">
      <form onSubmit={submit} className="w-full max-w-md rounded-2xl border border-border bg-card shadow-xl">
        <div className="flex items-center justify-between border-b border-border px-5 py-4">
          <div>
            <h2 className="text-base font-bold text-foreground">Collect Laundry Payment</h2>
            <p className="text-xs text-muted-foreground">
              {invoice.invoiceNumber}
              {invoice.jobReference ? ` · Tag ${invoice.jobReference}` : ''} · {invoice.customerName}
            </p>
          </div>
          <button type="button" onClick={onClose} className="rounded p-1 hover:bg-muted cursor-pointer">
            <X className="size-4" />
          </button>
        </div>
        <div className="space-y-3 p-5 text-xs">
          <div className="flex justify-between rounded-lg border border-border bg-muted/40 px-3 py-2">
            <span className="text-muted-foreground">Balance due</span>
            <span className="font-bold text-foreground">{formatMoney(due, currency)}</span>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <label className="space-y-1">
              <span className="font-medium text-foreground">Amount ({currency})</span>
              <input
                type="number"
                step="0.01"
                min="0.01"
                required
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                className="w-full rounded-lg border border-border bg-background px-3 py-2 font-semibold text-foreground"
              />
            </label>
            <label className="space-y-1">
              <span className="font-medium text-foreground">Method</span>
              <select
                value={method}
                onChange={(e) => {
                  const m = e.target.value as typeof method;
                  setMethod(m);
                  const kind = m === 'cash' ? 'cash' : m === 'mobile_money' ? 'momo' : 'bank';
                  const match = accounts.find((a) => a.kind === kind);
                  if (match) setAccountId(match.id);
                }}
                className="w-full rounded-lg border border-border bg-background px-3 py-2 text-foreground"
              >
                <option value="cash">Cash</option>
                <option value="mobile_money">Mobile Money</option>
                <option value="bank_transfer">Bank Transfer</option>
                <option value="card">Card</option>
              </select>
            </label>
          </div>
          {overpay > 0.01 && (
            <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 p-2.5 text-emerald-800 dark:text-emerald-200">
              Excess {formatMoney(overpay, currency)} will automatically be credited to {invoice.customerName}&rsquo;s account.
            </div>
          )}
          <div className="grid grid-cols-2 gap-3">
            <label className="space-y-1">
              <span className="font-medium text-foreground">Account</span>
              <select
                value={accountId}
                onChange={(e) => setAccountId(e.target.value)}
                className="w-full rounded-lg border border-border bg-background px-3 py-2 text-foreground"
              >
                {accounts.length === 0 && <option value="">Default Account</option>}
                {accounts.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="space-y-1">
              <span className="font-medium text-foreground">Ref # (optional)</span>
              <input
                value={reference}
                onChange={(e) => setReference(e.target.value)}
                placeholder="MoMo ID / note"
                className="w-full rounded-lg border border-border bg-background px-3 py-2 text-foreground"
              />
            </label>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={onClose} className="rounded-lg border border-border px-4 py-2 font-medium cursor-pointer">
              Cancel
            </button>
            <button type="submit" disabled={busy} className="rounded-lg bg-emerald-600 px-4 py-2 font-semibold text-white hover:bg-emerald-700 cursor-pointer">
              {busy ? 'Saving...' : 'Save Payment'}
            </button>
          </div>
        </div>
      </form>
    </div>
  );
}

/* ============================================================================
   1. LAUNDRY CASHOUT & PETTY CASH (/laundry/cashout)
   ============================================================================ */
export function LaundryCashoutPage() {
  const { workspace, activeBusiness, refreshWorkspace, toast, user } = useApp();
  const bizId = activeBusiness?.id || '';
  const currency = activeBusiness?.currency || 'GHS';
  const today = todayIso();
  const thisMonth = today.slice(0, 7);

  const moneyAccounts = useMemo(
    () => (workspace?.moneyAccounts || []).filter((m) => m.businessId === bizId && m.status !== 'inactive'),
    [workspace?.moneyAccounts, bizId]
  );

  const cashouts = useMemo(() => {
    return (workspace?.expenses || [])
      .filter((e) => e.businessId === bizId && parseCashoutTag(e.description).isCashout)
      .sort((a, b) => (b.date || '').localeCompare(a.date || '') || (b.createdAt || '').localeCompare(a.createdAt || ''));
  }, [workspace?.expenses, bizId]);

  const initialParams = useMemo(() => {
    try {
      const sp = new URLSearchParams(window.location.search);
      return {
        type: sp.get('type') || '',
        recipient: sp.get('recipient') || '',
        ticket: sp.get('ticket') || '',
      };
    } catch {
      return { type: '', recipient: '', ticket: '' };
    }
  }, []);

  const [selectedTypeKey, setSelectedTypeKey] = useState<string>(() => {
    const match = LAUNDRY_CASHOUT_TYPES.find(
      (t) => t.key === initialParams.type || t.label.toLowerCase() === initialParams.type.toLowerCase()
    );
    return match?.key || LAUNDRY_CASHOUT_TYPES[0].key;
  });
  const [date, setDate] = useState(today);
  const [amount, setAmount] = useState('');
  const [recipient, setRecipient] = useState(initialParams.recipient);
  const [accountId, setAccountId] = useState(
    moneyAccounts.find((m) => m.kind === 'cash')?.id || moneyAccounts[0]?.id || ''
  );
  const [reference, setReference] = useState(initialParams.ticket);
  const [reason, setReason] = useState(
    initialParams.ticket ? `Refund / claim payout for ticket ${initialParams.ticket}` : ''
  );
  const [busy, setBusy] = useState(false);

  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState('all');
  const [periodFilter, setPeriodFilter] = useState<'all' | 'today' | 'month'>('all');
  const [voucher, setVoucher] = useState<ExpenseRecord | null>(null);

  const selectedType = LAUNDRY_CASHOUT_TYPES.find((t) => t.key === selectedTypeKey) || LAUNDRY_CASHOUT_TYPES[0];
  const selectedAccount = moneyAccounts.find((m) => m.id === accountId);
  const numericAmount = Math.max(0, Number(amount) || 0);
  const exceedsBalance = Boolean(selectedAccount && numericAmount > selectedAccount.balance);

  const accountNameById = useMemo(() => {
    const m = new Map<string, string>();
    for (const acc of moneyAccounts) m.set(acc.id, acc.name);
    return m;
  }, [moneyAccounts]);

  const stats = useMemo(() => {
    let todayTotal = 0;
    let monthTotal = 0;
    let cashTotal = 0;
    let momoBankTotal = 0;
    for (const c of cashouts) {
      const amt = Number(c.amount || 0);
      if ((c.date || '').slice(0, 10) === today) todayTotal += amt;
      if ((c.date || '').slice(0, 7) === thisMonth) monthTotal += amt;
      const acc = moneyAccounts.find((a) => a.id === c.moneyAccountId);
      if (acc?.kind === 'cash') cashTotal += amt;
      else momoBankTotal += amt;
    }
    return {
      todayTotal: round2(todayTotal),
      monthTotal: round2(monthTotal),
      cashTotal: round2(cashTotal),
      momoBankTotal: round2(momoBankTotal),
    };
  }, [cashouts, moneyAccounts, today, thisMonth]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return cashouts.filter((c) => {
      const parsed = parseCashoutTag(c.description);
      if (periodFilter === 'today' && (c.date || '').slice(0, 10) !== today) return false;
      if (periodFilter === 'month' && (c.date || '').slice(0, 7) !== thisMonth) return false;
      if (typeFilter !== 'all' && parsed.typeLabel.toLowerCase() !== typeFilter.toLowerCase()) return false;
      if (q && !`${c.vendor} ${c.description} ${c.category}`.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [cashouts, search, typeFilter, periodFilter, today, thisMonth]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (numericAmount <= 0) {
      toast('Enter a cashout amount greater than zero.', 'error');
      return;
    }
    if (!recipient.trim()) {
      toast('Enter who received the cashout.', 'error');
      return;
    }
    setBusy(true);
    try {
      const descParts = [`[Cashout · ${selectedType.label}]`];
      if (reason.trim()) descParts.push(reason.trim());
      else descParts.push(selectedType.hint);
      if (reference.trim()) descParts.push(`(Ref: ${reference.trim()})`);

      const created = await api.createExpense({
        businessId: bizId,
        date,
        category: selectedType.expenseCategory,
        description: descParts.join(' '),
        amount: numericAmount,
        moneyAccountId: accountId || undefined,
        vendor: recipient.trim(),
      });
      setAmount('');
      setRecipient('');
      setReference('');
      setReason('');
      await refreshWorkspace();
      toast(`Cashout of ${formatMoney(numericAmount, currency)} recorded & deducted from account.`, 'success');
      setVoucher(created);
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Failed to record cashout.', 'error');
    } finally {
      setBusy(false);
    }
  }

  async function handleDelete(exp: ExpenseRecord) {
    try {
      await api.deleteExpense(exp.id);
      await refreshWorkspace();
      toast('Cashout reversed & removed.', 'success');
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not delete cashout.', 'error');
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-foreground">Cashout &amp; Petty Cash Desk</h1>
        <p className="text-sm text-muted-foreground">
          Record owner drawings, customer refunds/claims, delivery rider payouts, staff advances, and urgent laundry runs. Every cashout updates your real Cash, MoMo, or Bank balance and prints a voucher.
        </p>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <div className="rounded-xl border border-border bg-card p-4">
          <div className="text-xs font-medium text-muted-foreground">Cashout Today</div>
          <div className="mt-1 text-2xl font-bold text-rose-600 dark:text-rose-400">
            {formatMoney(stats.todayTotal, currency)}
          </div>
        </div>
        <div className="rounded-xl border border-border bg-card p-4">
          <div className="text-xs font-medium text-muted-foreground">Cashout This Month</div>
          <div className="mt-1 text-2xl font-bold text-foreground">
            {formatMoney(stats.monthTotal, currency)}
          </div>
        </div>
        <div className="rounded-xl border border-border bg-card p-4">
          <div className="text-xs font-medium text-muted-foreground">Paid from Cash Drawer</div>
          <div className="mt-1 text-2xl font-bold text-amber-600 dark:text-amber-400">
            {formatMoney(stats.cashTotal, currency)}
          </div>
        </div>
        <div className="rounded-xl border border-border bg-card p-4">
          <div className="text-xs font-medium text-muted-foreground">Paid from MoMo / Bank</div>
          <div className="mt-1 text-2xl font-bold text-primary">
            {formatMoney(stats.momoBankTotal, currency)}
          </div>
        </div>
      </div>

      {/* Live Account Balances */}
      {moneyAccounts.length > 0 && (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {moneyAccounts.map((acc) => (
            <button
              key={acc.id}
              type="button"
              onClick={() => setAccountId(acc.id)}
              className={`rounded-xl border p-3.5 text-left transition cursor-pointer ${
                accountId === acc.id
                  ? 'border-primary bg-primary/5 ring-1 ring-primary/30'
                  : 'border-border bg-card hover:border-primary/40'
              }`}
            >
              <div className="flex items-center justify-between text-[11px] font-medium text-muted-foreground">
                <span className="truncate">{acc.name}</span>
                <span className="uppercase">{acc.kind}</span>
              </div>
              <div className="mt-1 text-base font-bold text-foreground tabular-nums">
                {formatMoney(acc.balance, currency)}
              </div>
            </button>
          ))}
        </div>
      )}

      {/* Cashout Form */}
      <form onSubmit={handleSubmit} className="rounded-2xl border border-border bg-card p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Banknote className="size-4 text-primary" />
            <h2 className="text-sm font-bold text-foreground">New Cashout Entry</h2>
          </div>
          <span className="text-[11px] text-muted-foreground">{selectedType.hint}</span>
        </div>

        {/* Quick type pills */}
        <div className="flex flex-wrap gap-1.5">
          {LAUNDRY_CASHOUT_TYPES.map((t) => (
            <button
              key={t.key}
              type="button"
              onClick={() => setSelectedTypeKey(t.key)}
              className={`rounded-full border px-3 py-1 text-xs font-medium transition cursor-pointer ${
                selectedTypeKey === t.key
                  ? 'border-primary bg-primary text-primary-foreground'
                  : 'border-border bg-background text-muted-foreground hover:border-primary/40 hover:text-foreground'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4 text-xs">
          <label className="space-y-1">
            <span className="font-medium text-foreground">Amount ({currency}) *</span>
            <input
              type="number"
              step="0.01"
              min="0.01"
              required
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              placeholder="0.00"
              className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm font-bold text-foreground"
            />
          </label>
          <label className="space-y-1">
            <span className="font-medium text-foreground">Paid To (Recipient) *</span>
            <input
              type="text"
              required
              value={recipient}
              onChange={(e) => setRecipient(e.target.value)}
              placeholder="e.g., Rider Kofi, Owner, Client name"
              className="w-full rounded-lg border border-border bg-background px-3 py-2 text-foreground"
            />
          </label>
          <label className="space-y-1">
            <span className="font-medium text-foreground">Paid From Account</span>
            <select
              value={accountId}
              onChange={(e) => setAccountId(e.target.value)}
              className="w-full rounded-lg border border-border bg-background px-3 py-2 text-foreground"
            >
              {moneyAccounts.length === 0 && <option value="">Default Account</option>}
              {moneyAccounts.map((acc) => (
                <option key={acc.id} value={acc.id}>
                  {acc.name} ({formatMoney(acc.balance, currency)})
                </option>
              ))}
            </select>
          </label>
          <label className="space-y-1">
            <span className="font-medium text-foreground">Date</span>
            <input
              type="date"
              required
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className="w-full rounded-lg border border-border bg-background px-3 py-2 text-foreground"
            />
          </label>
          <label className="space-y-1 sm:col-span-2 lg:col-span-3">
            <span className="font-medium text-foreground">Reason / Details</span>
            <input
              type="text"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="e.g., Urgent 5kg detergent purchase, delivery fuel to East Legon, shirt claim refund..."
              className="w-full rounded-lg border border-border bg-background px-3 py-2 text-foreground"
            />
          </label>
          <label className="space-y-1">
            <span className="font-medium text-foreground">Ref / Tag # (optional)</span>
            <input
              type="text"
              value={reference}
              onChange={(e) => setReference(e.target.value)}
              placeholder="e.g., TAG-042 or Voucher #"
              className="w-full rounded-lg border border-border bg-background px-3 py-2 text-foreground"
            />
          </label>
        </div>

        {exceedsBalance && selectedAccount && (
          <div className="flex items-center gap-2 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-800 dark:text-amber-200">
            <AlertTriangle className="size-4 shrink-0" />
            <span>
              <strong>Heads up:</strong> {formatMoney(numericAmount, currency)} is more than {selectedAccount.name}&rsquo;s recorded balance ({formatMoney(selectedAccount.balance, currency)}). Saving will bring it to GHS 0.00.
            </span>
          </div>
        )}

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={busy}
            className="inline-flex items-center gap-2 rounded-lg bg-primary px-5 py-2.5 text-xs font-semibold text-primary-foreground hover:opacity-90 disabled:opacity-50 cursor-pointer"
          >
            <Banknote className="size-4" />
            {busy ? 'Recording...' : 'Record Cashout & Print Voucher'}
          </button>
        </div>
      </form>

      {/* Cashout History */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap gap-1.5">
            {[
              ['all', 'All Time'],
              ['today', 'Today'],
              ['month', 'This Month'],
            ].map(([k, lbl]) => (
              <button
                key={k}
                type="button"
                onClick={() => setPeriodFilter(k as typeof periodFilter)}
                className={`rounded-lg border px-3 py-1.5 text-xs font-medium cursor-pointer ${
                  periodFilter === k
                    ? 'border-primary bg-primary text-primary-foreground'
                    : 'border-border bg-card text-muted-foreground'
                }`}
              >
                {lbl}
              </button>
            ))}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={typeFilter}
              onChange={(e) => setTypeFilter(e.target.value)}
              className="rounded-lg border border-border bg-card px-2.5 py-1.5 text-xs text-foreground"
            >
              <option value="all">All Cashout Types</option>
              {LAUNDRY_CASHOUT_TYPES.map((t) => (
                <option key={t.key} value={t.label}>
                  {t.label}
                </option>
              ))}
            </select>
            <div className="relative min-w-[200px]">
              <Search className="pointer-events-none absolute left-3 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search recipient, ref..."
                className="w-full rounded-lg border border-border bg-card pl-8 pr-3 py-1.5 text-xs text-foreground"
              />
            </div>
          </div>
        </div>

        <div className="overflow-x-auto rounded-xl border border-border bg-card">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-border bg-muted/40 text-[11px] font-semibold uppercase text-muted-foreground">
              <tr>
                <th className="px-4 py-3">Date</th>
                <th className="px-4 py-3">Type</th>
                <th className="px-4 py-3">Paid To</th>
                <th className="px-4 py-3">Reason / Ref</th>
                <th className="px-4 py-3">Account</th>
                <th className="px-4 py-3 text-right">Amount</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-10 text-center text-muted-foreground">
                    No laundry cashouts recorded yet.
                  </td>
                </tr>
              ) : (
                filtered.map((c) => {
                  const parsed = parseCashoutTag(c.description);
                  return (
                    <tr key={c.id} className="hover:bg-muted/20">
                      <td className="px-4 py-3 text-muted-foreground whitespace-nowrap">{formatDate(c.date)}</td>
                      <td className="px-4 py-3">
                        <span className="inline-flex rounded-full border border-border bg-muted/50 px-2 py-0.5 text-[10px] font-semibold text-foreground whitespace-nowrap">
                          {parsed.typeLabel}
                        </span>
                      </td>
                      <td className="px-4 py-3 font-semibold text-foreground">{c.vendor || '—'}</td>
                      <td className="px-4 py-3 text-muted-foreground max-w-[260px] truncate">{parsed.cleanDesc}</td>
                      <td className="px-4 py-3 text-muted-foreground whitespace-nowrap">
                        {accountNameById.get(c.moneyAccountId) || 'Cash'}
                      </td>
                      <td className="px-4 py-3 text-right font-bold text-rose-600 dark:text-rose-400 whitespace-nowrap">
                        -{formatMoney(c.amount, currency)}
                      </td>
                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => setVoucher(c)}
                            className="inline-flex items-center gap-1 rounded-md border border-border px-2 py-1 text-[11px] font-medium hover:bg-muted cursor-pointer"
                          >
                            <Printer className="size-3" />
                            Voucher
                          </button>
                          {user?.role === 'ceo' && (
                            <button
                              type="button"
                              onClick={() => handleDelete(c)}
                              title="Reverse / Delete cashout"
                              className="rounded-md border border-border p-1 text-muted-foreground hover:text-destructive cursor-pointer"
                            >
                              <Trash2 className="size-3.5" />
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
      </div>

      {/* Printable Cashout Voucher Modal */}
      {voucher && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs">
          <div className="w-full max-w-md rounded-2xl border border-border bg-card shadow-xl overflow-hidden">
            <div className="p-6 space-y-4 text-xs">
              <div className="flex items-start justify-between border-b border-border pb-3">
                <div>
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-primary">
                    {activeBusiness?.name || 'Laundry Service'}
                  </div>
                  <h2 className="text-lg font-bold text-foreground">Cashout Voucher</h2>
                </div>
                <span className="font-mono text-[11px] text-muted-foreground">{voucher.id}</span>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <div className="text-muted-foreground">Date</div>
                  <div className="font-semibold text-foreground">{formatDate(voucher.date)}</div>
                </div>
                <div>
                  <div className="text-muted-foreground">Account</div>
                  <div className="font-semibold text-foreground">
                    {accountNameById.get(voucher.moneyAccountId) || 'Cash'}
                  </div>
                </div>
                <div>
                  <div className="text-muted-foreground">Paid To</div>
                  <div className="font-semibold text-foreground">{voucher.vendor || '—'}</div>
                </div>
                <div>
                  <div className="text-muted-foreground">Cashout Type</div>
                  <div className="font-semibold text-foreground">
                    {parseCashoutTag(voucher.description).typeLabel}
                  </div>
                </div>
              </div>
              <div className="rounded-xl border border-border bg-muted/40 p-3">
                <div className="text-muted-foreground">Reason / Details</div>
                <div className="mt-0.5 font-medium text-foreground">
                  {parseCashoutTag(voucher.description).cleanDesc}
                </div>
              </div>
              <div className="flex items-center justify-between border-t border-border pt-3">
                <span className="font-semibold text-muted-foreground">Amount Paid Out</span>
                <span className="text-xl font-bold text-rose-600 dark:text-rose-400">
                  {formatMoney(voucher.amount, currency)}
                </span>
              </div>
              <div className="grid grid-cols-2 gap-6 pt-6 text-[10px] text-muted-foreground">
                <div className="border-t border-border pt-1">Authorized By</div>
                <div className="border-t border-border pt-1">Received By Signature</div>
              </div>
            </div>
            <div className="flex justify-end gap-2 border-t border-border bg-muted/30 px-6 py-3 print:hidden">
              <button
                type="button"
                onClick={() => setVoucher(null)}
                className="rounded-lg border border-border bg-card px-4 py-1.5 text-xs font-medium cursor-pointer"
              >
                Close
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-4 py-1.5 text-xs font-semibold text-primary-foreground cursor-pointer"
              >
                <Printer className="size-3.5" />
                Print Voucher
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

/* ============================================================================
   2. READY RACK & UNCOLLECTED PICKUP COUNTER (/laundry/ready-rack)
   ============================================================================ */
export function LaundryReadyRackPage() {
  const { workspace, activeBusiness, navigate, refreshWorkspace, toast } = useApp();
  const bizId = activeBusiness?.id || '';
  const currency = activeBusiness?.currency || 'GHS';
  const today = todayIso();

  const customers = useMemo(
    () => (workspace?.customers || []).filter((c) => c.businessId === bizId),
    [workspace?.customers, bizId]
  );

  const readyOrders = useMemo(
    () =>
      (workspace?.invoices || []).filter((i) => {
        if (i.businessId !== bizId || i.status === 'written_off') return false;
        const st = i.artworkStatus || '';
        return st === 'Ready for Pickup' || st === 'Out for Delivery';
      }),
    [workspace?.invoices, bizId]
  );

  const [search, setSearch] = useState('');
  const [ageFilter, setAgeFilter] = useState<'all' | 'fresh' | 'warn' | 'old' | 'overdue'>('all');
  const [payTarget, setPayTarget] = useState<Invoice | null>(null);
  const [busyId, setBusyId] = useState('');

  const buckets = useMemo(() => {
    let fresh = 0;
    let warn = 0;
    let old = 0;
    let overdue = 0;
    for (const inv of readyOrders) {
      const age = daysBetween(inv.deliveryDate || inv.issueDate || today, today);
      if (age <= 2) fresh += 1;
      else if (age <= 7) warn += 1;
      else if (age <= 14) old += 1;
      else overdue += 1;
    }
    return { fresh, warn, old, overdue };
  }, [readyOrders, today]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return readyOrders.filter((inv) => {
      const age = daysBetween(inv.deliveryDate || inv.issueDate || today, today);
      if (ageFilter === 'fresh' && age > 2) return false;
      if (ageFilter === 'warn' && (age <= 2 || age > 7)) return false;
      if (ageFilter === 'old' && (age <= 7 || age > 14)) return false;
      if (ageFilter === 'overdue' && age <= 14) return false;
      if (!q) return true;
      const cust = customers.find((c) => c.id === inv.customerId);
      return `${inv.jobReference || ''} ${inv.invoiceNumber} ${inv.customerName} ${cust?.phone || ''}`
        .toLowerCase()
        .includes(q);
    });
  }, [readyOrders, ageFilter, search, today, customers]);

  async function markCollected(inv: Invoice) {
    setBusyId(inv.id);
    try {
      await api.updateInvoice(inv.id, { artworkStatus: 'Collected / Delivered' });
      await refreshWorkspace();
      toast(`${inv.jobReference || inv.invoiceNumber} handed over & marked collected.`, 'success');
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Update failed.', 'error');
    } finally {
      setBusyId('');
    }
  }

  async function sendReminder(inv: Invoice) {
    const cust = customers.find((c) => c.id === inv.customerId);
    const phone = cust?.phone || '';
    if (!phone) {
      toast('No phone number found for this client.', 'error');
      return;
    }
    const bal = invoiceBalanceDue(inv);
    setBusyId(inv.id);
    try {
      const msg = `Hello ${inv.customerName}, friendly reminder that your clean laundry order ${inv.invoiceNumber}${
        inv.jobReference ? ` (Tag ${inv.jobReference})` : ''
      } is waiting on our pickup rack at ${activeBusiness?.name || 'our laundry'}.${
        bal > 0.01 ? ` Balance due: ${formatMoney(bal, currency)}.` : ''
      } Please pick up at your convenience!`;
      await api.sendBusinessSms(bizId, { phone, message: msg, kind: 'job_ready', invoiceId: inv.id });
      toast(`Pickup reminder sent to ${phone}.`, 'success');
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not send SMS.', 'error');
    } finally {
      setBusyId('');
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-foreground">Ready Rack &amp; Pickup Counter</h1>
          <p className="text-sm text-muted-foreground">
            Instant garment lookup by Bag/Tag #, phone, or name—plus shelf aging alerts for uncollected orders.
          </p>
        </div>
        <div className="relative min-w-[260px]">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <input
            type="text"
            autoFocus
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Scan / type Bag Tag #, phone, name..."
            className="w-full rounded-lg border border-primary/40 bg-card pl-9 pr-3 py-2 text-xs font-medium text-foreground focus:outline-none focus:ring-2 focus:ring-primary/30"
          />
        </div>
      </div>

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        {[
          { k: 'fresh', label: 'Fresh on Rack (0–2d)', val: buckets.fresh, cls: 'text-emerald-600 dark:text-emerald-400' },
          { k: 'warn', label: 'Reminder Due (3–7d)', val: buckets.warn, cls: 'text-amber-600 dark:text-amber-400' },
          { k: 'old', label: 'Uncollected (8–14d)', val: buckets.old, cls: 'text-orange-600 dark:text-orange-400' },
          { k: 'overdue', label: 'Overdue (14+ days)', val: buckets.overdue, cls: 'text-rose-600 dark:text-rose-400' },
        ].map((b) => (
          <button
            key={b.k}
            type="button"
            onClick={() => setAgeFilter((p) => (p === b.k ? 'all' : (b.k as typeof ageFilter)))}
            className={`rounded-xl border p-4 text-left transition cursor-pointer ${
              ageFilter === b.k ? 'border-primary bg-primary/5' : 'border-border bg-card hover:border-primary/40'
            }`}
          >
            <div className="text-xs font-medium text-muted-foreground">{b.label}</div>
            <div className={`mt-1 text-2xl font-bold ${b.cls}`}>{b.val}</div>
          </button>
        ))}
      </div>

      <div className="overflow-x-auto rounded-xl border border-border bg-card">
        <table className="w-full text-left text-xs">
          <thead className="border-b border-border bg-muted/40 text-[11px] font-semibold uppercase text-muted-foreground">
            <tr>
              <th className="px-4 py-3">Tag / Ticket #</th>
              <th className="px-4 py-3">Client &amp; Phone</th>
              <th className="px-4 py-3">Order Summary</th>
              <th className="px-4 py-3">Days on Rack</th>
              <th className="px-4 py-3 text-right">Balance Due</th>
              <th className="px-4 py-3 text-right">Counter Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {filtered.length === 0 ? (
              <tr>
                <td colSpan={6} className="px-4 py-10 text-center text-muted-foreground">
                  <Archive className="mx-auto mb-2 size-6 opacity-40" />
                  No ready garments waiting in this shelf view.
                </td>
              </tr>
            ) : (
              filtered.map((inv) => {
                const cust = customers.find((c) => c.id === inv.customerId);
                const age = Math.max(0, daysBetween(inv.deliveryDate || inv.issueDate || today, today));
                const bal = invoiceBalanceDue(inv);
                return (
                  <tr key={inv.id} className="hover:bg-muted/20">
                    <td className="px-4 py-3 whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => navigate(`/sales/invoices/${inv.id}`)}
                        className="inline-flex items-center gap-1 font-bold text-primary hover:underline cursor-pointer"
                      >
                        <Tag className="size-3" />
                        {inv.jobReference || inv.invoiceNumber}
                      </button>
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-semibold text-foreground">{inv.customerName}</div>
                      {cust?.phone && <div className="text-[11px] text-muted-foreground">{cust.phone}</div>}
                    </td>
                    <td className="px-4 py-3 text-muted-foreground max-w-[220px] truncate">
                      {inv.subject || `${inv.lines?.length || 0} garment/service item(s)`}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <span
                        className={`inline-flex rounded-full border px-2 py-0.5 text-[10px] font-semibold ${
                          age > 14
                            ? 'border-rose-500/30 bg-rose-500/15 text-rose-700 dark:text-rose-300'
                            : age > 2
                            ? 'border-amber-500/30 bg-amber-500/15 text-amber-800 dark:text-amber-300'
                            : 'border-emerald-500/30 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                        }`}
                      >
                        {age} {age === 1 ? 'day' : 'days'}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right font-semibold whitespace-nowrap">
                      {bal > 0.01 ? (
                        <span className="text-amber-600 dark:text-amber-400">{formatMoney(bal, currency)}</span>
                      ) : (
                        <span className="text-emerald-600 dark:text-emerald-400">Paid</span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          disabled={busyId === inv.id}
                          onClick={() => sendReminder(inv)}
                          className="rounded-md border border-border px-2 py-1 text-[11px] font-medium hover:bg-muted cursor-pointer"
                        >
                          Remind
                        </button>
                        {bal > 0.01 && (
                          <button
                            type="button"
                            onClick={() => setPayTarget(inv)}
                            className="rounded-md bg-emerald-600 px-2 py-1 text-[11px] font-semibold text-white hover:bg-emerald-700 cursor-pointer"
                          >
                            Pay
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={busyId === inv.id}
                          onClick={() => markCollected(inv)}
                          className="rounded-md bg-primary px-2.5 py-1 text-[11px] font-semibold text-primary-foreground hover:opacity-90 cursor-pointer"
                        >
                          Hand Over
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {payTarget && (
        <QuickCollectModal invoice={payTarget} onClose={() => setPayTarget(null)} onDone={refreshWorkspace} />
      )}
    </div>
  );
}

/* ============================================================================
   3. PICKUP & DELIVERY DISPATCH (/laundry/deliveries)
   ============================================================================ */
export function LaundryDeliveriesPage() {
  const { workspace, activeBusiness, navigate, refreshWorkspace, toast } = useApp();
  const bizId = activeBusiness?.id || '';
  const currency = activeBusiness?.currency || 'GHS';

  const customers = useMemo(
    () => (workspace?.customers || []).filter((c) => c.businessId === bizId),
    [workspace?.customers, bizId]
  );

  const deliveryOrders = useMemo(() => {
    return (workspace?.invoices || []).filter((inv) => {
      if (inv.businessId !== bizId || inv.status === 'written_off') return false;
      const st = inv.artworkStatus || '';
      const cust = customers.find((c) => c.id === inv.customerId);
      const isTaggedDelivery = /delivery|dispatch|pickup/i.test(`${inv.notes || ''} ${inv.subject || ''}`);
      return st === 'Out for Delivery' || isTaggedDelivery || Boolean(cust?.address && st === 'Ready for Pickup');
    });
  }, [workspace?.invoices, bizId, customers]);

  const [tab, setTab] = useState<'ready' | 'out' | 'delivered' | 'all'>('ready');
  const [autoSms, setAutoSms] = useState(true);
  const [payTarget, setPayTarget] = useState<Invoice | null>(null);
  const [busyId, setBusyId] = useState('');

  const filtered = useMemo(() => {
    return deliveryOrders.filter((inv) => {
      const st = inv.artworkStatus || 'Received / Tagged';
      if (tab === 'ready') return st === 'Ready for Pickup' || (st !== 'Out for Delivery' && st !== 'Collected / Delivered');
      if (tab === 'out') return st === 'Out for Delivery';
      if (tab === 'delivered') return st === 'Collected / Delivered';
      return true;
    });
  }, [deliveryOrders, tab]);

  async function dispatch(inv: Invoice) {
    setBusyId(inv.id);
    try {
      await api.updateInvoice(inv.id, { artworkStatus: 'Out for Delivery' });
      const cust = customers.find((c) => c.id === inv.customerId);
      if (autoSms && cust?.phone) {
        const bal = invoiceBalanceDue(inv);
        await api.sendBusinessSms(bizId, {
          phone: cust.phone,
          message: `Hello ${inv.customerName}, your fresh laundry order ${inv.invoiceNumber}${
            inv.jobReference ? ` (Tag ${inv.jobReference})` : ''
          } from ${activeBusiness?.name || 'our laundry'} is now OUT FOR DELIVERY.${
            bal > 0.01 ? ` Amount due on delivery: ${formatMoney(bal, currency)}.` : ''
          } Please keep your phone reachable!`,
          kind: 'delivery',
          invoiceId: inv.id,
        }).catch(() => {});
      }
      await refreshWorkspace();
      toast(`${inv.jobReference || inv.invoiceNumber} dispatched out for delivery.`, 'success');
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not dispatch order.', 'error');
    } finally {
      setBusyId('');
    }
  }

  async function markDelivered(inv: Invoice) {
    setBusyId(inv.id);
    try {
      await api.updateInvoice(inv.id, { artworkStatus: 'Collected / Delivered' });
      await refreshWorkspace();
      toast(`${inv.jobReference || inv.invoiceNumber} marked delivered.`, 'success');
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not update order.', 'error');
    } finally {
      setBusyId('');
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-foreground">Pickup &amp; Delivery Dispatch</h1>
          <p className="text-sm text-muted-foreground">
            Manage home &amp; office laundry drop-offs, cash-on-delivery balances, rider SMS alerts, and delivery payouts.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <label className="inline-flex items-center gap-2 rounded-lg border border-border bg-card px-3 py-2 text-xs font-medium cursor-pointer">
            <input type="checkbox" checked={autoSms} onChange={(e) => setAutoSms(e.target.checked)} />
            Auto-SMS on dispatch
          </label>
          <button
            type="button"
            onClick={() => navigate('/laundry/cashout?type=rider_payout')}
            className="inline-flex items-center gap-1.5 rounded-lg border border-primary/40 bg-primary/10 px-3 py-2 text-xs font-semibold text-primary hover:bg-primary/15 cursor-pointer"
          >
            <Banknote className="size-3.5" />
            Rider Cashout
          </button>
        </div>
      </div>

      <div className="flex flex-wrap gap-2">
        {[
          ['ready', 'Ready to Dispatch'],
          ['out', 'Out for Delivery'],
          ['delivered', 'Delivered'],
          ['all', 'All Delivery Orders'],
        ].map(([k, lbl]) => (
          <button
            key={k}
            type="button"
            onClick={() => setTab(k as typeof tab)}
            className={`rounded-lg border px-3.5 py-1.5 text-xs font-semibold cursor-pointer ${
              tab === k ? 'border-primary bg-primary text-primary-foreground' : 'border-border bg-card text-muted-foreground'
            }`}
          >
            {lbl}
          </button>
        ))}
      </div>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
        {filtered.length === 0 ? (
          <div className="col-span-full rounded-xl border border-border bg-card p-10 text-center text-xs text-muted-foreground">
            <Truck className="mx-auto mb-2 size-6 opacity-40" />
            No delivery orders in this queue. Tag any order with &ldquo;Home Delivery&rdquo; or add a client address to see it here.
          </div>
        ) : (
          filtered.map((inv) => {
            const cust = customers.find((c) => c.id === inv.customerId);
            const bal = invoiceBalanceDue(inv);
            const st = inv.artworkStatus || 'Received / Tagged';
            return (
              <div key={inv.id} className="rounded-xl border border-border bg-card p-4 space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <button
                      type="button"
                      onClick={() => navigate(`/sales/invoices/${inv.id}`)}
                      className="text-xs font-bold text-primary hover:underline cursor-pointer"
                    >
                      {inv.jobReference || inv.invoiceNumber}
                    </button>
                    <div className="text-sm font-semibold text-foreground">{inv.customerName}</div>
                  </div>
                  <span className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${statusBadgeTone(st)}`}>
                    {st}
                  </span>
                </div>
                <div className="space-y-1 text-xs text-muted-foreground">
                  <div className="flex items-start gap-1.5">
                    <MapPin className="mt-0.5 size-3.5 shrink-0 text-primary" />
                    <span>
                      {cust?.address || 'Confirm address with client'}
                      {cust?.ghanaPostGps ? ` · ${cust.ghanaPostGps}` : ''}
                    </span>
                  </div>
                  {cust?.phone && (
                    <a href={`tel:${cust.phone}`} className="inline-flex items-center gap-1.5 text-primary hover:underline">
                      <Phone className="size-3.5" />
                      {cust.phone}
                    </a>
                  )}
                </div>
                <div className="flex items-center justify-between border-t border-border pt-2.5 text-xs">
                  {bal > 0.01 ? (
                    <span className="font-bold text-amber-600 dark:text-amber-400">
                      COD: {formatMoney(bal, currency)}
                    </span>
                  ) : (
                    <span className="font-semibold text-emerald-600 dark:text-emerald-400">Prepaid ✓</span>
                  )}
                  <div className="flex gap-1.5">
                    {bal > 0.01 && (
                      <button
                        type="button"
                        onClick={() => setPayTarget(inv)}
                        className="rounded-md border border-emerald-500/40 px-2 py-1 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/10 cursor-pointer"
                      >
                        Collect
                      </button>
                    )}
                    {st !== 'Out for Delivery' && st !== 'Collected / Delivered' && (
                      <button
                        type="button"
                        disabled={busyId === inv.id}
                        onClick={() => dispatch(inv)}
                        className="rounded-md bg-indigo-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-indigo-700 cursor-pointer"
                      >
                        Dispatch
                      </button>
                    )}
                    {st === 'Out for Delivery' && (
                      <button
                        type="button"
                        disabled={busyId === inv.id}
                        onClick={() => markDelivered(inv)}
                        className="rounded-md bg-emerald-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-emerald-700 cursor-pointer"
                      >
                        Delivered
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>

      {payTarget && (
        <QuickCollectModal invoice={payTarget} onClose={() => setPayTarget(null)} onDone={refreshWorkspace} />
      )}
    </div>
  );
}

/* ============================================================================
   4. CORPORATE, HOTEL & SUBSCRIPTION ACCOUNTS (/laundry/contracts)
   ============================================================================ */
export function LaundryContractsPage() {
  const { workspace, activeBusiness, navigate, refreshWorkspace, toast } = useApp();
  const bizId = activeBusiness?.id || '';
  const currency = activeBusiness?.currency || 'GHS';

  const accounts = useMemo(() => {
    return (workspace?.customers || []).filter((c) => {
      if (c.businessId !== bizId) return false;
      return (
        c.partyType === 'organization' ||
        /hotel|guesthouse|corporate|office|school|hostel|hospital|clinic|vip|subscription|regular/i.test(
          c.customerType || ''
        )
      );
    });
  }, [workspace?.customers, bizId]);

  const invoices = useMemo(
    () => (workspace?.invoices || []).filter((i) => i.businessId === bizId),
    [workspace?.invoices, bizId]
  );

  const [addOpen, setAddOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [form, setForm] = useState({
    name: '',
    customerType: 'Hotel / Guesthouse',
    contactPerson: '',
    phone: '',
    address: '',
    debtLimit: '2000',
  });

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    if (!form.name.trim()) return;
    setBusy(true);
    try {
      await api.createCustomer({
        businessId: bizId,
        name: form.name.trim(),
        partyType: /household|vip/i.test(form.customerType) ? 'individual' : 'organization',
        customerType: form.customerType,
        contactPerson: form.contactPerson.trim(),
        phone: form.phone.trim(),
        address: form.address.trim(),
        debtLimit: Number(form.debtLimit || 0),
      });
      setAddOpen(false);
      setForm({ name: '', customerType: 'Hotel / Guesthouse', contactPerson: '', phone: '', address: '', debtLimit: '2000' });
      await refreshWorkspace();
      toast('Contract / recurring laundry account created.', 'success');
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not create account.', 'error');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-foreground">Corporate, Hotel &amp; Regular Accounts</h1>
          <p className="text-sm text-muted-foreground">
            Track bulk linen contracts, office uniforms, hostels, hospitals, and VIP/subscription laundry clients.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setAddOpen(true)}
          className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground hover:opacity-90 cursor-pointer"
        >
          <Plus className="size-4" />
          New Contract Account
        </button>
      </div>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
        {accounts.length === 0 ? (
          <div className="col-span-full rounded-xl border border-border bg-card p-10 text-center text-xs text-muted-foreground">
            <Building2 className="mx-auto mb-2 size-6 opacity-40" />
            No corporate, hotel, or VIP laundry accounts yet. Click &ldquo;New Contract Account&rdquo; to add one.
          </div>
        ) : (
          accounts.map((acc) => {
            const custInvs = invoices.filter((i) => i.customerId === acc.id);
            const activeCount = custInvs.filter((i) => (i.artworkStatus || '') !== 'Collected / Delivered' && i.status !== 'written_off').length;
            const totalBilled = round2(custInvs.reduce((s, i) => s + Number(i.total || 0), 0));
            return (
              <div key={acc.id} className="rounded-xl border border-border bg-card p-4 space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="text-sm font-bold text-foreground">{acc.name}</div>
                    <div className="text-[11px] font-medium text-primary">{acc.customerType || 'Corporate'}</div>
                  </div>
                  <span className="rounded-full border border-border bg-muted/50 px-2 py-0.5 text-[10px] font-semibold">
                    {activeCount} active
                  </span>
                </div>
                <div className="space-y-0.5 text-xs text-muted-foreground">
                  {acc.contactPerson && <div>Contact: {acc.contactPerson}</div>}
                  {acc.phone && <div>{acc.phone}</div>}
                  {acc.address && <div className="truncate">{acc.address}</div>}
                </div>
                <div className="grid grid-cols-3 gap-2 rounded-lg border border-border bg-muted/30 p-2.5 text-[11px]">
                  <div>
                    <div className="text-muted-foreground">Lifetime</div>
                    <div className="font-bold text-foreground">{formatMoney(totalBilled, currency)}</div>
                  </div>
                  <div>
                    <div className="text-muted-foreground">Owed</div>
                    <div className="font-bold text-amber-600 dark:text-amber-400">{formatMoney(acc.balance || 0, currency)}</div>
                  </div>
                  <div>
                    <div className="text-muted-foreground">Credit</div>
                    <div className="font-bold text-emerald-600 dark:text-emerald-400">{formatMoney(acc.creditBalance || 0, currency)}</div>
                  </div>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    onClick={() => navigate('/sales/invoices/new')}
                    className="rounded-md bg-primary px-2.5 py-1 text-[11px] font-semibold text-primary-foreground cursor-pointer"
                  >
                    + Order
                  </button>
                  <button
                    type="button"
                    onClick={() => navigate('/sales/quotations/new')}
                    className="rounded-md border border-border px-2.5 py-1 text-[11px] font-medium hover:bg-muted cursor-pointer"
                  >
                    Quote
                  </button>
                  <button
                    type="button"
                    onClick={() => navigate(`/sales/statements?customer=${encodeURIComponent(acc.id)}`)}
                    className="rounded-md border border-border px-2.5 py-1 text-[11px] font-medium hover:bg-muted cursor-pointer"
                  >
                    Statement
                  </button>
                </div>
              </div>
            );
          })
        )}
      </div>

      {addOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs">
          <form onSubmit={handleCreate} className="w-full max-w-md rounded-2xl border border-border bg-card shadow-xl">
            <div className="flex items-center justify-between border-b border-border px-5 py-4">
              <h2 className="text-base font-bold text-foreground">New Contract / Regular Account</h2>
              <button type="button" onClick={() => setAddOpen(false)} className="rounded p-1 hover:bg-muted cursor-pointer">
                <X className="size-4" />
              </button>
            </div>
            <div className="space-y-3 p-5 text-xs">
              <label className="block space-y-1">
                <span className="font-medium text-foreground">Account / Hotel / Client Name *</span>
                <input required value={form.name} onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))} className="w-full rounded-lg border border-border bg-background px-3 py-2 text-foreground" />
              </label>
              <div className="grid grid-cols-2 gap-3">
                <label className="block space-y-1">
                  <span className="font-medium text-foreground">Account Type</span>
                  <select value={form.customerType} onChange={(e) => setForm((p) => ({ ...p, customerType: e.target.value }))} className="w-full rounded-lg border border-border bg-background px-3 py-2 text-foreground">
                    {LAUNDRY_CUSTOMER_TYPES.filter((t) => t !== 'Walk-In').map((t) => (
                      <option key={t} value={t}>
                        {t}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="block space-y-1">
                  <span className="font-medium text-foreground">Credit Limit ({currency})</span>
                  <input type="number" min="0" value={form.debtLimit} onChange={(e) => setForm((p) => ({ ...p, debtLimit: e.target.value }))} className="w-full rounded-lg border border-border bg-background px-3 py-2 text-foreground" />
                </label>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <label className="block space-y-1">
                  <span className="font-medium text-foreground">Contact Person</span>
                  <input value={form.contactPerson} onChange={(e) => setForm((p) => ({ ...p, contactPerson: e.target.value }))} className="w-full rounded-lg border border-border bg-background px-3 py-2 text-foreground" />
                </label>
                <label className="block space-y-1">
                  <span className="font-medium text-foreground">Phone</span>
                  <input value={form.phone} onChange={(e) => setForm((p) => ({ ...p, phone: e.target.value }))} className="w-full rounded-lg border border-border bg-background px-3 py-2 text-foreground" />
                </label>
              </div>
              <label className="block space-y-1">
                <span className="font-medium text-foreground">Pickup / Delivery Address</span>
                <input value={form.address} onChange={(e) => setForm((p) => ({ ...p, address: e.target.value }))} className="w-full rounded-lg border border-border bg-background px-3 py-2 text-foreground" />
              </label>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setAddOpen(false)} className="rounded-lg border border-border px-4 py-2 font-medium cursor-pointer">
                  Cancel
                </button>
                <button type="submit" disabled={busy} className="rounded-lg bg-primary px-4 py-2 font-semibold text-primary-foreground cursor-pointer">
                  {busy ? 'Saving...' : 'Create Account'}
                </button>
              </div>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

/* ============================================================================
   5. GARMENT CLAIMS, DAMAGE & RE-WASH LOG (/laundry/claims)
   ============================================================================ */
export function LaundryClaimsPage() {
  const { workspace, activeBusiness, navigate, refreshWorkspace, toast } = useApp();
  const bizId = activeBusiness?.id || '';

  const invoices = useMemo(
    () => (workspace?.invoices || []).filter((i) => i.businessId === bizId),
    [workspace?.invoices, bizId]
  );

  const flagged = useMemo(
    () =>
      invoices.filter((i) =>
        /\[CLAIM\]|re-wash|rewash|missing|damaged|torn|burn|stain issue|lost item|claim/i.test(i.notes || '')
      ),
    [invoices]
  );

  const [logOpen, setLogOpen] = useState(false);
  const [targetInvId, setTargetInvId] = useState(invoices[0]?.id || '');
  const [issueType, setIssueType] = useState('Re-Wash Needed');
  const [detail, setDetail] = useState('');
  const [busyId, setBusyId] = useState('');

  async function logClaim(e: React.FormEvent) {
    e.preventDefault();
    const inv = invoices.find((i) => i.id === targetInvId);
    if (!inv || !detail.trim()) return;
    setBusyId(inv.id);
    try {
      const entry = `[CLAIM: ${issueType} · ${todayIso()}] ${detail.trim()}`;
      const nextNotes = inv.notes ? `${inv.notes}, ${entry}` : entry;
      await api.updateInvoice(inv.id, { notes: nextNotes });
      setLogOpen(false);
      setDetail('');
      await refreshWorkspace();
      toast(`Claim logged on ${inv.jobReference || inv.invoiceNumber}.`, 'success');
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not log claim.', 'error');
    } finally {
      setBusyId('');
    }
  }

  async function sendToRewash(inv: Invoice) {
    setBusyId(inv.id);
    try {
      await api.updateInvoice(inv.id, { artworkStatus: 'Washing' });
      await refreshWorkspace();
      toast(`${inv.jobReference || inv.invoiceNumber} sent back to Washing for free re-wash.`, 'success');
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Update failed.', 'error');
    } finally {
      setBusyId('');
    }
  }

  async function markResolved(inv: Invoice) {
    setBusyId(inv.id);
    try {
      const nextNotes = `${inv.notes || ''} [RESOLVED ${todayIso()}]`.trim();
      await api.updateInvoice(inv.id, { notes: nextNotes });
      await refreshWorkspace();
      toast(`Claim on ${inv.jobReference || inv.invoiceNumber} marked resolved.`, 'success');
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Update failed.', 'error');
    } finally {
      setBusyId('');
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-foreground">Garment Claims &amp; Re-Wash Log</h1>
          <p className="text-sm text-muted-foreground">
            Track missing items, damage complaints, stubborn stain re-washes, and link directly to customer refund cashouts.
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            setTargetInvId(invoices[0]?.id || '');
            setLogOpen(true);
          }}
          className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground hover:opacity-90 cursor-pointer"
        >
          <Plus className="size-4" />
          Log Claim / Re-Wash
        </button>
      </div>

      <div className="overflow-x-auto rounded-xl border border-border bg-card">
        <table className="w-full text-left text-xs">
          <thead className="border-b border-border bg-muted/40 text-[11px] font-semibold uppercase text-muted-foreground">
            <tr>
              <th className="px-4 py-3">Tag / Ticket #</th>
              <th className="px-4 py-3">Client</th>
              <th className="px-4 py-3">Issue &amp; Notes</th>
              <th className="px-4 py-3">Current Stage</th>
              <th className="px-4 py-3 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {flagged.length === 0 ? (
              <tr>
                <td colSpan={5} className="px-4 py-10 text-center text-muted-foreground">
                  <ShieldAlert className="mx-auto mb-2 size-6 opacity-40" />
                  No open garment claims or re-wash tickets.
                </td>
              </tr>
            ) : (
              flagged.map((inv) => {
                const resolved = /\[RESOLVED/i.test(inv.notes || '');
                return (
                  <tr key={inv.id} className="hover:bg-muted/20">
                    <td className="px-4 py-3 whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => navigate(`/sales/invoices/${inv.id}`)}
                        className="font-semibold text-primary hover:underline cursor-pointer"
                      >
                        {inv.jobReference || inv.invoiceNumber}
                      </button>
                    </td>
                    <td className="px-4 py-3 font-medium text-foreground">{inv.customerName}</td>
                    <td className="px-4 py-3 text-muted-foreground max-w-md">
                      {inv.notes}
                      {resolved && (
                        <span className="ml-2 rounded bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-700 dark:text-emerald-300">
                          Resolved
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <span className={`inline-flex rounded-full border px-2 py-0.5 text-[10px] font-semibold ${statusBadgeTone(inv.artworkStatus)}`}>
                        {inv.artworkStatus || 'Received / Tagged'}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          disabled={busyId === inv.id}
                          onClick={() => sendToRewash(inv)}
                          className="inline-flex items-center gap-1 rounded-md border border-sky-500/40 px-2 py-1 text-[11px] font-medium text-sky-700 dark:text-sky-300 hover:bg-sky-500/10 cursor-pointer"
                        >
                          <RotateCcw className="size-3" />
                          Re-Wash
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            navigate(
                              `/laundry/cashout?type=customer_refund&recipient=${encodeURIComponent(
                                inv.customerName
                              )}&ticket=${encodeURIComponent(inv.invoiceNumber)}`
                            )
                          }
                          className="rounded-md border border-rose-500/40 px-2 py-1 text-[11px] font-medium text-rose-600 hover:bg-rose-500/10 cursor-pointer"
                        >
                          Refund
                        </button>
                        {!resolved && (
                          <button
                            type="button"
                            disabled={busyId === inv.id}
                            onClick={() => markResolved(inv)}
                            className="rounded-md bg-emerald-600 px-2 py-1 text-[11px] font-semibold text-white hover:bg-emerald-700 cursor-pointer"
                          >
                            Resolve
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

      {logOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs">
          <form onSubmit={logClaim} className="w-full max-w-md rounded-2xl border border-border bg-card shadow-xl">
            <div className="flex items-center justify-between border-b border-border px-5 py-4">
              <h2 className="text-base font-bold text-foreground">Log Garment Claim / Re-Wash</h2>
              <button type="button" onClick={() => setLogOpen(false)} className="rounded p-1 hover:bg-muted cursor-pointer">
                <X className="size-4" />
              </button>
            </div>
            <div className="space-y-3 p-5 text-xs">
              <label className="block space-y-1">
                <span className="font-medium text-foreground">Order Ticket</span>
                <select
                  required
                  value={targetInvId}
                  onChange={(e) => setTargetInvId(e.target.value)}
                  className="w-full rounded-lg border border-border bg-background px-3 py-2 text-foreground"
                >
                  {invoices.map((i) => (
                    <option key={i.id} value={i.id}>
                      {i.jobReference ? `${i.jobReference} · ` : ''}
                      {i.invoiceNumber} — {i.customerName}
                    </option>
                  ))}
                </select>
              </label>
              <label className="block space-y-1">
                <span className="font-medium text-foreground">Issue Type</span>
                <select value={issueType} onChange={(e) => setIssueType(e.target.value)} className="w-full rounded-lg border border-border bg-background px-3 py-2 text-foreground">
                  <option>Re-Wash Needed</option>
                  <option>Stubborn Stain</option>
                  <option>Missing Item</option>
                  <option>Garment Damage / Tear</option>
                  <option>Color Bleed</option>
                  <option>Pressing / Burn Mark</option>
                </select>
              </label>
              <label className="block space-y-1">
                <span className="font-medium text-foreground">Details *</span>
                <textarea
                  rows={3}
                  required
                  value={detail}
                  onChange={(e) => setDetail(e.target.value)}
                  placeholder="Describe the garment and issue..."
                  className="w-full rounded-lg border border-border bg-background px-3 py-2 text-foreground"
                />
              </label>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setLogOpen(false)} className="rounded-lg border border-border px-4 py-2 font-medium cursor-pointer">
                  Cancel
                </button>
                <button type="submit" disabled={Boolean(busyId)} className="rounded-lg bg-primary px-4 py-2 font-semibold text-primary-foreground cursor-pointer">
                  Log Claim
                </button>
              </div>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
