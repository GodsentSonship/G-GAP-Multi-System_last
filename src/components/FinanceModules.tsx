import React, { useEffect, useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  AlertTriangle,
  Archive,
  ArrowRight,
  BookOpen,
  Calculator,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ClipboardCheck,
  Download,
  FileSearch,
  Info,
  Landmark,
  Lock,
  Pencil,
  Plus,
  Receipt,
  RotateCcw,
  Scale,
  ShieldCheck,
  Sparkles,
  Star,
  Trash2,
  X,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { api } from '../lib/api';
import { PayePaymentModal } from './PayePaymentModal';
import { SsnitPaymentModal } from './SsnitPaymentModal';
import { SsnitControlCard } from './SsnitControlCard';
import {
  computePayeClient,
  exportCsv,
  formatDate,
  formatDateTime,
  formatMoney,
} from '../lib/format';
import { downloadFinancialReportPdf, type ReportPdfRow } from '../lib/receiptPdf';
import { LAUNDRY_EXPENSE_CATEGORIES, isLaundryBusiness } from '../lib/laundryConfig';
import { COLD_STORE_EXPENSE_CATEGORIES, isColdStoreBusiness } from '../lib/coldStoreConfig';
import { WAREHOUSE_EXPENSE_CATEGORIES, isWarehouseBusiness } from '../lib/warehouseConfig';
import { WATER_EXPENSE_CATEGORIES, isSachetWaterBusiness } from '../lib/sachetWaterConfig';
import type {
  AccountAuditReport,
  PayrollRun,
  ExpenseRecord,
  LedgerAccount,
} from '../types/ggap';
import { ConfirmDialog, EmptyState, FilterBar, StatusLabel } from './UiPrimitives';
import { LoansManagementPanel } from './LoansManagementPanel';
import { ReportsCentrePage } from './ReportsAndAnalytics';

export function FinancialReportsPage({ title: _title }: { title?: string }) {
  return <ReportsCentrePage />;
}

const EXPENSE_CATEGORIES = [
  'Production Materials',
  'Supplier Payment',
  'Walk-in Purchase',
  'Utilities & Internet',
  'Rent & Premises',
  'Equipment & Maintenance',
  'Transport & Delivery',
  'Marketing & Ads',
  'Office Supplies',
  'Bank & MoMo Charges',
  'Salaries & Wages',
  'Taxes & Levies',
  'Other',
];

export function ExpensesPage() {
  const { workspace, activeBusiness, refreshWorkspace, toast } = useApp();
  const bizId = activeBusiness?.id || '';
  const currency = activeBusiness?.currency || 'GHS';
  const isLaundry = isLaundryBusiness(activeBusiness);
  const isColdStore = isColdStoreBusiness(activeBusiness);
  const isWarehouse = isWarehouseBusiness(activeBusiness);
  const isSachetWater = isSachetWaterBusiness(activeBusiness);
  const expenseCategories = isLaundry
    ? LAUNDRY_EXPENSE_CATEGORIES
    : isColdStore
    ? ([...COLD_STORE_EXPENSE_CATEGORIES] as string[])
    : isWarehouse
    ? ([...WAREHOUSE_EXPENSE_CATEGORIES] as string[])
    : isSachetWater
    ? ([...WATER_EXPENSE_CATEGORIES] as string[])
    : EXPENSE_CATEGORIES;
  const accounts = (workspace?.moneyAccounts || []).filter((a) => a.businessId === bizId);
  const allExpenses = useMemo(
    () =>
      (workspace?.expenses || [])
        .filter((e) => e.businessId === bizId)
        .sort((a, b) => (b.date || '').localeCompare(a.date || '')),
    [workspace?.expenses, bizId]
  );

  const [search, setSearch] = useState('');
  const [sourceFilter, setSourceFilter] = useState('all');
  const [catFilter, setCatFilter] = useState('all');
  const [showAdd, setShowAdd] = useState(false);
  const [editing, setEditing] = useState<ExpenseRecord | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<ExpenseRecord | null>(null);
  const [busy, setBusy] = useState(false);
  const [form, setForm] = useState({
    date: new Date().toISOString().slice(0, 10),
    category: expenseCategories[0] || 'Production Materials',
    vendor: '',
    description: '',
    amount: '',
    moneyAccountId: '',
    reference: '',
  });

  useEffect(() => {
    setForm((prev) => ({
      ...prev,
      category: expenseCategories.includes(prev.category) ? prev.category : expenseCategories[0],
    }));
  }, [bizId, isLaundry, isColdStore, isWarehouse, isSachetWater]);

  const thisMonthPrefix = new Date().toISOString().slice(0, 7);
  const totalAll = allExpenses.reduce((s, e) => s + Number(e.amount || 0), 0);
  const totalMonth = allExpenses
    .filter((e) => (e.date || '').startsWith(thisMonthPrefix))
    .reduce((s, e) => s + Number(e.amount || 0), 0);
  const totalSupplier = allExpenses
    .filter((e) => e.source === 'supplier_payment')
    .reduce((s, e) => s + Number(e.amount || 0), 0);
  const totalWalkIn = allExpenses
    .filter((e) => e.source === 'purchase_order')
    .reduce((s, e) => s + Number(e.amount || 0), 0);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return allExpenses
      .filter((e) => sourceFilter === 'all' || (e.source || 'manual') === sourceFilter)
      .filter((e) => catFilter === 'all' || e.category === catFilter)
      .filter(
        (e) =>
          !q ||
          `${e.category} ${e.vendor} ${e.description} ${e.reference || ''}`
            .toLowerCase()
            .includes(q)
      );
  }, [allExpenses, search, sourceFilter, catFilter]);

  const catChart = useMemo(() => {
    const map = new Map<string, number>();
    filtered.forEach((e) => {
      const k = e.category || 'Other';
      map.set(k, (map.get(k) || 0) + Number(e.amount || 0));
    });
    return Array.from(map.entries())
      .map(([name, amount]) => ({ name, amount }))
      .sort((a, b) => b.amount - a.amount)
      .slice(0, 8);
  }, [filtered]);

  async function addExpense(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      await api.createExpense({
        businessId: bizId,
        ...form,
        amount: Number(form.amount || 0),
        moneyAccountId: form.moneyAccountId || accounts[0]?.id || '',
        source: 'manual',
      });
      setForm({
        date: new Date().toISOString().slice(0, 10),
        category: 'Production Materials',
        vendor: '',
        description: '',
        amount: '',
        moneyAccountId: '',
        reference: '',
      });
      setShowAdd(false);
      await refreshWorkspace();
      toast('Expense recorded.');
    } catch (err) {
      toast((err as Error).message, 'error');
    } finally {
      setBusy(false);
    }
  }

  async function saveEdit(e: React.FormEvent) {
    e.preventDefault();
    if (!editing) return;
    setBusy(true);
    try {
      await api.updateExpense(editing.id, {
        date: editing.date,
        category: editing.category,
        vendor: editing.vendor,
        description: editing.description,
        amount: Number(editing.amount || 0),
        reference: editing.reference || '',
      });
      setEditing(null);
      await refreshWorkspace();
      toast('Expense updated.');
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
      await api.deleteExpense(deleteTarget.id);
      setDeleteTarget(null);
      await refreshWorkspace();
      toast('Expense deleted.');
    } catch (err) {
      toast((err as Error).message, 'error');
    } finally {
      setBusy(false);
    }
  }

  const sourceLabel = (src?: string) => {
    if (src === 'supplier_payment') return 'Supplier (*171#)';
    if (src === 'purchase_order') return 'Walk-in PO';
    return 'Manual';
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight flex items-center gap-2">
            <Receipt className="size-6 text-primary" />
            Expenses
          </h1>
          <p className="text-sm text-muted-foreground">
            Manual bills, automatic supplier *171# payouts, and walk-in purchase order expenses.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() =>
              exportCsv(
                `expenses-${activeBusiness?.name || 'ggap'}.csv`,
                ['Date', 'Source', 'Category', 'Vendor', 'Description', 'Reference', 'Amount'],
                filtered.map((e) => [
                  e.date,
                  sourceLabel(e.source),
                  e.category,
                  e.vendor,
                  e.description,
                  e.reference || '',
                  e.amount,
                ])
              )
            }
            className="inline-flex h-9 items-center gap-1.5 rounded-md border border-border bg-card px-3 text-xs font-medium hover:bg-secondary cursor-pointer"
          >
            <Download className="size-3.5" />
            CSV
          </button>
          <button
            type="button"
            onClick={() =>
              void downloadFinancialReportPdf({
                business: activeBusiness || undefined,
                reportTitle: 'Expense Register',
                periodLabel: `${filtered.length} entries`,
                headers: ['Date', 'Category', 'Vendor', 'Source', `Amount (${currency})`],
                rows: [
                  ...filtered.map((e) => ({
                    cells: [e.date, e.category, e.vendor || '—', sourceLabel(e.source), formatMoney(e.amount, currency)],
                  })),
                  {
                    cells: [
                      'Total Filtered Expenses',
                      '',
                      '',
                      '',
                      formatMoney(
                        filtered.reduce((s, e) => s + Number(e.amount || 0), 0),
                        currency
                      ),
                    ],
                    isTotal: true,
                  },
                ],
                filenameSlug: 'expenses',
              })
            }
            className="inline-flex h-9 items-center gap-1.5 rounded-md border border-border bg-card px-3 text-xs font-medium hover:bg-secondary cursor-pointer"
          >
            <Download className="size-3.5" />
            PDF
          </button>
          <button
            type="button"
            onClick={() => setShowAdd((v) => !v)}
            className="inline-flex h-9 items-center gap-1.5 rounded-md bg-primary px-4 text-xs font-medium text-primary-foreground cursor-pointer"
          >
            <Plus className="size-3.5" />
            {showAdd ? 'Close form' : 'Record expense'}
          </button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border border-border bg-card p-4">
          <div className="text-xs font-medium text-muted-foreground">Total Recorded</div>
          <div className="mt-1 text-2xl font-semibold tabular-nums">{formatMoney(totalAll, currency)}</div>
          <div className="text-xs text-muted-foreground">{allExpenses.length} entries</div>
        </div>
        <div className="rounded-xl border border-border bg-card p-4">
          <div className="text-xs font-medium text-muted-foreground">This Month ({thisMonthPrefix})</div>
          <div className="mt-1 text-2xl font-semibold tabular-nums">{formatMoney(totalMonth, currency)}</div>
        </div>
        <div className="rounded-xl border border-border bg-card p-4">
          <div className="text-xs font-medium text-muted-foreground">Supplier Payouts (*171#)</div>
          <div className="mt-1 text-2xl font-semibold tabular-nums text-primary">
            {formatMoney(totalSupplier, currency)}
          </div>
        </div>
        <div className="rounded-xl border border-border bg-card p-4">
          <div className="text-xs font-medium text-muted-foreground">Walk-In PO Purchases</div>
          <div className="mt-1 text-2xl font-semibold tabular-nums">{formatMoney(totalWalkIn, currency)}</div>
        </div>
      </div>

      {catChart.length > 0 && (
        <div className="rounded-xl border border-border bg-card p-5 space-y-2">
          <h2 className="text-sm font-semibold">Spending by Category</h2>
          <div className="h-48 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={catChart}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e4e4e7" />
                <XAxis dataKey="name" tick={{ fontSize: 10 }} />
                <YAxis tick={{ fontSize: 11 }} />
                <Tooltip formatter={(v) => formatMoney(Number(v ?? 0), currency)} />
                <Bar dataKey="amount" fill="#7c185c" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      )}

      {showAdd && (
        <form onSubmit={addExpense} className="rounded-xl border border-border bg-card p-5 space-y-3">
          <h2 className="text-sm font-semibold">Record manual expense</h2>
          <div className="grid gap-3 sm:grid-cols-3">
            <input
              type="date"
              required
              value={form.date}
              onChange={(e) => setForm({ ...form, date: e.target.value })}
              className="h-10 rounded-md border border-input bg-background px-3 text-sm"
            />
            <select
              value={form.category}
              onChange={(e) => setForm({ ...form, category: e.target.value })}
              className="h-10 rounded-md border border-input bg-background px-3 text-sm"
            >
              {expenseCategories.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
            <input
              placeholder="Vendor / Payee"
              value={form.vendor}
              onChange={(e) => setForm({ ...form, vendor: e.target.value })}
              className="h-10 rounded-md border border-input bg-background px-3 text-sm"
            />
            <input
              required
              placeholder="Description *"
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
              className="h-10 rounded-md border border-input bg-background px-3 text-sm"
            />
            <input
              required
              type="number"
              step="0.01"
              min="0.01"
              placeholder={`Amount (${currency}) *`}
              value={form.amount}
              onChange={(e) => setForm({ ...form, amount: e.target.value })}
              className="h-10 rounded-md border border-input bg-background px-3 text-sm tabular-nums"
            />
            <select
              value={form.moneyAccountId || accounts[0]?.id || ''}
              onChange={(e) => setForm({ ...form, moneyAccountId: e.target.value })}
              className="h-10 rounded-md border border-input bg-background px-3 text-sm"
            >
              {accounts.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name} ({formatMoney(a.balance, currency)})
                </option>
              ))}
            </select>
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setShowAdd(false)} className="h-9 rounded-md border border-border px-4 text-xs cursor-pointer">
              Cancel
            </button>
            <button type="submit" disabled={busy} className="h-9 rounded-md bg-primary px-5 text-xs font-medium text-primary-foreground cursor-pointer">
              Save expense
            </button>
          </div>
        </form>
      )}

      {editing && (
        <form onSubmit={saveEdit} className="rounded-xl border border-primary/30 bg-primary/5 p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold">Edit expense</h2>
            <button type="button" onClick={() => setEditing(null)} className="text-xs underline cursor-pointer">
              Cancel
            </button>
          </div>
          <div className="grid gap-3 sm:grid-cols-5">
            <input
              type="date"
              value={editing.date}
              onChange={(e) => setEditing({ ...editing, date: e.target.value })}
              className="h-10 rounded-md border border-input bg-background px-3 text-sm"
            />
            <input
              value={editing.category}
              onChange={(e) => setEditing({ ...editing, category: e.target.value })}
              className="h-10 rounded-md border border-input bg-background px-3 text-sm"
            />
            <input
              value={editing.vendor}
              onChange={(e) => setEditing({ ...editing, vendor: e.target.value })}
              className="h-10 rounded-md border border-input bg-background px-3 text-sm"
            />
            <input
              type="number"
              step="0.01"
              value={editing.amount}
              onChange={(e) => setEditing({ ...editing, amount: Number(e.target.value) })}
              className="h-10 rounded-md border border-input bg-background px-3 text-sm tabular-nums"
            />
            <button type="submit" disabled={busy} className="h-10 rounded-md bg-primary px-4 text-xs font-medium text-primary-foreground cursor-pointer">
              Update
            </button>
          </div>
        </form>
      )}

      <div className="flex flex-wrap gap-2">
        {[
          { key: 'all', label: 'All Sources' },
          { key: 'manual', label: 'Manual' },
          { key: 'supplier_payment', label: 'Supplier Payments' },
          { key: 'purchase_order', label: 'Purchase Orders' },
        ].map((t) => (
          <button
            key={t.key}
            type="button"
            onClick={() => setSourceFilter(t.key)}
            className={`rounded-md border px-3 py-1.5 text-xs font-medium cursor-pointer ${
              sourceFilter === t.key
                ? 'border-primary bg-primary text-primary-foreground'
                : 'border-border bg-card hover:bg-secondary'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      <FilterBar
        search={search}
        onSearchChange={setSearch}
        searchPlaceholder="Search vendor, description, category, or reference..."
        filterValue={catFilter}
        onFilterChange={setCatFilter}
        filterOptions={[
          { value: 'all', label: 'All categories' },
          ...Array.from(new Set(allExpenses.map((e) => e.category).filter(Boolean))).map((c) => ({
            value: c,
            label: c,
          })),
        ]}
      />

      {filtered.length === 0 ? (
        <EmptyState
          icon={Receipt}
          title="No expenses found"
          description="Record a manual expense, pay a supplier, or log a walk-in purchase order."
        />
      ) : (
        <div className="rounded-xl border border-border bg-card overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-muted/50 text-xs text-muted-foreground">
              <tr>
                <th className="px-4 py-3 text-left font-medium">Date</th>
                <th className="px-4 py-3 text-left font-medium">Source</th>
                <th className="px-4 py-3 text-left font-medium">Category</th>
                <th className="px-4 py-3 text-left font-medium">Vendor / Description</th>
                <th className="px-4 py-3 text-right font-medium">Amount</th>
                <th className="px-4 py-3 text-right font-medium">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {filtered.map((e) => (
                <tr key={e.id} className="hover:bg-muted/30">
                  <td className="px-4 py-2.5 text-xs text-muted-foreground whitespace-nowrap">
                    {formatDate(e.date)}
                  </td>
                  <td className="px-4 py-2.5 text-xs font-medium text-primary">
                    {sourceLabel(e.source)}
                  </td>
                  <td className="px-4 py-2.5 text-xs">{e.category}</td>
                  <td className="px-4 py-2.5">
                    <div className="font-medium text-sm">{e.vendor || '—'}</div>
                    <div className="text-xs text-muted-foreground">{e.description}</div>
                  </td>
                  <td className="px-4 py-2.5 text-right font-semibold tabular-nums">
                    {formatMoney(e.amount, currency)}
                  </td>
                  <td className="px-4 py-2.5 text-right whitespace-nowrap space-x-1.5">
                    <button
                      type="button"
                      onClick={() => setEditing(e)}
                      className="inline-flex items-center rounded border border-border px-2 py-1 text-xs hover:bg-secondary cursor-pointer"
                    >
                      <Pencil className="size-3" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeleteTarget(e)}
                      className="inline-flex items-center rounded border border-destructive/30 px-2 py-1 text-xs text-destructive hover:bg-destructive/10 cursor-pointer"
                    >
                      <Trash2 className="size-3" />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete expense?"
        message={`Remove "${deleteTarget?.description}" (${formatMoney(deleteTarget?.amount || 0, currency)})?`}
        confirmLabel="Delete"
        busy={busy}
        onConfirm={() => void confirmDelete()}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}

const ACCOUNT_TYPE_META: Record<
  LedgerAccount['type'],
  { label: string; explanation: string; normalSide: string }
> = {
  asset: {
    label: 'Assets (What the Business Owns)',
    explanation:
      'Cash, Mobile Money wallets, bank balances, unpaid customer invoices, stock on hand, and machinery. Increasing an asset is a DEBIT.',
    normalSide: 'Debit',
  },
  liability: {
    label: 'Liabilities (What the Business Owes)',
    explanation:
      'Business loans, unpaid supplier bills, VAT/PAYE/SSNIT taxes owed to authorities, and customer deposits. Increasing a liability is a CREDIT.',
    normalSide: 'Credit',
  },
  equity: {
    label: 'Equity (Owner’s Stake & Retained Profit)',
    explanation:
      'Capital invested by the owner plus profits kept inside the business over time, minus drawings. Increasing equity is a CREDIT.',
    normalSide: 'Credit',
  },
  income: {
    label: 'Income / Revenue (Money Earned)',
    explanation:
      'Sales of print jobs, services, products, commissions, and other income generated by business activity. Increasing income is a CREDIT.',
    normalSide: 'Credit',
  },
  expense: {
    label: 'Expenses (Costs of Running the Business)',
    explanation:
      'Flexy rolls, inks, salaries, electricity, rent, fuel, repairs, and bank/MoMo charges. Increasing an expense is a DEBIT.',
    normalSide: 'Debit',
  },
};

function defaultAccountExplanation(acc: LedgerAccount): string {
  if (acc.description?.trim()) return acc.description;
  const n = acc.name.toLowerCase();
  if (n.includes('cash')) return 'Tracks physical notes and coins held at the counter or cash safe.';
  if (n.includes('momo') || n.includes('mobile money')) return 'Tracks electronic cash inside MTN MoMo, Telecel Cash, or AT Money wallets.';
  if (n.includes('bank')) return 'Tracks funds held in commercial bank accounts.';
  if (n.includes('receivable') || n.includes('debtor')) return 'Tracks money customers owe on issued invoices not yet paid.';
  if (n.includes('inventory') || n.includes('stock')) return 'Tracks the value of raw materials and goods waiting to be used or sold.';
  if (n.includes('equipment') || n.includes('machine')) return 'Tracks long-term business machines, printers, computers, and tools.';
  if (n.includes('payable')) return 'Tracks bills the business owes to suppliers or service providers.';
  if (n.includes('tax') || n.includes('vat') || n.includes('paye')) return 'Tracks statutory taxes collected or deducted that must be remitted to GRA.';
  if (n.includes('ssnit')) return 'Tracks employee and employer pension deductions due to SSNIT.';
  if (n.includes('loan')) return 'Tracks principal balances owed to banks, lenders, or credit facilities.';
  if (n.includes('capital') || n.includes('owner')) return 'Tracks money or assets contributed into the business by the owner.';
  if (n.includes('retained')) return 'Tracks accumulated profits left inside the business from prior periods.';
  if (n.includes('sales') || n.includes('revenue')) return 'Tracks income earned from billing customers for core products and services.';
  if (n.includes('salary') || n.includes('payroll') || n.includes('wage')) return 'Tracks gross staff salaries, allowances, and wages.';
  if (n.includes('rent')) return 'Tracks shop, office, or warehouse lease and rental payments.';
  if (n.includes('utilit') || n.includes('electric') || n.includes('water')) return 'Tracks electricity, water, and internet bills.';
  if (n.includes('cost of') || n.includes('material') || n.includes('purchase')) return 'Tracks direct production materials and stock purchases.';
  return `Standard ${acc.type} ledger account (${ACCOUNT_TYPE_META[acc.type].normalSide} normal balance).`;
}

export function ChartOfAccountsPage() {
  const { workspace, activeBusiness, refreshWorkspace, toast } = useApp();
  const bizId = activeBusiness?.id || '';
  const currency = activeBusiness?.currency || 'GHS';
  const isLaundry = isLaundryBusiness(activeBusiness);
  const isColdStore = isColdStoreBusiness(activeBusiness);
  const isWarehouse = isWarehouseBusiness(activeBusiness);
  const accounts = useMemo(
    () =>
      (workspace?.ledgerAccounts || [])
        .filter((a) => a.businessId === bizId)
        .sort((a, b) => a.code.localeCompare(b.code)),
    [workspace?.ledgerAccounts, bizId]
  );

  const [showAdd, setShowAdd] = useState(false);
  const [busy, setBusy] = useState(false);
  const [form, setForm] = useState({
    code: '',
    name: '',
    type: 'expense' as LedgerAccount['type'],
    description: '',
    balance: '0',
  });

  async function seedCommon() {
    setBusy(true);
    try {
      const res = await api.seedCommonLedgerAccounts(bizId);
      await refreshWorkspace();
      toast(
        res.addedCount > 0
          ? `Loaded ${res.addedCount} standard Ghana business accounts.`
          : 'All common standard accounts are already loaded.'
      );
    } catch (err) {
      toast((err as Error).message, 'error');
    } finally {
      setBusy(false);
    }
  }

  async function addAccount(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      await api.createLedgerAccount({
        businessId: bizId,
        code: form.code.trim(),
        name: form.name.trim(),
        type: form.type,
        description: form.description.trim(),
        balance: Number(form.balance || 0),
      });
      setForm({ code: '', name: '', type: 'expense', description: '', balance: '0' });
      setShowAdd(false);
      await refreshWorkspace();
      toast('New ledger account created.');
    } catch (err) {
      toast((err as Error).message, 'error');
    } finally {
      setBusy(false);
    }
  }

  const order: LedgerAccount['type'][] = ['asset', 'liability', 'equity', 'income', 'expense'];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight flex items-center gap-2">
            <BookOpen className="size-6 text-primary" />
            Chart of Accounts
          </h1>
          <p className="text-sm text-muted-foreground">
            Every account category and ledger line explained in plain English for {activeBusiness?.name}.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            disabled={busy}
            onClick={() => void seedCommon()}
            className="inline-flex h-9 items-center gap-1.5 rounded-md border border-primary/40 bg-primary/5 px-3.5 text-xs font-medium text-primary hover:bg-primary/10 cursor-pointer"
          >
            <Sparkles className="size-3.5" />
            Load Common Accounts
          </button>
          <button
            type="button"
            onClick={() => setShowAdd((v) => !v)}
            className="inline-flex h-9 items-center gap-1.5 rounded-md bg-primary px-4 text-xs font-medium text-primary-foreground cursor-pointer"
          >
            <Plus className="size-3.5" />
            {showAdd ? 'Close form' : 'Add New Account'}
          </button>
        </div>
      </div>

      {showAdd && (
        <form onSubmit={addAccount} className="rounded-xl border border-border bg-card p-5 space-y-3">
          <h2 className="text-sm font-semibold">Add New Ledger Account</h2>
          <div className="grid gap-3 sm:grid-cols-4">
            <input
              required
              placeholder="Code (e.g. 5250) *"
              value={form.code}
              onChange={(e) => setForm({ ...form, code: e.target.value })}
              className="h-10 rounded-md border border-input bg-background px-3 text-sm font-mono"
            />
            <input
              required
              placeholder="Account Name (e.g. Generator Fuel) *"
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              className="h-10 rounded-md border border-input bg-background px-3 text-sm sm:col-span-2"
            />
            <select
              value={form.type}
              onChange={(e) => setForm({ ...form, type: e.target.value as LedgerAccount['type'] })}
              className="h-10 rounded-md border border-input bg-background px-3 text-sm"
            >
              <option value="asset">Asset (1000s)</option>
              <option value="liability">Liability (2000s)</option>
              <option value="equity">Equity (3000s)</option>
              <option value="income">Income (4000s)</option>
              <option value="expense">Expense (5000s)</option>
            </select>
            <input
              placeholder="Plain-English description (what this account tracks)"
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
              className="h-10 rounded-md border border-input bg-background px-3 text-sm sm:col-span-3"
            />
            <input
              type="number"
              step="0.01"
              placeholder={`Opening balance (${currency})`}
              value={form.balance}
              onChange={(e) => setForm({ ...form, balance: e.target.value })}
              className="h-10 rounded-md border border-input bg-background px-3 text-sm tabular-nums"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setShowAdd(false)} className="h-9 rounded-md border border-border px-4 text-xs cursor-pointer">
              Cancel
            </button>
            <button type="submit" disabled={busy} className="h-9 rounded-md bg-primary px-5 text-xs font-medium text-primary-foreground cursor-pointer">
              Create account
            </button>
          </div>
        </form>
      )}

      <div className="space-y-5">
        {order.map((type) => {
          const group = accounts.filter((a) => a.type === type);
          const meta = ACCOUNT_TYPE_META[type];
          const groupTotal = group.reduce((s, a) => s + Number(a.balance || 0), 0);
          return (
            <div key={type} className="rounded-xl border border-border bg-card overflow-hidden">
              <div className="border-b border-border bg-muted/40 px-4 py-3 flex flex-wrap items-start justify-between gap-2">
                <div className="max-w-3xl">
                  <div className="text-sm font-semibold text-foreground">{meta.label}</div>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    {isLaundry && type === 'income'
                      ? 'Sales of wash & fold, wash & iron, dry cleaning, bedding, and express laundry services. Increasing income is a CREDIT.'
                      : isLaundry && type === 'expense'
                      ? 'Detergents, bleach, softeners, hangers, polybags, water, electricity, salaries, rent, fuel, and machine upkeep. Increasing an expense is a DEBIT.'
                      : isColdStore && type === 'income'
                      ? 'Wholesale and retail sales of frozen poultry, fish, beef, pork, fries, ice blocks, and cold-room storage fees. Increasing income is a CREDIT.'
                      : isColdStore && type === 'expense'
                      ? 'ECG prepaid power, generator diesel, compressor/gas repairs, offloading wages, van fuel, packaging, rent, and spoilage. Increasing an expense is a DEBIT.'
                      : isWarehouse && type === 'income'
                      ? 'Sales of cement, iron rods, timber, roofing sheets, tiles, pipes, blocks, and contractor BOQ supply contracts. Increasing income is a CREDIT.'
                      : isWarehouse && type === 'expense'
                      ? 'Loader/gang wages, truck diesel, weighbridge tolls, forklift upkeep, yard rent, security, breakage, and office waybills. Increasing an expense is a DEBIT.'
                      : meta.explanation}
                  </p>
                </div>
                <div className="text-right">
                  <div className="text-[11px] uppercase tracking-wide text-muted-foreground">
                    Group Total ({group.length})
                  </div>
                  <div className="text-sm font-bold tabular-nums">{formatMoney(groupTotal, currency)}</div>
                </div>
              </div>
              {group.length === 0 ? (
                <div className="px-4 py-4 text-xs text-muted-foreground">
                  No {type} accounts yet. Click &ldquo;Load Common Accounts&rdquo; above to add standard Ghana accounts.
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead className="bg-muted/20 text-xs text-muted-foreground">
                      <tr>
                        <th className="px-4 py-2 text-left font-medium w-24">Code</th>
                        <th className="px-4 py-2 text-left font-medium">Account Name</th>
                        <th className="px-4 py-2 text-left font-medium">What It Tracks (Plain English)</th>
                        <th className="px-4 py-2 text-right font-medium">Balance</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border">
                      {group.map((a) => (
                        <tr key={a.id} className="hover:bg-muted/20">
                          <td className="px-4 py-2.5 font-mono text-xs font-semibold text-primary">{a.code}</td>
                          <td className="px-4 py-2.5 font-medium">{a.name}</td>
                          <td className="px-4 py-2.5 text-xs text-muted-foreground">
                            {defaultAccountExplanation(a)}
                          </td>
                          <td className="px-4 py-2.5 text-right font-semibold tabular-nums whitespace-nowrap">
                            {formatMoney(a.balance, currency)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function LedgerTrialBalancePage() {
  const { workspace, activeBusiness, refreshWorkspace, toast } = useApp();
  const bizId = activeBusiness?.id || '';
  const currency = activeBusiness?.currency || 'GHS';
  const accounts = (workspace?.ledgerAccounts || [])
    .filter((a) => a.businessId === bizId)
    .slice()
    .sort((a, b) => a.code.localeCompare(b.code));
  const activeJournals = (workspace?.journalEntries || []).filter((j) => j.businessId === bizId);
  const archivedJournals = (workspace?.archivedJournalEntries || []).filter(
    (j) => j.businessId === bizId
  );

  const [tab, setTab] = useState<'trial' | 'active' | 'archived'>('trial');
  const [busy, setBusy] = useState(false);

  const trialRows = accounts.map((a) => {
    const bal = Number(a.balance || 0);
    const normalDebit = a.type === 'asset' || a.type === 'expense';
    const debit = normalDebit ? (bal >= 0 ? bal : 0) : bal < 0 ? Math.abs(bal) : 0;
    const credit = !normalDebit ? (bal >= 0 ? bal : 0) : bal < 0 ? Math.abs(bal) : 0;
    return { account: a, debit, credit };
  });
  const totalDebits = trialRows.reduce((s, r) => s + r.debit, 0);
  const totalCredits = trialRows.reduce((s, r) => s + r.credit, 0);
  const diff = Math.abs(totalDebits - totalCredits);

  async function buildAndPost() {
    setBusy(true);
    try {
      const res = await api.autoPostJournals(bizId);
      await refreshWorkspace();
      toast(
        res.createdCount > 0
          ? `Built and posted ${res.createdCount} double-entry journal vouchers from unposted invoices, receipts, expenses, and payroll.`
          : 'All invoices, receipts, expenses, and payroll runs are already posted to the journal.'
      );
    } catch (err) {
      toast((err as Error).message, 'error');
    } finally {
      setBusy(false);
    }
  }

  async function archiveEntry(id: string) {
    setBusy(true);
    try {
      await api.archiveJournalEntry(id);
      await refreshWorkspace();
      toast('Journal moved to 30-day archive.');
    } catch (err) {
      toast((err as Error).message, 'error');
    } finally {
      setBusy(false);
    }
  }

  async function restoreEntry(id: string) {
    setBusy(true);
    try {
      await api.restoreJournalEntry(id);
      await refreshWorkspace();
      toast('Journal restored to active ledger.');
    } catch (err) {
      toast((err as Error).message, 'error');
    } finally {
      setBusy(false);
    }
  }

  async function permanentDelete(id: string) {
    setBusy(true);
    try {
      await api.permanentDeleteJournalEntry(id);
      await refreshWorkspace();
      toast('Archived journal permanently deleted.');
    } catch (err) {
      toast((err as Error).message, 'error');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight flex items-center gap-2">
            <Scale className="size-6 text-primary" />
            Ledger &amp; Trial Balance
          </h1>
          <p className="text-sm text-muted-foreground">
            Double-entry trial balance, automated journal builder, and 30-day soft-delete journal archive.
          </p>
        </div>
        <button
          type="button"
          disabled={busy}
          onClick={() => void buildAndPost()}
          className="inline-flex h-9 items-center gap-1.5 rounded-md bg-primary px-4 text-xs font-medium text-primary-foreground cursor-pointer"
        >
          <Sparkles className="size-3.5" />
          {busy ? 'Posting...' : 'Build & Post Journals'}
        </button>
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        <div className="rounded-xl border border-border bg-card p-4">
          <div className="text-xs font-medium text-muted-foreground">Total Debits</div>
          <div className="mt-1 text-2xl font-semibold tabular-nums">{formatMoney(totalDebits, currency)}</div>
        </div>
        <div className="rounded-xl border border-border bg-card p-4">
          <div className="text-xs font-medium text-muted-foreground">Total Credits</div>
          <div className="mt-1 text-2xl font-semibold tabular-nums">{formatMoney(totalCredits, currency)}</div>
        </div>
        <div className="rounded-xl border border-border bg-card p-4">
          <div className="text-xs font-medium text-muted-foreground">Out-of-Balance Variance</div>
          <div className={`mt-1 text-2xl font-semibold tabular-nums ${diff < 0.01 ? 'text-emerald-700' : 'text-amber-700'}`}>
            {formatMoney(diff, currency)}
          </div>
          <div className="text-xs text-muted-foreground">
            {diff < 0.01 ? 'Trial balance is balanced' : 'Run Build & Post Journals to sync'}
          </div>
        </div>
      </div>

      <div className="flex flex-wrap gap-2 border-b border-border pb-3">
        <button
          type="button"
          onClick={() => setTab('trial')}
          className={`rounded-md border px-3.5 py-2 text-xs font-medium cursor-pointer ${
            tab === 'trial' ? 'border-primary bg-primary text-primary-foreground' : 'border-border bg-card hover:bg-secondary'
          }`}
        >
          Trial Balance ({accounts.length})
        </button>
        <button
          type="button"
          onClick={() => setTab('active')}
          className={`rounded-md border px-3.5 py-2 text-xs font-medium cursor-pointer ${
            tab === 'active' ? 'border-primary bg-primary text-primary-foreground' : 'border-border bg-card hover:bg-secondary'
          }`}
        >
          Active Journals ({activeJournals.length})
        </button>
        <button
          type="button"
          onClick={() => setTab('archived')}
          className={`inline-flex items-center gap-1.5 rounded-md border px-3.5 py-2 text-xs font-medium cursor-pointer ${
            tab === 'archived' ? 'border-primary bg-primary text-primary-foreground' : 'border-border bg-card hover:bg-secondary'
          }`}
        >
          <Archive className="size-3.5" />
          Archived Journals — 30 Days ({archivedJournals.length})
        </button>
      </div>

      {tab === 'trial' && (
        <div className="rounded-xl border border-border bg-card overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-muted/50 text-xs text-muted-foreground">
              <tr>
                <th className="px-4 py-3 text-left font-medium">Code</th>
                <th className="px-4 py-3 text-left font-medium">Account</th>
                <th className="px-4 py-3 text-left font-medium">Type</th>
                <th className="px-4 py-3 text-right font-medium">Debit</th>
                <th className="px-4 py-3 text-right font-medium">Credit</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {trialRows.map(({ account: a, debit, credit }) => (
                <tr key={a.id}>
                  <td className="px-4 py-2.5 font-mono text-xs text-primary">{a.code}</td>
                  <td className="px-4 py-2.5 font-medium">{a.name}</td>
                  <td className="px-4 py-2.5 text-xs uppercase text-muted-foreground">{a.type}</td>
                  <td className="px-4 py-2.5 text-right tabular-nums">
                    {debit > 0 ? formatMoney(debit, currency) : '—'}
                  </td>
                  <td className="px-4 py-2.5 text-right tabular-nums">
                    {credit > 0 ? formatMoney(credit, currency) : '—'}
                  </td>
                </tr>
              ))}
              <tr className="bg-muted/40 font-bold">
                <td colSpan={3} className="px-4 py-3 text-right text-xs uppercase">
                  Totals
                </td>
                <td className="px-4 py-3 text-right tabular-nums">{formatMoney(totalDebits, currency)}</td>
                <td className="px-4 py-3 text-right tabular-nums">{formatMoney(totalCredits, currency)}</td>
              </tr>
            </tbody>
          </table>
        </div>
      )}

      {tab === 'active' && (
        <div className="rounded-xl border border-border bg-card overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-muted/50 text-xs text-muted-foreground">
              <tr>
                <th className="px-4 py-3 text-left font-medium">Voucher #</th>
                <th className="px-4 py-3 text-left font-medium">Date</th>
                <th className="px-4 py-3 text-left font-medium">Source</th>
                <th className="px-4 py-3 text-left font-medium">Debit → Credit</th>
                <th className="px-4 py-3 text-left font-medium">Memo</th>
                <th className="px-4 py-3 text-right font-medium">Amount</th>
                <th className="px-4 py-3 text-right font-medium">Archive</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {activeJournals.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-8 text-center text-xs text-muted-foreground">
                    No active journal entries yet. Click &ldquo;Build &amp; Post Journals&rdquo; above to auto-generate entries from business transactions.
                  </td>
                </tr>
              ) : (
                activeJournals.map((j) => (
                  <tr key={j.id}>
                    <td className="px-4 py-2.5 font-mono text-xs text-primary">{j.entryNo}</td>
                    <td className="px-4 py-2.5 text-xs text-muted-foreground">{j.entryDate}</td>
                    <td className="px-4 py-2.5 text-xs capitalize text-muted-foreground">
                      {j.sourceType || 'manual'}
                    </td>
                    <td className="px-4 py-2.5 text-xs">
                      <span className="font-medium">DR:</span> {j.debitAccount}
                      <br />
                      <span className="font-medium">CR:</span> {j.creditAccount}
                    </td>
                    <td className="px-4 py-2.5 text-xs text-muted-foreground">{j.memo}</td>
                    <td className="px-4 py-2.5 text-right font-semibold tabular-nums">
                      {formatMoney(j.amount, currency)}
                    </td>
                    <td className="px-4 py-2.5 text-right">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void archiveEntry(j.id)}
                        className="inline-flex items-center gap-1 rounded border border-border px-2 py-1 text-xs hover:bg-secondary cursor-pointer"
                      >
                        <Archive className="size-3" />
                        Archive
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}

      {tab === 'archived' && (
        <div className="space-y-3">
          <p className="text-xs text-muted-foreground">
            Archived journal entries are retained safely for 30 days before automatic permanent purge. You can restore or permanently delete them anytime.
          </p>
          <div className="rounded-xl border border-border bg-card overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-muted/50 text-xs text-muted-foreground">
                <tr>
                  <th className="px-4 py-3 text-left font-medium">Voucher #</th>
                  <th className="px-4 py-3 text-left font-medium">Memo</th>
                  <th className="px-4 py-3 text-right font-medium">Amount</th>
                  <th className="px-4 py-3 text-left font-medium">Expires On</th>
                  <th className="px-4 py-3 text-right font-medium">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {archivedJournals.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-4 py-8 text-center text-xs text-muted-foreground">
                      Archive is empty.
                    </td>
                  </tr>
                ) : (
                  archivedJournals.map((j) => (
                    <tr key={j.id}>
                      <td className="px-4 py-2.5 font-mono text-xs">{j.entryNo}</td>
                      <td className="px-4 py-2.5 text-xs text-muted-foreground">{j.memo}</td>
                      <td className="px-4 py-2.5 text-right tabular-nums text-xs font-semibold">
                        {formatMoney(j.amount, currency)}
                      </td>
                      <td className="px-4 py-2.5 text-xs text-muted-foreground">
                        {j.expiresAt ? formatDate(j.expiresAt) : '30 days'}
                      </td>
                      <td className="px-4 py-2.5 text-right whitespace-nowrap space-x-1.5">
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void restoreEntry(j.id)}
                          className="inline-flex items-center gap-1 rounded border border-primary/40 px-2 py-1 text-xs text-primary hover:bg-primary/10 cursor-pointer"
                        >
                          <RotateCcw className="size-3" />
                          Restore
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void permanentDelete(j.id)}
                          className="inline-flex items-center gap-1 rounded border border-destructive/30 px-2 py-1 text-xs text-destructive hover:bg-destructive/10 cursor-pointer"
                        >
                          <Trash2 className="size-3" />
                          Delete
                        </button>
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

const PAYE_BANDS: { label: string; limit: number; rate: number }[] = [
  { label: 'First GHS 490.00', limit: 490, rate: 0 },
  { label: 'Next GHS 110.00', limit: 110, rate: 0.05 },
  { label: 'Next GHS 130.00', limit: 130, rate: 0.1 },
  { label: 'Next GHS 3,166.67', limit: 3166.67, rate: 0.175 },
  { label: 'Next GHS 16,000.00', limit: 16000, rate: 0.25 },
  { label: 'Next GHS 30,520.00', limit: 30520, rate: 0.3 },
  { label: 'Exceeding GHS 50,416.67', limit: Infinity, rate: 0.35 },
];

export function GraTaxesPage() {
  const { user, workspace, activeBusiness, refreshWorkspace, toast } = useApp();
  const isCeo = user?.role === 'ceo';
  const isAdmin = user?.role === 'ceo' || user?.role === 'business_manager';
  const bizId = activeBusiness?.id || '';
  const currency = activeBusiness?.currency || 'GHS';
  const invoices = (workspace?.invoices || []).filter((i) => i.businessId === bizId);
  const printJobs = (workspace?.printJobs || []).filter((j) => j.businessId === bizId);
  const payrollRuns = (workspace?.payrollRuns || []).filter((r) => r.businessId === bizId);
  const bizEmployees = (workspace?.employees || []).filter((e) => e.businessId === bizId);
  const payePayments = (workspace?.payePayments || []).filter((p) => p.businessId === bizId);
  const ssnitPayments = (workspace?.ssnitPayments || []).filter((p) => p.businessId === bizId);

  const [activeTab, setActiveTab] = useState<'overview' | 'paye' | 'ssnit' | 'sales'>('overview');
  const [showPayeBands, setShowPayeBands] = useState(false);
  const [showPayeModal, setShowPayeModal] = useState(false);
  const [ssnitTargetRun, setSsnitTargetRun] = useState<PayrollRun | null>(null);
  const [showSsnitPicker, setShowSsnitPicker] = useState(false);
  const [calcGross, setCalcGross] = useState('3500');
  const [ssnitMember, setSsnitMember] = useState(true);

  const savedTax = activeBusiness?.taxSettings;
  const ssnitIsEnabled = savedTax?.ssnitEnabled !== false;
  const [leviesEnabled, setLeviesEnabled] = useState(Boolean(savedTax?.leviesEnabled));
  const [nhilRate, setNhilRate] = useState(String(savedTax?.nhilRate ?? 2.5));
  const [getfundRate, setGetfundRate] = useState(String(savedTax?.getfundRate ?? 2.5));
  const [covidRate, setCovidRate] = useState(String(savedTax?.covidRate ?? 1.0));
  const [vatEnabled, setVatEnabled] = useState(Boolean(savedTax?.vatEnabled));
  const [vatRate, setVatRate] = useState(String(savedTax?.vatRate ?? 15.0));
  const [customTaxDrafts, setCustomTaxDrafts] = useState<
    Array<{ id: string; name: string; rate: string; active: boolean; applyByDefault: boolean }>
  >(() =>
    (savedTax?.customTaxes || []).map((t) => ({
      id: t.id,
      name: t.name,
      rate: String(t.rate),
      active: t.active !== false,
      applyByDefault: t.applyByDefault !== false,
    }))
  );
  const [savingTax, setSavingTax] = useState(false);

  useEffect(() => {
    setLeviesEnabled(Boolean(savedTax?.leviesEnabled));
    setNhilRate(String(savedTax?.nhilRate ?? 2.5));
    setGetfundRate(String(savedTax?.getfundRate ?? 2.5));
    setCovidRate(String(savedTax?.covidRate ?? 1.0));
    setVatEnabled(Boolean(savedTax?.vatEnabled));
    setVatRate(String(savedTax?.vatRate ?? 15.0));
    setCustomTaxDrafts(
      (savedTax?.customTaxes || []).map((t) => ({
        id: t.id,
        name: t.name,
        rate: String(t.rate),
        active: t.active !== false,
        applyByDefault: t.applyByDefault !== false,
      }))
    );
  }, [
    bizId,
    savedTax?.leviesEnabled,
    savedTax?.nhilRate,
    savedTax?.getfundRate,
    savedTax?.covidRate,
    savedTax?.vatEnabled,
    savedTax?.vatRate,
    savedTax?.customTaxes,
  ]);

  function addCustomTaxRow() {
    setCustomTaxDrafts((prev) => [
      ...prev,
      {
        id: `tax-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        name: '',
        rate: '',
        active: true,
        applyByDefault: true,
      },
    ]);
  }

  async function saveTaxSettings() {
    if (!bizId || !isAdmin) return;
    const clampRate = (raw: string, fallback: number, max = 50) => {
      const n = Number(raw);
      if (!Number.isFinite(n)) return fallback;
      return Math.min(max, Math.max(0, Math.round(n * 100) / 100));
    };
    const cleanedCustomTaxes: Array<{
      id: string;
      name: string;
      rate: number;
      active: boolean;
      applyByDefault: boolean;
    }> = [];
    if (isCeo) {
      for (const row of customTaxDrafts) {
        const cleanName = row.name.trim();
        if (!cleanName) {
          toast('Please enter a name for every custom tax.', 'error');
          return;
        }
        const parsedRate = Number(row.rate);
        if (row.rate.trim() === '' || !Number.isFinite(parsedRate) || parsedRate < 0 || parsedRate > 100) {
          toast(`Enter a valid percentage (0–100) for "${cleanName}".`, 'error');
          return;
        }
        cleanedCustomTaxes.push({
          id: row.id,
          name: cleanName,
          rate: Math.round(parsedRate * 100) / 100,
          active: row.active,
          applyByDefault: row.applyByDefault,
        });
      }
    }
    setSavingTax(true);
    try {
      await api.updateBusiness(bizId, {
        taxSettings: {
          leviesEnabled,
          nhilRate: clampRate(nhilRate, 2.5),
          getfundRate: clampRate(getfundRate, 2.5),
          covidRate: clampRate(covidRate, 1.0),
          vatEnabled,
          vatRate: clampRate(vatRate, 15.0),
          ...(isCeo ? { customTaxes: cleanedCustomTaxes } : {}),
        },
      });
      await refreshWorkspace();
      toast('Tax settings saved for this business.');
    } catch (err) {
      toast((err as Error).message, 'error');
    } finally {
      setSavingTax(false);
    }
  }

  const grossNum = Math.max(0, Number(calcGross || 0));
  const empSsnit = ssnitMember ? Math.round(grossNum * 0.055 * 100) / 100 : 0;
  const employerSsnit = ssnitMember ? Math.round(grossNum * 0.13 * 100) / 100 : 0;
  const taxable = Math.max(0, grossNum - empSsnit);
  const payeDue = computePayeClient(taxable);
  const netPay = Math.max(0, grossNum - empSsnit - payeDue);

  const bandRows = useMemo(() => {
    let rem = taxable;
    return PAYE_BANDS.map((b) => {
      const slice = rem <= 0 ? 0 : b.limit === Infinity ? rem : Math.min(rem, b.limit);
      rem = Math.max(0, rem - slice);
      return { ...b, slice, tax: Math.round(slice * b.rate * 100) / 100 };
    });
  }, [taxable]);

  const issuedInvoices = invoices.filter((i) => i.status !== 'draft');
  const standaloneJobs = printJobs.filter(
    (j) => j.status !== 'cancelled' && !(j.notes || '').startsWith('Linked to ')
  );
  const taxedInvoices = issuedInvoices.filter((i) => i.leviesApplied || i.vatApplied);
  const taxedJobs = standaloneJobs.filter((j) => j.leviesApplied || j.vatApplied);
  const taxedInvoiceCount = taxedInvoices.length;
  const taxedJobCount = taxedJobs.length;

  const nhil =
    Math.round(
      (issuedInvoices.reduce((s, i) => s + (i.leviesApplied ? Number(i.nhilAmount || 0) : 0), 0) +
        standaloneJobs.reduce((s, j) => s + (j.leviesApplied ? Number(j.nhilAmount || 0) : 0), 0)) *
        100
    ) / 100;
  const getfund =
    Math.round(
      (issuedInvoices.reduce((s, i) => s + (i.leviesApplied ? Number(i.getfundAmount || 0) : 0), 0) +
        standaloneJobs.reduce((s, j) => s + (j.leviesApplied ? Number(j.getfundAmount || 0) : 0), 0)) *
        100
    ) / 100;
  const covid =
    Math.round(
      (issuedInvoices.reduce((s, i) => s + (i.leviesApplied ? Number(i.covidAmount || 0) : 0), 0) +
        standaloneJobs.reduce((s, j) => s + (j.leviesApplied ? Number(j.covidAmount || 0) : 0), 0)) *
        100
    ) / 100;
  const totalLeviesCharged = Math.round((nhil + getfund + covid) * 100) / 100;
  const vat =
    Math.round(
      (issuedInvoices.reduce((s, i) => s + (i.vatApplied ? Number(i.vatAmount || 0) : 0), 0) +
        standaloneJobs.reduce((s, j) => s + (j.vatApplied ? Number(j.vatAmount || 0) : 0), 0)) *
        100
    ) / 100;
  const customTaxSummary = useMemo(() => {
    const byName = new Map<string, { name: string; total: number; count: number }>();
    let grandTotal = 0;
    for (const inv of issuedInvoices) {
      if (!Array.isArray(inv.customTaxes)) continue;
      for (const t of inv.customTaxes) {
        const amt = Number(t.amount || 0);
        if (amt <= 0) continue;
        grandTotal += amt;
        const key = t.name.trim().toLowerCase();
        const prev = byName.get(key) || { name: t.name, total: 0, count: 0 };
        prev.total = Math.round((prev.total + amt) * 100) / 100;
        prev.count += 1;
        byName.set(key, prev);
      }
    }
    return {
      rows: Array.from(byName.values()).sort((a, b) => b.total - a.total),
      grandTotal: Math.round(grandTotal * 100) / 100,
    };
  }, [issuedInvoices]);

  const combinedLevyRate =
    Math.round(
      (Number(savedTax?.nhilRate ?? 2.5) +
        Number(savedTax?.getfundRate ?? 2.5) +
        Number(savedTax?.covidRate ?? 1.0)) *
        100
    ) / 100;
  const totalPayePayroll = payrollRuns.reduce((s, r) => s + Number(r.totalPaye || 0), 0);
  const totalPayePaid = payePayments.reduce((s, p) => s + Number(p.amount || 0), 0);
  const totalPayeOutstanding = Math.max(0, Math.round((totalPayePayroll - totalPayePaid) * 100) / 100);
  const ssnitQueue = useMemo(() => {
    return payrollRuns.map((run) => {
      let empSsnit = 0;
      let erSsnit = 0;
      let eligibleCount = 0;
      let probationCount = 0;
      for (const item of run.items) {
        const emp = bizEmployees.find((e) => e.id === item.employeeId);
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
      const combined = Math.round((empSsnit + erSsnit) * 100) / 100;
      const paidSoFar = Math.max(0, Math.round(Number(run.ssnitPaidAmount || 0) * 100) / 100);
      const remaining = Math.max(0, Math.round((combined - paidSoFar) * 100) / 100);
      return {
        run,
        empSsnit,
        erSsnit,
        combined,
        paidSoFar,
        remaining,
        eligibleCount,
        probationCount,
        isPaid: run.ssnitStatus === 'paid' || remaining <= 0.01,
      };
    });
  }, [payrollRuns, bizEmployees]);

  const totalSsnitPayroll = ssnitQueue.reduce((s, q) => s + q.combined, 0);
  const totalSsnitPaid = ssnitPayments.reduce((s, p) => s + Number(p.totalAmount || 0), 0);
  const totalSsnitOutstanding = Math.max(
    0,
    Math.round((totalSsnitPayroll - totalSsnitPaid) * 100) / 100
  );

  const customActiveCount = (savedTax?.customTaxes || []).filter((t) => t.active !== false).length;
  const tabItems: Array<{ id: 'overview' | 'paye' | 'ssnit' | 'sales'; label: string }> = [
    { id: 'overview', label: 'Overview' },
    { id: 'paye', label: 'PAYE (Staff Tax)' },
    { id: 'ssnit', label: 'SSNIT (Pension)' },
    { id: 'sales', label: 'Sales Tax Settings' },
  ];

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight flex items-center gap-2 text-foreground">
            <Calculator className="size-6 text-primary" />
            Taxes &amp; SSNIT
          </h1>
          <p className="mt-0.5 text-sm text-muted-foreground">
            Simple view of staff income tax, staff pension (SSNIT), and sales taxes for{' '}
            {activeBusiness?.name || 'this business'}.
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() =>
              exportCsv(
                `gra-tax-summary-${activeBusiness?.name || 'ggap'}.csv`,
                ['Obligation', 'Rate / Basis', 'Actual Amount (GHS)', 'Due Date'],
                [
                  ['PAYE (Payroll Runs)', 'Graduated bands', totalPayePayroll.toFixed(2), '15th of following month'],
                  ['SSNIT (Tier 1 & 2)', '18.5% combined', totalSsnitPayroll.toFixed(2), '14th of following month'],
                  [
                    'NHIL (Charged)',
                    savedTax?.leviesEnabled ? `${savedTax.nhilRate ?? 2.5}% on taxed docs` : 'Disabled',
                    nhil.toFixed(2),
                    'Last working day of next month',
                  ],
                  [
                    'GETFund (Charged)',
                    savedTax?.leviesEnabled ? `${savedTax.getfundRate ?? 2.5}% on taxed docs` : 'Disabled',
                    getfund.toFixed(2),
                    'Last working day of next month',
                  ],
                  [
                    'COVID-19 Levy (Charged)',
                    savedTax?.leviesEnabled ? `${savedTax.covidRate ?? 1.0}% on taxed docs` : 'Disabled',
                    covid.toFixed(2),
                    'Last working day of next month',
                  ],
                  [
                    'Standard VAT (Charged)',
                    savedTax?.vatEnabled ? `${savedTax.vatRate ?? 15.0}% on levy-inclusive base` : 'Disabled',
                    vat.toFixed(2),
                    'Last working day of next month',
                  ],
                  ...customTaxSummary.rows.map((r) => [
                    `${r.name} (Custom Tax)`,
                    `${r.count} invoice(s)`,
                    r.total.toFixed(2),
                    'Per business schedule',
                  ]),
                ]
              )
            }
            className="inline-flex h-9 items-center gap-1.5 rounded-md border border-border bg-card px-3 text-xs font-medium hover:bg-secondary whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Download className="size-3.5" />
            Export CSV
          </button>
          <button
            type="button"
            onClick={() =>
              void downloadFinancialReportPdf({
                business: activeBusiness || undefined,
                reportTitle: 'GRA Statutory Tax Summary',
                periodLabel: `Actual Charged Levies (${taxedInvoiceCount} invoices, ${taxedJobCount} job cards)`,
                headers: ['Obligation', 'Basis', `Amount (${currency})`, 'Filing Deadline'],
                rows: [
                  { cells: ['PAYE Withheld (Payroll)', 'Graduated', formatMoney(totalPayePayroll, currency), '15th next month'] },
                  { cells: ['SSNIT Combined', '18.5%', formatMoney(totalSsnitPayroll, currency), '14th next month'] },
                  {
                    cells: [
                      'NHIL Levy',
                      savedTax?.leviesEnabled ? `${savedTax.nhilRate ?? 2.5}%` : 'Disabled',
                      formatMoney(nhil, currency),
                      'Month end',
                    ],
                  },
                  {
                    cells: [
                      'GETFund Levy',
                      savedTax?.leviesEnabled ? `${savedTax.getfundRate ?? 2.5}%` : 'Disabled',
                      formatMoney(getfund, currency),
                      'Month end',
                    ],
                  },
                  {
                    cells: [
                      'COVID-19 Levy',
                      savedTax?.leviesEnabled ? `${savedTax.covidRate ?? 1.0}%` : 'Disabled',
                      formatMoney(covid, currency),
                      'Month end',
                    ],
                  },
                  {
                    cells: [
                      'Standard VAT',
                      savedTax?.vatEnabled ? `${savedTax.vatRate ?? 15.0}%` : 'Disabled',
                      formatMoney(vat, currency),
                      'Month end',
                    ],
                  },
                  ...customTaxSummary.rows.map((r) => ({
                    cells: [
                      `${r.name} (Custom)`,
                      `${r.count} invoice(s)`,
                      formatMoney(r.total, currency),
                      'Business tax',
                    ],
                  })),
                ],
                filenameSlug: 'gra-taxes',
              })
            }
            className="inline-flex h-9 items-center gap-1.5 rounded-md bg-primary px-3.5 text-xs font-medium text-primary-foreground hover:opacity-90 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Download className="size-3.5" />
            Download PDF
          </button>
        </div>
      </div>

      {/* At-a-Glance Summary Strip (4 clear numbers, click any card to open its section) */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <button
          type="button"
          onClick={() => setActiveTab('paye')}
          className="text-left rounded-lg border border-border bg-card p-4 transition-colors hover:border-primary/40 hover:bg-muted/20 cursor-pointer"
        >
          <div className="text-xs font-medium text-muted-foreground">Staff Tax Owed (PAYE)</div>
          <div className="mt-1 text-2xl font-semibold tabular-nums text-foreground">
            {formatMoney(totalPayeOutstanding, currency)}
          </div>
          <div className="mt-1 text-xs text-muted-foreground tabular-nums">
            {totalPayePayroll <= 0
              ? 'No payroll run yet'
              : totalPayeOutstanding <= 0.01
                ? 'All paid'
                : `Paid ${formatMoney(totalPayePaid, currency)} · Due 15th`}
          </div>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('ssnit')}
          className="text-left rounded-lg border border-border bg-card p-4 transition-colors hover:border-primary/40 hover:bg-muted/20 cursor-pointer"
        >
          <div className="text-xs font-medium text-muted-foreground">Staff Pension (SSNIT)</div>
          {!ssnitIsEnabled && totalSsnitOutstanding <= 0.01 ? (
            <>
              <div className="mt-1 text-2xl font-semibold text-amber-700 dark:text-amber-400">
                Muted
              </div>
              <div className="mt-1 text-xs text-muted-foreground">
                Waiting for registration
              </div>
            </>
          ) : (
            <>
              <div className="mt-1 text-2xl font-semibold tabular-nums text-foreground">
                {formatMoney(totalSsnitOutstanding, currency)}
              </div>
              <div className="mt-1 text-xs text-muted-foreground tabular-nums">
                {!ssnitIsEnabled
                  ? 'Paused for new months'
                  : totalSsnitPayroll <= 0
                    ? 'Active · 18.5% total'
                    : totalSsnitOutstanding <= 0.01
                      ? 'All paid'
                      : `Paid ${formatMoney(totalSsnitPaid, currency)} · Due 14th`}
              </div>
            </>
          )}
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('sales')}
          className="text-left rounded-lg border border-border bg-card p-4 transition-colors hover:border-primary/40 hover:bg-muted/20 cursor-pointer"
        >
          <div className="text-xs font-medium text-muted-foreground">Sales Levies</div>
          <div className="mt-1 text-2xl font-semibold tabular-nums text-foreground">
            {formatMoney(totalLeviesCharged, currency)}
          </div>
          <div className="mt-1 text-xs text-muted-foreground tabular-nums">
            {savedTax?.leviesEnabled ? (
              <span className="text-emerald-700 dark:text-emerald-400 font-medium">On</span>
            ) : (
              'Off'
            )}{' '}
            · NHIL, GETFund &amp; COVID ({combinedLevyRate}%)
          </div>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('sales')}
          className="text-left rounded-lg border border-border bg-card p-4 transition-colors hover:border-primary/40 hover:bg-muted/20 cursor-pointer"
        >
          <div className="text-xs font-medium text-muted-foreground">VAT on Sales</div>
          <div className="mt-1 text-2xl font-semibold tabular-nums text-foreground">
            {formatMoney(vat, currency)}
          </div>
          <div className="mt-1 text-xs text-muted-foreground tabular-nums">
            {savedTax?.vatEnabled ? (
              <span className="text-emerald-700 dark:text-emerald-400 font-medium">On</span>
            ) : (
              'Off'
            )}{' '}
            · Rate {savedTax?.vatRate ?? 15}%
          </div>
        </button>
      </div>

      {/* Clean Tab Navigation (one focused task at a time) */}
      <div
        role="tablist"
        aria-label="Taxes and SSNIT sections"
        className="flex items-center gap-1 overflow-x-auto border-b border-border"
      >
        {tabItems.map((tab) => {
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={isActive}
              onClick={() => setActiveTab(tab.id)}
              className={`relative -mb-px px-4 py-2.5 text-sm font-medium whitespace-nowrap shrink-0 border-b-2 transition-colors cursor-pointer ${
                isActive
                  ? 'border-primary text-foreground'
                  : 'border-transparent text-muted-foreground hover:text-foreground hover:border-border'
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* TAB 1: OVERVIEW (Plain-English guide) */}
      {activeTab === 'overview' && (
        <div className="space-y-5">
          <div className="rounded-lg border border-border bg-card overflow-hidden">
            <div className="border-b border-border px-5 py-4">
              <h2 className="text-base font-semibold text-foreground">
                Your 3 Taxes — Explained Simply
              </h2>
              <p className="mt-0.5 text-xs text-muted-foreground">
                Pick any item below to view details, record a payment, or turn a tax on or off.
              </p>
            </div>

            <div className="divide-y divide-border">
              {/* Row 1: SSNIT */}
              <div className="flex flex-wrap items-center justify-between gap-4 px-5 py-4">
                <div className="min-w-[240px] flex-1 space-y-1">
                  <div className="text-sm font-semibold text-foreground">
                    1. Staff Pension (SSNIT)
                  </div>
                  <p className="text-xs text-muted-foreground max-w-2xl">
                    Monthly pension for permanent staff (5.5% from salary + 13% from the business).
                    Staff on probation are skipped.
                  </p>
                  <div className="text-xs text-muted-foreground pt-0.5">
                    Status:{' '}
                    {!ssnitIsEnabled ? (
                      <span className="font-medium text-amber-700 dark:text-amber-400">
                        Muted (waiting for company registration)
                      </span>
                    ) : totalSsnitOutstanding > 0.01 ? (
                      <span className="font-medium text-foreground tabular-nums">
                        Active · {formatMoney(totalSsnitOutstanding, currency)} still owed
                      </span>
                    ) : (
                      <span className="font-medium text-emerald-700 dark:text-emerald-400">
                        Active · Nothing owed
                      </span>
                    )}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setActiveTab('ssnit')}
                  className="inline-flex h-9 items-center gap-1.5 rounded-md border border-border bg-background px-3.5 text-xs font-medium text-foreground hover:bg-muted whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Manage SSNIT
                  <ArrowRight className="size-3.5" />
                </button>
              </div>

              {/* Row 2: PAYE */}
              <div className="flex flex-wrap items-center justify-between gap-4 px-5 py-4">
                <div className="min-w-[240px] flex-1 space-y-1">
                  <div className="text-sm font-semibold text-foreground">
                    2. Staff Income Tax (PAYE)
                  </div>
                  <p className="text-xs text-muted-foreground max-w-2xl">
                    Income tax deducted from staff salaries each month and paid to GRA by the 15th
                    of the next month.
                  </p>
                  <div className="text-xs text-muted-foreground pt-0.5 tabular-nums">
                    Status:{' '}
                    {totalPayeOutstanding > 0.01 ? (
                      <span className="font-medium text-foreground">
                        {formatMoney(totalPayeOutstanding, currency)} still owed to GRA
                      </span>
                    ) : totalPayePayroll > 0 ? (
                      <span className="font-medium text-emerald-700 dark:text-emerald-400">
                        All paid ({formatMoney(totalPayePaid, currency)})
                      </span>
                    ) : (
                      <span>No PAYE deducted yet</span>
                    )}
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  {isCeo && (
                    <button
                      type="button"
                      onClick={() => setShowPayeModal(true)}
                      className="inline-flex h-9 items-center gap-1.5 rounded-md bg-emerald-700 px-3.5 text-xs font-semibold text-white hover:bg-emerald-800 whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <Plus className="size-3.5" />
                      Record Payment
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setActiveTab('paye')}
                    className="inline-flex h-9 items-center gap-1.5 rounded-md border border-border bg-background px-3.5 text-xs font-medium text-foreground hover:bg-muted whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    Open PAYE
                    <ArrowRight className="size-3.5" />
                  </button>
                </div>
              </div>

              {/* Row 3: Sales Taxes */}
              <div className="flex flex-wrap items-center justify-between gap-4 px-5 py-4">
                <div className="min-w-[240px] flex-1 space-y-1">
                  <div className="text-sm font-semibold text-foreground">
                    3. Taxes Added to Sales
                  </div>
                  <p className="text-xs text-muted-foreground max-w-2xl">
                    Extra government taxes (levies, VAT, or custom taxes) added automatically to
                    new invoices and quotations when turned on.
                  </p>
                  <div className="text-xs text-muted-foreground pt-0.5">
                    Status:{' '}
                    <span className="font-medium text-foreground">
                      Levies {savedTax?.leviesEnabled ? 'On' : 'Off'} · VAT{' '}
                      {savedTax?.vatEnabled ? 'On' : 'Off'}
                      {customActiveCount > 0 ? ` · ${customActiveCount} custom tax` : ''}
                    </span>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setActiveTab('sales')}
                  className="inline-flex h-9 items-center gap-1.5 rounded-md border border-border bg-background px-3.5 text-xs font-medium text-foreground hover:bg-muted whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Change Settings
                  <ArrowRight className="size-3.5" />
                </button>
              </div>
            </div>
          </div>

          <SsnitControlCard businessId={bizId} compact />
        </div>
      )}

      {/* TAB 2: PAYE (Staff Income Tax) */}
      {activeTab === 'paye' && (
        <div className="space-y-5">
          <div className="rounded-lg border border-border bg-card overflow-hidden">
            <div className="flex flex-wrap items-start justify-between gap-3 border-b border-border px-5 py-4">
              <div>
                <h2 className="text-base font-semibold text-foreground">
                  Staff Income Tax (PAYE)
                </h2>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  When you record a payment to GRA, your bank/cash balance and books update
                  automatically.
                </p>
              </div>
              {isCeo ? (
                <button
                  type="button"
                  onClick={() => setShowPayeModal(true)}
                  className="inline-flex h-9 items-center gap-1.5 rounded-md bg-emerald-700 px-3.5 text-xs font-semibold text-white hover:bg-emerald-800 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Plus className="size-3.5" />
                  Record PAYE Payment
                </button>
              ) : (
                <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
                  <Lock className="size-3.5" />
                  Only the CEO can record payments
                </span>
              )}
            </div>

            <div className="grid sm:grid-cols-3 divide-y sm:divide-y-0 sm:divide-x divide-border border-b border-border">
              <div className="px-5 py-3.5">
                <div className="text-xs text-muted-foreground">Deducted from Payroll</div>
                <div className="mt-0.5 text-lg font-semibold tabular-nums text-foreground">
                  {formatMoney(totalPayePayroll, currency)}
                </div>
              </div>
              <div className="px-5 py-3.5">
                <div className="text-xs text-muted-foreground">Already Paid to GRA</div>
                <div className="mt-0.5 text-lg font-semibold tabular-nums text-emerald-700 dark:text-emerald-400">
                  {formatMoney(totalPayePaid, currency)}
                </div>
              </div>
              <div className="px-5 py-3.5">
                <div className="text-xs text-muted-foreground">Still Owed</div>
                <div className="mt-0.5 text-lg font-semibold tabular-nums text-foreground">
                  {formatMoney(totalPayeOutstanding, currency)}
                </div>
              </div>
            </div>

            {payePayments.length === 0 ? (
              <div className="px-5 py-8 text-center text-xs text-muted-foreground">
                No PAYE payments recorded yet.
                {isCeo ? ' Click "Record PAYE Payment" after paying GRA.' : ''}
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead className="bg-muted/40 text-muted-foreground">
                    <tr>
                      <th className="px-4 py-2.5 text-left font-medium">Date</th>
                      <th className="px-4 py-2.5 text-left font-medium">Month</th>
                      <th className="px-4 py-2.5 text-left font-medium">Receipt No.</th>
                      <th className="px-4 py-2.5 text-left font-medium">Paid From</th>
                      <th className="px-4 py-2.5 text-left font-medium">Voucher</th>
                      <th className="px-4 py-2.5 text-left font-medium">Recorded By</th>
                      <th className="px-4 py-2.5 text-right font-medium">Amount</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {payePayments.map((p) => (
                      <tr key={p.id} className="hover:bg-muted/20">
                        <td className="px-4 py-2.5 tabular-nums whitespace-nowrap">{p.paymentDate}</td>
                        <td className="px-4 py-2.5 font-medium text-foreground whitespace-nowrap">{p.periodLabel}</td>
                        <td className="px-4 py-2.5 font-mono text-foreground">{p.reference}</td>
                        <td className="px-4 py-2.5 text-muted-foreground">
                          {p.moneyAccountName || p.paymentMethod.replace('_', ' ')}
                        </td>
                        <td className="px-4 py-2.5 font-mono text-emerald-700 dark:text-emerald-400">
                          {p.journalEntryNo || 'Posted'}
                        </td>
                        <td className="px-4 py-2.5 text-muted-foreground">{p.recordedByName}</td>
                        <td className="px-4 py-2.5 text-right font-semibold tabular-nums text-foreground whitespace-nowrap">
                          {formatMoney(p.amount, currency)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Simple Take-Home Pay Estimator */}
          <div className="rounded-lg border border-border bg-card overflow-hidden">
            <div className="flex flex-wrap items-end justify-between gap-4 border-b border-border px-5 py-4">
              <div>
                <h2 className="text-base font-semibold text-foreground">
                  Quick Take-Home Pay Estimator
                </h2>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  Enter a staff member&apos;s monthly salary to see pension, tax, and take-home pay.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-4">
                <label className="block space-y-1 text-xs font-medium text-foreground">
                  <span>Monthly Salary ({currency})</span>
                  <input
                    type="number"
                    step="10"
                    min="0"
                    value={calcGross}
                    onChange={(e) => setCalcGross(e.target.value)}
                    className="h-9 w-40 rounded-md border border-input bg-background px-3 text-sm tabular-nums"
                  />
                </label>
                <label className="flex items-center gap-2 text-xs font-medium pt-5 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={ssnitMember}
                    onChange={(e) => setSsnitMember(e.target.checked)}
                    className="size-4 accent-primary"
                  />
                  Include SSNIT (5.5%)
                </label>
              </div>
            </div>

            <div className="grid sm:grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-border">
              <div className="px-5 py-3.5">
                <div className="text-xs text-muted-foreground">Staff SSNIT (5.5%)</div>
                <div className="mt-0.5 text-lg font-semibold tabular-nums text-foreground">
                  {formatMoney(empSsnit, currency)}
                </div>
                <div className="text-[11px] text-muted-foreground tabular-nums">
                  Business adds {formatMoney(employerSsnit, currency)} (13%)
                </div>
              </div>
              <div className="px-5 py-3.5">
                <div className="text-xs text-muted-foreground">Taxable Income</div>
                <div className="mt-0.5 text-lg font-semibold tabular-nums text-foreground">
                  {formatMoney(taxable, currency)}
                </div>
                <div className="text-[11px] text-muted-foreground">Salary minus staff SSNIT</div>
              </div>
              <div className="px-5 py-3.5">
                <div className="text-xs text-muted-foreground">PAYE Tax</div>
                <div className="mt-0.5 text-lg font-semibold tabular-nums text-primary">
                  {formatMoney(payeDue, currency)}
                </div>
                <div className="text-[11px] text-muted-foreground">Paid to GRA</div>
              </div>
              <div className="px-5 py-3.5 bg-emerald-500/[0.05]">
                <div className="text-xs text-muted-foreground">Take-Home Pay</div>
                <div className="mt-0.5 text-lg font-bold tabular-nums text-emerald-700 dark:text-emerald-400">
                  {formatMoney(netPay, currency)}
                </div>
                <div className="text-[11px] text-muted-foreground">Amount staff receives</div>
              </div>
            </div>

            <div className="border-t border-border px-5 py-2.5 bg-muted/20">
              <button
                type="button"
                onClick={() => setShowPayeBands((v) => !v)}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground hover:text-foreground cursor-pointer"
              >
                {showPayeBands ? (
                  <>
                    <ChevronUp className="size-3.5" />
                    Hide GRA tax band breakdown
                  </>
                ) : (
                  <>
                    <ChevronDown className="size-3.5" />
                    Show GRA tax band breakdown
                  </>
                )}
              </button>
            </div>

            {showPayeBands && (
              <div className="overflow-x-auto border-t border-border">
                <table className="w-full text-xs">
                  <thead className="bg-muted/40 text-muted-foreground">
                    <tr>
                      <th className="px-4 py-2 text-left font-medium">GRA Monthly Band</th>
                      <th className="px-4 py-2 text-right font-medium">Rate</th>
                      <th className="px-4 py-2 text-right font-medium">Amount in Band</th>
                      <th className="px-4 py-2 text-right font-medium">Tax</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {bandRows.map((b) => (
                      <tr key={b.label} className={b.slice > 0 ? '' : 'text-muted-foreground/60'}>
                        <td className="px-4 py-2">{b.label}</td>
                        <td className="px-4 py-2 text-right tabular-nums">
                          {(b.rate * 100).toFixed(1)}%
                        </td>
                        <td className="px-4 py-2 text-right tabular-nums">
                          {formatMoney(b.slice, currency)}
                        </td>
                        <td className="px-4 py-2 text-right font-semibold tabular-nums">
                          {formatMoney(b.tax, currency)}
                        </td>
                      </tr>
                    ))}
                    <tr className="bg-muted/30 font-semibold">
                      <td colSpan={2} className="px-4 py-2 text-right">
                        Total PAYE
                      </td>
                      <td className="px-4 py-2 text-right tabular-nums">
                        {formatMoney(taxable, currency)}
                      </td>
                      <td className="px-4 py-2 text-right tabular-nums text-primary">
                        {formatMoney(payeDue, currency)}
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 3: SSNIT (Staff Pension) */}
      {activeTab === 'ssnit' && (
        <div className="space-y-5">
          <SsnitControlCard businessId={bizId} />

          <div className="rounded-lg border border-border bg-card overflow-hidden">
            <div className="flex flex-wrap items-start justify-between gap-3 border-b border-border px-5 py-4">
              <div>
                <h2 className="text-base font-semibold text-foreground">
                  SSNIT Monthly Payments
                </h2>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  Choose which month to pay, which account to pay from, and whether to pay full or
                  part amount. Probation staff are excluded.
                </p>
              </div>
              {isCeo ? (
                <button
                  type="button"
                  onClick={() => setShowSsnitPicker(true)}
                  disabled={totalSsnitOutstanding <= 0.01}
                  className="inline-flex h-9 items-center gap-1.5 rounded-md bg-blue-700 px-3.5 text-xs font-semibold text-white hover:bg-blue-800 disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <CheckCircle2 className="size-3.5" />
                  Pay SSNIT (Choose Month &amp; Account)
                </button>
              ) : (
                <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
                  <Lock className="size-3.5" />
                  Only the CEO can pay SSNIT
                </span>
              )}
            </div>

            <div className="grid sm:grid-cols-3 divide-y sm:divide-y-0 sm:divide-x divide-border border-b border-border">
              <div className="px-5 py-3.5">
                <div className="text-xs text-muted-foreground">Total Due from Payroll (18.5%)</div>
                <div className="mt-0.5 text-lg font-semibold tabular-nums text-foreground">
                  {formatMoney(totalSsnitPayroll, currency)}
                </div>
              </div>
              <div className="px-5 py-3.5">
                <div className="text-xs text-muted-foreground">Already Paid to SSNIT</div>
                <div className="mt-0.5 text-lg font-semibold tabular-nums text-emerald-700 dark:text-emerald-400">
                  {formatMoney(totalSsnitPaid, currency)}
                </div>
              </div>
              <div className="px-5 py-3.5">
                <div className="text-xs text-muted-foreground">Still Owed</div>
                <div className="mt-0.5 text-lg font-semibold tabular-nums text-foreground">
                  {formatMoney(totalSsnitOutstanding, currency)}
                </div>
              </div>
            </div>

            {ssnitQueue.length === 0 ? (
              <div className="px-5 py-8 text-center text-xs text-muted-foreground">
                No payroll runs yet. Once you run payroll, monthly SSNIT amounts will show up here.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead className="bg-muted/40 text-muted-foreground">
                    <tr>
                      <th className="px-4 py-2.5 text-left font-medium">Month</th>
                      <th className="px-4 py-2.5 text-left font-medium">Staff</th>
                      <th className="px-4 py-2.5 text-right font-medium">Staff (5.5%)</th>
                      <th className="px-4 py-2.5 text-right font-medium">Business (13%)</th>
                      <th className="px-4 py-2.5 text-right font-medium">Total (18.5%)</th>
                      <th className="px-4 py-2.5 text-left font-medium">Status</th>
                      <th className="px-4 py-2.5 text-right font-medium">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {ssnitQueue.map((q) => (
                      <tr key={q.run.id} className="hover:bg-muted/20">
                        <td className="px-4 py-2.5 font-medium text-foreground whitespace-nowrap">
                          {q.run.monthLabel}
                          <span className="block text-[10.5px] font-mono text-muted-foreground">
                            {q.run.voucherNo || q.run.runDate}
                          </span>
                        </td>
                        <td className="px-4 py-2.5 text-muted-foreground">
                          {q.eligibleCount} eligible
                          {q.probationCount > 0 ? ` · ${q.probationCount} on probation` : ''}
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono tabular-nums">
                          {formatMoney(q.empSsnit, currency)}
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono tabular-nums text-blue-700 dark:text-blue-300">
                          +{formatMoney(q.erSsnit, currency)}
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono font-semibold tabular-nums text-foreground">
                          {formatMoney(q.combined, currency)}
                        </td>
                        <td className="px-4 py-2.5 whitespace-nowrap">
                          {q.combined <= 0 ? (
                            <span className="text-muted-foreground">Muted / None</span>
                          ) : q.run.ssnitStatus === 'paid' || q.remaining <= 0.01 ? (
                            <span className="font-medium text-emerald-700 dark:text-emerald-400">
                              Paid{q.run.ssnitPaidDate ? ` · ${q.run.ssnitPaidDate}` : ''}
                            </span>
                          ) : q.run.ssnitStatus === 'partial' || q.paidSoFar > 0 ? (
                            <span className="font-medium text-amber-700 dark:text-amber-400 tabular-nums">
                              Part paid · {formatMoney(q.remaining, currency)} left
                            </span>
                          ) : (
                            <span className="font-medium text-blue-700 dark:text-blue-400">
                              Unpaid
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-2.5 text-right whitespace-nowrap">
                          {q.combined > 0 && q.run.ssnitStatus !== 'paid' && q.remaining > 0.01 ? (
                            isCeo ? (
                              <button
                                type="button"
                                onClick={() => setSsnitTargetRun(q.run)}
                                className="inline-flex items-center gap-1 rounded-md bg-blue-700 px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-blue-800 whitespace-nowrap shrink-0 cursor-pointer"
                              >
                                <CheckCircle2 className="size-3.5" />
                                {q.paidSoFar > 0 ? 'Pay Balance' : 'Pay SSNIT'}
                              </button>
                            ) : (
                              <span className="text-[11px] text-muted-foreground">CEO only</span>
                            )
                          ) : q.run.ssnitPaymentRef ? (
                            <span className="font-mono text-[10.5px] text-muted-foreground">
                              {q.run.ssnitPaymentRef}
                            </span>
                          ) : (
                            <span className="text-muted-foreground">—</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {ssnitPayments.length > 0 && (
            <div className="rounded-lg border border-border bg-card overflow-hidden">
              <div className="border-b border-border px-5 py-3.5">
                <h3 className="text-sm font-semibold text-foreground">Past SSNIT Payments</h3>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead className="bg-muted/40 text-muted-foreground">
                    <tr>
                      <th className="px-4 py-2 text-left font-medium">Date</th>
                      <th className="px-4 py-2 text-left font-medium">Month</th>
                      <th className="px-4 py-2 text-right font-medium">Staff (5.5%)</th>
                      <th className="px-4 py-2 text-right font-medium">Business (13%)</th>
                      <th className="px-4 py-2 text-right font-medium">Total Paid</th>
                      <th className="px-4 py-2 text-left font-medium">Receipt No.</th>
                      <th className="px-4 py-2 text-left font-medium">Voucher</th>
                      <th className="px-4 py-2 text-left font-medium">By</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {ssnitPayments.map((sp) => (
                      <tr key={sp.id} className="hover:bg-muted/20">
                        <td className="px-4 py-2 tabular-nums whitespace-nowrap">{sp.paymentDate}</td>
                        <td className="px-4 py-2 font-medium text-foreground whitespace-nowrap">
                          {sp.periodLabel}
                          {sp.probationExcludedCount > 0 && (
                            <span className="block text-[10px] text-muted-foreground">
                              {sp.probationExcludedCount} probation excluded
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-2 text-right font-mono tabular-nums">
                          {formatMoney(sp.employeeSsnit, currency)}
                        </td>
                        <td className="px-4 py-2 text-right font-mono tabular-nums">
                          {formatMoney(sp.employerSsnit, currency)}
                        </td>
                        <td className="px-4 py-2 text-right font-mono font-semibold tabular-nums text-emerald-700 dark:text-emerald-400 whitespace-nowrap">
                          {formatMoney(sp.totalAmount, currency)}
                        </td>
                        <td className="px-4 py-2 font-mono">{sp.reference}</td>
                        <td className="px-4 py-2 font-mono text-emerald-700 dark:text-emerald-400">
                          {sp.journalEntryNo || 'Posted'}
                        </td>
                        <td className="px-4 py-2 text-muted-foreground">{sp.recordedByName}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB 4: SALES TAX SETTINGS (Clean single-surface form with ONE Save button) */}
      {activeTab === 'sales' && (
        <div className="rounded-lg border border-border bg-card overflow-hidden">
          <div className="flex flex-wrap items-start justify-between gap-3 border-b border-border px-5 py-4">
            <div>
              <h2 className="text-base font-semibold text-foreground flex items-center gap-2">
                <ShieldCheck className="size-4 text-primary" />
                Taxes Charged on Sales
              </h2>
              <p className="mt-0.5 text-xs text-muted-foreground">
                Turn a tax on only if your business charges it. Changes apply to new invoices and
                quotations only — past receipts do not change.
              </p>
            </div>
            {!isAdmin && (
              <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
                <Lock className="size-3.5" />
                View only
              </span>
            )}
          </div>

          <div className="divide-y divide-border">
            {/* 1. NHIL, GETFund, COVID Levies */}
            <div className="px-5 py-5 space-y-3">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div className="space-y-0.5 min-w-[240px] flex-1">
                  <div className="text-sm font-semibold text-foreground">
                    Government Sales Levies (NHIL, GETFund &amp; COVID-19)
                  </div>
                  <p className="text-xs text-muted-foreground">
                    Optional percentage levies added to the bill subtotal on new invoices and quotes.
                    {totalLeviesCharged > 0 && (
                      <span className="ml-1 text-foreground font-medium tabular-nums">
                        Collected so far: {formatMoney(totalLeviesCharged, currency)}
                      </span>
                    )}
                  </p>
                </div>
                <label className="inline-flex items-center gap-2 text-xs font-semibold cursor-pointer select-none shrink-0">
                  <input
                    type="checkbox"
                    disabled={!isAdmin}
                    checked={leviesEnabled}
                    onChange={(e) => setLeviesEnabled(e.target.checked)}
                    className="size-4 accent-primary"
                  />
                  {leviesEnabled ? 'On' : 'Off'}
                </label>
              </div>

              {leviesEnabled ? (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 max-w-lg pt-1">
                  <label className="block space-y-1 text-xs text-muted-foreground">
                    <span>NHIL (%)</span>
                    <input
                      type="number"
                      step="0.1"
                      min="0"
                      max="50"
                      disabled={!isAdmin}
                      value={nhilRate}
                      onChange={(e) => setNhilRate(e.target.value)}
                      className="h-9 w-full rounded-md border border-input bg-background px-2.5 text-sm text-foreground tabular-nums disabled:opacity-60"
                    />
                  </label>
                  <label className="block space-y-1 text-xs text-muted-foreground">
                    <span>GETFund (%)</span>
                    <input
                      type="number"
                      step="0.1"
                      min="0"
                      max="50"
                      disabled={!isAdmin}
                      value={getfundRate}
                      onChange={(e) => setGetfundRate(e.target.value)}
                      className="h-9 w-full rounded-md border border-input bg-background px-2.5 text-sm text-foreground tabular-nums disabled:opacity-60"
                    />
                  </label>
                  <label className="block space-y-1 text-xs text-muted-foreground">
                    <span>COVID-19 (%)</span>
                    <input
                      type="number"
                      step="0.1"
                      min="0"
                      max="50"
                      disabled={!isAdmin}
                      value={covidRate}
                      onChange={(e) => setCovidRate(e.target.value)}
                      className="h-9 w-full rounded-md border border-input bg-background px-2.5 text-sm text-foreground tabular-nums disabled:opacity-60"
                    />
                  </label>
                </div>
              ) : (
                <p className="text-xs text-muted-foreground">
                  Currently off — tick the box above if you want to charge these levies on sales.
                </p>
              )}
            </div>

            {/* 2. Standard VAT */}
            <div className="px-5 py-5 space-y-3">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div className="space-y-0.5 min-w-[240px] flex-1">
                  <div className="text-sm font-semibold text-foreground">Standard VAT</div>
                  <p className="text-xs text-muted-foreground">
                    Value-Added Tax added on top of the subtotal plus any levies above.
                    {vat > 0 && (
                      <span className="ml-1 text-foreground font-medium tabular-nums">
                        Collected so far: {formatMoney(vat, currency)}
                      </span>
                    )}
                  </p>
                </div>
                <label className="inline-flex items-center gap-2 text-xs font-semibold cursor-pointer select-none shrink-0">
                  <input
                    type="checkbox"
                    disabled={!isAdmin}
                    checked={vatEnabled}
                    onChange={(e) => setVatEnabled(e.target.checked)}
                    className="size-4 accent-primary"
                  />
                  {vatEnabled ? 'On' : 'Off'}
                </label>
              </div>

              {vatEnabled ? (
                <div className="max-w-[160px] pt-1">
                  <label className="block space-y-1 text-xs text-muted-foreground">
                    <span>VAT Rate (%)</span>
                    <input
                      type="number"
                      step="0.1"
                      min="0"
                      max="50"
                      disabled={!isAdmin}
                      value={vatRate}
                      onChange={(e) => setVatRate(e.target.value)}
                      className="h-9 w-full rounded-md border border-input bg-background px-2.5 text-sm text-foreground tabular-nums disabled:opacity-60"
                    />
                  </label>
                </div>
              ) : (
                <p className="text-xs text-muted-foreground">
                  Currently off — tick the box above if your business is VAT registered.
                </p>
              )}
            </div>

            {/* 3. Custom Taxes */}
            <div className="px-5 py-5 space-y-3">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="space-y-0.5 min-w-[240px] flex-1">
                  <div className="text-sm font-semibold text-foreground">
                    Extra Custom Taxes (Optional)
                  </div>
                  <p className="text-xs text-muted-foreground">
                    Add any special business tax by name and percentage (for example Service Tax or
                    Tourism Levy).
                  </p>
                </div>
                {isCeo ? (
                  <button
                    type="button"
                    onClick={addCustomTaxRow}
                    className="inline-flex h-8 items-center gap-1 rounded-md border border-border bg-background px-3 text-xs font-medium hover:bg-muted whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Plus className="size-3.5" />
                    Add Tax
                  </button>
                ) : (
                  <span className="inline-flex items-center gap-1 text-xs text-muted-foreground shrink-0">
                    <Lock className="size-3" />
                    CEO only
                  </span>
                )}
              </div>

              {customTaxDrafts.length === 0 ? (
                <p className="text-xs text-muted-foreground">
                  No custom taxes added yet.
                  {isCeo ? ' Click "Add Tax" if you need one.' : ''}
                </p>
              ) : (
                <div className="divide-y divide-border border-t border-border">
                  {customTaxDrafts.map((row) => (
                    <div
                      key={row.id}
                      className="grid gap-3 py-3 sm:grid-cols-12 items-end"
                    >
                      <div className="sm:col-span-5">
                        <label className="block text-xs text-muted-foreground mb-1">
                          Tax Name
                        </label>
                        <input
                          type="text"
                          disabled={!isCeo}
                          value={row.name}
                          onChange={(e) =>
                            setCustomTaxDrafts((prev) =>
                              prev.map((x) => (x.id === row.id ? { ...x, name: e.target.value } : x))
                            )
                          }
                          placeholder="e.g. Service Tax"
                          className="h-9 w-full rounded-md border border-input bg-background px-2.5 text-sm text-foreground disabled:opacity-60"
                        />
                      </div>
                      <div className="sm:col-span-2">
                        <label className="block text-xs text-muted-foreground mb-1">
                          Rate (%)
                        </label>
                        <input
                          type="number"
                          step="0.01"
                          min="0"
                          max="100"
                          disabled={!isCeo}
                          value={row.rate}
                          onChange={(e) =>
                            setCustomTaxDrafts((prev) =>
                              prev.map((x) => (x.id === row.id ? { ...x, rate: e.target.value } : x))
                            )
                          }
                          placeholder="5"
                          className="h-9 w-full rounded-md border border-input bg-background px-2.5 text-sm text-foreground tabular-nums disabled:opacity-60"
                        />
                      </div>
                      <div className="sm:col-span-4 flex flex-wrap items-center gap-4 h-9">
                        <label className="inline-flex items-center gap-1.5 text-xs font-medium cursor-pointer select-none">
                          <input
                            type="checkbox"
                            disabled={!isCeo}
                            checked={row.active}
                            onChange={(e) =>
                              setCustomTaxDrafts((prev) =>
                                prev.map((x) =>
                                  x.id === row.id ? { ...x, active: e.target.checked } : x
                                )
                              )
                            }
                            className="size-4 accent-primary"
                          />
                          On
                        </label>
                        <label className="inline-flex items-center gap-1.5 text-xs font-medium cursor-pointer select-none">
                          <input
                            type="checkbox"
                            disabled={!isCeo || !row.active}
                            checked={row.applyByDefault}
                            onChange={(e) =>
                              setCustomTaxDrafts((prev) =>
                                prev.map((x) =>
                                  x.id === row.id
                                    ? { ...x, applyByDefault: e.target.checked }
                                    : x
                                )
                              )
                            }
                            className="size-4 accent-primary"
                          />
                          Add to new invoices
                        </label>
                      </div>
                      {isCeo && (
                        <div className="sm:col-span-1 flex justify-end h-9 items-center">
                          <button
                            type="button"
                            onClick={() =>
                              setCustomTaxDrafts((prev) => prev.filter((x) => x.id !== row.id))
                            }
                            aria-label={`Remove ${row.name || 'tax'}`}
                            className="rounded-md p-1.5 text-muted-foreground hover:bg-destructive/10 hover:text-destructive cursor-pointer"
                          >
                            <Trash2 className="size-4" />
                          </button>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}

              {customTaxSummary.rows.length > 0 && (
                <div className="pt-2 text-xs text-muted-foreground tabular-nums">
                  Collected so far:{' '}
                  {customTaxSummary.rows
                    .map((r) => `${r.name} ${formatMoney(r.total, currency)}`)
                    .join(' · ')}
                </div>
              )}
            </div>
          </div>

          {/* Single Save Bar */}
          {isAdmin && (
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border bg-muted/20 px-5 py-3.5">
              <span className="text-xs text-muted-foreground">
                Saved now: Levies {savedTax?.leviesEnabled ? 'On' : 'Off'} · VAT{' '}
                {savedTax?.vatEnabled ? 'On' : 'Off'}
                {customActiveCount > 0 ? ` · ${customActiveCount} custom tax` : ''}
              </span>
              <button
                type="button"
                disabled={savingTax}
                onClick={() => void saveTaxSettings()}
                className="inline-flex h-9 items-center gap-1.5 rounded-md bg-primary px-4 text-xs font-semibold text-primary-foreground hover:opacity-90 disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <CheckCircle2 className="size-3.5" />
                {savingTax ? 'Saving...' : 'Save Sales Tax Settings'}
              </button>
            </div>
          )}
        </div>
      )}

      <PayePaymentModal
        key={showPayeModal ? 'tax-paye-open' : 'tax-paye-closed'}
        open={showPayeModal}
        businessId={bizId}
        currency={currency}
        onClose={() => setShowPayeModal(false)}
      />

      <SsnitPaymentModal
        key={showSsnitPicker ? 'tax-ssnit-picker' : ssnitTargetRun?.id || 'tax-ssnit-closed'}
        open={Boolean(ssnitTargetRun) || showSsnitPicker}
        businessId={bizId}
        currency={currency}
        run={ssnitTargetRun}
        allowMonthSelect={showSsnitPicker}
        onClose={() => {
          setSsnitTargetRun(null);
          setShowSsnitPicker(false);
        }}
      />
    </div>
  );
}

export function ServiceReviewsPage() {
  const { workspace, activeBusiness, refreshWorkspace, toast } = useApp();
  const bizId = activeBusiness?.id || '';
  const reviews = useMemo(
    () => (workspace?.serviceReviews || []).filter((r) => r.businessId === bizId),
    [workspace?.serviceReviews, bizId]
  );
  const invoices = useMemo(
    () => (workspace?.invoices || []).filter((i) => i.businessId === bizId),
    [workspace?.invoices, bizId]
  );

  const [showAdd, setShowAdd] = useState(false);
  const [form, setForm] = useState({
    customerName: '',
    invoiceNumber: '',
    serviceRating: '5',
    qualityRating: '5',
    timelinessRating: '5',
    comments: '',
  });

  const avg = (arr: number[]) =>
    arr.length > 0 ? arr.reduce((s, n) => s + n, 0) / arr.length : 0;

  const avgService = avg(reviews.map((r) => r.serviceRating));
  const avgQuality = avg(reviews.map((r) => r.qualityRating));
  const avgTimeliness = avg(reviews.map((r) => r.timelinessRating));
  const avgOverall = avg(
    reviews.map((r) => (r.serviceRating + r.qualityRating + r.timelinessRating) / 3)
  );

  const dimensionData = [
    { name: 'Customer Service', score: Number(avgService.toFixed(2)) },
    { name: 'Print / Work Quality', score: Number(avgQuality.toFixed(2)) },
    { name: 'Timeliness', score: Number(avgTimeliness.toFixed(2)) },
    { name: 'Overall Avg', score: Number(avgOverall.toFixed(2)) },
  ];

  const starDist = useMemo(() => {
    const counts = [1, 2, 3, 4, 5].map((star) => ({ star: `${star} ★`, count: 0 }));
    reviews.forEach((r) => {
      const rounded = Math.min(
        5,
        Math.max(1, Math.round((r.serviceRating + r.qualityRating + r.timelinessRating) / 3))
      );
      counts[rounded - 1].count += 1;
    });
    return counts;
  }, [reviews]);

  const serviceBreakdown = useMemo(() => {
    const map = new Map<string, { sum: number; count: number }>();
    reviews.forEach((r) => {
      const inv = invoices.find((i) => i.id === r.invoiceId || i.invoiceNumber === r.invoiceNumber);
      const score = (r.serviceRating + r.qualityRating + r.timelinessRating) / 3;
      const labels = inv && inv.lines.length > 0 ? inv.lines.map((l) => l.description) : ['General Service'];
      labels.forEach((lbl) => {
        const key = (lbl || 'General Service').trim();
        const cur = map.get(key) || { sum: 0, count: 0 };
        cur.sum += score;
        cur.count += 1;
        map.set(key, cur);
      });
    });
    return Array.from(map.entries())
      .map(([service, v]) => ({ service, avg: v.sum / v.count, count: v.count }))
      .sort((a, b) => a.avg - b.avg);
  }, [reviews, invoices]);

  async function addReview(e: React.FormEvent) {
    e.preventDefault();
    try {
      await api.createReview({
        businessId: bizId,
        ...form,
        serviceRating: Number(form.serviceRating),
        qualityRating: Number(form.qualityRating),
        timelinessRating: Number(form.timelinessRating),
      });
      setForm({
        customerName: '',
        invoiceNumber: '',
        serviceRating: '5',
        qualityRating: '5',
        timelinessRating: '5',
        comments: '',
      });
      setShowAdd(false);
      await refreshWorkspace();
      toast('Review logged.');
    } catch (err) {
      toast((err as Error).message, 'error');
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight flex items-center gap-2">
            <Star className="size-6 text-primary" />
            Customer Reviews &amp; Service Quality
          </h1>
          <p className="text-sm text-muted-foreground">
            Graphical feedback analytics from post-payment rating links. Services below 3.5★ are flagged for management attention.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowAdd((v) => !v)}
          className="inline-flex h-9 items-center gap-1.5 rounded-md bg-primary px-4 text-xs font-medium text-primary-foreground cursor-pointer"
        >
          <Plus className="size-3.5" />
          Log feedback
        </button>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border border-border bg-card p-4">
          <div className="text-xs text-muted-foreground">Overall Rating</div>
          <div className="mt-1 text-2xl font-bold text-primary tabular-nums">
            {reviews.length ? `${avgOverall.toFixed(2)} / 5` : '—'}
          </div>
          <div className="text-xs text-muted-foreground">{reviews.length} total reviews</div>
        </div>
        <div className="rounded-xl border border-border bg-card p-4">
          <div className="text-xs text-muted-foreground">Service Courtesy</div>
          <div className="mt-1 text-2xl font-semibold tabular-nums">
            {reviews.length ? `${avgService.toFixed(2)} ★` : '—'}
          </div>
        </div>
        <div className="rounded-xl border border-border bg-card p-4">
          <div className="text-xs text-muted-foreground">Work Quality</div>
          <div className="mt-1 text-2xl font-semibold tabular-nums">
            {reviews.length ? `${avgQuality.toFixed(2)} ★` : '—'}
          </div>
        </div>
        <div className="rounded-xl border border-border bg-card p-4">
          <div className="text-xs text-muted-foreground">Timeliness</div>
          <div className="mt-1 text-2xl font-semibold tabular-nums">
            {reviews.length ? `${avgTimeliness.toFixed(2)} ★` : '—'}
          </div>
        </div>
      </div>

      {showAdd && (
        <form onSubmit={addReview} className="rounded-xl border border-border bg-card p-5 space-y-3">
          <h2 className="text-sm font-semibold">Log Customer Review</h2>
          <div className="grid gap-3 sm:grid-cols-5">
            <input
              required
              placeholder="Customer name"
              value={form.customerName}
              onChange={(e) => setForm({ ...form, customerName: e.target.value })}
              className="h-10 rounded-md border border-input bg-background px-3 text-sm"
            />
            <input
              placeholder="Invoice # (optional)"
              value={form.invoiceNumber}
              onChange={(e) => setForm({ ...form, invoiceNumber: e.target.value })}
              className="h-10 rounded-md border border-input bg-background px-3 text-sm font-mono"
            />
            <select
              value={form.serviceRating}
              onChange={(e) => setForm({ ...form, serviceRating: e.target.value })}
              className="h-10 rounded-md border border-input bg-background px-3 text-sm"
            >
              {[5, 4, 3, 2, 1].map((n) => (
                <option key={n} value={n}>
                  Service: {n} ★
                </option>
              ))}
            </select>
            <select
              value={form.qualityRating}
              onChange={(e) => setForm({ ...form, qualityRating: e.target.value })}
              className="h-10 rounded-md border border-input bg-background px-3 text-sm"
            >
              {[5, 4, 3, 2, 1].map((n) => (
                <option key={n} value={n}>
                  Quality: {n} ★
                </option>
              ))}
            </select>
            <select
              value={form.timelinessRating}
              onChange={(e) => setForm({ ...form, timelinessRating: e.target.value })}
              className="h-10 rounded-md border border-input bg-background px-3 text-sm"
            >
              {[5, 4, 3, 2, 1].map((n) => (
                <option key={n} value={n}>
                  Timeliness: {n} ★
                </option>
              ))}
            </select>
          </div>
          <input
            placeholder="Customer comments..."
            value={form.comments}
            onChange={(e) => setForm({ ...form, comments: e.target.value })}
            className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
          />
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setShowAdd(false)} className="h-9 rounded-md border border-border px-4 text-xs cursor-pointer">
              Cancel
            </button>
            <button type="submit" className="h-9 rounded-md bg-primary px-4 text-xs font-medium text-primary-foreground cursor-pointer">
              Save review
            </button>
          </div>
        </form>
      )}

      {reviews.length === 0 ? (
        <EmptyState
          icon={Star}
          title="No customer reviews yet"
          description="Customers receive a rating link automatically when their online payment is confirmed."
        />
      ) : (
        <>
          <div className="grid gap-5 lg:grid-cols-2">
            <div className="min-w-0 rounded-xl border border-border bg-card p-5 space-y-2">
              <h2 className="text-sm font-semibold">Average Score by Dimension (out of 5)</h2>
              <div className="h-56 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={dimensionData}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e4e4e7" />
                    <XAxis dataKey="name" tick={{ fontSize: 11 }} />
                    <YAxis domain={[0, 5]} tick={{ fontSize: 11 }} />
                    <Tooltip />
                    <Bar dataKey="score" fill="#7c185c" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
            <div className="min-w-0 rounded-xl border border-border bg-card p-5 space-y-2">
              <h2 className="text-sm font-semibold">Star Rating Distribution</h2>
              <div className="h-56 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={starDist}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e4e4e7" />
                    <XAxis dataKey="star" tick={{ fontSize: 11 }} />
                    <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                    <Tooltip />
                    <Bar dataKey="count" fill="#0f766e" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>

          {serviceBreakdown.length > 0 && (
            <div className="rounded-xl border border-border bg-card overflow-x-auto">
              <div className="border-b border-border px-4 py-3">
                <h2 className="text-sm font-semibold">Service / Product Rating Performance</h2>
              </div>
              <table className="w-full text-sm">
                <thead className="bg-muted/50 text-xs text-muted-foreground">
                  <tr>
                    <th className="px-4 py-2.5 text-left font-medium">Product / Service</th>
                    <th className="px-4 py-2.5 text-right font-medium">Reviews</th>
                    <th className="px-4 py-2.5 text-right font-medium">Average Score</th>
                    <th className="px-4 py-2.5 text-left font-medium">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {serviceBreakdown.map((s) => (
                    <tr key={s.service}>
                      <td className="px-4 py-2.5 font-medium">{s.service}</td>
                      <td className="px-4 py-2.5 text-right tabular-nums text-xs">{s.count}</td>
                      <td className="px-4 py-2.5 text-right tabular-nums font-semibold">
                        {s.avg.toFixed(2)} ★
                      </td>
                      <td className="px-4 py-2.5 text-xs">
                        {s.avg < 3.5 ? (
                          <span className="inline-flex items-center gap-1 font-semibold text-destructive">
                            <AlertTriangle className="size-3.5" />
                            Needs attention (&lt; 3.5★)
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-emerald-700 font-medium">
                            <CheckCircle2 className="size-3.5" />
                            Strong
                          </span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          <div className="grid gap-3 md:grid-cols-2">
            {reviews.map((r) => (
              <div key={r.id} className="rounded-xl border border-border bg-card p-4 space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-sm">{r.customerName}</span>
                  <span className="text-muted-foreground">{formatDate(r.submittedAt)}</span>
                </div>
                <div className="text-xs text-muted-foreground flex flex-wrap gap-3 tabular-nums">
                  {r.invoiceNumber && <span className="font-mono">{r.invoiceNumber}</span>}
                  <span>Service: {r.serviceRating}★</span>
                  <span>Quality: {r.qualityRating}★</span>
                  <span>Timeliness: {r.timelinessRating}★</span>
                </div>
                {r.comments && <p className="text-sm text-foreground pt-1">{r.comments}</p>}
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  );
}

export { DailyClosingPage } from './DailyClosingPage';

export function BusinessLoansPage() {
  const { activeBusiness } = useApp();
  const bizId = activeBusiness?.id || '';
  return <LoansManagementPanel businessId={bizId} showPageHeader />;
}

export function AuditLogPage() {
  const { workspace, activeBusiness, toast } = useApp();
  const bizId = activeBusiness?.id || '';
  const logs = workspace?.auditLogs || [];
  const [search, setSearch] = useState('');
  const [report, setReport] = useState<AccountAuditReport | null>(null);
  const [running, setRunning] = useState(false);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return logs.filter(
      (l) => !q || `${l.userName} ${l.action} ${l.entity} ${l.detail}`.toLowerCase().includes(q)
    );
  }, [logs, search]);

  async function runAudit() {
    if (!bizId) return;
    setRunning(true);
    try {
      const res = await api.runAccountAudit(bizId);
      setReport(res);
      toast(`Full accounting audit complete — Health Score: ${res.healthScore}/100.`);
    } catch (err) {
      toast((err as Error).message, 'error');
    } finally {
      setRunning(false);
    }
  }

  function exportAuditPdf() {
    if (!report) return;
    const rows: ReportPdfRow[] = report.findings.map((f) => ({
      cells: [
        `[${f.severity.toUpperCase()}] ${f.title}`,
        f.category,
        f.metric || '—',
        f.solution,
      ],
      highlight: f.severity === 'critical' ? 'negative' : f.severity === 'pass' ? 'positive' : undefined,
    }));
    void downloadFinancialReportPdf({
      business: activeBusiness || undefined,
      reportTitle: `Accounting Audit Report (Score: ${report.healthScore}/100)`,
      periodLabel: formatDateTime(report.generatedAt),
      headers: ['Finding', 'Category', 'Metric', 'Proposed Corrective Solution'],
      rows,
      filenameSlug: 'account-audit-report',
    });
  }

  const severityStyle = (sev: string) => {
    if (sev === 'critical') return 'border-destructive/40 bg-destructive/5 text-destructive';
    if (sev === 'warning') return 'border-amber-400/50 bg-amber-50/70 text-amber-800';
    if (sev === 'pass') return 'border-emerald-300/60 bg-emerald-50/60 text-emerald-800';
    return 'border-border bg-muted/40 text-foreground';
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight flex items-center gap-2">
            <ShieldCheck className="size-6 text-primary" />
            Audit Log &amp; System Health Check
          </h1>
          <p className="text-sm text-muted-foreground">
            Run a full automated accounting audit with decision-making recommendations, or inspect the chronological activity log.
          </p>
        </div>
        <button
          type="button"
          disabled={running}
          onClick={() => void runAudit()}
          className="inline-flex h-10 items-center gap-2 rounded-md bg-primary px-4 text-xs font-semibold text-primary-foreground cursor-pointer"
        >
          <FileSearch className="size-4" />
          {running ? 'Auditing accounts...' : 'Audit Entire Account System'}
        </button>
      </div>

      {/* Audit Decision Report */}
      {report && (
        <div className="rounded-xl border border-primary/30 bg-card p-5 space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-3 border-b border-border pb-4">
            <div>
              <div className="text-xs font-semibold uppercase tracking-wide text-primary">
                Automated Accounting Audit Report
              </div>
              <h2 className="text-lg font-semibold">{report.businessName}</h2>
              <p className="text-xs text-muted-foreground">
                Generated {formatDateTime(report.generatedAt)}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <div className="rounded-lg border border-border bg-muted/40 px-4 py-2 text-right">
                <div className="text-[11px] text-muted-foreground">Health Score</div>
                <div
                  className={`text-2xl font-bold tabular-nums ${
                    report.healthScore >= 80
                      ? 'text-emerald-700'
                      : report.healthScore >= 60
                        ? 'text-amber-700'
                        : 'text-destructive'
                  }`}
                >
                  {report.healthScore}/100
                </div>
              </div>
              <button
                type="button"
                onClick={() =>
                  exportCsv(
                    `account-audit-${activeBusiness?.name || 'ggap'}.csv`,
                    ['Severity', 'Category', 'Title', 'Detail', 'Metric', 'Proposed Solution'],
                    report.findings.map((f) => [
                      f.severity,
                      f.category,
                      f.title,
                      f.detail,
                      f.metric || '',
                      f.solution,
                    ])
                  )
                }
                className="inline-flex h-9 items-center gap-1 rounded-md border border-border px-3 text-xs font-medium hover:bg-secondary cursor-pointer"
              >
                <Download className="size-3.5" />
                CSV
              </button>
              <button
                type="button"
                onClick={exportAuditPdf}
                className="inline-flex h-9 items-center gap-1 rounded-md bg-primary px-3 text-xs font-medium text-primary-foreground cursor-pointer"
              >
                <Download className="size-3.5" />
                PDF Report
              </button>
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-4 text-xs">
            <div className="rounded-lg border border-destructive/30 bg-destructive/5 p-3">
              <div className="text-muted-foreground">Critical Issues</div>
              <div className="text-xl font-bold text-destructive tabular-nums">{report.summary.critical}</div>
            </div>
            <div className="rounded-lg border border-amber-300 bg-amber-50/70 p-3">
              <div className="text-muted-foreground">Warnings</div>
              <div className="text-xl font-bold text-amber-800 tabular-nums">{report.summary.warning}</div>
            </div>
            <div className="rounded-lg border border-border bg-muted/40 p-3">
              <div className="text-muted-foreground">Advisory / Info</div>
              <div className="text-xl font-bold tabular-nums">{report.summary.info}</div>
            </div>
            <div className="rounded-lg border border-emerald-300 bg-emerald-50/60 p-3">
              <div className="text-muted-foreground">Checks Passed</div>
              <div className="text-xl font-bold text-emerald-700 tabular-nums">{report.summary.pass}</div>
            </div>
          </div>

          <div className="space-y-3">
            {report.findings.map((f) => (
              <div key={f.id} className={`rounded-lg border p-4 space-y-1.5 ${severityStyle(f.severity)}`}>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-sm font-semibold">
                    {f.severity === 'pass' ? (
                      <CheckCircle2 className="size-4" />
                    ) : f.severity === 'info' ? (
                      <Info className="size-4" />
                    ) : (
                      <AlertTriangle className="size-4" />
                    )}
                    <span>{f.title}</span>
                  </div>
                  <span className="text-[11px] font-mono uppercase">
                    {f.category}
                    {f.metric ? ` · ${f.metric}` : ''}
                  </span>
                </div>
                <p className="text-xs opacity-90">{f.detail}</p>
                <div className="text-xs font-medium pt-1">
                  Recommended Action: <span className="font-normal">{f.solution}</span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      <FilterBar
        search={search}
        onSearchChange={setSearch}
        searchPlaceholder="Search user, action, module, or detail..."
      />

      <div className="rounded-xl border border-border bg-card overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="bg-muted/50 text-xs text-muted-foreground">
            <tr>
              <th className="px-4 py-3 text-left font-medium">Timestamp</th>
              <th className="px-4 py-3 text-left font-medium">User</th>
              <th className="px-4 py-3 text-left font-medium">Action</th>
              <th className="px-4 py-3 text-left font-medium">Entity</th>
              <th className="px-4 py-3 text-left font-medium">Detail</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {filtered.length === 0 ? (
              <tr>
                <td colSpan={5} className="px-4 py-8 text-center text-xs text-muted-foreground">
                  No audit events match your search.
                </td>
              </tr>
            ) : (
              filtered.slice(0, 100).map((l) => (
                <tr key={l.id}>
                  <td className="px-4 py-2.5 text-xs text-muted-foreground whitespace-nowrap">
                    {formatDateTime(l.createdAt)}
                  </td>
                  <td className="px-4 py-2.5 text-xs font-medium">{l.userName}</td>
                  <td className="px-4 py-2.5 font-mono text-xs text-primary">{l.action}</td>
                  <td className="px-4 py-2.5 text-xs">{l.entity}</td>
                  <td className="px-4 py-2.5 text-xs text-muted-foreground">{l.detail}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
