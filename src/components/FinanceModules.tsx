import React, { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  Download,
  Landmark,
  Pencil,
  Plus,
  Printer,
  Receipt,
  Star,
  Trash2,
  Wallet,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { api } from '../lib/api';
import { computePayeClient, exportCsv, formatDateTime, formatMoney } from '../lib/format';
import { enqueueOutbox } from '../lib/outbox';
import type { BusinessLoan, ExpenseRecord } from '../types/ggap';
import { ConfirmDialog, EmptyState, FilterBar, StatusLabel } from './UiPrimitives';

const EXPENSE_CATEGORIES = [
  'Materials & consumables',
  'Utilities (electricity & water)',
  'Machine maintenance & repairs',
  'Transport & delivery',
  'Rent & premises',
  'Administrative overheads',
];

export function ExpensesPage() {
  const { workspace, activeBusiness, refreshWorkspace, toast } = useApp();
  const bizId = activeBusiness?.id || '';
  const allExpenses = (workspace?.expenses || []).filter((e) => e.businessId === bizId);
  const accounts = (workspace?.moneyAccounts || []).filter((a) => a.businessId === bizId);

  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [form, setForm] = useState({
    category: EXPENSE_CATEGORIES[0],
    description: '',
    vendor: '',
    amount: '',
    moneyAccountId: accounts[0]?.id || '',
  });
  const [editing, setEditing] = useState<ExpenseRecord | null>(null);
  const [editForm, setEditForm] = useState({
    category: EXPENSE_CATEGORIES[0],
    description: '',
    vendor: '',
    amount: '',
    date: '',
  });
  const [deleteTarget, setDeleteTarget] = useState<ExpenseRecord | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (accounts.length > 0 && !accounts.some((a) => a.id === form.moneyAccountId)) {
      setForm((prev) => ({ ...prev, moneyAccountId: accounts[0].id }));
    }
  }, [accounts, form.moneyAccountId]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return allExpenses.filter((e) => {
      if (categoryFilter !== 'all' && e.category !== categoryFilter) return false;
      if (!q) return true;
      return (
        e.description.toLowerCase().includes(q) ||
        e.category.toLowerCase().includes(q) ||
        (e.vendor || '').toLowerCase().includes(q) ||
        e.date.toLowerCase().includes(q)
      );
    });
  }, [allExpenses, search, categoryFilter]);

  const totalFiltered = filtered.reduce((s, e) => s + e.amount, 0);

  async function addExpense(e: React.FormEvent) {
    e.preventDefault();
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      enqueueOutbox({
        kind: 'expense',
        label: `Expense: ${form.description} (GHS ${form.amount})`,
        businessName: activeBusiness?.name || "G'GAP",
        payload: { businessId: bizId, ...form, amount: Number(form.amount || 0) },
      });
      setForm((prev) => ({ ...prev, description: '', vendor: '', amount: '' }));
      toast('Offline mode — expense queued in Sync Outbox.');
      return;
    }
    try {
      await api.createExpense({
        businessId: bizId,
        ...form,
        amount: Number(form.amount || 0),
      });
      setForm((prev) => ({ ...prev, description: '', vendor: '', amount: '' }));
      await refreshWorkspace();
      toast('Expense logged and deducted from account.');
    } catch (err) {
      toast((err as Error).message, 'error');
    }
  }

  function startEdit(exp: ExpenseRecord) {
    setEditing(exp);
    setEditForm({
      category: exp.category,
      description: exp.description,
      vendor: exp.vendor || '',
      amount: String(exp.amount),
      date: exp.date,
    });
  }

  async function saveEdit(e: React.FormEvent) {
    e.preventDefault();
    if (!editing) return;
    setBusy(true);
    try {
      await api.updateExpense(editing.id, {
        category: editForm.category,
        description: editForm.description,
        vendor: editForm.vendor,
        amount: Number(editForm.amount || 0),
        date: editForm.date,
      });
      setEditing(null);
      await refreshWorkspace();
      toast('Expense updated and ledger reconciled.');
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
      toast('Expense deleted and account balance restored.');
    } catch (err) {
      toast((err as Error).message, 'error');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Expenses</h1>
          <p className="text-sm text-muted-foreground">
            Record operating costs against cash, MoMo, or bank accounts.
          </p>
        </div>
        <button
          type="button"
          onClick={() =>
            exportCsv(
              `ggap-expenses-${activeBusiness?.id || 'all'}.csv`,
              ['Date', 'Category', 'Description', 'Vendor', 'Amount (GHS)'],
              filtered.map((e) => [e.date, e.category, e.description, e.vendor || '', e.amount])
            )
          }
          className="inline-flex min-h-[38px] items-center gap-1.5 rounded-md border border-border bg-card px-3 text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Download className="size-3.5" />
          Export CSV
        </button>
      </div>

      <form
        onSubmit={addExpense}
        className="rounded-xl border border-border bg-card p-5 grid gap-3 sm:grid-cols-6 items-end"
      >
        <label className="block space-y-1 text-xs font-medium">
          <span>Category</span>
          <select
            value={form.category}
            onChange={(e) => setForm({ ...form, category: e.target.value })}
            className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
          >
            {EXPENSE_CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </label>
        <label className="block space-y-1 text-xs font-medium sm:col-span-2">
          <span>Description</span>
          <input
            required
            placeholder="e.g. ECG Prepaid top-up"
            value={form.description}
            onChange={(e) => setForm({ ...form, description: e.target.value })}
            className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
          />
        </label>
        <label className="block space-y-1 text-xs font-medium">
          <span>Vendor (optional)</span>
          <input
            placeholder="Supplier / Payee"
            value={form.vendor}
            onChange={(e) => setForm({ ...form, vendor: e.target.value })}
            className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
          />
        </label>
        <label className="block space-y-1 text-xs font-medium">
          <span>Paid from</span>
          <select
            value={form.moneyAccountId}
            onChange={(e) => setForm({ ...form, moneyAccountId: e.target.value })}
            className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
          >
            {accounts.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
              </option>
            ))}
          </select>
        </label>
        <div className="flex gap-2">
          <input
            required
            type="number"
            min="0.01"
            step="0.01"
            placeholder="GHS"
            value={form.amount}
            onChange={(e) => setForm({ ...form, amount: e.target.value })}
            className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm tabular-nums"
          />
          <button
            type="submit"
            className="h-10 shrink-0 rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground whitespace-nowrap cursor-pointer"
          >
            Log
          </button>
        </div>
      </form>

      {editing && (
        <form
          onSubmit={saveEdit}
          className="rounded-xl border border-primary/40 bg-card p-5 space-y-4"
        >
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold">Edit Expense — {editing.description}</h2>
            <button
              type="button"
              onClick={() => setEditing(null)}
              className="text-xs text-muted-foreground hover:text-foreground cursor-pointer"
            >
              Cancel
            </button>
          </div>
          <div className="grid gap-3 sm:grid-cols-5 items-end">
            <label className="block space-y-1 text-xs font-medium">
              <span>Date</span>
              <input
                type="date"
                value={editForm.date}
                onChange={(e) => setEditForm({ ...editForm, date: e.target.value })}
                className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
              />
            </label>
            <label className="block space-y-1 text-xs font-medium">
              <span>Category</span>
              <select
                value={editForm.category}
                onChange={(e) => setEditForm({ ...editForm, category: e.target.value })}
                className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
              >
                {EXPENSE_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </label>
            <label className="block space-y-1 text-xs font-medium">
              <span>Description</span>
              <input
                required
                value={editForm.description}
                onChange={(e) => setEditForm({ ...editForm, description: e.target.value })}
                className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
              />
            </label>
            <label className="block space-y-1 text-xs font-medium">
              <span>Vendor</span>
              <input
                value={editForm.vendor}
                onChange={(e) => setEditForm({ ...editForm, vendor: e.target.value })}
                className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
              />
            </label>
            <div className="flex gap-2">
              <input
                required
                type="number"
                min="0.01"
                step="0.01"
                value={editForm.amount}
                onChange={(e) => setEditForm({ ...editForm, amount: e.target.value })}
                className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm tabular-nums"
              />
              <button
                type="submit"
                disabled={busy}
                className="h-10 shrink-0 rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground cursor-pointer disabled:opacity-50"
              >
                Save
              </button>
            </div>
          </div>
        </form>
      )}

      <FilterBar
        search={search}
        onSearchChange={setSearch}
        searchPlaceholder="Search expenses, vendors, dates..."
        filterValue={categoryFilter}
        onFilterChange={setCategoryFilter}
        filterOptions={[
          { value: 'all', label: 'All categories' },
          ...EXPENSE_CATEGORIES.map((c) => ({ value: c, label: c })),
        ]}
        rightContent={
          <div className="text-xs font-medium text-muted-foreground tabular-nums">
            {filtered.length} entries · Total:{' '}
            <span className="font-semibold text-destructive">
              {formatMoney(totalFiltered, activeBusiness?.currency)}
            </span>
          </div>
        }
      />

      {filtered.length === 0 ? (
        <EmptyState
          icon={Receipt}
          title="No expenses matching filters"
          description="Log operating costs above or clear your search filter to view recorded expenses."
        />
      ) : (
        <div className="rounded-xl border border-border bg-card overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-muted/50 text-xs text-muted-foreground">
              <tr>
                <th className="px-4 py-3 text-left">Date</th>
                <th className="px-4 py-3 text-left">Category</th>
                <th className="px-4 py-3 text-left">Description</th>
                <th className="px-4 py-3 text-left">Vendor</th>
                <th className="px-4 py-3 text-right">Amount</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {filtered.map((e) => (
                <tr key={e.id}>
                  <td className="px-4 py-3 text-muted-foreground whitespace-nowrap tabular-nums">{e.date}</td>
                  <td className="px-4 py-3">{e.category}</td>
                  <td className="px-4 py-3 font-medium">{e.description}</td>
                  <td className="px-4 py-3 text-muted-foreground">{e.vendor || '—'}</td>
                  <td className="px-4 py-3 text-right font-semibold tabular-nums text-destructive whitespace-nowrap">
                    -{formatMoney(e.amount, activeBusiness?.currency)}
                  </td>
                  <td className="px-4 py-3 text-right whitespace-nowrap">
                    <div className="inline-flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => startEdit(e)}
                        aria-label={`Edit ${e.description}`}
                        className="rounded-md p-1.5 text-muted-foreground hover:bg-secondary hover:text-foreground cursor-pointer"
                      >
                        <Pencil className="size-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeleteTarget(e)}
                        aria-label={`Delete ${e.description}`}
                        className="rounded-md p-1.5 text-muted-foreground hover:bg-destructive/10 hover:text-destructive cursor-pointer"
                      >
                        <Trash2 className="size-3.5" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete Expense Entry?"
        message={
          deleteTarget
            ? `Delete "${deleteTarget.description}" (${formatMoney(deleteTarget.amount, activeBusiness?.currency)})? This will restore the deducted balance to the payment account.`
            : ''
        }
        confirmLabel="Delete & Restore Balance"
        busy={busy}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => void confirmDelete()}
      />
    </div>
  );
}

export function ChartOfAccountsPage() {
  const { workspace, activeBusiness } = useApp();
  const bizId = activeBusiness?.id || '';
  const accounts = (workspace?.ledgerAccounts || []).filter((a) => a.businessId === bizId);

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Chart of Accounts</h1>
        <p className="text-sm text-muted-foreground">
          Ghanaian SME standard nominal accounts for {activeBusiness?.name}.
        </p>
      </div>
      {accounts.length === 0 ? (
        <EmptyState
          icon={Landmark}
          title="No nominal ledger accounts"
          description="Nominal ledger accounts are seeded automatically when a subsidiary business is created."
        />
      ) : (
        <div className="rounded-xl border border-border bg-card overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-muted/50 text-xs text-muted-foreground">
              <tr>
                <th className="px-4 py-3 text-left">Code</th>
                <th className="px-4 py-3 text-left">Account name</th>
                <th className="px-4 py-3 text-left">Type</th>
                <th className="px-4 py-3 text-right">Balance</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {accounts.map((a) => (
                <tr key={a.id}>
                  <td className="px-4 py-2.5 font-mono font-semibold text-primary">{a.code}</td>
                  <td className="px-4 py-2.5 font-medium">{a.name}</td>
                  <td className="px-4 py-2.5 capitalize text-muted-foreground">{a.type}</td>
                  <td className="px-4 py-2.5 text-right font-semibold tabular-nums">
                    {formatMoney(a.balance, activeBusiness?.currency)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

export function LedgerTrialBalancePage() {
  const { workspace, activeBusiness } = useApp();
  const bizId = activeBusiness?.id || '';
  const accounts = (workspace?.ledgerAccounts || []).filter((a) => a.businessId === bizId);
  const debits = accounts
    .filter((a) => a.type === 'asset' || a.type === 'expense')
    .reduce((s, a) => s + a.balance, 0);
  const credits = accounts
    .filter((a) => a.type === 'liability' || a.type === 'equity' || a.type === 'income')
    .reduce((s, a) => s + a.balance, 0);

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Ledger &amp; Trial Balance</h1>
        <p className="text-sm text-muted-foreground">Live double-entry debit and credit positions.</p>
      </div>
      {accounts.length === 0 ? (
        <EmptyState
          icon={Landmark}
          title="Trial balance empty"
          description="No ledger accounts found for the active subsidiary."
        />
      ) : (
        <div className="rounded-xl border border-border bg-card overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-muted/50 text-xs text-muted-foreground">
              <tr>
                <th className="px-4 py-3 text-left">Code</th>
                <th className="px-4 py-3 text-left">Account</th>
                <th className="px-4 py-3 text-right">Debit</th>
                <th className="px-4 py-3 text-right">Credit</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {accounts.map((a) => {
                const isDebit = a.type === 'asset' || a.type === 'expense';
                return (
                  <tr key={a.id}>
                    <td className="px-4 py-2.5 font-mono text-xs">{a.code}</td>
                    <td className="px-4 py-2.5 font-medium">{a.name}</td>
                    <td className="px-4 py-2.5 text-right tabular-nums">
                      {isDebit ? formatMoney(a.balance, activeBusiness?.currency) : '—'}
                    </td>
                    <td className="px-4 py-2.5 text-right tabular-nums">
                      {!isDebit ? formatMoney(a.balance, activeBusiness?.currency) : '—'}
                    </td>
                  </tr>
                );
              })}
              <tr className="bg-muted/40 font-semibold">
                <td colSpan={2} className="px-4 py-3">Totals</td>
                <td className="px-4 py-3 text-right tabular-nums">{formatMoney(debits)}</td>
                <td className="px-4 py-3 text-right tabular-nums">{formatMoney(credits)}</td>
              </tr>
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

export function GraTaxesPage() {
  const { workspace, activeBusiness } = useApp();
  const [sampleSalary, setSampleSalary] = useState('1200');
  const ssnitEmp = Math.round(Number(sampleSalary || 0) * 0.055 * 100) / 100;
  const ssnitEr = Math.round(Number(sampleSalary || 0) * 0.13 * 100) / 100;
  const taxable = Math.max(0, Number(sampleSalary || 0) - ssnitEmp);
  const paye = computePayeClient(taxable);

  const runs = (workspace?.payrollRuns || []).filter((r) => r.businessId === activeBusiness?.id);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">PAYE &amp; GRA Taxes</h1>
        <p className="text-sm text-muted-foreground">
          Ghana Revenue Authority graduated PAYE brackets and SSNIT Tier 1/2 statutory contributions.
        </p>
      </div>

      <div className="rounded-xl border border-border bg-card p-5 space-y-4">
        <h2 className="text-base font-semibold">Quick GRA PAYE &amp; SSNIT Estimator (GHS / month)</h2>
        <div className="grid gap-4 sm:grid-cols-4 items-end">
          <label className="block space-y-1 text-xs font-medium">
            <span>Monthly Basic Salary (GHS)</span>
            <input
              type="number"
              value={sampleSalary}
              onChange={(e) => setSampleSalary(e.target.value)}
              className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm tabular-nums"
            />
          </label>
          <div className="rounded-lg bg-secondary/50 p-3">
            <div className="text-xs text-muted-foreground">SSNIT Employee (5.5%)</div>
            <div className="text-base font-semibold tabular-nums">{formatMoney(ssnitEmp)}</div>
          </div>
          <div className="rounded-lg bg-secondary/50 p-3">
            <div className="text-xs text-muted-foreground">SSNIT Employer (13%)</div>
            <div className="text-base font-semibold tabular-nums">{formatMoney(ssnitEr)}</div>
          </div>
          <div className="rounded-lg bg-primary/10 p-3">
            <div className="text-xs text-primary">Monthly GRA PAYE Tax</div>
            <div className="text-base font-bold text-primary tabular-nums">{formatMoney(paye)}</div>
          </div>
        </div>
      </div>

      <div className="rounded-xl border border-border bg-card p-5 space-y-3">
        <h2 className="text-base font-semibold">Statutory Payroll Returns</h2>
        {runs.length === 0 ? (
          <p className="text-sm text-muted-foreground">No payroll runs recorded yet for this subsidiary.</p>
        ) : (
          runs.map((r) => (
            <div
              key={r.id}
              className="flex flex-wrap items-center justify-between gap-3 border-b border-border py-2.5 text-sm last:border-0"
            >
              <span className="font-medium">{r.monthLabel}</span>
              <span className="text-muted-foreground tabular-nums">
                PAYE: {formatMoney(r.totalPaye)} · Total SSNIT (18.5%):{' '}
                {formatMoney(r.totalSsnitEmployee + r.totalSsnitEmployer)}
              </span>
            </div>
          ))
        )}
      </div>
    </div>
  );
}

export function FinancialReportsPage({ title = 'Financial Summary' }: { title?: string }) {
  const { workspace, activeBusiness } = useApp();
  const bizId = activeBusiness?.id || '';
  const now = new Date();
  const currentMonth = now.toISOString().slice(0, 7);
  const currentYear = now.toISOString().slice(0, 4);

  const [periodMode, setPeriodMode] = useState<'all' | 'this_month' | 'this_year' | 'custom'>('all');
  const [customMonth, setCustomMonth] = useState(currentMonth);

  const matchDate = (dateStr?: string) => {
    if (!dateStr) return periodMode === 'all';
    if (periodMode === 'all') return true;
    if (periodMode === 'this_month') return dateStr.startsWith(currentMonth);
    if (periodMode === 'this_year') return dateStr.startsWith(currentYear);
    return dateStr.startsWith(customMonth);
  };

  const invoices = (workspace?.invoices || []).filter(
    (i) => i.businessId === bizId && matchDate(i.issueDate)
  );
  const payments = (workspace?.payments || []).filter(
    (p) => p.businessId === bizId && matchDate(p.paymentDate)
  );
  const expenses = (workspace?.expenses || []).filter(
    (e) => e.businessId === bizId && matchDate(e.date)
  );
  const payrollRuns = (workspace?.payrollRuns || []).filter(
    (r) => r.businessId === bizId && matchDate(r.runDate)
  );

  const revenue = invoices.reduce((s, i) => s + i.total, 0);
  const collected = payments.reduce((s, p) => s + p.amount, 0);
  const outstandingAr = invoices.reduce((s, i) => s + Math.max(0, i.total - i.paidAmount), 0);
  const prodCostPct = activeBusiness?.productionCostPercent ?? 45;
  const estProdCost = Math.round(revenue * (prodCostPct / 100) * 100) / 100;
  const grossProfit = Math.round((revenue - estProdCost) * 100) / 100;
  const spent = expenses.reduce((s, e) => s + e.amount, 0);
  const totalPayrollGross = payrollRuns.reduce((s, r) => s + r.totalGross, 0);
  const totalPayrollNet = payrollRuns.reduce((s, r) => s + r.totalNet, 0);
  const totalPayrollPaye = payrollRuns.reduce((s, r) => s + r.totalPaye, 0);
  const totalPayrollSsnit = payrollRuns.reduce(
    (s, r) => s + r.totalSsnitEmployee + r.totalSsnitEmployer,
    0
  );

  const netCashMovement = Math.round((collected - spent - totalPayrollNet) * 100) / 100;
  const netOperatingProfit = Math.round((grossProfit - spent - totalPayrollGross) * 100) / 100;

  const expenseBreakdown = useMemo(() => {
    const byCat = new Map<string, number>();
    for (const exp of expenses) {
      byCat.set(exp.category, (byCat.get(exp.category) || 0) + exp.amount);
    }
    return [...byCat.entries()]
      .map(([category, amount]) => ({ category, amount }))
      .sort((a, b) => b.amount - a.amount);
  }, [expenses]);

  const maxCategoryAmount = Math.max(1, ...expenseBreakdown.map((b) => b.amount));

  const periodLabel =
    periodMode === 'all'
      ? 'All Time'
      : periodMode === 'this_month'
      ? `This Month (${currentMonth})`
      : periodMode === 'this_year'
      ? `Year ${currentYear}`
      : `Month ${customMonth}`;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
          <p className="text-sm text-muted-foreground">
            Income Statement (P&amp;L) &amp; executive analytics for {activeBusiness?.name} · {periodLabel}.
          </p>
        </div>
        <div className="no-print flex flex-wrap items-center gap-2">
          <select
            aria-label="Reporting period"
            value={periodMode}
            onChange={(e) =>
              setPeriodMode(e.target.value as 'all' | 'this_month' | 'this_year' | 'custom')
            }
            className="h-9 rounded-md border border-input bg-card px-3 text-xs font-medium"
          >
            <option value="all">All Time</option>
            <option value="this_month">This Month</option>
            <option value="this_year">This Year ({currentYear})</option>
            <option value="custom">Specific Month</option>
          </select>
          {periodMode === 'custom' && (
            <input
              type="month"
              value={customMonth}
              onChange={(e) => setCustomMonth(e.target.value)}
              className="h-9 rounded-md border border-input bg-card px-2.5 text-xs"
            />
          )}
          <button
            type="button"
            onClick={() =>
              exportCsv(
                `ggap-pnl-${activeBusiness?.id || 'biz'}-${periodMode}.csv`,
                ['Line Item', 'Amount (GHS)'],
                [
                  ['Invoiced Revenue', revenue],
                  ['Cash & MoMo Collected', collected],
                  ['Outstanding Receivables', outstandingAr],
                  [`Estimated Cost of Sales (${prodCostPct}%)`, estProdCost],
                  ['Gross Profit', grossProfit],
                  ['Operating Expenses', spent],
                  ['Payroll Gross', totalPayrollGross],
                  ['Payroll Net Disbursed', totalPayrollNet],
                  ['PAYE + SSNIT Statutory', totalPayrollPaye + totalPayrollSsnit],
                  ['Net Cash Surplus', netCashMovement],
                  ['Net Operating Profit (P&L)', netOperatingProfit],
                ]
              )
            }
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-md border border-border bg-card px-3 text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Download className="size-3.5" />
            Export CSV
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-md border border-border bg-card px-3 text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Printer className="size-3.5" />
            Print / PDF
          </button>
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border border-border bg-card p-5">
          <div className="text-xs text-muted-foreground">Invoiced Revenue</div>
          <div className="mt-1 text-2xl font-semibold tabular-nums">
            {formatMoney(revenue, activeBusiness?.currency)}
          </div>
          <div className="mt-1 text-xs text-muted-foreground tabular-nums">
            {invoices.length} invoices · {formatMoney(outstandingAr, activeBusiness?.currency)} unpaid
          </div>
        </div>
        <div className="rounded-xl border border-border bg-card p-5">
          <div className="text-xs text-muted-foreground">Cash &amp; MoMo Collected</div>
          <div className="mt-1 text-2xl font-semibold tabular-nums text-primary">
            {formatMoney(collected, activeBusiness?.currency)}
          </div>
          <div className="mt-1 text-xs text-muted-foreground tabular-nums">
            {payments.length} receipts settled
          </div>
        </div>
        <div className="rounded-xl border border-border bg-card p-5">
          <div className="text-xs text-muted-foreground">Operating Expenses + Payroll</div>
          <div className="mt-1 text-2xl font-semibold tabular-nums text-destructive">
            {formatMoney(spent + totalPayrollGross, activeBusiness?.currency)}
          </div>
          <div className="mt-1 text-xs text-muted-foreground tabular-nums">
            Expenses: {formatMoney(spent, activeBusiness?.currency)} · Payroll:{' '}
            {formatMoney(totalPayrollGross, activeBusiness?.currency)}
          </div>
        </div>
        <div className="rounded-xl border border-border bg-card p-5">
          <div className="text-xs text-muted-foreground">Net Cash Movement</div>
          <div
            className={`mt-1 text-2xl font-semibold tabular-nums ${
              netCashMovement >= 0 ? 'text-primary' : 'text-destructive'
            }`}
          >
            {formatMoney(netCashMovement, activeBusiness?.currency)}
          </div>
          <div className="mt-1 text-xs text-muted-foreground tabular-nums">
            Accrual P&amp;L: {formatMoney(netOperatingProfit, activeBusiness?.currency)}
          </div>
        </div>
      </div>

      <div className="grid gap-5 lg:grid-cols-2">
        <div className="rounded-xl border border-border bg-card p-5 space-y-4">
          <div className="flex items-center justify-between border-b border-border pb-3">
            <div>
              <h2 className="text-base font-semibold">Profit &amp; Loss Statement (P&amp;L)</h2>
              <p className="text-xs text-muted-foreground">{activeBusiness?.name} · {periodLabel}</p>
            </div>
            <StatusLabel
              status={netOperatingProfit >= 0 ? 'active' : 'overdue'}
              label={netOperatingProfit >= 0 ? 'Profitable' : 'Deficit'}
            />
          </div>

          <div className="space-y-2 text-sm tabular-nums">
            <div className="flex justify-between py-1">
              <span className="font-medium">Gross Invoiced Revenue</span>
              <span className="font-semibold">{formatMoney(revenue, activeBusiness?.currency)}</span>
            </div>
            <div className="flex justify-between py-1 text-muted-foreground">
              <span>Less: Est. Cost of Production / Sales ({prodCostPct}%)</span>
              <span>-{formatMoney(estProdCost, activeBusiness?.currency)}</span>
            </div>
            <div className="flex justify-between border-t border-border py-2 font-semibold">
              <span>Gross Profit</span>
              <span className="text-primary">{formatMoney(grossProfit, activeBusiness?.currency)}</span>
            </div>
            <div className="flex justify-between py-1 text-muted-foreground">
              <span>Less: Operating Expenses ({expenses.length} entries)</span>
              <span>-{formatMoney(spent, activeBusiness?.currency)}</span>
            </div>
            <div className="flex justify-between py-1 text-muted-foreground">
              <span>Less: Payroll Cost (Net + PAYE + Employee SSNIT)</span>
              <span>-{formatMoney(totalPayrollGross, activeBusiness?.currency)}</span>
            </div>
            <div className="flex justify-between py-1 text-xs text-muted-foreground">
              <span>Statutory Obligations (PAYE + 18.5% SSNIT)</span>
              <span>{formatMoney(totalPayrollPaye + totalPayrollSsnit, activeBusiness?.currency)}</span>
            </div>
            <div className="flex justify-between border-t border-border pt-3 text-base font-bold">
              <span>Net Operating Profit</span>
              <span className={netOperatingProfit >= 0 ? 'text-primary' : 'text-destructive'}>
                {formatMoney(netOperatingProfit, activeBusiness?.currency)}
              </span>
            </div>
          </div>
        </div>

        <div className="rounded-xl border border-border bg-card p-5 space-y-4">
          <div className="flex items-center justify-between border-b border-border pb-3">
            <div>
              <h2 className="text-base font-semibold">Expense Category Breakdown</h2>
              <p className="text-xs text-muted-foreground">Cost distribution for {periodLabel}</p>
            </div>
            <span className="text-xs font-semibold tabular-nums text-destructive">
              {formatMoney(spent, activeBusiness?.currency)}
            </span>
          </div>

          {expenseBreakdown.length === 0 ? (
            <div className="py-8 text-center text-sm text-muted-foreground">
              No operating expenses logged in this period.
            </div>
          ) : (
            <div className="space-y-3">
              {expenseBreakdown.map((item) => {
                const widthPct = Math.max(4, Math.round((item.amount / maxCategoryAmount) * 100));
                const sharePct = spent > 0 ? Math.round((item.amount / spent) * 100) : 0;
                return (
                  <div key={item.category} className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-medium truncate pr-2">{item.category}</span>
                      <span className="tabular-nums text-muted-foreground shrink-0">
                        {formatMoney(item.amount, activeBusiness?.currency)} ({sharePct}%)
                      </span>
                    </div>
                    <svg
                      viewBox="0 0 100 6"
                      className="h-2 w-full overflow-hidden rounded-full bg-muted"
                      preserveAspectRatio="none"
                      aria-hidden="true"
                    >
                      <rect
                        x="0"
                        y="0"
                        width={widthPct}
                        height="6"
                        rx="3"
                        className="fill-primary"
                      />
                    </svg>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export function ServiceReviewsPage() {
  const { workspace, activeBusiness, refreshWorkspace, toast } = useApp();
  const bizId = activeBusiness?.id || '';
  const reviews = (workspace?.serviceReviews || []).filter((r) => r.businessId === bizId);
  const [form, setForm] = useState({
    customerName: '',
    serviceRating: '5',
    qualityRating: '5',
    timelinessRating: '5',
    comments: '',
  });

  const stats = useMemo(() => {
    if (reviews.length === 0) {
      return { avg: 0, service: 0, quality: 0, timeliness: 0, flagged: 0 };
    }
    const n = reviews.length;
    const service = Math.round((reviews.reduce((s, r) => s + r.serviceRating, 0) / n) * 10) / 10;
    const quality = Math.round((reviews.reduce((s, r) => s + r.qualityRating, 0) / n) * 10) / 10;
    const timeliness = Math.round((reviews.reduce((s, r) => s + r.timelinessRating, 0) / n) * 10) / 10;
    const avg = Math.round(((service + quality + timeliness) / 3) * 10) / 10;
    const flagged = reviews.filter(
      (r) => (r.serviceRating + r.qualityRating + r.timelinessRating) / 3 < 3.5
    ).length;
    return { avg, service, quality, timeliness, flagged };
  }, [reviews]);

  async function addReview(e: React.FormEvent) {
    e.preventDefault();
    try {
      await api.createReview({ businessId: bizId, ...form });
      setForm({
        customerName: '',
        serviceRating: '5',
        qualityRating: '5',
        timelinessRating: '5',
        comments: '',
      });
      await refreshWorkspace();
      toast('Customer review logged.');
    } catch (err) {
      toast((err as Error).message, 'error');
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Customer Service Reviews</h1>
          <p className="text-sm text-muted-foreground">
            Post-payment ratings collected immediately after checkout for management decisions.
          </p>
        </div>
        <div className="text-right">
          <div className="text-xs text-muted-foreground">Overall satisfaction</div>
          <div className="text-2xl font-semibold tabular-nums text-primary">{stats.avg} / 5</div>
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-4">
        <div className="rounded-xl border border-border bg-card p-4 space-y-1">
          <div className="text-xs text-muted-foreground">Customer Service</div>
          <div className="text-xl font-bold tabular-nums text-primary">{stats.service} / 5</div>
        </div>
        <div className="rounded-xl border border-border bg-card p-4 space-y-1">
          <div className="text-xs text-muted-foreground">Production Quality</div>
          <div className="text-xl font-bold tabular-nums text-primary">{stats.quality} / 5</div>
        </div>
        <div className="rounded-xl border border-border bg-card p-4 space-y-1">
          <div className="text-xs text-muted-foreground">Timeliness</div>
          <div className="text-xl font-bold tabular-nums text-primary">{stats.timeliness} / 5</div>
        </div>
        <div className="rounded-xl border border-border bg-card p-4 space-y-1">
          <div className="text-xs text-muted-foreground">Needs Management Attention</div>
          <div className={`text-xl font-bold tabular-nums ${stats.flagged > 0 ? 'text-destructive' : 'text-foreground'}`}>
            {stats.flagged} review{stats.flagged === 1 ? '' : 's'}
          </div>
        </div>
      </div>

      <form onSubmit={addReview} className="rounded-xl border border-border bg-card p-4 grid gap-3 sm:grid-cols-4">
        <input
          required
          placeholder="Customer name"
          value={form.customerName}
          onChange={(e) => setForm({ ...form, customerName: e.target.value })}
          className="h-10 rounded-md border border-input bg-background px-3 text-sm"
        />
        <input
          required
          placeholder="Feedback comment"
          value={form.comments}
          onChange={(e) => setForm({ ...form, comments: e.target.value })}
          className="h-10 rounded-md border border-input bg-background px-3 text-sm sm:col-span-2"
        />
        <button
          type="submit"
          className="h-10 rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground cursor-pointer"
        >
          Log review
        </button>
      </form>

      {reviews.length === 0 ? (
        <EmptyState
          icon={Star}
          title="No customer reviews yet"
          description="Post-payment feedback from QR links or online receipts will appear here."
        />
      ) : (
        <div className="space-y-3">
          {reviews.map((r) => {
            const score = Math.round(((r.serviceRating + r.qualityRating + r.timelinessRating) / 3) * 10) / 10;
            return (
              <div key={r.id} className="rounded-xl border border-border bg-card p-5 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="font-semibold">
                    {r.customerName}{' '}
                    <span className="ml-2 text-xs font-normal text-muted-foreground">Avg {score}/5</span>
                  </div>
                  <div className="flex items-center gap-1 text-accent">
                    {[1, 2, 3, 4, 5].map((n) => (
                      <Star key={n} className={`size-4 ${n <= r.serviceRating ? 'fill-current' : 'opacity-30'}`} />
                    ))}
                  </div>
                </div>
                <p className="text-sm text-muted-foreground">{r.comments || 'No written comment'}</p>
                <div className="flex flex-wrap gap-3 text-xs text-muted-foreground">
                  <span>{r.invoiceNumber}</span>
                  <span>Service: {r.serviceRating}/5</span>
                  <span>Quality: {r.qualityRating}/5</span>
                  <span>Timeliness: {r.timelinessRating}/5</span>
                  <span>{formatDateTime(r.submittedAt)}</span>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

export function DailyClosingPage() {
  const { workspace, activeBusiness } = useApp();
  const bizId = activeBusiness?.id || '';
  const today = new Date().toISOString().slice(0, 10);
  const moneyAccounts = (workspace?.moneyAccounts || []).filter((a) => a.businessId === bizId);
  const totalLiquidity = moneyAccounts.reduce((s, a) => s + a.balance, 0);

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Daily Closing</h1>
        <p className="text-sm text-muted-foreground">
          End-of-day cash, MoMo, and bank reconciliation ({today}).
        </p>
      </div>
      <div className="grid gap-4 sm:grid-cols-3">
        {moneyAccounts.map((a) => (
          <div key={a.id} className="rounded-xl border border-border bg-card p-5">
            <div className="text-xs text-muted-foreground">{a.provider}</div>
            <div className="font-semibold">{a.name}</div>
            <div className="mt-2 text-2xl font-semibold tabular-nums text-primary">
              {formatMoney(a.balance, activeBusiness?.currency)}
            </div>
          </div>
        ))}
      </div>
      <div className="rounded-xl border border-primary/20 bg-primary/5 p-5 flex items-center justify-between">
        <span className="font-semibold">Total Closing Liquidity</span>
        <span className="text-2xl font-bold tabular-nums text-primary">
          {formatMoney(totalLiquidity, activeBusiness?.currency)}
        </span>
      </div>
    </div>
  );
}

export function BusinessLoansPage() {
  const { workspace, activeBusiness, refreshWorkspace, toast } = useApp();
  const bizId = activeBusiness?.id || '';
  const loans = (workspace?.businessLoans || []).filter((l) => l.businessId === bizId);
  const accounts = (workspace?.moneyAccounts || []).filter((a) => a.businessId === bizId);

  const [showAdd, setShowAdd] = useState(false);
  const [form, setForm] = useState({
    lender: '',
    principal: '',
    interestRate: '18',
    monthlyInstallment: '',
    dueDate: '2027-12-31',
  });
  const [repayAmounts, setRepayAmounts] = useState<Record<string, string>>({});
  const [repayAccounts, setRepayAccounts] = useState<Record<string, string>>({});
  const [confirmRepay, setConfirmRepay] = useState<{
    loan: BusinessLoan;
    amount: number;
    moneyAccountId?: string;
  } | null>(null);
  const [busy, setBusy] = useState(false);

  async function addLoan(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      await api.createLoan({
        businessId: bizId,
        lender: form.lender,
        principal: Number(form.principal || 0),
        interestRate: Number(form.interestRate || 0),
        monthlyInstallment: Number(form.monthlyInstallment || 0),
        dueDate: form.dueDate,
      });
      setShowAdd(false);
      setForm({ lender: '', principal: '', interestRate: '18', monthlyInstallment: '', dueDate: '2027-12-31' });
      await refreshWorkspace();
      toast('Loan facility registered.');
    } catch (err) {
      toast((err as Error).message, 'error');
    } finally {
      setBusy(false);
    }
  }

  function requestRepay(loan: BusinessLoan) {
    const raw = repayAmounts[loan.id] ?? String(Math.min(loan.balanceRemaining, loan.monthlyInstallment || loan.balanceRemaining));
    const amount = Number(raw || 0);
    if (!Number.isFinite(amount) || amount <= 0) {
      toast('Enter a valid repayment amount greater than zero.', 'error');
      return;
    }
    setConfirmRepay({
      loan,
      amount: Math.min(loan.balanceRemaining, amount),
      moneyAccountId: repayAccounts[loan.id] || accounts[0]?.id,
    });
  }

  async function executeRepay() {
    if (!confirmRepay) return;
    setBusy(true);
    try {
      await api.repayLoan(confirmRepay.loan.id, confirmRepay.amount, confirmRepay.moneyAccountId);
      setRepayAmounts((prev) => {
        const next = { ...prev };
        delete next[confirmRepay.loan.id];
        return next;
      });
      setConfirmRepay(null);
      await refreshWorkspace();
      toast('Loan repayment recorded and cash account updated.');
    } catch (err) {
      toast((err as Error).message, 'error');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Business Loans</h1>
          <p className="text-sm text-muted-foreground">
            Active SME credit facilities, installment progress, and repayments.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowAdd((v) => !v)}
          className="inline-flex min-h-[40px] items-center gap-1.5 rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Plus className="size-4" />
          Register Loan
        </button>
      </div>

      {showAdd && (
        <form onSubmit={addLoan} className="rounded-xl border border-border bg-card p-5 grid gap-3 sm:grid-cols-5 items-end">
          <label className="block space-y-1 text-xs font-medium">
            <span>Lender / Bank</span>
            <input
              required
              placeholder="e.g. GCB Bank SME"
              value={form.lender}
              onChange={(e) => setForm({ ...form, lender: e.target.value })}
              className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
            />
          </label>
          <label className="block space-y-1 text-xs font-medium">
            <span>Principal (GHS)</span>
            <input
              required
              type="number"
              min="1"
              step="0.01"
              value={form.principal}
              onChange={(e) => setForm({ ...form, principal: e.target.value })}
              className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm tabular-nums"
            />
          </label>
          <label className="block space-y-1 text-xs font-medium">
            <span>Monthly Installment</span>
            <input
              type="number"
              min="0"
              step="0.01"
              value={form.monthlyInstallment}
              onChange={(e) => setForm({ ...form, monthlyInstallment: e.target.value })}
              className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm tabular-nums"
            />
          </label>
          <label className="block space-y-1 text-xs font-medium">
            <span>Maturity Date</span>
            <input
              type="date"
              value={form.dueDate}
              onChange={(e) => setForm({ ...form, dueDate: e.target.value })}
              className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
            />
          </label>
          <button
            type="submit"
            disabled={busy}
            className="h-10 rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground cursor-pointer disabled:opacity-50"
          >
            Save facility
          </button>
        </form>
      )}

      {loans.length === 0 ? (
        <EmptyState
          icon={Wallet}
          title="No active loans for this business"
          description="Register an SME credit facility or equipment loan to track balances and installments."
          actionLabel="Register Loan"
          onAction={() => setShowAdd(true)}
        />
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {loans.map((l) => {
            const paidAmount = Math.max(0, l.principal - l.balanceRemaining);
            const pctPaid = l.principal > 0 ? Math.min(100, Math.round((paidAmount / l.principal) * 100)) : 100;
            const defaultRepay = String(
              Math.min(l.balanceRemaining, l.monthlyInstallment || l.balanceRemaining)
            );
            return (
              <div key={l.id} className="rounded-xl border border-border bg-card p-5 space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-base">{l.lender}</span>
                  <StatusLabel status={l.status} />
                </div>

                <div className="space-y-1">
                  <div className="flex justify-between text-xs text-muted-foreground tabular-nums">
                    <span>Repaid: {formatMoney(paidAmount, activeBusiness?.currency)}</span>
                    <span>{pctPaid}% settled</span>
                  </div>
                  <div className="h-2 w-full overflow-hidden rounded-full bg-muted">
                    <div
                      className="h-full bg-primary transition-all"
                      style={{ width: `${pctPaid}%` }}
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2 text-sm tabular-nums">
                  <div>
                    <span className="text-xs text-muted-foreground block">Principal</span>
                    {formatMoney(l.principal, activeBusiness?.currency)}
                  </div>
                  <div>
                    <span className="text-xs text-muted-foreground block">Balance remaining</span>
                    <span className="font-semibold text-destructive">
                      {formatMoney(l.balanceRemaining, activeBusiness?.currency)}
                    </span>
                  </div>
                  <div>
                    <span className="text-xs text-muted-foreground block">Monthly installment</span>
                    {formatMoney(l.monthlyInstallment, activeBusiness?.currency)}
                  </div>
                  <div>
                    <span className="text-xs text-muted-foreground block">Maturity</span>
                    {l.dueDate}
                  </div>
                </div>

                {l.status !== 'settled' && l.balanceRemaining > 0 && (
                  <div className="border-t border-border pt-3 flex flex-wrap items-center gap-2">
                    <input
                      type="number"
                      min="0.01"
                      step="0.01"
                      max={l.balanceRemaining}
                      aria-label={`Repayment amount for ${l.lender}`}
                      value={repayAmounts[l.id] ?? defaultRepay}
                      onChange={(e) => setRepayAmounts({ ...repayAmounts, [l.id]: e.target.value })}
                      className="h-9 w-28 rounded-md border border-input bg-background px-2.5 text-xs tabular-nums"
                    />
                    {accounts.length > 0 && (
                      <select
                        aria-label="Pay from account"
                        value={repayAccounts[l.id] || accounts[0].id}
                        onChange={(e) => setRepayAccounts({ ...repayAccounts, [l.id]: e.target.value })}
                        className="h-9 flex-1 min-w-[120px] rounded-md border border-input bg-background px-2 text-xs"
                      >
                        {accounts.map((a) => (
                          <option key={a.id} value={a.id}>
                            {a.name}
                          </option>
                        ))}
                      </select>
                    )}
                    <button
                      type="button"
                      onClick={() => requestRepay(l)}
                      className="h-9 rounded-md bg-primary px-3 text-xs font-medium text-primary-foreground whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      Record Repayment
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      <ConfirmDialog
        open={Boolean(confirmRepay)}
        title="Confirm Loan Repayment"
        tone="primary"
        message={
          confirmRepay
            ? `Record repayment of ${formatMoney(
                confirmRepay.amount,
                activeBusiness?.currency
              )} toward ${confirmRepay.loan.lender}? This will reduce both the loan balance and the selected cash/bank account.`
            : ''
        }
        confirmLabel="Record Repayment"
        busy={busy}
        onCancel={() => setConfirmRepay(null)}
        onConfirm={() => void executeRepay()}
      />
    </div>
  );
}

export function AuditLogPage() {
  const { workspace } = useApp();
  const logs = workspace?.auditLogs || [];
  const [search, setSearch] = useState('');

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return logs;
    return logs.filter(
      (log) =>
        log.userName.toLowerCase().includes(q) ||
        log.action.toLowerCase().includes(q) ||
        log.entity.toLowerCase().includes(q) ||
        (log.detail || '').toLowerCase().includes(q)
    );
  }, [logs, search]);

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Audit Log</h1>
        <p className="text-sm text-muted-foreground">
          Chronological record of financial and administrative actions.
        </p>
      </div>

      <FilterBar
        search={search}
        onSearchChange={setSearch}
        searchPlaceholder="Filter by staff, action, entity, or detail..."
        rightContent={
          <span className="text-xs text-muted-foreground tabular-nums">
            {filtered.length} of {logs.length} events
          </span>
        }
      />

      {filtered.length === 0 ? (
        <EmptyState
          icon={Activity}
          title="No matching audit events"
          description="Try clearing your search query to inspect recent workspace activity."
        />
      ) : (
        <div className="rounded-xl border border-border bg-card divide-y divide-border">
          {filtered.map((log) => (
            <div key={log.id} className="flex flex-wrap items-center justify-between gap-2 p-4 text-sm">
              <div>
                <span className="font-semibold">{log.userName}</span> {log.action}{' '}
                <span className="font-medium text-primary">{log.entity}</span>
                {log.detail && <div className="text-xs text-muted-foreground">{log.detail}</div>}
              </div>
              <span className="text-xs text-muted-foreground tabular-nums">
                {formatDateTime(log.createdAt)}
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
