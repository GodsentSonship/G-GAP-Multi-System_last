import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  Plus,
  RotateCcw,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { api } from '../lib/api';
import { formatDateTime, formatMoney } from '../lib/format';
import {
  ACCOUNTING_EXPLANATIONS,
  ACCOUNTING_GROUP_META,
  type PrintingAccountingReport,
} from '../lib/printingAccounting';
import {
  downloadPrintingAccountingExcel,
  downloadPrintingAccountingPdf,
  type PrintingExportReportKind,
} from '../lib/printingAccountingExport';
import type { AuditLogEntry, Business, JournalEntry, LedgerAccount } from '../types/ggap';
import { ConfirmDialog } from './UiPrimitives';

export function ChartOfAccountsPrintingView({
  businessId,
  ledgerAccounts,
  currency,
  canManageAccounts,
  onRefresh,
  toast,
}: {
  businessId: string;
  ledgerAccounts: LedgerAccount[];
  currency: string;
  canManageAccounts: boolean;
  onRefresh: () => Promise<void>;
  toast: (msg: string, tone?: 'success' | 'error' | 'info') => void;
}) {
  const [groupFilter, setGroupFilter] = useState<'all' | 'A' | 'B' | 'C' | 'D' | 'E' | 'F'>('all');
  const [search, setSearch] = useState('');
  const [showAdd, setShowAdd] = useState(false);
  const [busy, setBusy] = useState(false);
  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [type, setType] = useState<LedgerAccount['type']>('expense');
  const [subtype, setSubtype] = useState<NonNullable<LedgerAccount['subtype']>>('operating_expense');
  const [description, setDescription] = useState('');

  async function handleSeed() {
    setBusy(true);
    try {
      const res = await api.seedPrintingAccounts(businessId);
      await onRefresh();
      toast(`G'GAP Printing Press Chart of Accounts updated (${res.addedCount} added).`);
    } catch (err) {
      toast((err as Error).message, 'error');
    } finally {
      setBusy(false);
    }
  }

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      await api.createPrintingAccount({ businessId, code: code.trim(), name: name.trim(), type, subtype, description: description.trim() });
      setShowAdd(false);
      setCode('');
      setName('');
      setDescription('');
      await onRefresh();
      toast('Account added to Chart of Accounts.');
    } catch (err) {
      toast((err as Error).message, 'error');
    } finally {
      setBusy(false);
    }
  }

  async function toggleActive(acc: LedgerAccount) {
    setBusy(true);
    try {
      await api.updatePrintingAccount(acc.id, { active: acc.active === false });
      await onRefresh();
      toast(acc.active === false ? `${acc.name} reactivated.` : `${acc.name} deactivated.`);
    } catch (err) {
      toast((err as Error).message, 'error');
    } finally {
      setBusy(false);
    }
  }

  const groupsToShow = ACCOUNTING_GROUP_META.filter((g) => groupFilter === 'all' || g.id === groupFilter);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap gap-1.5">
          <button type="button" onClick={() => setGroupFilter('all')} className={`rounded-md border px-2.5 py-1.5 text-xs font-medium cursor-pointer ${groupFilter === 'all' ? 'border-primary bg-primary/10 text-primary' : 'border-border bg-card'}`}>
            All ({ledgerAccounts.length})
          </button>
          {ACCOUNTING_GROUP_META.map((g) => (
            <button key={g.id} type="button" onClick={() => setGroupFilter(g.id)} className={`rounded-md border px-2.5 py-1.5 text-xs font-medium cursor-pointer ${groupFilter === g.id ? 'border-primary bg-primary/10 text-primary' : 'border-border bg-card'}`}>
              {g.shortLabel}
            </button>
          ))}
        </div>
        {canManageAccounts && (
          <div className="flex flex-wrap gap-2">
            <button type="button" disabled={busy} onClick={() => void handleSeed()} className="inline-flex h-9 items-center gap-1.5 rounded-md border border-primary/40 bg-primary/10 px-3 text-xs font-semibold text-primary cursor-pointer">
              <Sparkles className="size-3.5" /> Load 50 Printing Press Accounts
            </button>
            <button type="button" onClick={() => setShowAdd((v) => !v)} className="inline-flex h-9 items-center gap-1.5 rounded-md bg-primary px-3 text-xs font-semibold text-primary-foreground cursor-pointer">
              <Plus className="size-3.5" /> New Account
            </button>
          </div>
        )}
      </div>

      <input
        value={search}
        onChange={(e) => setSearch(e.target.value)}
        placeholder="Search account code, name, or description..."
        className="h-9 w-full max-w-md rounded-md border border-input bg-card px-3 text-xs"
      />

      {showAdd && (
        <form onSubmit={handleCreate} className="rounded-xl border border-border bg-card p-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <input required value={code} onChange={(e) => setCode(e.target.value)} placeholder="Code (e.g. 6150)" className="h-9 rounded-md border border-input bg-background px-2.5 text-xs font-mono" />
          <input required value={name} onChange={(e) => setName(e.target.value)} placeholder="Account name" className="h-9 rounded-md border border-input bg-background px-2.5 text-xs lg:col-span-2" />
          <select value={type} onChange={(e) => {
            const t = e.target.value as LedgerAccount['type'];
            setType(t);
            setSubtype(t === 'asset' ? 'current_asset' : t === 'liability' ? 'current_liability' : t === 'equity' ? 'equity' : t === 'income' ? 'operating_income' : 'operating_expense');
          }} className="h-9 rounded-md border border-input bg-background px-2 text-xs">
            <option value="asset">Asset</option>
            <option value="liability">Liability</option>
            <option value="equity">Capital / Equity</option>
            <option value="income">Revenue / Income</option>
            <option value="expense">Expense / Cost of Sales</option>
          </select>
          <select value={subtype} onChange={(e) => setSubtype(e.target.value as NonNullable<LedgerAccount['subtype']>)} className="h-9 rounded-md border border-input bg-background px-2 text-xs">
            <option value="current_asset">Current Asset</option>
            <option value="fixed_asset">Fixed Asset</option>
            <option value="current_liability">Current Liability</option>
            <option value="long_term_liability">Long-Term Liability</option>
            <option value="equity">Equity</option>
            <option value="drawings">Owner Drawings</option>
            <option value="operating_income">Operating Income</option>
            <option value="cost_of_sales">Cost of Sales</option>
            <option value="operating_expense">Operating Expense</option>
          </select>
          <input value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Plain-English description of what goes into this account" className="h-9 rounded-md border border-input bg-background px-2.5 text-xs sm:col-span-2 lg:col-span-4" />
          <button type="submit" disabled={busy} className="h-9 rounded-md bg-primary px-4 text-xs font-semibold text-primary-foreground cursor-pointer">Save Account</button>
        </form>
      )}

      {groupsToShow.map((g) => {
        const q = search.trim().toLowerCase();
        const items = ledgerAccounts.filter(
          (a) => g.match(a) && (!q || `${a.code} ${a.name} ${a.description || ''}`.toLowerCase().includes(q))
        );
        if (items.length === 0) return null;
        return (
          <div key={g.id} className="rounded-xl border border-border bg-card overflow-hidden">
            <div className="bg-muted/40 border-b border-border px-4 py-2.5 flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="text-sm font-semibold">{g.label}</div>
                <div className="text-[11px] text-muted-foreground">{g.description}</div>
              </div>
              <span className="text-xs text-muted-foreground">{items.length} accounts</span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs tabular-nums">
                <tbody className="divide-y divide-border">
                  {items.map((acc) => (
                    <tr key={acc.id} className={acc.active === false ? 'opacity-55' : ''}>
                      <td className="px-4 py-2 font-mono font-semibold w-20">{acc.code}</td>
                      <td className="px-3 py-2 font-medium min-w-[200px]">
                        {acc.name}
                        {acc.active === false && <span className="ml-2 text-[10px] text-rose-600">(Inactive)</span>}
                      </td>
                      <td className="px-3 py-2 text-muted-foreground">{acc.description || '—'}</td>
                      <td className="px-3 py-2 text-right font-semibold whitespace-nowrap">{formatMoney(acc.balance, currency)}</td>
                      {canManageAccounts && (
                        <td className="px-3 py-2 text-right whitespace-nowrap">
                          <button type="button" disabled={busy} onClick={() => void toggleActive(acc)} className="rounded border border-border px-2 py-0.5 text-[11px] hover:bg-muted cursor-pointer">
                            {acc.active === false ? 'Reactivate' : 'Deactivate'}
                          </button>
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        );
      })}
    </div>
  );
}

export function FinancialStatementsView({
  report,
  business,
  currency,
}: {
  report: PrintingAccountingReport;
  business?: Business | null;
  currency: string;
}) {
  const [tab, setTab] = useState<'pnl' | 'balance' | 'cashflow' | 'trial'>('pnl');
  const exportKind: PrintingExportReportKind =
    tab === 'pnl' ? 'monthly_pnl' : tab === 'balance' ? 'balance_sheet' : tab === 'cashflow' ? 'cash_flow' : 'trial_balance';

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="inline-flex flex-wrap rounded-lg border border-border bg-muted/60 p-1 gap-1">
          {([
            ['pnl', 'Income Statement (P&L)'],
            ['balance', 'Balance Sheet'],
            ['cashflow', 'Cash Flow'],
            ['trial', 'Trial Balance'],
          ] as const).map(([id, label]) => (
            <button key={id} type="button" onClick={() => setTab(id)} className={`rounded-md px-3 py-1.5 text-xs font-medium cursor-pointer ${tab === id ? 'bg-card text-foreground shadow-xs font-semibold' : 'text-muted-foreground'}`}>
              {label}
            </button>
          ))}
        </div>
        <div className="flex gap-2">
          <button type="button" onClick={() => downloadPrintingAccountingPdf(report, exportKind, business)} className="inline-flex h-8 items-center gap-1.5 rounded-md border border-border bg-card px-3 text-xs font-medium hover:bg-muted cursor-pointer">
            <Download className="size-3.5" /> PDF
          </button>
          <button type="button" onClick={() => downloadPrintingAccountingExcel(report, exportKind, business)} className="inline-flex h-8 items-center gap-1.5 rounded-md border border-border bg-card px-3 text-xs font-medium hover:bg-muted cursor-pointer">
            <FileSpreadsheet className="size-3.5" /> Excel
          </button>
        </div>
      </div>

      {tab === 'pnl' && (
        <div className="rounded-xl border border-border bg-card p-5 space-y-4">
          <div className="rounded-lg bg-primary/[0.05] border border-primary/20 p-3 text-xs">
            <strong>What this report means:</strong> {ACCOUNTING_EXPLANATIONS.incomeStatement}
          </div>
          <StatementSection title="Revenue (Money Earned from Printing Services)" lines={report.incomeStatement.revenueLines} totalLabel="Total Revenue" totalAmount={report.incomeStatement.totalRevenue} currency={currency} tone="emerald" />
          <StatementSection title="Cost of Sales (Direct Job Production Costs)" lines={report.incomeStatement.costOfSalesLines} totalLabel="Total Cost of Sales" totalAmount={report.incomeStatement.totalCostOfSales} currency={currency} tone="amber" />
          <div className="flex justify-between rounded-lg bg-muted/50 px-4 py-3 text-sm font-bold tabular-nums">
            <span>Gross Profit (Revenue − Cost of Sales)</span>
            <span className={report.incomeStatement.grossProfit >= 0 ? 'text-emerald-700' : 'text-destructive'}>{formatMoney(report.incomeStatement.grossProfit, currency)}</span>
          </div>
          <StatementSection title="Operating Expenses (Day-to-Day Running Costs)" lines={report.incomeStatement.operatingExpenseLines} totalLabel="Total Operating Expenses" totalAmount={report.incomeStatement.totalOperatingExpenses} currency={currency} tone="rose" />
          <div className={`flex justify-between rounded-lg border px-4 py-3.5 text-base font-bold tabular-nums ${report.incomeStatement.netProfit >= 0 ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-800 dark:text-emerald-300' : 'border-rose-500/40 bg-rose-500/10 text-rose-800 dark:text-rose-300'}`}>
            <span>{report.incomeStatement.netProfit >= 0 ? 'Net Profit' : 'Net Loss'}</span>
            <span>{formatMoney(report.incomeStatement.netProfit, currency)}</span>
          </div>
        </div>
      )}

      {tab === 'balance' && (
        <div className="rounded-xl border border-border bg-card p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-primary/[0.05] border border-primary/20 p-3 text-xs">
            <span><strong>What this report means:</strong> {ACCOUNTING_EXPLANATIONS.balanceSheet}</span>
            <span className={`inline-flex items-center gap-1 font-semibold ${report.balanceSheet.isBalanced ? 'text-emerald-700' : 'text-destructive'}`}>
              {report.balanceSheet.isBalanced ? <CheckCircle2 className="size-3.5" /> : <AlertTriangle className="size-3.5" />}
              {report.balanceSheet.isBalanced ? 'Balanced (Assets = Liabilities + Equity)' : 'Needs Reconciliation'}
            </span>
          </div>
          <div className="grid gap-5 lg:grid-cols-2">
            <div className="space-y-4">
              <StatementSection title="Current Assets (Cash, Bank, MoMo & Debts Owed to Us)" lines={report.balanceSheet.currentAssets} totalLabel="Total Current Assets" totalAmount={report.balanceSheet.currentAssets.reduce((s, l) => s + l.amount, 0)} currency={currency} />
              <StatementSection title="Fixed Assets (Machines, Computers & Furniture)" lines={[...report.balanceSheet.fixedAssets, ...(report.balanceSheet.accumulatedDepreciation > 0 ? [{ code: '1590', name: 'Less: Accumulated Depreciation', amount: -report.balanceSheet.accumulatedDepreciation }] : [])]} totalLabel="TOTAL ASSETS" totalAmount={report.balanceSheet.totalAssets} currency={currency} tone="emerald" />
            </div>
            <div className="space-y-4">
              <StatementSection title="Liabilities (Everything the Business Owes)" lines={[...report.balanceSheet.currentLiabilities, ...report.balanceSheet.longTermLiabilities]} totalLabel="Total Liabilities" totalAmount={report.balanceSheet.totalLiabilities} currency={currency} tone="rose" />
              <StatementSection title="Owner's Equity (Capital + Retained Earnings)" lines={report.balanceSheet.equityLines} totalLabel="TOTAL LIABILITIES + EQUITY" totalAmount={report.balanceSheet.totalLiabilitiesAndEquity} currency={currency} tone="emerald" />
            </div>
          </div>
        </div>
      )}

      {tab === 'cashflow' && (
        <div className="rounded-xl border border-border bg-card p-5 space-y-3 text-xs tabular-nums">
          <div className="rounded-lg bg-primary/[0.05] border border-primary/20 p-3">
            <strong>What this report means:</strong> {ACCOUNTING_EXPLANATIONS.cashFlow}
          </div>
          {[
            ['Opening Cash, Bank & MoMo Balance', report.cashFlowStatement.openingCashBalance, 'font-bold bg-muted/40'],
            ['Operating: Cash Received from Customers', report.cashFlowStatement.operatingInflows, 'text-emerald-700'],
            ['Operating: Cash Paid for Expenses & Suppliers', -report.cashFlowStatement.operatingOutflows, 'text-rose-700'],
            ['Net Cash from Operating Activities', report.cashFlowStatement.netOperatingCash, 'font-semibold border-t border-border'],
            ['Investing: Fixed Asset Disposals / Sales', report.cashFlowStatement.investingInflows, 'text-emerald-700'],
            ['Investing: Equipment & Machine Purchases', -report.cashFlowStatement.investingOutflows, 'text-rose-700'],
            ['Net Cash from Investing Activities', report.cashFlowStatement.netInvestingCash, 'font-semibold border-t border-border'],
            ['Financing: Capital Added & Loans Received', report.cashFlowStatement.financingInflows, 'text-emerald-700'],
            ["Financing: Owner's Drawings", -report.cashFlowStatement.financingOutflows, 'text-rose-700'],
            ['Net Cash from Financing Activities', report.cashFlowStatement.netFinancingCash, 'font-semibold border-t border-border'],
            ['Net Change in Cash', report.cashFlowStatement.netCashChange, 'font-bold bg-muted/40'],
            ['Closing Cash, Bank & MoMo Balance', report.cashFlowStatement.closingCashBalance, 'font-bold text-sm text-primary bg-primary/10'],
          ].map(([label, val, cls]) => (
            <div key={String(label)} className={`flex justify-between rounded px-3 py-2 ${cls}`}>
              <span>{label}</span>
              <span>{formatMoney(Number(val), currency)}</span>
            </div>
          ))}
        </div>
      )}

      {tab === 'trial' && (
        <div className="rounded-xl border border-border bg-card overflow-hidden">
          <div className="p-3 bg-primary/[0.05] border-b border-border flex flex-wrap items-center justify-between gap-2 text-xs">
            <span><strong>What this report means:</strong> {ACCOUNTING_EXPLANATIONS.trialBalance}</span>
            <span className={`inline-flex items-center gap-1 font-semibold ${report.trialBalance.isBalanced ? 'text-emerald-700' : 'text-destructive'}`}>
              {report.trialBalance.isBalanced ? <CheckCircle2 className="size-3.5" /> : <AlertTriangle className="size-3.5" />}
              {report.trialBalance.isBalanced ? 'Debits = Credits (Balanced)' : 'Unbalanced — Check Journals'}
            </span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs tabular-nums">
              <thead className="bg-muted/50 text-muted-foreground border-b border-border">
                <tr>
                  <th className="px-4 py-2.5 text-left font-medium">Code</th>
                  <th className="px-3 py-2.5 text-left font-medium">Account</th>
                  <th className="px-3 py-2.5 text-left font-medium">Category</th>
                  <th className="px-3 py-2.5 text-right font-medium">Debit</th>
                  <th className="px-4 py-2.5 text-right font-medium">Credit</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {report.trialBalance.rows.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-4 py-8 text-center text-muted-foreground">No posted journal entries yet. Click &ldquo;Sync Books&rdquo; in the top bar to post sales, payments, expenses, and payroll.</td>
                  </tr>
                ) : (
                  report.trialBalance.rows.map((r) => (
                    <tr key={r.code}>
                      <td className="px-4 py-2 font-mono">{r.code}</td>
                      <td className="px-3 py-2 font-medium">{r.name}</td>
                      <td className="px-3 py-2 capitalize text-muted-foreground">{r.type}</td>
                      <td className="px-3 py-2 text-right">{r.debit > 0 ? formatMoney(r.debit, currency) : '—'}</td>
                      <td className="px-4 py-2 text-right">{r.credit > 0 ? formatMoney(r.credit, currency) : '—'}</td>
                    </tr>
                  ))
                )}
              </tbody>
              <tfoot className="bg-muted/50 font-bold border-t border-border">
                <tr>
                  <td colSpan={3} className="px-4 py-2.5">TOTALS</td>
                  <td className="px-3 py-2.5 text-right">{formatMoney(report.trialBalance.totalDebit, currency)}</td>
                  <td className="px-4 py-2.5 text-right">{formatMoney(report.trialBalance.totalCredit, currency)}</td>
                </tr>
              </tfoot>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}

function StatementSection({
  title,
  lines,
  totalLabel,
  totalAmount,
  currency,
  tone,
}: {
  title: string;
  lines: Array<{ code: string; name: string; amount: number }>;
  totalLabel: string;
  totalAmount: number;
  currency: string;
  tone?: 'emerald' | 'amber' | 'rose';
}) {
  const color = tone === 'emerald' ? 'text-emerald-700 dark:text-emerald-400' : tone === 'amber' ? 'text-amber-700 dark:text-amber-400' : tone === 'rose' ? 'text-rose-700 dark:text-rose-400' : 'text-foreground';
  return (
    <div className="space-y-1.5">
      <div className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{title}</div>
      <div className="divide-y divide-border rounded-lg border border-border overflow-hidden text-xs tabular-nums">
        {lines.length === 0 ? (
          <div className="px-3 py-2.5 text-muted-foreground">No entries recorded for this period.</div>
        ) : (
          lines.map((l) => (
            <div key={`${l.code}-${l.name}`} className="flex justify-between px-3 py-2">
              <span><span className="font-mono text-muted-foreground mr-2">{l.code}</span>{l.name}</span>
              <span className="font-medium">{formatMoney(l.amount, currency)}</span>
            </div>
          ))
        )}
        <div className={`flex justify-between bg-muted/40 px-3 py-2 font-bold ${color}`}>
          <span>{totalLabel}</span>
          <span>{formatMoney(totalAmount, currency)}</span>
        </div>
      </div>
    </div>
  );
}

export function GeneralLedgerAndJournalView({
  businessId,
  report,
  journalEntries,
  ledgerAccounts,
  currency,
  canManageAccounts,
  canReverseEntries,
  onRefresh,
  toast,
}: {
  businessId: string;
  report: PrintingAccountingReport;
  journalEntries: JournalEntry[];
  ledgerAccounts: LedgerAccount[];
  currency: string;
  canManageAccounts: boolean;
  canReverseEntries: boolean;
  onRefresh: () => Promise<void>;
  toast: (msg: string, tone?: 'success' | 'error' | 'info') => void;
}) {
  const [selectedCode, setSelectedCode] = useState(() => report.generalLedger[0]?.code || '1000');
  const [showVoucher, setShowVoucher] = useState(false);
  const [busy, setBusy] = useState(false);
  const [reverseTarget, setReverseTarget] = useState<JournalEntry | null>(null);
  const [reverseReason, setReverseReason] = useState('');
  const [entryDate, setEntryDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [memo, setMemo] = useState('');
  const [lines, setLines] = useState([
    { accountCode: '1000', debit: '', credit: '' },
    { accountCode: '4040', debit: '', credit: '' },
  ]);

  const selectedLedger = useMemo(
    () => report.generalLedger.find((l) => l.code === selectedCode) || report.generalLedger[0],
    [report.generalLedger, selectedCode]
  );

  const totalDr = lines.reduce((s, l) => s + Number(l.debit || 0), 0);
  const totalCr = lines.reduce((s, l) => s + Number(l.credit || 0), 0);
  const isBalanced = totalDr > 0 && Math.abs(totalDr - totalCr) < 0.01;

  async function postVoucher(e: React.FormEvent) {
    e.preventDefault();
    if (!isBalanced) {
      toast('Unbalanced entry: Total Debits must equal Total Credits.', 'error');
      return;
    }
    setBusy(true);
    try {
      await api.createPrintingJournalEntry({
        businessId,
        entryDate,
        memo: memo.trim(),
        lines: lines.map((l) => ({
          accountCode: l.accountCode,
          debit: Number(l.debit || 0),
          credit: Number(l.credit || 0),
        })),
      });
      setShowVoucher(false);
      setMemo('');
      setLines([
        { accountCode: '1000', debit: '', credit: '' },
        { accountCode: '4040', debit: '', credit: '' },
      ]);
      await onRefresh();
      toast('Balanced double-entry journal posted.');
    } catch (err) {
      toast((err as Error).message, 'error');
    } finally {
      setBusy(false);
    }
  }

  function reverseEntry(je: JournalEntry) {
    setReverseReason('');
    setReverseTarget(je);
  }

  async function confirmReverseEntry() {
    if (!reverseTarget) return;
    const reason = reverseReason.trim();
    if (!reason) {
      toast('Please enter a reversal reason.', 'error');
      return;
    }
    setBusy(true);
    try {
      await api.reversePrintingJournalEntry(reverseTarget.id, reason);
      const entryNo = reverseTarget.entryNo;
      setReverseTarget(null);
      setReverseReason('');
      await onRefresh();
      toast(`${entryNo} reversed cleanly via mirror voucher.`);
    } catch (err) {
      toast((err as Error).message, 'error');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <label className="text-xs font-medium text-muted-foreground">Account Ledger:</label>
          <select value={selectedCode} onChange={(e) => setSelectedCode(e.target.value)} className="h-9 min-w-[260px] rounded-md border border-input bg-card px-2.5 text-xs font-medium">
            {report.generalLedger.map((g) => (
              <option key={g.code} value={g.code}>{g.code} — {g.name} ({g.rows.length})</option>
            ))}
          </select>
        </div>
        {canManageAccounts && (
          <button type="button" onClick={() => setShowVoucher((v) => !v)} className="inline-flex h-9 items-center gap-1.5 rounded-md bg-primary px-4 text-xs font-semibold text-primary-foreground cursor-pointer">
            <Plus className="size-3.5" /> New Double-Entry Journal
          </button>
        )}
      </div>

      {showVoucher && (
        <form onSubmit={postVoucher} className="rounded-xl border border-primary/35 bg-card p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-semibold">Balanced Double-Entry Journal Voucher</h3>
            <span className={`text-xs font-semibold tabular-nums ${isBalanced ? 'text-emerald-700' : 'text-rose-700'}`}>
              DR {formatMoney(totalDr, currency)} / CR {formatMoney(totalCr, currency)} {isBalanced ? '✓ Balanced' : '— Must match!'}
            </span>
          </div>
          <div className="grid gap-3 sm:grid-cols-3">
            <input type="date" required value={entryDate} onChange={(e) => setEntryDate(e.target.value)} className="h-9 rounded-md border border-input bg-background px-2.5 text-xs" />
            <input required value={memo} onChange={(e) => setMemo(e.target.value)} placeholder="Description / narration" className="h-9 rounded-md border border-input bg-background px-2.5 text-xs sm:col-span-2" />
          </div>
          <div className="space-y-2">
            {lines.map((ln, idx) => (
              <div key={idx} className="grid gap-2 sm:grid-cols-[1fr_130px_130px_auto]">
                <select value={ln.accountCode} onChange={(e) => setLines((prev) => prev.map((x, i) => (i === idx ? { ...x, accountCode: e.target.value } : x)))} className="h-9 rounded-md border border-input bg-background px-2 text-xs">
                  {ledgerAccounts.map((a) => <option key={a.id} value={a.code}>{a.code} — {a.name}</option>)}
                </select>
                <input type="number" step="0.01" min="0" placeholder="Debit" value={ln.debit} onChange={(e) => setLines((prev) => prev.map((x, i) => (i === idx ? { ...x, debit: e.target.value, credit: e.target.value ? '' : x.credit } : x)))} className="h-9 rounded-md border border-input bg-background px-2 text-right font-mono text-xs" />
                <input type="number" step="0.01" min="0" placeholder="Credit" value={ln.credit} onChange={(e) => setLines((prev) => prev.map((x, i) => (i === idx ? { ...x, credit: e.target.value, debit: e.target.value ? '' : x.debit } : x)))} className="h-9 rounded-md border border-input bg-background px-2 text-right font-mono text-xs" />
                {lines.length > 2 ? (
                  <button type="button" onClick={() => setLines((prev) => prev.filter((_, i) => i !== idx))} className="h-9 rounded border border-border px-2 text-xs text-destructive cursor-pointer">×</button>
                ) : <span />}
              </div>
            ))}
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <button type="button" onClick={() => setLines((prev) => [...prev, { accountCode: '1000', debit: '', credit: '' }])} className="h-8 rounded border border-border px-3 text-xs cursor-pointer">+ Add Line</button>
            <div className="flex gap-2">
              <button type="button" onClick={() => setShowVoucher(false)} className="h-9 rounded border border-border px-3 text-xs cursor-pointer">Cancel</button>
              <button type="submit" disabled={busy || !isBalanced} className="h-9 rounded bg-primary px-5 text-xs font-semibold text-primary-foreground cursor-pointer disabled:opacity-50">Post Balanced Entry</button>
            </div>
          </div>
        </form>
      )}

      {selectedLedger && (
        <div className="rounded-xl border border-border bg-card overflow-x-auto">
          <div className="px-4 py-3 border-b border-border flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="font-semibold">{selectedLedger.code} — {selectedLedger.name}</span>
            <span className="tabular-nums">
              Opening: <strong>{formatMoney(selectedLedger.openingBalance, currency)}</strong> · Closing: <strong className="text-primary">{formatMoney(selectedLedger.closingBalance, currency)}</strong>
            </span>
          </div>
          <table className="w-full text-xs tabular-nums">
            <thead className="bg-muted/50 text-muted-foreground border-b border-border">
              <tr>
                <th className="px-3 py-2 text-left">Date</th>
                <th className="px-3 py-2 text-left">Voucher #</th>
                <th className="px-3 py-2 text-left">Description</th>
                <th className="px-3 py-2 text-right">Debit</th>
                <th className="px-3 py-2 text-right">Credit</th>
                <th className="px-3 py-2 text-right">Running Balance</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {selectedLedger.rows.length === 0 ? (
                <tr><td colSpan={6} className="px-4 py-6 text-center text-muted-foreground">No posted movements for this account in the selected period.</td></tr>
              ) : (
                selectedLedger.rows.map((r) => (
                  <tr key={r.id} className={r.status === 'reversed' ? 'opacity-55 line-through' : ''}>
                    <td className="px-3 py-2 whitespace-nowrap">{r.date}</td>
                    <td className="px-3 py-2 font-mono">{r.entryNo}</td>
                    <td className="px-3 py-2">{r.description}</td>
                    <td className="px-3 py-2 text-right">{r.debit > 0 ? formatMoney(r.debit, currency) : '—'}</td>
                    <td className="px-3 py-2 text-right">{r.credit > 0 ? formatMoney(r.credit, currency) : '—'}</td>
                    <td className="px-3 py-2 text-right font-semibold">{formatMoney(r.runningBalance, currency)}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}

      <div className="rounded-xl border border-border bg-card overflow-x-auto">
        <div className="px-4 py-3 border-b border-border text-xs font-semibold flex items-center justify-between">
          <span>Posted Journal Vouchers (No Deletion — Authorized Reversal Only)</span>
          <span className="text-muted-foreground">{journalEntries.length} shown</span>
        </div>
        <table className="w-full text-xs tabular-nums">
          <thead className="bg-muted/50 text-muted-foreground border-b border-border">
            <tr>
              <th className="px-3 py-2 text-left">Date</th>
              <th className="px-3 py-2 text-left">Voucher #</th>
              <th className="px-3 py-2 text-left">Memo</th>
              <th className="px-3 py-2 text-left">Dr / Cr Summary</th>
              <th className="px-3 py-2 text-right">Amount</th>
              <th className="px-3 py-2 text-right">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {journalEntries.slice(0, 40).map((je) => (
              <tr key={je.id} className={je.status === 'reversed' ? 'opacity-60' : ''}>
                <td className="px-3 py-2 whitespace-nowrap">{je.entryDate}</td>
                <td className="px-3 py-2 font-mono">{je.entryNo}</td>
                <td className="px-3 py-2 max-w-[240px] truncate">{je.memo}</td>
                <td className="px-3 py-2 text-[11px] text-muted-foreground">{je.debitAccount} → {je.creditAccount}</td>
                <td className="px-3 py-2 text-right font-semibold">{formatMoney(je.amount, currency)}</td>
                <td className="px-3 py-2 text-right">
                  {je.status === 'reversed' ? (
                    <span className="text-[10px] font-semibold text-rose-600">Reversed</span>
                  ) : je.sourceType !== 'reversal' && canReverseEntries ? (
                    <button type="button" disabled={busy} onClick={() => void reverseEntry(je)} className="inline-flex h-7 items-center gap-1 rounded border border-border px-2 text-[11px] hover:text-destructive cursor-pointer">
                      <RotateCcw className="size-3" /> Reverse
                    </button>
                  ) : <span className="text-[10px] text-muted-foreground">Posted</span>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <ConfirmDialog
        open={Boolean(reverseTarget)}
        title={`Reverse Journal ${reverseTarget?.entryNo || ''}`}
        message="Enter a reason for reversing this journal entry. A mirror voucher will be posted and recorded in the audit trail."
        confirmLabel="Reverse Entry"
        busy={busy}
        onConfirm={() => void confirmReverseEntry()}
        onCancel={() => {
          if (!busy) {
            setReverseTarget(null);
            setReverseReason('');
          }
        }}
      >
        <textarea
          value={reverseReason}
          onChange={(e) => setReverseReason(e.target.value)}
          rows={3}
          placeholder="Reason for reversal..."
          className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
          autoFocus
        />
      </ConfirmDialog>
    </div>
  );
}

export function AccountingReportsExportsView({
  report,
  business,
}: {
  report: PrintingAccountingReport;
  business?: Business | null;
}) {
  const cards: Array<{ kind: PrintingExportReportKind; title: string; desc: string }> = [
    { kind: 'daily_sales', title: 'Daily Sales Report', desc: 'All printing orders, receipts, amounts paid, and customer balances.' },
    { kind: 'daily_expenses', title: 'Daily Expenses Report', desc: 'Approved, pending, and reversed expenses with responsible staff.' },
    { kind: 'daily_cash_closing', title: 'Daily Cash Closing Report', desc: 'Opening, received, paid, and closing balances per Cash, Bank & MoMo account.' },
    { kind: 'weekly_summary', title: 'Weekly Financial Summary', desc: 'Revenue, Cost of Sales, Gross Profit, Operating Expenses & Net Profit.' },
    { kind: 'monthly_pnl', title: 'Monthly Profit & Loss Report', desc: 'Full income statement showing profit or loss for the period.' },
    { kind: 'quarterly_report', title: 'Quarterly Financial Report', desc: 'Quarterly performance review ready for executive planning.' },
    { kind: 'annual_report', title: 'Annual Financial Report', desc: 'Full-year printing press profit & loss summary with branding.' },
    { kind: 'balance_sheet', title: 'Balance Sheet', desc: 'Assets, Liabilities, and Owner’s Equity snapshot.' },
    { kind: 'cash_flow', title: 'Cash Flow Statement', desc: 'Cash inflows and outflows across operating, investing & financing.' },
    { kind: 'trial_balance', title: 'Trial Balance', desc: 'Every posted account debit and credit balance proving reconciliation.' },
  ];

  return (
    <div className="space-y-4">
      <div className="rounded-lg border border-primary/25 bg-primary/[0.04] p-3 text-xs">
        <strong>Branded Exports:</strong> All PDF and Excel reports automatically include the <strong>{business?.tradingName || business?.name || "G'GAP Printing Press"}</strong> name and logo and use the currently selected date filter ({report.range.label}).
      </div>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {cards.map((c) => (
          <div key={c.kind} className="rounded-xl border border-border bg-card p-4 flex flex-col justify-between gap-3">
            <div>
              <h3 className="text-sm font-semibold text-foreground">{c.title}</h3>
              <p className="mt-1 text-xs text-muted-foreground">{c.desc}</p>
            </div>
            <div className="flex gap-2">
              <button type="button" onClick={() => downloadPrintingAccountingPdf(report, c.kind, business)} className="inline-flex h-8 flex-1 items-center justify-center gap-1.5 rounded-md bg-primary px-3 text-xs font-semibold text-primary-foreground cursor-pointer">
                <Download className="size-3.5" /> PDF
              </button>
              <button type="button" onClick={() => downloadPrintingAccountingExcel(report, c.kind, business)} className="inline-flex h-8 flex-1 items-center justify-center gap-1.5 rounded-md border border-border bg-background px-3 text-xs font-medium hover:bg-muted cursor-pointer">
                <FileSpreadsheet className="size-3.5" /> Excel
              </button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

export function AccountingAuditView({
  report,
  auditLogs,
}: {
  report: PrintingAccountingReport;
  auditLogs: AuditLogEntry[];
}) {
  const rec = report.reconciliation;
  const checks = [
    { label: 'Balance Sheet (Assets = Liabilities + Equity)', ok: rec.assetsEqualLiabPlusEquity },
    { label: 'Trial Balance (Total Debits = Total Credits)', ok: rec.trialBalanceBalanced },
    { label: 'Zero Unbalanced Journal Entries', ok: rec.unbalancedJournals === 0, detail: `${rec.unbalancedJournals} found` },
    { label: 'All Operational Records Synced to Ledger', ok: rec.unpostedInvoices + rec.unpostedPayments + rec.unpostedExpenses + rec.unpostedPayrollRuns === 0, detail: `${rec.unpostedInvoices} inv, ${rec.unpostedPayments} pay, ${rec.unpostedExpenses} exp, ${rec.unpostedPayrollRuns} payroll` },
    { label: 'No Pending Expense Approvals', ok: rec.pendingExpenseApprovals === 0, detail: `${rec.pendingExpenseApprovals} pending` },
  ];

  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        {checks.map((ck) => (
          <div key={ck.label} className={`rounded-xl border p-3.5 text-xs space-y-1 ${ck.ok ? 'border-emerald-500/35 bg-emerald-500/5' : 'border-amber-500/40 bg-amber-500/5'}`}>
            <div className="flex items-center gap-1.5 font-semibold">
              {ck.ok ? <CheckCircle2 className="size-4 text-emerald-700 shrink-0" /> : <AlertTriangle className="size-4 text-amber-700 shrink-0" />}
              <span>{ck.ok ? 'Pass' : 'Attention'}</span>
            </div>
            <div className="font-medium text-foreground">{ck.label}</div>
            {ck.detail && <div className="text-[11px] text-muted-foreground">{ck.detail}</div>}
          </div>
        ))}
      </div>

      <div className="rounded-xl border border-border bg-card overflow-x-auto">
        <div className="px-4 py-3 border-b border-border flex items-center gap-2 text-xs font-semibold">
          <ShieldCheck className="size-4 text-primary" />
          <span>Immutable Financial Audit Trail ({auditLogs.length} events)</span>
        </div>
        <table className="w-full text-xs">
          <thead className="bg-muted/50 text-muted-foreground border-b border-border">
            <tr>
              <th className="px-3 py-2 text-left">Time</th>
              <th className="px-3 py-2 text-left">User</th>
              <th className="px-3 py-2 text-left">Action</th>
              <th className="px-3 py-2 text-left">Entity</th>
              <th className="px-3 py-2 text-left">Details</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {auditLogs.map((l) => (
              <tr key={l.id}>
                <td className="px-3 py-2 whitespace-nowrap text-muted-foreground">{formatDateTime(l.createdAt)}</td>
                <td className="px-3 py-2 font-medium whitespace-nowrap">{l.userName}</td>
                <td className="px-3 py-2 capitalize">{l.action}</td>
                <td className="px-3 py-2 font-mono text-[11px]">{l.entity}</td>
                <td className="px-3 py-2 text-muted-foreground">{l.detail}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
