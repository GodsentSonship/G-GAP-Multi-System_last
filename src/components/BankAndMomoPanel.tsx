import React, { useMemo, useState } from 'react';
import {
  ArrowRightLeft,
  Building2,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  Landmark,
  LayoutGrid,
  List,
  Pencil,
  Plus,
  Search,
  ShieldCheck,
  Smartphone,
  Trash2,
  Wallet,
  X,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { api } from '../lib/api';
import { formatDate, formatMoney } from '../lib/format';
import {
  SALARY_RESERVE_EXTRA_PERCENT,
  getProductionLabourPercent,
} from '../lib/productionCost';
import type { MoneyAccount } from '../types/ggap';
import { ConfirmDialog, EmptyState, StatusLabel } from './UiPrimitives';

const round2 = (n: number) => Math.round(n * 100) / 100;

const PROVIDER_PRESETS: Record<'momo' | 'bank' | 'cash', string[]> = {
  momo: ['MTN MoMo', 'Telecel Cash', 'AT Money', 'Zeepay Wallet'],
  bank: [
    'GCB Bank',
    'Ecobank Ghana',
    'Fidelity Bank',
    'CalBank',
    'Absa Bank Ghana',
    'Stanbic Bank',
    'Zenith Bank',
    'Access Bank',
    'ADB Bank',
  ],
  cash: ['Main Cash Drawer', 'Petty Cash Box', 'Head Office Vault'],
};

const KIND_LABELS: Record<'momo' | 'bank' | 'cash', string> = {
  bank: 'Bank Account',
  momo: 'Mobile Money',
  cash: 'Cash Desk',
};

interface AccountModalState {
  mode: 'create' | 'edit';
  accountId?: string;
  businessId: string;
  kind: 'cash' | 'momo' | 'bank';
  name: string;
  provider: string;
  accountNumber: string;
  balance: string;
  notes: string;
  status: 'active' | 'inactive';
}

export function BankAndMomoPanel({
  businessId,
  allowAllBusinesses = false,
  title = 'Bank, Mobile Money & Cash Accounts',
  subtitle = 'Centralized treasury channels used for customer receipts, supplier payouts, and payroll disbursements.',
}: {
  businessId: string;
  allowAllBusinesses?: boolean;
  title?: string;
  subtitle?: string;
}) {
  const { workspace, user, activeBusiness, refreshWorkspace, toast } = useApp();
  const isCeo = user?.role === 'ceo';
  const businesses = workspace?.businesses || [];
  const allAccounts = workspace?.moneyAccounts || [];

  const [scope, setScope] = useState<'business' | 'group'>(allowAllBusinesses ? 'group' : 'business');
  const [kindFilter, setKindFilter] = useState<'all' | 'bank' | 'momo' | 'cash'>('all');
  const [search, setSearch] = useState('');
  const [viewMode, setViewMode] = useState<'cards' | 'table'>('cards');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [modal, setModal] = useState<AccountModalState | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<MoneyAccount | null>(null);
  const [savingSalaryBank, setSavingSalaryBank] = useState(false);
  const [showTransferForm, setShowTransferForm] = useState(false);
  const [showTransferHistory, setShowTransferHistory] = useState(false);
  const [transferBusy, setTransferBusy] = useState(false);
  const [transferFromId, setTransferFromId] = useState('');
  const [transferAmount, setTransferAmount] = useState('');
  const [transferRef, setTransferRef] = useState('');
  const [transferNotes, setTransferNotes] = useState('');

  const effectiveScope = allowAllBusinesses ? scope : 'business';
  const targetBiz = businesses.find((b) => b.id === businessId) || activeBusiness || null;
  const bizAccounts = useMemo(
    () => allAccounts.filter((a) => a.businessId === businessId),
    [allAccounts, businessId]
  );
  const bizBankAccounts = useMemo(
    () => bizAccounts.filter((a) => a.kind === 'bank'),
    [bizAccounts]
  );
  const salaryBankId = targetBiz?.salaryReserveBankAccountId || '';
  const salaryBankAccount = useMemo(
    () => bizBankAccounts.find((a) => a.id === salaryBankId) || null,
    [bizBankAccounts, salaryBankId]
  );
  const salaryBankIdsByBiz = useMemo(() => {
    const set = new Set<string>();
    for (const b of businesses) {
      if (b.salaryReserveBankAccountId) set.add(b.salaryReserveBankAccountId);
    }
    return set;
  }, [businesses]);

  const salaryReserveStats = useMemo(() => {
    const closings = (workspace?.dailyClosings || []).filter((c) => c.businessId === businessId);
    const totalReserved = round2(
      closings.reduce((sum, c) => sum + Number(c.salaryReserveTotalAmount || 0), 0)
    );
    const transfers = (workspace?.salaryReserveTransfers || [])
      .filter((t) => t.businessId === businessId)
      .slice()
      .sort((a, b) => String(b.transferDate || b.createdAt).localeCompare(String(a.transferDate || a.createdAt)));
    const totalTransferred = round2(
      transfers.reduce((sum, t) => sum + Number(t.amount || 0), 0)
    );
    const pending = Math.max(0, round2(totalReserved - totalTransferred));
    const labourPct = getProductionLabourPercent(targetBiz);
    const extraPct = Math.max(0, Math.min(100 - labourPct, SALARY_RESERVE_EXTRA_PERCENT));
    const totalPct = round2(Math.min(100, labourPct + extraPct));
    return {
      totalReserved,
      totalTransferred,
      pending,
      transfers,
      labourPct,
      extraPct,
      totalPct,
    };
  }, [workspace?.dailyClosings, workspace?.salaryReserveTransfers, businessId, targetBiz]);

  const scopedAccounts = useMemo(() => {
    const base =
      effectiveScope === 'group'
        ? allAccounts
        : allAccounts.filter((a) => a.businessId === businessId);
    return base;
  }, [allAccounts, businessId, effectiveScope]);

  const totals = useMemo(() => {
    const sums = { all: 0, bank: 0, momo: 0, cash: 0 };
    const counts = { all: 0, bank: 0, momo: 0, cash: 0 };
    for (const acc of scopedAccounts) {
      const bal = Number(acc.balance || 0);
      sums.all += bal;
      sums[acc.kind] += bal;
      counts.all += 1;
      counts[acc.kind] += 1;
    }
    return { sums, counts };
  }, [scopedAccounts]);

  const filteredAccounts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return scopedAccounts.filter((acc) => {
      if (kindFilter !== 'all' && acc.kind !== kindFilter) return false;
      if (!q) return true;
      const bizName = businesses.find((b) => b.id === acc.businessId)?.name || '';
      return `${acc.name} ${acc.provider} ${acc.accountNumber} ${acc.notes || ''} ${bizName}`
        .toLowerCase()
        .includes(q);
    });
  }, [scopedAccounts, kindFilter, search, businesses]);

  const activeCurrency =
    businesses.find((b) => b.id === businessId)?.currency || activeBusiness?.currency || 'GHS';

  const transferSources = useMemo(
    () => bizAccounts.filter((a) => a.id !== salaryBankId && a.status !== 'inactive'),
    [bizAccounts, salaryBankId]
  );

  async function handleAssignSalaryBank(nextAccountId: string) {
    if (!businessId || !isCeo) return;
    setSavingSalaryBank(true);
    try {
      await api.updateBusiness(businessId, {
        salaryReserveBankAccountId: nextAccountId || '',
      });
      await refreshWorkspace();
      toast(
        nextAccountId
          ? 'Dedicated salary reserve bank account updated.'
          : 'Salary reserve bank assignment cleared.'
      );
    } catch (err) {
      toast((err as Error).message, 'error');
    } finally {
      setSavingSalaryBank(false);
    }
  }

  function openTransferForm() {
    const defaultFrom =
      transferSources.find((a) => a.kind === 'cash')?.id || transferSources[0]?.id || '';
    setTransferFromId(defaultFrom);
    setTransferAmount(salaryReserveStats.pending > 0 ? String(salaryReserveStats.pending) : '');
    setTransferRef('');
    setTransferNotes('');
    setShowTransferForm(true);
  }

  async function handleTransferReserve(e: React.FormEvent) {
    e.preventDefault();
    if (!businessId || !isCeo || !salaryBankId) return;
    const amt = Number(transferAmount || 0);
    if (!transferFromId) {
      toast('Select a source account to transfer from.', 'error');
      return;
    }
    if (!Number.isFinite(amt) || amt <= 0) {
      toast('Enter a transfer amount greater than 0.', 'error');
      return;
    }
    setTransferBusy(true);
    try {
      await api.transferSalaryReserve({
        businessId,
        fromAccountId: transferFromId,
        amount: amt,
        reference: transferRef.trim() || undefined,
        notes: transferNotes.trim() || undefined,
      });
      setShowTransferForm(false);
      await refreshWorkspace();
      toast(`Transferred ${formatMoney(amt, activeCurrency)} into the salary reserve bank.`);
    } catch (err) {
      toast((err as Error).message, 'error');
    } finally {
      setTransferBusy(false);
    }
  }

  function copyAccountNumber(acc: MoneyAccount) {
    const text = acc.accountNumber || acc.name;
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      void navigator.clipboard.writeText(text);
      setCopiedId(acc.id);
      toast(`Copied "${text}"`);
      window.setTimeout(() => setCopiedId((cur) => (cur === acc.id ? null : cur)), 1800);
    }
  }

  function openCreateModal() {
    setModal({
      mode: 'create',
      businessId: businessId || businesses[0]?.id || '',
      kind: 'momo',
      name: '',
      provider: 'MTN MoMo',
      accountNumber: '',
      balance: '0',
      notes: '',
      status: 'active',
    });
  }

  function openEditModal(acc: MoneyAccount) {
    setModal({
      mode: 'edit',
      accountId: acc.id,
      businessId: acc.businessId,
      kind: acc.kind,
      name: acc.name,
      provider: acc.provider,
      accountNumber: acc.accountNumber || '',
      balance: String(acc.balance ?? 0),
      notes: acc.notes || '',
      status: acc.status === 'inactive' ? 'inactive' : 'active',
    });
  }

  async function submitModal(e: React.FormEvent) {
    e.preventDefault();
    if (!modal) return;
    setBusy(true);
    try {
      const payload = {
        businessId: modal.businessId,
        kind: modal.kind,
        name: modal.name.trim(),
        provider: modal.provider.trim(),
        accountNumber: modal.accountNumber.trim(),
        balance: Number(modal.balance || 0),
        notes: modal.notes.trim(),
        status: modal.status,
      };
      if (modal.mode === 'create') {
        await api.createMoneyAccount(payload);
        toast('Bank / MoMo account added.');
      } else if (modal.accountId) {
        await api.updateMoneyAccount(modal.accountId, payload);
        toast('Account details updated.');
      }
      setModal(null);
      await refreshWorkspace();
    } catch (err) {
      toast((err as Error).message, 'error');
    } finally {
      setBusy(false);
    }
  }

  async function confirmDelete() {
    if (!deleteTarget) return;
    setBusy(true);
    try {
      await api.deleteMoneyAccount(deleteTarget.id);
      setDeleteTarget(null);
      await refreshWorkspace();
      toast('Account removed.');
    } catch (err) {
      toast((err as Error).message, 'error');
    } finally {
      setBusy(false);
    }
  }

  const KindIcon = ({ kind }: { kind: 'cash' | 'momo' | 'bank' }) => {
    if (kind === 'bank') return <Landmark className="size-4 text-primary shrink-0" aria-hidden="true" />;
    if (kind === 'momo') return <Smartphone className="size-4 text-primary shrink-0" aria-hidden="true" />;
    return <Wallet className="size-4 text-primary shrink-0" aria-hidden="true" />;
  };

  return (
    <div className="space-y-5">
      {/* Section Header */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold tracking-tight text-foreground">{title}</h2>
          <p className="text-xs text-muted-foreground mt-0.5 max-w-2xl">{subtitle}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {allowAllBusinesses && (
            <div className="inline-flex rounded-lg border border-border bg-muted/60 p-1">
              <button
                type="button"
                onClick={() => setScope('business')}
                className={`rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                  scope === 'business'
                    ? 'bg-card text-foreground shadow-xs font-semibold'
                    : 'text-muted-foreground hover:text-foreground'
                }`}
              >
                Active Business
              </button>
              <button
                type="button"
                onClick={() => setScope('group')}
                className={`rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                  scope === 'group'
                    ? 'bg-card text-foreground shadow-xs font-semibold'
                    : 'text-muted-foreground hover:text-foreground'
                }`}
              >
                All Group Accounts
              </button>
            </div>
          )}
          {isCeo && (
            <button
              type="button"
              onClick={openCreateModal}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-md bg-primary px-4 text-xs font-semibold text-primary-foreground hover:bg-primary/90 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Plus className="size-4" />
              Add Bank / MoMo Account
            </button>
          )}
        </div>
      </div>

      {/* Unified KPI Treasury Strip (Single-level elevation, crisp hairline dividers) */}
      <div className="grid sm:grid-cols-2 lg:grid-cols-4 rounded-xl border border-border bg-card divide-y sm:divide-y-0 sm:divide-x divide-border overflow-hidden">
        <div className="p-5 space-y-1">
          <div className="text-xs font-medium text-muted-foreground">Total Combined Treasury</div>
          <div className="text-2xl font-bold tabular-nums text-primary">
            {formatMoney(totals.sums.all, activeCurrency)}
          </div>
          <div className="text-xs text-muted-foreground tabular-nums">
            {totals.counts.all} configured channel{totals.counts.all === 1 ? '' : 's'}
          </div>
        </div>

        <div className="p-5 space-y-1">
          <div className="text-xs font-medium text-muted-foreground">Bank Reserves</div>
          <div className="text-2xl font-semibold tabular-nums text-foreground">
            {formatMoney(totals.sums.bank, activeCurrency)}
          </div>
          <div className="text-xs text-muted-foreground tabular-nums">
            {totals.counts.bank} account{totals.counts.bank === 1 ? '' : 's'} ·{' '}
            {totals.sums.all > 0 ? Math.round((totals.sums.bank / totals.sums.all) * 100) : 0}% share
          </div>
        </div>

        <div className="p-5 space-y-1">
          <div className="text-xs font-medium text-muted-foreground">Mobile Money Wallets</div>
          <div className="text-2xl font-semibold tabular-nums text-foreground">
            {formatMoney(totals.sums.momo, activeCurrency)}
          </div>
          <div className="text-xs text-muted-foreground tabular-nums">
            {totals.counts.momo} wallet{totals.counts.momo === 1 ? '' : 's'} ·{' '}
            {totals.sums.all > 0 ? Math.round((totals.sums.momo / totals.sums.all) * 100) : 0}% share
          </div>
        </div>

        <div className="p-5 space-y-1">
          <div className="text-xs font-medium text-muted-foreground">Cash Desks &amp; Vaults</div>
          <div className="text-2xl font-semibold tabular-nums text-foreground">
            {formatMoney(totals.sums.cash, activeCurrency)}
          </div>
          <div className="text-xs text-muted-foreground tabular-nums">
            {totals.counts.cash} desk{totals.counts.cash === 1 ? '' : 's'} ·{' '}
            {totals.sums.all > 0 ? Math.round((totals.sums.cash / totals.sums.all) * 100) : 0}% share
          </div>
        </div>
      </div>

      {/* Dedicated Employee Salary Reserve Bank Panel (Business Scope) */}
      {effectiveScope === 'business' && targetBiz && (isCeo || salaryBankAccount) && (
        <section className="rounded-xl border border-primary/30 bg-primary/[0.03] p-5 space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <ShieldCheck className="size-4 text-primary shrink-0" />
                <h3 className="text-sm font-semibold text-foreground">
                  Dedicated Employee Salary Reserve Bank
                </h3>
                <span className="inline-flex items-center rounded-md border border-primary/30 bg-primary/10 px-2 py-0.5 text-[11px] font-semibold text-primary tabular-nums">
                  {salaryReserveStats.labourPct}% labour + {salaryReserveStats.extraPct}% extra ={' '}
                  {salaryReserveStats.totalPct}% of daily sales
                </span>
              </div>
              <p className="text-xs text-muted-foreground max-w-2xl">
                Each closed day automatically earmarks your production labour allocation plus an extra{' '}
                {SALARY_RESERVE_EXTRA_PERCENT}% of declared sales into this bank account. Transfers move funds from Cash/MoMo/Bank without distorting daily drawer counts.
              </p>
            </div>
            {isCeo && (
              <div className="flex flex-wrap items-center gap-2">
                <select
                  aria-label="Dedicated salary reserve bank account"
                  value={salaryBankId}
                  disabled={savingSalaryBank}
                  onChange={(e) => void handleAssignSalaryBank(e.target.value)}
                  className="h-9 min-w-[220px] rounded-md border border-input bg-card px-2.5 text-xs font-medium disabled:opacity-60"
                >
                  <option value="">
                    {bizBankAccounts.length === 0
                      ? 'Add a Bank account first...'
                      : 'Select bank account...'}
                  </option>
                  {bizBankAccounts.map((ba) => (
                    <option key={ba.id} value={ba.id}>
                      {ba.name} ({ba.provider})
                    </option>
                  ))}
                </select>
                {salaryBankAccount && transferSources.length > 0 && (
                  <button
                    type="button"
                    onClick={() => (showTransferForm ? setShowTransferForm(false) : openTransferForm())}
                    className="inline-flex h-9 items-center gap-1.5 rounded-md bg-primary px-3 text-xs font-semibold text-primary-foreground hover:bg-primary/90 cursor-pointer whitespace-nowrap"
                  >
                    <ArrowRightLeft className="size-3.5" />
                    {showTransferForm ? 'Cancel Transfer' : 'Transfer Reserve to Bank'}
                  </button>
                )}
              </div>
            )}
          </div>

          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-lg border border-border bg-card p-3">
              <div className="text-[11px] font-medium text-muted-foreground">Assigned Bank Account</div>
              <div className="mt-1 text-sm font-semibold text-foreground truncate">
                {salaryBankAccount ? salaryBankAccount.name : 'Not assigned'}
              </div>
              <div className="text-[11px] text-muted-foreground truncate">
                {salaryBankAccount
                  ? `${salaryBankAccount.provider}${salaryBankAccount.accountNumber ? ` · ${salaryBankAccount.accountNumber}` : ''}`
                  : isCeo
                  ? 'Select a bank account above'
                  : 'CEO sets this account'}
              </div>
            </div>
            <div className="rounded-lg border border-border bg-card p-3">
              <div className="text-[11px] font-medium text-muted-foreground">Total Reserved from Sales</div>
              <div className="mt-1 text-base font-bold tabular-nums text-foreground">
                {formatMoney(salaryReserveStats.totalReserved, activeCurrency)}
              </div>
              <div className="text-[11px] text-muted-foreground">Cumulative closed days</div>
            </div>
            <div className="rounded-lg border border-border bg-card p-3">
              <div className="text-[11px] font-medium text-muted-foreground">Transferred to Bank</div>
              <div className="mt-1 text-base font-bold tabular-nums text-emerald-700 dark:text-emerald-400">
                {formatMoney(salaryReserveStats.totalTransferred, activeCurrency)}
              </div>
              <div className="text-[11px] text-muted-foreground tabular-nums">
                {salaryReserveStats.transfers.length} transfer
                {salaryReserveStats.transfers.length === 1 ? '' : 's'}
              </div>
            </div>
            <div className="rounded-lg border border-border bg-card p-3">
              <div className="text-[11px] font-medium text-muted-foreground">Pending Deposit</div>
              <div
                className={`mt-1 text-base font-bold tabular-nums ${
                  salaryReserveStats.pending > 0
                    ? 'text-amber-700 dark:text-amber-400'
                    : 'text-emerald-700 dark:text-emerald-400'
                }`}
              >
                {formatMoney(salaryReserveStats.pending, activeCurrency)}
              </div>
              <div className="text-[11px] text-muted-foreground">
                {salaryReserveStats.pending > 0 ? 'Ready to move to bank' : 'All reserved funds deposited'}
              </div>
            </div>
          </div>

          {isCeo && showTransferForm && salaryBankAccount && (
            <form
              onSubmit={handleTransferReserve}
              className="rounded-lg border border-border bg-card p-4 space-y-3"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="text-xs font-semibold text-foreground">
                  Move Salary Reserve into {salaryBankAccount.name}
                </div>
                {salaryReserveStats.pending > 0 && (
                  <button
                    type="button"
                    onClick={() => setTransferAmount(String(salaryReserveStats.pending))}
                    className="text-[11px] font-medium text-primary hover:underline cursor-pointer"
                  >
                    Use pending ({formatMoney(salaryReserveStats.pending, activeCurrency)})
                  </button>
                )}
              </div>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <label className="block space-y-1 text-xs font-medium">
                  <span>From Account</span>
                  <select
                    required
                    value={transferFromId}
                    onChange={(e) => setTransferFromId(e.target.value)}
                    className="h-9 w-full rounded-md border border-input bg-background px-2.5 text-xs"
                  >
                    {transferSources.map((src) => (
                      <option key={src.id} value={src.id}>
                        {src.name} ({formatMoney(src.balance, activeCurrency)})
                      </option>
                    ))}
                  </select>
                </label>
                <label className="block space-y-1 text-xs font-medium">
                  <span>Amount ({activeCurrency})</span>
                  <input
                    required
                    type="number"
                    min="0.01"
                    step="0.01"
                    value={transferAmount}
                    onChange={(e) => setTransferAmount(e.target.value)}
                    placeholder="0.00"
                    className="h-9 w-full rounded-md border border-input bg-background px-2.5 text-xs font-mono tabular-nums"
                  />
                </label>
                <label className="block space-y-1 text-xs font-medium">
                  <span>Reference (optional)</span>
                  <input
                    value={transferRef}
                    onChange={(e) => setTransferRef(e.target.value)}
                    placeholder="Deposit slip / bank ref"
                    className="h-9 w-full rounded-md border border-input bg-background px-2.5 text-xs"
                  />
                </label>
                <label className="block space-y-1 text-xs font-medium">
                  <span>Notes (optional)</span>
                  <input
                    value={transferNotes}
                    onChange={(e) => setTransferNotes(e.target.value)}
                    placeholder="e.g. Daily salary allocation"
                    className="h-9 w-full rounded-md border border-input bg-background px-2.5 text-xs"
                  />
                </label>
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  disabled={transferBusy}
                  onClick={() => setShowTransferForm(false)}
                  className="h-9 rounded-md border border-border bg-background px-3 text-xs font-medium hover:bg-secondary cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={transferBusy}
                  className="h-9 rounded-md bg-primary px-4 text-xs font-semibold text-primary-foreground hover:bg-primary/90 cursor-pointer disabled:opacity-50"
                >
                  {transferBusy ? 'Transferring...' : 'Confirm Transfer'}
                </button>
              </div>
            </form>
          )}

          {isCeo && salaryReserveStats.transfers.length > 0 && (
            <div className="space-y-2">
              <button
                type="button"
                onClick={() => setShowTransferHistory((v) => !v)}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-primary hover:underline cursor-pointer"
              >
                {showTransferHistory ? (
                  <ChevronUp className="size-3.5" />
                ) : (
                  <ChevronDown className="size-3.5" />
                )}
                {showTransferHistory ? 'Hide' : 'View'} recent salary reserve transfers (
                {salaryReserveStats.transfers.length})
              </button>
              {showTransferHistory && (
                <div className="overflow-x-auto rounded-lg border border-border bg-card">
                  <table className="w-full text-xs tabular-nums">
                    <thead className="bg-muted/50 text-muted-foreground border-b border-border">
                      <tr>
                        <th className="px-3 py-2 text-left font-medium">Date</th>
                        <th className="px-3 py-2 text-left font-medium">From</th>
                        <th className="px-3 py-2 text-left font-medium">To Reserve Bank</th>
                        <th className="px-3 py-2 text-left font-medium">Reference / Notes</th>
                        <th className="px-3 py-2 text-right font-medium">Amount</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border">
                      {salaryReserveStats.transfers.slice(0, 10).map((tr) => (
                        <tr key={tr.id}>
                          <td className="px-3 py-2 whitespace-nowrap">
                            {formatDate(tr.transferDate || tr.createdAt)}
                          </td>
                          <td className="px-3 py-2">{tr.fromAccountName}</td>
                          <td className="px-3 py-2 font-medium">{tr.toAccountName}</td>
                          <td className="px-3 py-2 text-muted-foreground">
                            {[tr.reference, tr.notes].filter(Boolean).join(' · ') || '—'}
                          </td>
                          <td className="px-3 py-2 text-right font-semibold text-emerald-700 dark:text-emerald-400 whitespace-nowrap">
                            {formatMoney(tr.amount, activeCurrency)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}
        </section>
      )}

      {/* Filter & Search Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap flex-1 items-center gap-2.5 min-w-0">
          <div className="relative w-full sm:max-w-xs">
            <Search className="pointer-events-none absolute left-3 top-3 size-4 text-muted-foreground" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search bank, MoMo, account #..."
              aria-label="Search bank and MoMo accounts"
              className="h-10 w-full rounded-md border border-input bg-card pl-9 pr-3 text-sm"
            />
          </div>

          <div className="inline-flex rounded-lg border border-border bg-muted/60 p-1">
            {(
              [
                { id: 'all', label: `All (${totals.counts.all})` },
                { id: 'bank', label: `Bank (${totals.counts.bank})` },
                { id: 'momo', label: `MoMo (${totals.counts.momo})` },
                { id: 'cash', label: `Cash (${totals.counts.cash})` },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setKindFilter(opt.id)}
                className={`rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                  kindFilter === opt.id
                    ? 'bg-card text-foreground shadow-xs font-semibold'
                    : 'text-muted-foreground hover:text-foreground'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        <div className="inline-flex rounded-lg border border-border bg-muted/60 p-1 shrink-0">
          <button
            type="button"
            onClick={() => setViewMode('cards')}
            aria-label="Card layout"
            className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1.5 text-xs font-medium cursor-pointer ${
              viewMode === 'cards' ? 'bg-card text-foreground shadow-xs' : 'text-muted-foreground hover:text-foreground'
            }`}
          >
            <LayoutGrid className="size-3.5" />
            Cards
          </button>
          <button
            type="button"
            onClick={() => setViewMode('table')}
            aria-label="Ledger table layout"
            className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1.5 text-xs font-medium cursor-pointer ${
              viewMode === 'table' ? 'bg-card text-foreground shadow-xs' : 'text-muted-foreground hover:text-foreground'
            }`}
          >
            <List className="size-3.5" />
            Ledger Table
          </button>
        </div>
      </div>

      {/* Populated vs Empty State */}
      {filteredAccounts.length === 0 ? (
        <EmptyState
          icon={Landmark}
          title={
            scopedAccounts.length === 0
              ? 'No Bank, MoMo, or Cash accounts added yet'
              : 'No matching accounts'
          }
          description={
            scopedAccounts.length === 0
              ? 'Add commercial bank accounts, Mobile Money merchant wallets, and cash desks to track balances and reconcile payments.'
              : 'Try clearing the search query or switching the channel filter above.'
          }
          actionLabel={isCeo && scopedAccounts.length === 0 ? 'Add First Account' : undefined}
          onAction={isCeo && scopedAccounts.length === 0 ? openCreateModal : undefined}
        />
      ) : viewMode === 'cards' ? (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {filteredAccounts.map((acc) => {
            const biz = businesses.find((b) => b.id === acc.businessId);
            const cur = biz?.currency || activeCurrency;
            const sharePct =
              totals.sums.all > 0
                ? Math.min(100, Math.max(0, Math.round((Number(acc.balance || 0) / totals.sums.all) * 100)))
                : 0;
            const bizSiblingCount = allAccounts.filter((x) => x.businessId === acc.businessId).length;
            const isInactive = acc.status === 'inactive';

            return (
              <article
                key={acc.id}
                className={`rounded-xl border border-border bg-card p-5 flex flex-col justify-between gap-4 transition-colors ${
                  isInactive ? 'opacity-75' : ''
                }`}
              >
                <div className="space-y-3">
                  {/* Quiet 1-line kicker + status */}
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <KindIcon kind={acc.kind} />
                      <span className="text-xs font-medium text-muted-foreground truncate">
                        {acc.provider} · {KIND_LABELS[acc.kind]}
                        {effectiveScope === 'group' && biz ? ` · ${biz.name}` : ''}
                      </span>
                    </div>
                    <StatusLabel status={acc.status || 'active'} />
                  </div>

                  {/* Primary Account Title & Number */}
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-base font-semibold text-foreground leading-snug">{acc.name}</h3>
                      {salaryBankIdsByBiz.has(acc.id) && (
                        <span className="inline-flex items-center gap-1 rounded-md border border-primary/35 bg-primary/10 px-2 py-0.5 text-[11px] font-semibold text-primary">
                          <ShieldCheck className="size-3" />
                          Salary Reserve
                        </span>
                      )}
                    </div>
                    <div className="mt-1 flex items-center gap-2 text-xs text-muted-foreground">
                      <span className="font-mono tabular-nums">
                        {acc.accountNumber || 'Internal Cash Channel'}
                      </span>
                      {acc.accountNumber && (
                        <button
                          type="button"
                          onClick={() => copyAccountNumber(acc)}
                          aria-label={`Copy ${acc.accountNumber}`}
                          className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] font-medium text-primary hover:bg-primary/10 cursor-pointer"
                        >
                          {copiedId === acc.id ? (
                            <>
                              <Check className="size-3" /> Copied
                            </>
                          ) : (
                            <>
                              <Copy className="size-3" /> Copy
                            </>
                          )}
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Available Balance & Proportion Bar */}
                  <div className="pt-1 space-y-1.5">
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="text-xs text-muted-foreground">Available Balance</span>
                      <span className="text-xs text-muted-foreground tabular-nums">{sharePct}% of total</span>
                    </div>
                    <div className="text-2xl font-bold tracking-tight tabular-nums text-primary">
                      {formatMoney(acc.balance, cur)}
                    </div>
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
                      <div
                        className="h-full bg-primary transition-all"
                        style={{ width: `${sharePct}%` }}
                      />
                    </div>
                  </div>

                  {acc.notes && (
                    <p className="text-xs text-muted-foreground leading-relaxed">{acc.notes}</p>
                  )}
                </div>

                {/* Footer & CEO Edit Controls */}
                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3 text-xs">
                  <span className="text-[11px] text-muted-foreground truncate">
                    {acc.updatedAt
                      ? `Updated ${formatDate(acc.updatedAt)}${acc.updatedBy ? ` · ${acc.updatedBy}` : ''}`
                      : 'Active settlement account'}
                  </span>
                  {isCeo && (
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => openEditModal(acc)}
                        className="inline-flex h-8 items-center gap-1.5 rounded-md border border-border bg-background px-2.5 text-xs font-medium text-foreground hover:bg-secondary whitespace-nowrap cursor-pointer"
                      >
                        <Pencil className="size-3.5" />
                        Edit
                      </button>
                      {bizSiblingCount > 1 && (
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(acc)}
                          aria-label={`Delete ${acc.name}`}
                          className="inline-flex h-8 items-center justify-center rounded-md border border-border bg-background px-2 text-muted-foreground hover:border-destructive/40 hover:bg-destructive/10 hover:text-destructive cursor-pointer"
                        >
                          <Trash2 className="size-3.5" />
                        </button>
                      )}
                    </div>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      ) : (
        <div className="rounded-xl border border-border bg-card overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-muted/50 text-xs text-muted-foreground border-b border-border">
              <tr>
                {effectiveScope === 'group' && <th className="px-4 py-3 text-left font-medium">Business</th>}
                <th className="px-4 py-3 text-left font-medium">Account Name</th>
                <th className="px-4 py-3 text-left font-medium">Provider · Type</th>
                <th className="px-4 py-3 text-left font-medium">Account / Wallet #</th>
                <th className="px-4 py-3 text-left font-medium">Status</th>
                <th className="px-4 py-3 text-right font-medium">Balance</th>
                {isCeo && <th className="px-4 py-3 text-right font-medium">Actions</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {filteredAccounts.map((acc) => {
                const biz = businesses.find((b) => b.id === acc.businessId);
                const cur = biz?.currency || activeCurrency;
                const bizSiblingCount = allAccounts.filter((x) => x.businessId === acc.businessId).length;
                return (
                  <tr
                    key={acc.id}
                    className={`hover:bg-muted/30 transition-colors ${
                      acc.businessId === businessId && effectiveScope === 'group' ? 'bg-primary/[0.03]' : ''
                    }`}
                  >
                    {effectiveScope === 'group' && (
                      <td className="px-4 py-3 font-medium text-foreground whitespace-nowrap">
                        {biz?.name || 'Group'}
                      </td>
                    )}
                    <td className="px-4 py-3">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-medium text-foreground">{acc.name}</span>
                        {salaryBankIdsByBiz.has(acc.id) && (
                          <span className="inline-flex items-center gap-1 rounded-md border border-primary/35 bg-primary/10 px-1.5 py-0.5 text-[10px] font-semibold text-primary">
                            <ShieldCheck className="size-3" />
                            Salary Reserve
                          </span>
                        )}
                      </div>
                      {acc.notes && (
                        <div className="text-xs text-muted-foreground truncate max-w-xs">{acc.notes}</div>
                      )}
                    </td>
                    <td className="px-4 py-3 text-xs text-muted-foreground whitespace-nowrap">
                      <span className="inline-flex items-center gap-1.5">
                        <KindIcon kind={acc.kind} />
                        {acc.provider} · {KIND_LABELS[acc.kind]}
                      </span>
                    </td>
                    <td className="px-4 py-3 font-mono text-xs tabular-nums whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        <span>{acc.accountNumber || 'Internal Cash'}</span>
                        {acc.accountNumber && (
                          <button
                            type="button"
                            onClick={() => copyAccountNumber(acc)}
                            className="text-primary hover:underline cursor-pointer"
                            title="Copy account number"
                          >
                            {copiedId === acc.id ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}
                          </button>
                        )}
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <StatusLabel status={acc.status || 'active'} />
                    </td>
                    <td className="px-4 py-3 text-right font-semibold tabular-nums text-primary whitespace-nowrap">
                      {formatMoney(acc.balance, cur)}
                    </td>
                    {isCeo && (
                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => openEditModal(acc)}
                            className="inline-flex h-8 items-center gap-1 rounded-md border border-border bg-background px-2.5 text-xs font-medium hover:bg-secondary cursor-pointer"
                          >
                            <Pencil className="size-3" />
                            Edit
                          </button>
                          {bizSiblingCount > 1 && (
                            <button
                              type="button"
                              onClick={() => setDeleteTarget(acc)}
                              aria-label={`Delete ${acc.name}`}
                              className="inline-flex h-8 items-center justify-center rounded-md border border-border bg-background px-2 text-muted-foreground hover:border-destructive/40 hover:bg-destructive/10 hover:text-destructive cursor-pointer"
                            >
                              <Trash2 className="size-3.5" />
                            </button>
                          )}
                        </div>
                      </td>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* Create / Edit Bank & MoMo Account Modal */}
      {modal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="money-account-modal-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
          onClick={() => !busy && setModal(null)}
        >
          <form
            onSubmit={submitModal}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg rounded-xl border border-border bg-card p-6 text-card-foreground shadow-xl space-y-5 max-h-[90vh] overflow-y-auto"
          >
            <div className="flex items-start justify-between gap-3 border-b border-border pb-3">
              <div>
                <h2 id="money-account-modal-title" className="text-lg font-semibold">
                  {modal.mode === 'create' ? 'Add Bank, MoMo, or Cash Account' : 'Edit Bank / MoMo Account'}
                </h2>
                <p className="text-xs text-muted-foreground mt-0.5">
                  {modal.mode === 'create'
                    ? 'Configure a settlement wallet, bank account, or physical cash desk.'
                    : 'Only the CEO / Administrator can update account names, numbers, providers, or reconciled balances.'}
                </p>
              </div>
              <button
                type="button"
                disabled={busy}
                onClick={() => setModal(null)}
                aria-label="Close modal"
                className="rounded-md p-1.5 text-muted-foreground hover:bg-secondary cursor-pointer"
              >
                <X className="size-4" />
              </button>
            </div>

            {modal.mode === 'create' && allowAllBusinesses && businesses.length > 1 && (
              <label className="block space-y-1 text-xs font-medium">
                <span>Subsidiary / Business</span>
                <select
                  value={modal.businessId}
                  onChange={(e) => setModal({ ...modal, businessId: e.target.value })}
                  className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
                >
                  {businesses.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name}
                    </option>
                  ))}
                </select>
              </label>
            )}

            <div className="space-y-1.5">
              <span className="text-xs font-medium text-foreground block">Account Channel Type</span>
              <div className="grid grid-cols-3 gap-1.5 sm:gap-2">
                {(['momo', 'bank', 'cash'] as const).map((k) => {
                  const selected = modal.kind === k;
                  return (
                    <button
                      key={k}
                      type="button"
                      onClick={() => {
                        const defaultProv = PROVIDER_PRESETS[k][0];
                        setModal({
                          ...modal,
                          kind: k,
                          provider:
                            modal.mode === 'create' || PROVIDER_PRESETS[modal.kind].includes(modal.provider)
                              ? defaultProv
                              : modal.provider,
                        });
                      }}
                      className={`flex min-h-[42px] items-center justify-center gap-1 sm:gap-1.5 rounded-lg border px-2 sm:px-3 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                        selected
                          ? 'border-primary bg-primary/10 text-primary'
                          : 'border-border bg-background text-muted-foreground hover:text-foreground'
                      }`}
                    >
                      <KindIcon kind={k} />
                      {k === 'momo' ? 'MoMo' : k === 'bank' ? 'Bank' : 'Cash'}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-2">
              <label className="block space-y-1 text-xs font-medium">
                <span>Provider / Institution *</span>
                <input
                  required
                  value={modal.provider}
                  onChange={(e) => setModal({ ...modal, provider: e.target.value })}
                  placeholder={modal.kind === 'momo' ? 'e.g. MTN MoMo' : modal.kind === 'bank' ? 'e.g. GCB Bank' : 'e.g. Cash Drawer'}
                  className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
                />
              </label>
              <div className="flex flex-wrap gap-1.5">
                {PROVIDER_PRESETS[modal.kind].map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setModal({ ...modal, provider: preset })}
                    className={`rounded-md border px-2 py-1 text-[11px] font-medium transition-colors cursor-pointer ${
                      modal.provider === preset
                        ? 'border-primary bg-primary/10 text-primary'
                        : 'border-border bg-muted/40 text-muted-foreground hover:text-foreground'
                    }`}
                  >
                    {preset}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <label className="block space-y-1 text-xs font-medium sm:col-span-2">
                <span>Account Display Name *</span>
                <input
                  required
                  value={modal.name}
                  onChange={(e) => setModal({ ...modal, name: e.target.value })}
                  placeholder="e.g. G'GAP Printing MTN Merchant Wallet"
                  className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
                />
              </label>

              <label className="block space-y-1 text-xs font-medium">
                <span>{modal.kind === 'momo' ? 'MoMo Number / Merchant ID' : modal.kind === 'bank' ? 'Bank Account Number' : 'Till / Vault Code'}</span>
                <input
                  value={modal.accountNumber}
                  onChange={(e) => setModal({ ...modal, accountNumber: e.target.value })}
                  placeholder={modal.kind === 'momo' ? '0556804408' : modal.kind === 'bank' ? '1041130001924' : 'CASH-01'}
                  className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm font-mono tabular-nums"
                />
              </label>

              <label className="block space-y-1 text-xs font-medium">
                <span>
                  {modal.mode === 'create' ? 'Opening Balance' : 'Current Balance'} (
                  {businesses.find((b) => b.id === modal.businessId)?.currency || activeCurrency})
                </span>
                <input
                  required
                  type="number"
                  min="0"
                  step="0.01"
                  value={modal.balance}
                  onChange={(e) => setModal({ ...modal, balance: e.target.value })}
                  className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm font-mono tabular-nums"
                />
              </label>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <label className="block space-y-1 text-xs font-medium sm:col-span-2">
                <span>Operational Purpose / Notes</span>
                <input
                  value={modal.notes}
                  onChange={(e) => setModal({ ...modal, notes: e.target.value })}
                  placeholder="Optional: primary collections wallet, tax settlement account, etc."
                  className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
                />
              </label>

              {modal.mode === 'edit' && (
                <label className="block space-y-1 text-xs font-medium">
                  <span>Account Status</span>
                  <select
                    value={modal.status}
                    onChange={(e) =>
                      setModal({ ...modal, status: e.target.value as 'active' | 'inactive' })
                    }
                    className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
                  >
                    <option value="active">Active (In Use)</option>
                    <option value="inactive">Inactive / Archived</option>
                  </select>
                </label>
              )}
            </div>

            <div className="flex flex-wrap justify-end gap-2 border-t border-border pt-4">
              <button
                type="button"
                disabled={busy}
                onClick={() => setModal(null)}
                className="min-h-[40px] rounded-md border border-border bg-background px-4 text-xs font-medium hover:bg-secondary cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={busy}
                className="min-h-[40px] rounded-md bg-primary px-5 text-xs font-semibold text-primary-foreground hover:bg-primary/90 cursor-pointer disabled:opacity-50"
              >
                {busy
                  ? 'Saving...'
                  : modal.mode === 'create'
                  ? 'Create Account'
                  : 'Save Account Changes'}
              </button>
            </div>
          </form>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Remove Bank / MoMo Account?"
        message={
          deleteTarget
            ? `Remove "${deleteTarget.name}" (${deleteTarget.accountNumber || deleteTarget.provider})? Historical receipts and expense records stay intact.`
            : ''
        }
        confirmLabel="Remove Account"
        tone="danger"
        busy={busy}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => void confirmDelete()}
      />
    </div>
  );
}
