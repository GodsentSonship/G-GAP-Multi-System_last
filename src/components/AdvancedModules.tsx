import React, { useEffect, useMemo, useState } from 'react';
import {
  BookOpenCheck,
  CalendarCheck,
  CheckCircle2,
  Clock,
  CloudOff,
  Copy,
  ExternalLink,
  FileSignature,
  Gift,
  Landmark,
  RefreshCw,
  Smartphone,
  Trash2,
  UserCheck,
  Wallet,
  Wifi,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { api } from '../lib/api';
import { computeEmployeeAttendanceForPeriod } from '../lib/attendance';
import { exportCsv, formatDate, formatDateTime, formatMoney } from '../lib/format';
import { readOutbox, removeOutboxItem, writeOutbox, type OutboxItem } from '../lib/outbox';
import { ClockTimerSettingsPanel } from './ClockTimerSettingsPanel';

export function LiquidityPage() {
  const { workspace, activeBusiness, navigate } = useApp();
  const businesses = workspace?.businesses || [];
  const allAccounts = workspace?.moneyAccounts || [];
  const bizId = activeBusiness?.id || '';
  const currency = activeBusiness?.currency || 'GHS';
  const bizAccounts = allAccounts.filter((a) => a.businessId === bizId);
  const bizInvoices = (workspace?.invoices || []).filter((i) => i.businessId === bizId);
  const bizLoans = (workspace?.businessLoans || []).filter(
    (l) => l.businessId === bizId && l.status === 'active'
  );
  const pendingPoTotal = (workspace?.purchaseOrders || [])
    .filter((p) => p.businessId === bizId && p.status === 'ordered')
    .reduce((s, p) => s + Number(p.totalAmount || 0), 0);

  const groupTotal = allAccounts.reduce((s, a) => s + a.balance, 0);
  const bizTotal = bizAccounts.reduce((s, a) => s + a.balance, 0);
  const byKind = useMemo(() => {
    const sums = { cash: 0, momo: 0, bank: 0 };
    for (const a of bizAccounts) {
      sums[a.kind] += a.balance;
    }
    return sums;
  }, [bizAccounts]);
  const groupByKind = useMemo(() => {
    const sums = { cash: 0, momo: 0, bank: 0 };
    for (const a of allAccounts) {
      sums[a.kind] += a.balance;
    }
    return sums;
  }, [allAccounts]);

  const receivables = bizInvoices.reduce(
    (s, inv) => s + Math.max(0, Number(inv.total || 0) - Number(inv.paidAmount || 0)),
    0
  );
  const loanLiabilities = bizLoans.reduce((s, l) => s + Number(l.balanceRemaining || 0), 0);
  const totalShortTermObligations = loanLiabilities + pendingPoTotal;
  const netLiquidPosition = bizTotal + receivables - totalShortTermObligations;
  const quickRatio =
    totalShortTermObligations > 0
      ? (bizTotal + receivables) / totalShortTermObligations
      : null;

  const liquidityBreakdown = [
    {
      label: 'Cash on Hand (Desk / Vault)',
      amount: byKind.cash,
      meaning:
        'Physical cedis/notes currently sitting in your cash drawers, till, or petty cash box. Immediately spendable for day-to-day walk-in expenses without withdrawal fees.',
      tone: 'text-foreground',
    },
    {
      label: 'Mobile Money Float & Wallets',
      amount: byKind.momo,
      meaning:
        'Electronic cash held in MTN MoMo, Telecel Cash, or AT Money wallets belonging to this business. Used for instant supplier payouts (*171#), staff salaries, and collecting customer payments.',
      tone: 'text-foreground',
    },
    {
      label: 'Bank Account Balances',
      amount: byKind.bank,
      meaning:
        'Cleared funds sitting in commercial bank accounts. Best reserved for major restocking, taxes (GRA/SSNIT), loan repayments, and emergency reserves.',
      tone: 'text-foreground',
    },
    {
      label: 'Total Available Liquid Cash',
      amount: bizTotal,
      meaning:
        'The combined sum of Cash on Hand + MoMo Wallets + Bank Accounts. This is the exact amount of real money the business can spend right now.',
      tone: 'text-primary font-bold',
    },
    {
      label: 'Accounts Receivable (Unpaid Customer Invoices)',
      amount: receivables,
      meaning:
        'Money customers legally owe you for completed or billed work that has not yet been collected. It strengthens your position once collected, so follow up promptly on overdue debtors.',
      tone: 'text-foreground',
    },
    {
      label: 'Active Loans & Short-Term Payables',
      amount: -totalShortTermObligations,
      meaning:
        `Outstanding principal/balance on active business loans (${formatMoney(loanLiabilities, currency)}) plus unreceived open purchase orders (${formatMoney(pendingPoTotal, currency)}). Money committed to creditors.`,
      tone: totalShortTermObligations > 0 ? 'text-destructive' : 'text-muted-foreground',
    },
    {
      label: 'Net Liquid Position',
      amount: netLiquidPosition,
      meaning:
        'Formula: (Available Cash + Unpaid Customer Invoices) minus (Active Loans & Payables). A positive figure means the business can comfortably cover all recorded obligations; a negative figure warns of a cash crunch.',
      tone: netLiquidPosition >= 0 ? 'text-emerald-700 font-bold' : 'text-destructive font-bold',
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight flex items-center gap-2">
            <Landmark className="size-6 text-primary" />
            Cash &amp; Liquidity Position
          </h1>
          <p className="text-sm text-muted-foreground">
            Live cash desk, Mobile Money wallet, and bank treasury with plain-English explanations for management decisions.
          </p>
        </div>
        <button
          type="button"
          onClick={() => navigate('/finance/closing')}
          className="min-h-[40px] rounded-md border border-border bg-card px-4 text-sm font-medium hover:bg-secondary cursor-pointer"
        >
          Daily closing sheet →
        </button>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border border-primary/25 bg-primary/5 p-5 space-y-1">
          <div className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Group Liquidity</div>
          <div className="text-2xl font-bold text-primary tabular-nums">{formatMoney(groupTotal)}</div>
          <p className="text-xs text-muted-foreground">
            Combined cash across all {allAccounts.length} accounts in every G&apos;GAP subsidiary.
          </p>
        </div>
        <div className="rounded-xl border border-border bg-card p-5 space-y-1">
          <div className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
            {activeBusiness?.name || 'Active business'}
          </div>
          <div className="text-2xl font-semibold tabular-nums">{formatMoney(bizTotal, currency)}</div>
          <p className="text-xs text-muted-foreground">
            Immediately spendable cash ({bizAccounts.length} local accounts) before collecting debtors.
          </p>
        </div>
        <div className="rounded-xl border border-border bg-card p-5 space-y-1">
          <div className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Net Liquid Position</div>
          <div className={`text-2xl font-semibold tabular-nums ${netLiquidPosition >= 0 ? 'text-emerald-700' : 'text-destructive'}`}>
            {formatMoney(netLiquidPosition, currency)}
          </div>
          <p className="text-xs text-muted-foreground">
            Cash + receivables minus loans &amp; open POs. Shows true solvency buffer.
          </p>
        </div>
        <div className="rounded-xl border border-border bg-card p-5 space-y-1">
          <div className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Quick Ratio</div>
          <div className="text-2xl font-semibold tabular-nums">
            {quickRatio === null ? 'Debt-Free' : `${quickRatio.toFixed(2)}×`}
          </div>
          <p className="text-xs text-muted-foreground">
            {quickRatio === null
              ? 'No active loan or PO obligations recorded.'
              : quickRatio >= 1
                ? 'Healthy (≥ 1.0×): liquid assets cover obligations.'
                : 'Caution (< 1.0×): collect receivables or reduce debt.'}
          </p>
        </div>
      </div>

      {/* Plain-English Line-Item Breakdown */}
      <div className="rounded-xl border border-border bg-card overflow-hidden">
        <div className="border-b border-border px-4 py-3">
          <h2 className="text-sm font-semibold">Plain-English Liquidity Guide ({activeBusiness?.name})</h2>
          <p className="text-xs text-muted-foreground">
            Every figure below is explained in simple terms so you can see exactly where money sits and what it means.
          </p>
        </div>
        <div className="divide-y divide-border">
          {liquidityBreakdown.map((item) => (
            <div key={item.label} className="flex flex-col sm:flex-row sm:items-start justify-between gap-2 px-4 py-3.5">
              <div className="space-y-0.5 max-w-2xl">
                <div className="text-sm font-semibold text-foreground">{item.label}</div>
                <p className="text-xs text-muted-foreground leading-relaxed">{item.meaning}</p>
              </div>
              <div className={`text-base font-semibold tabular-nums whitespace-nowrap ${item.tone}`}>
                {item.amount < 0 ? `−${formatMoney(Math.abs(item.amount), currency)}` : formatMoney(item.amount, currency)}
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Group Accounts Breakdown */}
      <div className="rounded-xl border border-border bg-card overflow-x-auto">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-4 py-3">
          <h2 className="text-sm font-semibold">All Group Cash, MoMo &amp; Bank Accounts</h2>
          <span className="text-xs text-muted-foreground tabular-nums">
            Group Totals — Cash {formatMoney(groupByKind.cash)} · MoMo {formatMoney(groupByKind.momo)} · Bank {formatMoney(groupByKind.bank)}
          </span>
        </div>
        <table className="w-full text-sm">
          <thead className="bg-muted/50 text-xs text-muted-foreground">
            <tr>
              <th className="px-4 py-3 text-left font-medium">Business</th>
              <th className="px-4 py-3 text-left font-medium">Account Name</th>
              <th className="px-4 py-3 text-left font-medium">Provider / Kind</th>
              <th className="px-4 py-3 text-left font-medium">Account #</th>
              <th className="px-4 py-3 text-right font-medium">Available Balance</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {allAccounts.map((acc) => {
              const biz = businesses.find((b) => b.id === acc.businessId);
              return (
                <tr key={acc.id} className={acc.businessId === activeBusiness?.id ? 'bg-primary/5' : ''}>
                  <td className="px-4 py-3 font-medium">{biz?.name || 'Group'}</td>
                  <td className="px-4 py-3">{acc.name}</td>
                  <td className="px-4 py-3 text-xs text-muted-foreground uppercase">
                    {acc.provider} · {acc.kind}
                  </td>
                  <td className="px-4 py-3 font-mono text-xs">{acc.accountNumber}</td>
                  <td className="px-4 py-3 text-right font-semibold tabular-nums text-primary">
                    {formatMoney(acc.balance, biz?.currency)}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function MomoReportPage() {
  const { workspace, activeBusiness, navigate } = useApp();
  const bizId = activeBusiness?.id || '';
  const isMomoBiz = activeBusiness?.industry === 'mobile_money_services';
  const balances = (workspace?.momoBalances || []).filter((m) => m.businessId === bizId);
  const journal = (workspace?.momoJournal || []).filter((j) => j.businessId === bizId);

  if (!isMomoBiz) {
    return (
      <div className="rounded-xl border border-border bg-card p-8 text-center space-y-3">
        <Smartphone className="mx-auto size-8 text-muted-foreground" />
        <h1 className="text-lg font-semibold">MoMo Operations &amp; Commissions Only Available for Mobile Money Businesses</h1>
        <p className="text-sm text-muted-foreground max-w-md mx-auto">
          {activeBusiness?.name || 'This business'} is not registered under Mobile Money Services. Switch to a Mobile Money Services business in the top bar to view MoMo float and commission reports.
        </p>
        <button
          type="button"
          onClick={() => navigate('/reports')}
          className="h-9 rounded-md border border-border px-4 text-xs font-medium hover:bg-secondary cursor-pointer"
        >
          Open Reports Centre
        </button>
      </div>
    );
  }

  const totalCommission =
    balances.reduce((s, b) => s + b.commissionEarned, 0) +
    journal.filter((j) => j.category === 'commission').reduce((s, j) => s + j.amount, 0);
  const capitalAdded = journal
    .filter((j) => j.category === 'starting_capital' || j.category === 'added_capital')
    .reduce((s, j) => s + j.amount, 0);
  const latestClosing = balances[0] ? balances[0].closingCash + balances[0].closingFloat : 0;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight flex items-center gap-2">
            <Smartphone className="size-6 text-primary" />
            MoMo Operations &amp; Commission Report
          </h1>
          <p className="text-sm text-muted-foreground">
            Float velocity, commissions earned, and capital movements for {activeBusiness?.name}.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => navigate('/finance/journal')}
            className="min-h-[40px] rounded-md border border-border bg-card px-3.5 text-xs font-medium hover:bg-secondary cursor-pointer"
          >
            Open MoMo Journal
          </button>
          <button
            type="button"
            onClick={() =>
              exportCsv(
                'ggap-momo-report.csv',
                ['Date', 'Network', 'Opening Cash', 'Opening Float', 'Closing Cash', 'Closing Float', 'Commission'],
                balances.map((b) => [
                  b.date,
                  b.network,
                  b.openingCash,
                  b.openingFloat,
                  b.closingCash,
                  b.closingFloat,
                  b.commissionEarned,
                ])
              )
            }
            className="min-h-[40px] rounded-md bg-primary px-4 text-xs font-medium text-primary-foreground cursor-pointer"
          >
            Export CSV
          </button>
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        <div className="rounded-xl border border-border bg-card p-5">
          <div className="text-xs text-muted-foreground">Total Commissions Earned</div>
          <div className="mt-1 text-2xl font-bold text-primary tabular-nums">{formatMoney(totalCommission)}</div>
        </div>
        <div className="rounded-xl border border-border bg-card p-5">
          <div className="text-xs text-muted-foreground">Capital Deployed (Journal)</div>
          <div className="mt-1 text-2xl font-semibold tabular-nums">{formatMoney(capitalAdded)}</div>
        </div>
        <div className="rounded-xl border border-border bg-card p-5">
          <div className="text-xs text-muted-foreground">Latest EOD Cash + Float</div>
          <div className="mt-1 text-2xl font-semibold tabular-nums">{formatMoney(latestClosing)}</div>
        </div>
      </div>

      <div className="rounded-xl border border-border bg-card overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="bg-muted/50 text-xs text-muted-foreground">
            <tr>
              <th className="px-4 py-3 text-left">Date</th>
              <th className="px-4 py-3 text-left">Network</th>
              <th className="px-4 py-3 text-right">Opening (Cash + Float)</th>
              <th className="px-4 py-3 text-right">Closing (Cash + Float)</th>
              <th className="px-4 py-3 text-right">Commission</th>
              <th className="px-4 py-3 text-left">Teller</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {balances.length === 0 ? (
              <tr>
                <td colSpan={6} className="px-4 py-8 text-center text-muted-foreground">
                  No Mobile Money daily reconciliations logged for this business yet.
                </td>
              </tr>
            ) : (
              balances.map((b) => (
                <tr key={b.id}>
                  <td className="px-4 py-3">{b.date}</td>
                  <td className="px-4 py-3 font-medium">{b.network}</td>
                  <td className="px-4 py-3 text-right tabular-nums">{formatMoney(b.openingCash + b.openingFloat)}</td>
                  <td className="px-4 py-3 text-right font-semibold tabular-nums">
                    {formatMoney(b.closingCash + b.closingFloat)}
                  </td>
                  <td className="px-4 py-3 text-right font-semibold text-primary tabular-nums">
                    {formatMoney(b.commissionEarned)}
                  </td>
                  <td className="px-4 py-3 text-muted-foreground">{b.recordedBy}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

const MOMO_CATEGORY_LABELS: Record<string, string> = {
  starting_capital: 'Starting Capital',
  added_capital: 'Added Capital',
  cash_in: 'Cash-In Deposit',
  cash_out: 'Cash-Out Withdrawal',
  send_amount: 'Float Transfer Sent',
  credit_amount: 'Airtime / Credit Top-Up',
  commission: 'Commission Earned',
  charge: 'Network / Bank Charge',
  other_income: 'Other Income',
};

export function JournalPage() {
  const { workspace, activeBusiness, refreshWorkspace, toast } = useApp();
  const bizId = activeBusiness?.id || '';
  const isMomoBiz = activeBusiness?.industry === 'mobile_money_services';
  const accounts = (workspace?.ledgerAccounts || []).filter((a) => a.businessId === bizId);
  const momoEntries = (workspace?.momoJournal || []).filter((m) => m.businessId === bizId);
  const glEntries = (workspace?.journalEntries || []).filter((j) => j.businessId === bizId);

  const [tab, setTab] = useState<'momo' | 'general'>(isMomoBiz ? 'momo' : 'general');
  useEffect(() => {
    if (!isMomoBiz && tab === 'momo') setTab('general');
  }, [isMomoBiz, tab]);

  const [mj, setMj] = useState({
    category: 'cash_in',
    network: 'MTN MoMo',
    amount: '',
    description: '',
  });
  const [je, setJe] = useState({
    debitAccount: accounts[0] ? `${accounts[0].code} ${accounts[0].name}` : '1000 Cash on hand',
    creditAccount: accounts[2] ? `${accounts[2].code} ${accounts[2].name}` : '4000 Sales revenue',
    amount: '',
    memo: '',
  });

  async function saveMomoJournal(e: React.FormEvent) {
    e.preventDefault();
    try {
      await api.createMomoJournal({ businessId: bizId, ...mj, amount: Number(mj.amount || 0) });
      setMj({ category: 'cash_in', network: 'MTN MoMo', amount: '', description: '' });
      await refreshWorkspace();
      toast('MoMo journal entry posted.');
    } catch (err) {
      toast((err as Error).message, 'error');
    }
  }

  async function saveGeneralJournal(e: React.FormEvent) {
    e.preventDefault();
    try {
      await api.createJournalEntry({ businessId: bizId, ...je, amount: Number(je.amount || 0) });
      setJe((prev) => ({ ...prev, amount: '', memo: '' }));
      await refreshWorkspace();
      toast('General journal voucher posted.');
    } catch (err) {
      toast((err as Error).message, 'error');
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight flex items-center gap-2">
          <BookOpenCheck className="size-6 text-primary" />
          {isMomoBiz ? 'MoMo & General Journals' : 'General Journal'}
        </h1>
        <p className="text-sm text-muted-foreground">
          {isMomoBiz
            ? `Record Mobile Money capital/float movements and double-entry accounting vouchers for ${activeBusiness?.name}.`
            : `Record double-entry accounting vouchers for ${activeBusiness?.name}.`}
        </p>
      </div>

      <div className="flex gap-1 border-b border-border">
        <button
          type="button"
          onClick={() => setTab('general')}
          className={`px-4 py-2.5 text-sm font-medium border-b-2 cursor-pointer ${
            tab === 'general' ? 'border-primary text-primary' : 'border-transparent text-muted-foreground'
          }`}
        >
          Double-Entry General Journal ({glEntries.length})
        </button>
        {isMomoBiz && (
          <button
            type="button"
            onClick={() => setTab('momo')}
            className={`px-4 py-2.5 text-sm font-medium border-b-2 cursor-pointer ${
              tab === 'momo' ? 'border-primary text-primary' : 'border-transparent text-muted-foreground'
            }`}
          >
            MoMo Capital &amp; Float Journal ({momoEntries.length})
          </button>
        )}
      </div>

      {tab === 'general' || !isMomoBiz ? (
        <div className="space-y-5">
          <form onSubmit={saveGeneralJournal} className="rounded-xl border border-border bg-card p-5 grid gap-3 sm:grid-cols-5 items-end">
            <label className="block space-y-1 text-xs font-medium">
              <span>Debit Account</span>
              <select
                value={je.debitAccount}
                onChange={(e) => setJe({ ...je, debitAccount: e.target.value })}
                className="h-10 w-full rounded-md border border-input bg-background px-2 text-sm"
              >
                {accounts.map((a) => (
                  <option key={a.id} value={`${a.code} ${a.name}`}>
                    {a.code} {a.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="block space-y-1 text-xs font-medium">
              <span>Credit Account</span>
              <select
                value={je.creditAccount}
                onChange={(e) => setJe({ ...je, creditAccount: e.target.value })}
                className="h-10 w-full rounded-md border border-input bg-background px-2 text-sm"
              >
                {accounts.map((a) => (
                  <option key={a.id} value={`${a.code} ${a.name}`}>
                    {a.code} {a.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="block space-y-1 text-xs font-medium">
              <span>Amount (GHS)</span>
              <input
                required
                type="number"
                step="0.01"
                value={je.amount}
                onChange={(e) => setJe({ ...je, amount: e.target.value })}
                className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm tabular-nums"
              />
            </label>
            <label className="block space-y-1 text-xs font-medium">
              <span>Narration / Memo</span>
              <input
                required
                placeholder="e.g. Owner cash injection"
                value={je.memo}
                onChange={(e) => setJe({ ...je, memo: e.target.value })}
                className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
              />
            </label>
            <button type="submit" className="h-10 rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground cursor-pointer">
              Post voucher
            </button>
          </form>

          <div className="rounded-xl border border-border bg-card overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-muted/50 text-xs text-muted-foreground">
                <tr>
                  <th className="px-4 py-3 text-left">Voucher #</th>
                  <th className="px-4 py-3 text-left">Date</th>
                  <th className="px-4 py-3 text-left">Debit</th>
                  <th className="px-4 py-3 text-left">Credit</th>
                  <th className="px-4 py-3 text-left">Memo</th>
                  <th className="px-4 py-3 text-right">Amount</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {glEntries.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-4 py-8 text-center text-muted-foreground">
                      No manual journal entries posted yet.
                    </td>
                  </tr>
                ) : (
                  glEntries.map((entry) => (
                    <tr key={entry.id}>
                      <td className="px-4 py-3 font-mono font-medium text-primary">{entry.entryNo}</td>
                      <td className="px-4 py-3 text-muted-foreground">{entry.entryDate}</td>
                      <td className="px-4 py-3">{entry.debitAccount}</td>
                      <td className="px-4 py-3">{entry.creditAccount}</td>
                      <td className="px-4 py-3 text-muted-foreground">{entry.memo}</td>
                      <td className="px-4 py-3 text-right font-semibold tabular-nums">
                        {formatMoney(entry.amount, activeBusiness?.currency)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <div className="space-y-5">
          <form onSubmit={saveMomoJournal} className="rounded-xl border border-border bg-card p-5 grid gap-3 sm:grid-cols-5 items-end">
            <label className="block space-y-1 text-xs font-medium">
              <span>Category</span>
              <select
                value={mj.category}
                onChange={(e) => setMj({ ...mj, category: e.target.value })}
                className="h-10 w-full rounded-md border border-input bg-background px-2 text-sm"
              >
                {Object.entries(MOMO_CATEGORY_LABELS).map(([k, label]) => (
                  <option key={k} value={k}>
                    {label}
                  </option>
                ))}
              </select>
            </label>
            <label className="block space-y-1 text-xs font-medium">
              <span>Network / Vault</span>
              <select
                value={mj.network}
                onChange={(e) => setMj({ ...mj, network: e.target.value })}
                className="h-10 w-full rounded-md border border-input bg-background px-2 text-sm"
              >
                <option>MTN MoMo</option>
                <option>Telecel Cash</option>
                <option>AT Money</option>
                <option>Cash Vault</option>
              </select>
            </label>
            <label className="block space-y-1 text-xs font-medium">
              <span>Amount (GHS)</span>
              <input
                required
                type="number"
                step="0.01"
                value={mj.amount}
                onChange={(e) => setMj({ ...mj, amount: e.target.value })}
                className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm tabular-nums"
              />
            </label>
            <label className="block space-y-1 text-xs font-medium">
              <span>Notes</span>
              <input
                required
                placeholder="Morning float allocation"
                value={mj.description}
                onChange={(e) => setMj({ ...mj, description: e.target.value })}
                className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
              />
            </label>
            <button type="submit" className="h-10 rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground cursor-pointer">
              Log MoMo entry
            </button>
          </form>

          <div className="rounded-xl border border-border bg-card overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-muted/50 text-xs text-muted-foreground">
                <tr>
                  <th className="px-4 py-3 text-left">Entry #</th>
                  <th className="px-4 py-3 text-left">Date</th>
                  <th className="px-4 py-3 text-left">Category</th>
                  <th className="px-4 py-3 text-left">Network</th>
                  <th className="px-4 py-3 text-left">Description</th>
                  <th className="px-4 py-3 text-right">Amount</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {momoEntries.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-4 py-8 text-center text-muted-foreground">
                      No MoMo journal movements recorded yet.
                    </td>
                  </tr>
                ) : (
                  momoEntries.map((entry) => (
                    <tr key={entry.id}>
                      <td className="px-4 py-3 font-mono text-primary font-medium">{entry.entryNo}</td>
                      <td className="px-4 py-3 text-muted-foreground">{entry.entryDate}</td>
                      <td className="px-4 py-3">{MOMO_CATEGORY_LABELS[entry.category] || entry.category}</td>
                      <td className="px-4 py-3 font-medium">{entry.network}</td>
                      <td className="px-4 py-3 text-muted-foreground">{entry.description}</td>
                      <td className="px-4 py-3 text-right font-semibold tabular-nums">
                        {formatMoney(entry.amount)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}

export function HrCentrePage() {
  const { workspace, activeBusiness, user, navigate, refreshWorkspace, toast } = useApp();
  const bizId = activeBusiness?.id || '';
  const canManageClock = Boolean(
    user && ['ceo', 'business_manager', 'hr_manager'].includes(user.role)
  );
  const employees = (workspace?.employees || []).filter((e) => e.businessId === bizId);
  const attendance = (workspace?.attendanceRecords || []).filter((a) => a.businessId === bizId);
  const leaveRequests = (workspace?.leaveRequests || []).filter((l) => l.businessId === bizId);
  const letters = (workspace?.hrLetters || []).filter((l) => l.businessId === bizId);
  const resignations = (workspace?.resignations || []).filter((r) => r.businessId === bizId);

  const [tab, setTab] = useState<'attendance' | 'clock_setup' | 'leave' | 'letters' | 'resignations'>('attendance');
  const [attForm, setAttForm] = useState({ employeeId: employees[0]?.id || '', checkIn: '08:00', checkOut: '', status: 'auto' });
  const [punchBusy, setPunchBusy] = useState(false);
  const [leaveForm, setLeaveForm] = useState({ employeeId: employees[0]?.id || '', leaveType: 'Annual', startDate: '', endDate: '', reason: '' });
  const [letterForm, setLetterForm] = useState({
    letterType: 'offer',
    recipientName: '',
    recipientPhone: '',
    recipientEmail: '',
    roleTitle: '',
    salaryGhs: '650',
    body: "We are pleased to offer you an appointment with G'GAP Multi-System at Ekumfi Essarkyir. Please review and accept below.",
  });
  const [resForm, setResForm] = useState({ employeeId: employees[0]?.id || '', lastWorkingDay: '', reason: '' });

  const resolvedAttEmpId = employees.some((e) => e.id === attForm.employeeId)
    ? attForm.employeeId
    : employees[0]?.id || '';
  const resolvedLeaveEmpId = employees.some((e) => e.id === leaveForm.employeeId)
    ? leaveForm.employeeId
    : employees[0]?.id || '';
  const resolvedResEmpId = employees.some((e) => e.id === resForm.employeeId)
    ? resForm.employeeId
    : employees[0]?.id || '';

  const currentMonthStr = new Date().toISOString().slice(0, 7);
  const monthlyStaffSummary = useMemo(
    () =>
      employees
        .filter((emp) => emp.status === 'active')
        .map((emp) => ({
          employee: emp,
          summary: computeEmployeeAttendanceForPeriod(
            attendance,
            bizId,
            emp.id,
            currentMonthStr
          ),
        })),
    [employees, attendance, bizId, currentMonthStr]
  );

  async function submitAttendance(e: React.FormEvent) {
    e.preventDefault();
    if (!resolvedAttEmpId) {
      toast('Select an employee first.', 'error');
      return;
    }
    try {
      await api.recordAttendance({ businessId: bizId, ...attForm, employeeId: resolvedAttEmpId });
      await refreshWorkspace();
      toast('Attendance logged.');
    } catch (err) {
      toast((err as Error).message, 'error');
    }
  }

  async function handleLivePunch(event: 'in' | 'out' | 'auto') {
    if (!resolvedAttEmpId) {
      toast('Select an employee first.', 'error');
      return;
    }
    setPunchBusy(true);
    try {
      const res = await api.punchAttendance({
        businessId: bizId,
        employeeId: resolvedAttEmpId,
        event,
        deviceId: activeBusiness?.clockTimerSettings?.deviceName || 'HR Attendance Desk',
      });
      await refreshWorkspace();
      const timeText = res.action === 'clock_out' ? res.record.checkOut : res.record.checkIn;
      toast(
        `${res.record.employeeName}: ${res.action.replace(/_/g, ' ')} at ${timeText || 'now'} (${res.record.status.toUpperCase()})`
      );
    } catch (err) {
      toast((err as Error).message, 'error');
    } finally {
      setPunchBusy(false);
    }
  }

  async function handleClockOutRecord(recordId: string) {
    const now = new Date();
    const hhmm = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
    try {
      await api.updateAttendance(recordId, { checkOut: hhmm });
      await refreshWorkspace();
      toast(`Clocked out at ${hhmm}.`);
    } catch (err) {
      toast((err as Error).message, 'error');
    }
  }

  async function submitLeave(e: React.FormEvent) {
    e.preventDefault();
    try {
      await api.createLeaveRequest({ businessId: bizId, ...leaveForm, employeeId: resolvedLeaveEmpId });
      setLeaveForm((f) => ({ ...f, reason: '' }));
      await refreshWorkspace();
      toast('Leave request logged.');
    } catch (err) {
      toast((err as Error).message, 'error');
    }
  }

  async function decideLeave(id: string, status: 'approved' | 'declined') {
    try {
      await api.updateLeaveStatus(id, status);
      await refreshWorkspace();
      toast(`Leave ${status}.`);
    } catch (err) {
      toast((err as Error).message, 'error');
    }
  }

  async function issueLetter(e: React.FormEvent) {
    e.preventDefault();
    try {
      const created = await api.createHrLetter({
        businessId: bizId,
        ...letterForm,
        salaryGhs: Number(letterForm.salaryGhs || 0),
      });
      setLetterForm((f) => ({ ...f, recipientName: '', recipientPhone: '', recipientEmail: '', roleTitle: '' }));
      await refreshWorkspace();
      toast(`HR letter issued (token: ${created.token}).`);
    } catch (err) {
      toast((err as Error).message, 'error');
    }
  }

  async function submitResignation(e: React.FormEvent) {
    e.preventDefault();
    try {
      await api.createResignation({ businessId: bizId, ...resForm, employeeId: resolvedResEmpId });
      setResForm((f) => ({ ...f, reason: '' }));
      await refreshWorkspace();
      toast('Resignation notice recorded.');
    } catch (err) {
      toast((err as Error).message, 'error');
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight flex items-center gap-2">
          <UserCheck className="size-6 text-primary" />
          HR Operations Centre
        </h1>
        <p className="text-sm text-muted-foreground">
          Daily staff attendance, leave approvals, digital offer/appointment letters, and exits.
        </p>
      </div>

      <div className="flex gap-1 overflow-x-auto border-b border-border">
        {[
          { id: 'attendance', label: `Attendance (${attendance.length})` },
          ...(canManageClock ? [{ id: 'clock_setup', label: 'Time Clock Setup' }] : []),
          { id: 'leave', label: `Leave Requests (${leaveRequests.length})` },
          { id: 'letters', label: `Letters & Offers (${letters.length})` },
          { id: 'resignations', label: `Resignations (${resignations.length})` },
        ].map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id as typeof tab)}
            className={`whitespace-nowrap px-4 py-2.5 text-sm font-medium border-b-2 cursor-pointer ${
              tab === t.id ? 'border-primary text-primary' : 'border-transparent text-muted-foreground'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {tab === 'attendance' && (
        <div className="space-y-5">
          {/* Clock Timer Link Summary Bar */}
          <div className="rounded-xl border border-border bg-card p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3 text-xs">
              <div className="grid size-9 shrink-0 place-items-center rounded-lg bg-primary/10 text-primary">
                <Clock className="size-4" />
              </div>
              <div>
                <div className="font-semibold text-foreground">
                  {activeBusiness?.clockTimerSettings?.enabled
                    ? `Clock Timer Linked · ${activeBusiness.clockTimerSettings.deviceName || 'Office Clock'}`
                    : 'Clock Timer Link Not Enabled'}
                </div>
                <div className="text-muted-foreground">
                  Start time {activeBusiness?.clockTimerSettings?.workStartTime || '08:00'} (+
                  {activeBusiness?.clockTimerSettings?.graceMinutes ?? 15}m grace)
                  {activeBusiness?.clockTimerSettings?.lastSyncAt
                    ? ` · Last punch: ${formatDateTime(activeBusiness.clockTimerSettings.lastSyncAt)}`
                    : ''}
                </div>
              </div>
            </div>
            {canManageClock && (
              <button
                type="button"
                onClick={() => setTab('clock_setup')}
                className="inline-flex h-8 items-center rounded-md border border-border px-3 text-xs font-medium hover:bg-secondary cursor-pointer"
              >
                Configure Clock Timer
              </button>
            )}
          </div>

          <form onSubmit={submitAttendance} className="rounded-xl border border-border bg-card p-4 space-y-3">
            <div className="grid gap-3 sm:grid-cols-5 items-end">
              <label className="block space-y-1 text-xs font-medium sm:col-span-2">
                <span>Employee</span>
                <select
                  value={resolvedAttEmpId}
                  onChange={(e) => setAttForm({ ...attForm, employeeId: e.target.value })}
                  className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
                >
                  {employees.map((emp) => (
                    <option key={emp.id} value={emp.id}>
                      {emp.fullName} ({emp.clockPin || emp.staffNumber})
                    </option>
                  ))}
                </select>
              </label>
              <label className="block space-y-1 text-xs font-medium">
                <span>Check-in</span>
                <input
                  type="time"
                  value={attForm.checkIn}
                  onChange={(e) => setAttForm({ ...attForm, checkIn: e.target.value })}
                  className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm font-mono"
                />
              </label>
              <label className="block space-y-1 text-xs font-medium">
                <span>Status</span>
                <select
                  value={attForm.status}
                  onChange={(e) => setAttForm({ ...attForm, status: e.target.value })}
                  className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
                >
                  <option value="auto">Auto (Clock Rule)</option>
                  <option value="present">Present</option>
                  <option value="late">Late</option>
                  <option value="absent">Absent</option>
                  <option value="on_leave">On Leave</option>
                </select>
              </label>
              <button type="submit" className="h-10 rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground cursor-pointer">
                Log time
              </button>
            </div>
            <div className="flex flex-wrap items-center gap-2 border-t border-border pt-3">
              <span className="text-xs text-muted-foreground mr-1">Live Clock Punch:</span>
              <button
                type="button"
                disabled={punchBusy || !resolvedAttEmpId}
                onClick={() => void handleLivePunch('auto')}
                className="inline-flex h-8 items-center gap-1 rounded-md bg-primary px-3 text-xs font-medium text-primary-foreground hover:opacity-90 disabled:opacity-50 cursor-pointer"
              >
                <Clock className="size-3" />
                Auto Thumb Punch (In / Out)
              </button>
              <button
                type="button"
                disabled={punchBusy || !resolvedAttEmpId}
                onClick={() => void handleLivePunch('in')}
                className="inline-flex h-8 items-center gap-1 rounded-md bg-emerald-700 px-3 text-xs font-medium text-white hover:bg-emerald-800 disabled:opacity-50 cursor-pointer"
              >
                Clock In Now
              </button>
              <button
                type="button"
                disabled={punchBusy || !resolvedAttEmpId}
                onClick={() => void handleLivePunch('out')}
                className="inline-flex h-8 items-center gap-1 rounded-md border border-border bg-background px-3 text-xs font-medium text-foreground hover:bg-secondary disabled:opacity-50 cursor-pointer"
              >
                Clock Out Now
              </button>
            </div>
          </form>

          {monthlyStaffSummary.length > 0 && (
            <div className="rounded-xl border border-border bg-card p-4 space-y-2.5">
              <div className="flex items-center justify-between">
                <h2 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  This Month Attendance Totals ({currentMonthStr}) · Synced to Payslips
                </h2>
              </div>
              <div className="grid gap-2.5 sm:grid-cols-3 lg:grid-cols-4">
                {monthlyStaffSummary.map(({ employee: emp, summary }) => (
                  <div key={emp.id} className="rounded-lg border border-border bg-muted/20 px-3 py-2 text-xs">
                    <div className="font-semibold truncate text-foreground">{emp.fullName}</div>
                    <div className="mt-1 flex items-center justify-between text-muted-foreground tabular-nums">
                      <span>
                        Worked: <strong className="text-foreground">{summary.daysWorked}d</strong>
                      </span>
                      <span>
                        Late:{' '}
                        <strong className={summary.daysLate > 0 ? 'text-amber-700 dark:text-amber-300' : 'text-foreground'}>
                          {summary.daysLate}d
                        </strong>
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="rounded-xl border border-border bg-card overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-muted/50 text-xs text-muted-foreground">
                <tr>
                  <th className="px-4 py-3 text-left">Date</th>
                  <th className="px-4 py-3 text-left">Employee</th>
                  <th className="px-4 py-3 text-left">Time In</th>
                  <th className="px-4 py-3 text-left">Time Out</th>
                  <th className="px-4 py-3 text-left">Hours</th>
                  <th className="px-4 py-3 text-left">Source</th>
                  <th className="px-4 py-3 text-left">Status</th>
                  <th className="px-4 py-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {attendance.map((a) => (
                  <tr key={a.id}>
                    <td className="px-4 py-3">{a.date}</td>
                    <td className="px-4 py-3 font-medium">{a.employeeName}</td>
                    <td className="px-4 py-3 font-mono text-xs">{a.checkIn}</td>
                    <td className="px-4 py-3 font-mono text-xs">{a.checkOut || '—'}</td>
                    <td className="px-4 py-3 font-mono text-xs text-muted-foreground">
                      {a.hoursWorked !== undefined ? `${a.hoursWorked}h` : '—'}
                    </td>
                    <td className="px-4 py-3 text-xs text-muted-foreground">
                      {a.source === 'clock_timer'
                        ? a.deviceId || 'Clock Timer'
                        : a.source === 'kiosk'
                        ? 'Kiosk'
                        : 'Manual'}
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`capitalize font-medium ${
                          a.status === 'late'
                            ? 'text-amber-700 dark:text-amber-300'
                            : a.status === 'absent'
                            ? 'text-destructive'
                            : 'text-primary'
                        }`}
                      >
                        {a.status.replace('_', ' ')}
                        {a.status === 'late' && a.minutesLate ? ` (${a.minutesLate}m)` : ''}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right">
                      {!a.checkOut && (a.status === 'present' || a.status === 'late') ? (
                        <button
                          type="button"
                          onClick={() => void handleClockOutRecord(a.id)}
                          className="rounded border border-border px-2.5 py-1 text-xs font-medium hover:bg-secondary cursor-pointer"
                        >
                          Clock out
                        </button>
                      ) : (
                        <span className="text-xs text-muted-foreground">—</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'clock_setup' && canManageClock && activeBusiness && (
        <ClockTimerSettingsPanel
          business={activeBusiness}
          employees={employees.filter((e) => e.status === 'active')}
        />
      )}

      {tab === 'leave' && (
        <div className="space-y-5">
          <form onSubmit={submitLeave} className="rounded-xl border border-border bg-card p-4 grid gap-3 sm:grid-cols-5 items-end">
            <select
              value={resolvedLeaveEmpId}
              onChange={(e) => setLeaveForm({ ...leaveForm, employeeId: e.target.value })}
              className="h-10 rounded-md border border-input bg-background px-3 text-sm"
            >
              {employees.map((emp) => (
                <option key={emp.id} value={emp.id}>
                  {emp.fullName}
                </option>
              ))}
            </select>
            <select
              value={leaveForm.leaveType}
              onChange={(e) => setLeaveForm({ ...leaveForm, leaveType: e.target.value })}
              className="h-10 rounded-md border border-input bg-background px-3 text-sm"
            >
              <option>Annual</option>
              <option>Sick</option>
              <option>Maternity</option>
              <option>Compassionate</option>
              <option>Unpaid</option>
            </select>
            <input
              type="date"
              required
              value={leaveForm.startDate}
              onChange={(e) => setLeaveForm({ ...leaveForm, startDate: e.target.value })}
              className="h-10 rounded-md border border-input bg-background px-3 text-sm"
            />
            <input
              placeholder="Reason"
              value={leaveForm.reason}
              onChange={(e) => setLeaveForm({ ...leaveForm, reason: e.target.value })}
              className="h-10 rounded-md border border-input bg-background px-3 text-sm"
            />
            <button type="submit" className="h-10 rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground cursor-pointer">
              Submit leave
            </button>
          </form>

          <div className="space-y-3">
            {leaveRequests.map((l) => (
              <div key={l.id} className="rounded-xl border border-border bg-card p-4 flex flex-wrap items-center justify-between gap-3 text-sm">
                <div>
                  <div className="font-semibold">
                    {l.employeeName} · <span className="text-primary">{l.leaveType}</span>
                  </div>
                  <div className="text-xs text-muted-foreground">
                    {formatDate(l.startDate)} → {formatDate(l.endDate)} · {l.reason || 'No notes'}
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-xs font-semibold capitalize">{l.status}</span>
                  {l.status === 'pending' && (
                    <>
                      <button
                        type="button"
                        onClick={() => void decideLeave(l.id, 'approved')}
                        className="rounded border border-primary/40 bg-primary/10 px-3 py-1.5 text-xs font-medium text-primary cursor-pointer"
                      >
                        Approve
                      </button>
                      <button
                        type="button"
                        onClick={() => void decideLeave(l.id, 'declined')}
                        className="rounded border border-destructive/40 px-3 py-1.5 text-xs font-medium text-destructive cursor-pointer"
                      >
                        Decline
                      </button>
                    </>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {tab === 'letters' && (
        <div className="space-y-5">
          <form onSubmit={issueLetter} className="rounded-xl border border-border bg-card p-5 space-y-4">
            <h2 className="text-base font-semibold flex items-center gap-2">
              <FileSignature className="size-4 text-primary" />
              Issue Offer / Appointment Letter (Generates Shareable /offer/:token Link)
            </h2>
            <div className="grid gap-3 sm:grid-cols-4">
              <select
                value={letterForm.letterType}
                onChange={(e) => setLetterForm({ ...letterForm, letterType: e.target.value })}
                className="h-10 rounded-md border border-input bg-background px-3 text-sm"
              >
                <option value="offer">Offer of Employment</option>
                <option value="appointment">Letter of Appointment</option>
                <option value="appraisal">Appraisal Notice</option>
                <option value="warning">Warning Letter</option>
              </select>
              <input
                required
                placeholder="Recipient full name"
                value={letterForm.recipientName}
                onChange={(e) => setLetterForm({ ...letterForm, recipientName: e.target.value })}
                className="h-10 rounded-md border border-input bg-background px-3 text-sm"
              />
              <input
                required
                placeholder="Role title"
                value={letterForm.roleTitle}
                onChange={(e) => setLetterForm({ ...letterForm, roleTitle: e.target.value })}
                className="h-10 rounded-md border border-input bg-background px-3 text-sm"
              />
              <input
                type="number"
                placeholder="Monthly Salary (GHS)"
                value={letterForm.salaryGhs}
                onChange={(e) => setLetterForm({ ...letterForm, salaryGhs: e.target.value })}
                className="h-10 rounded-md border border-input bg-background px-3 text-sm tabular-nums"
              />
            </div>
            <textarea
              rows={3}
              value={letterForm.body}
              onChange={(e) => setLetterForm({ ...letterForm, body: e.target.value })}
              className="w-full rounded-md border border-input bg-background p-3 text-sm"
            />
            <button type="submit" className="min-h-[40px] rounded-md bg-primary px-5 text-sm font-medium text-primary-foreground cursor-pointer">
              Issue shareable letter
            </button>
          </form>

          <div className="space-y-3">
            {letters.map((l) => (
              <div key={l.id} className="rounded-xl border border-border bg-card p-4 flex flex-wrap items-center justify-between gap-3 text-sm">
                <div>
                  <div className="font-semibold">
                    {l.recipientName} · <span className="capitalize text-primary">{l.letterType}</span> ({l.roleTitle})
                  </div>
                  <div className="text-xs text-muted-foreground">
                    Status: <span className="capitalize font-medium">{l.status}</span> · Starting {formatMoney(l.salaryGhs)} / month
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => navigate(`/offer/${l.token}`)}
                    className="inline-flex min-h-[36px] items-center gap-1.5 rounded-md border border-border px-3 text-xs font-medium hover:bg-secondary cursor-pointer"
                  >
                    <ExternalLink className="size-3.5" />
                    Open public offer
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard?.writeText(`${window.location.origin}/offer/${l.token}`);
                      toast('Offer link copied.');
                    }}
                    className="inline-flex min-h-[36px] items-center gap-1 rounded-md border border-border px-3 text-xs cursor-pointer"
                  >
                    <Copy className="size-3.5" />
                    Copy link
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {tab === 'resignations' && (
        <div className="space-y-5">
          <form onSubmit={submitResignation} className="rounded-xl border border-border bg-card p-4 grid gap-3 sm:grid-cols-4 items-end">
            <select
              value={resolvedResEmpId}
              onChange={(e) => setResForm({ ...resForm, employeeId: e.target.value })}
              className="h-10 rounded-md border border-input bg-background px-3 text-sm"
            >
              {employees.map((emp) => (
                <option key={emp.id} value={emp.id}>
                  {emp.fullName}
                </option>
              ))}
            </select>
            <input
              type="date"
              required
              value={resForm.lastWorkingDay}
              onChange={(e) => setResForm({ ...resForm, lastWorkingDay: e.target.value })}
              className="h-10 rounded-md border border-input bg-background px-3 text-sm"
            />
            <input
              placeholder="Exit reason / handover note"
              value={resForm.reason}
              onChange={(e) => setResForm({ ...resForm, reason: e.target.value })}
              className="h-10 rounded-md border border-input bg-background px-3 text-sm"
            />
            <button type="submit" className="h-10 rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground cursor-pointer">
              Log notice
            </button>
          </form>

          <div className="space-y-3">
            {resignations.length === 0 ? (
              <div className="rounded-xl border border-border bg-card p-8 text-center text-sm text-muted-foreground">
                No staff resignations recorded.
              </div>
            ) : (
              resignations.map((r) => (
                <div key={r.id} className="rounded-xl border border-border bg-card p-4 flex flex-wrap justify-between gap-2 text-sm">
                  <div>
                    <div className="font-semibold">{r.employeeName}</div>
                    <div className="text-xs text-muted-foreground">
                      Notice {r.noticeDate} · Last day {r.lastWorkingDay} · {r.reason}
                    </div>
                  </div>
                  <span className="text-xs font-medium capitalize text-primary">{r.status}</span>
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}

export function FreeApprenticeshipPage() {
  const { workspace, refreshWorkspace, toast } = useApp();
  const programmes = workspace?.apprenticeshipProgrammes || [];
  const grants = workspace?.freeGrants || [];
  const [form, setForm] = useState({
    programmeId: programmes[0]?.id || '',
    recipientName: '',
    recipientPhone: '',
  });

  async function issue(e: React.FormEvent) {
    e.preventDefault();
    try {
      const created = await api.createFreeGrant({
        ...form,
        programmeId: form.programmeId || programmes[0]?.id,
      });
      setForm((f) => ({ ...f, recipientName: '', recipientPhone: '' }));
      await refreshWorkspace();
      toast(`Fee-waiver voucher issued: ${created.voucherCode}`);
    } catch (err) {
      toast((err as Error).message, 'error');
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight flex items-center gap-2">
          <Gift className="size-6 text-primary" />
          Free Apprenticeship Grants &amp; Vouchers
        </h1>
        <p className="text-sm text-muted-foreground">
          Issue fee-free sponsored admission codes for youth &amp; community scholarship nominees.
        </p>
      </div>

      <form onSubmit={issue} className="rounded-xl border border-border bg-card p-5 grid gap-3 sm:grid-cols-4 items-end">
        <label className="block space-y-1 text-xs font-medium">
          <span>Programme</span>
          <select
            value={form.programmeId}
            onChange={(e) => setForm({ ...form, programmeId: e.target.value })}
            className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
          >
            {programmes.map((p) => (
              <option key={p.id} value={p.id}>
                {p.title}
              </option>
            ))}
          </select>
        </label>
        <label className="block space-y-1 text-xs font-medium">
          <span>Nominee full name</span>
          <input
            required
            placeholder="e.g. Samuel Baidoo"
            value={form.recipientName}
            onChange={(e) => setForm({ ...form, recipientName: e.target.value })}
            className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
          />
        </label>
        <label className="block space-y-1 text-xs font-medium">
          <span>Phone</span>
          <input
            placeholder="054..."
            value={form.recipientPhone}
            onChange={(e) => setForm({ ...form, recipientPhone: e.target.value })}
            className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
          />
        </label>
        <button type="submit" className="h-10 rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground cursor-pointer">
          Issue free grant
        </button>
      </form>

      <div className="rounded-xl border border-border bg-card overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="bg-muted/50 text-xs text-muted-foreground">
            <tr>
              <th className="px-4 py-3 text-left">Voucher Code</th>
              <th className="px-4 py-3 text-left">Nominee</th>
              <th className="px-4 py-3 text-left">Programme</th>
              <th className="px-4 py-3 text-left">Issued By</th>
              <th className="px-4 py-3 text-left">Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {grants.map((g) => (
              <tr key={g.id}>
                <td className="px-4 py-3 font-mono font-semibold text-primary">{g.voucherCode}</td>
                <td className="px-4 py-3 font-medium">
                  {g.recipientName} {g.recipientPhone ? `· ${g.recipientPhone}` : ''}
                </td>
                <td className="px-4 py-3 text-muted-foreground">{g.programmeTitle}</td>
                <td className="px-4 py-3 text-muted-foreground">{g.issuedBy}</td>
                <td className="px-4 py-3 text-xs font-medium text-primary">{g.redeemed ? 'Redeemed' : 'Available'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function SyncOutboxPage() {
  const { activeBusiness, refreshWorkspace, toast } = useApp();
  const [items, setItems] = useState<OutboxItem[]>(() => readOutbox());
  const [online, setOnline] = useState(() => (typeof navigator !== 'undefined' ? navigator.onLine : true));
  const [syncing, setSyncing] = useState(false);

  useEffect(() => {
    const syncList = () => setItems(readOutbox());
    const onNet = () => setOnline(navigator.onLine);
    window.addEventListener('ggap-outbox-changed', syncList);
    window.addEventListener('online', onNet);
    window.addEventListener('offline', onNet);
    return () => {
      window.removeEventListener('ggap-outbox-changed', syncList);
      window.removeEventListener('online', onNet);
      window.removeEventListener('offline', onNet);
    };
  }, []);

  async function syncAll() {
    if (items.length === 0) return;
    setSyncing(true);
    try {
      const res = await api.syncBatch(
        items.map((i) => ({ id: i.id, kind: i.kind, payload: i.payload }))
      );
      const okIds = new Set(res.results.filter((r) => r.ok).map((r) => r.id));
      const remaining = items.filter((i) => !okIds.has(i.id));
      writeOutbox(remaining);
      setItems(remaining);
      await refreshWorkspace();
      toast(`Synced ${okIds.size} queued transaction(s).`);
    } catch (err) {
      toast((err as Error).message, 'error');
    } finally {
      setSyncing(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight flex items-center gap-2">
            {online ? <Wifi className="size-6 text-primary" /> : <CloudOff className="size-6 text-amber-600" />}
            Device Offline Outbox &amp; Sync
          </h1>
          <p className="text-sm text-muted-foreground">
            {online
              ? 'Connection online — pending field entries for ' + (activeBusiness?.name || "G'GAP") + ' can sync immediately.'
              : 'Working offline — queued expenses & MoMo logs stay saved in device storage until online.'}
          </p>
        </div>
        <button
          type="button"
          disabled={!online || syncing || items.length === 0}
          onClick={() => void syncAll()}
          className="inline-flex min-h-[40px] items-center gap-2 rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground disabled:opacity-50 cursor-pointer"
        >
          <RefreshCw className={`size-4 ${syncing ? 'animate-spin' : ''}`} />
          Sync all ({items.length})
        </button>
      </div>

      {items.length === 0 ? (
        <div className="rounded-xl border border-border bg-card p-10 text-center text-sm text-muted-foreground space-y-2">
          <CheckCircle2 className="mx-auto size-8 text-primary opacity-75" />
          <p className="font-medium text-foreground">All caught up</p>
          <p>No offline transactions are waiting in your device outbox.</p>
        </div>
      ) : (
        <div className="space-y-3">
          {items.map((item) => (
            <div key={item.id} className="rounded-xl border border-border bg-card p-4 flex flex-wrap items-center justify-between gap-3 text-sm">
              <div>
                <div className="font-semibold flex items-center gap-2">
                  {item.kind === 'expense' ? <Wallet className="size-4 text-primary" /> : <CalendarCheck className="size-4 text-primary" />}
                  {item.label}
                </div>
                <div className="text-xs text-muted-foreground flex items-center gap-2 mt-1">
                  <Clock className="size-3" />
                  {item.businessName} · {formatDateTime(item.createdAt)} · Status: {item.status}
                </div>
              </div>
              <button
                type="button"
                onClick={() => removeOutboxItem(item.id)}
                className="inline-flex items-center gap-1 text-xs text-destructive hover:underline cursor-pointer"
              >
                <Trash2 className="size-3.5" />
                Remove
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
