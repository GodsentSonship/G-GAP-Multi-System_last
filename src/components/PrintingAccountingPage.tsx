import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownRight,
  ArrowUpRight,
  BookOpen,
  BookOpenCheck,
  Building2,
  CalendarCheck,
  FileChartColumn,
  FileSpreadsheet,
  HandCoins,
  HardDrive,
  Landmark,
  LayoutDashboard,
  Minus,
  Printer,
  Receipt,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Smartphone,
  Truck,
  Users,
  Wallet,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useApp } from '../context/AppContext';
import { api } from '../lib/api';
import { formatMoney } from '../lib/format';
import {
  ACCOUNTING_EXPLANATIONS,
  type AccountingDatePreset,
  type PrintingAccountingReport,
} from '../lib/printingAccounting';
import type { AccountTransfer, AuditLogEntry, JournalEntry, LedgerAccount, PayrollRun, Supplier } from '../types/ggap';
import {
  CashBankMomoView,
  DailyExpensesAccountView,
  DailySalesAccountView,
  FixedAssetsAccountingView,
  PayablesView,
  PayrollAccountView,
  ReceivablesView,
} from './PrintingAccountingOpsViews';
import {
  AccountingAuditView,
  AccountingReportsExportsView,
  ChartOfAccountsPrintingView,
  FinancialStatementsView,
  GeneralLedgerAndJournalView,
} from './PrintingAccountingStatements';
import { BusinessLoansPage, DailyClosingPage, GraTaxesPage } from './FinanceModules';
import { InsuranceManagementPage } from './InsuranceManagementPage';
import { YearEndClosePage } from './YearEndClosePage';

export type PrintingAccountingTab =
  | 'dashboard'
  | 'accounts'
  | 'sales'
  | 'expenses'
  | 'receivables'
  | 'payables'
  | 'cash-bank'
  | 'payroll'
  | 'assets'
  | 'taxes'
  | 'closing'
  | 'year-end'
  | 'loans'
  | 'insurance'
  | 'statements'
  | 'ledger'
  | 'reports'
  | 'audit';

const STANDALONE_TOOL_TABS = new Set<PrintingAccountingTab>([
  'taxes',
  'closing',
  'year-end',
  'loans',
  'insurance',
]);

const DATE_PRESETS: Array<{ id: AccountingDatePreset; label: string }> = [
  { id: 'today', label: 'Today' },
  { id: 'yesterday', label: 'Yesterday' },
  { id: 'this_week', label: 'This Week' },
  { id: 'this_month', label: 'This Month' },
  { id: 'this_quarter', label: 'This Quarter' },
  { id: 'this_year', label: 'This Year' },
  { id: 'custom', label: 'Custom' },
];

const TAB_ITEMS: Array<{
  id: PrintingAccountingTab;
  path: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  cashierAllowed?: boolean;
}> = [
  { id: 'dashboard', path: '/accounting', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'accounts', path: '/accounting/accounts', label: 'Chart of Accounts', icon: BookOpen },
  { id: 'sales', path: '/accounting/sales', label: 'Daily Sales', icon: Receipt, cashierAllowed: true },
  { id: 'expenses', path: '/accounting/expenses', label: 'Daily Expenses', icon: Wallet, cashierAllowed: true },
  { id: 'receivables', path: '/accounting/receivables', label: 'Customer Debts', icon: HandCoins, cashierAllowed: true },
  { id: 'payables', path: '/accounting/payables', label: 'Supplier Debts', icon: Truck },
  { id: 'cash-bank', path: '/accounting/cash-bank', label: 'Cash, Bank & MoMo', icon: Landmark },
  { id: 'payroll', path: '/accounting/payroll', label: 'Payroll Account', icon: Users },
  { id: 'assets', path: '/accounting/assets', label: 'Fixed Assets', icon: HardDrive },
  { id: 'taxes', path: '/accounting/taxes', label: 'Taxes & SSNIT', icon: Landmark },
  { id: 'closing', path: '/accounting/closing', label: 'Daily Closing', icon: HandCoins },
  { id: 'year-end', path: '/accounting/year-end', label: 'Year-End Close', icon: CalendarCheck },
  { id: 'loans', path: '/accounting/loans', label: 'Business Loans', icon: Landmark },
  { id: 'insurance', path: '/accounting/insurance', label: 'Insurance', icon: ShieldCheck },
  { id: 'statements', path: '/accounting/statements', label: 'Financial Statements', icon: FileChartColumn },
  { id: 'ledger', path: '/accounting/ledger', label: 'Ledger & Journal', icon: BookOpenCheck },
  { id: 'reports', path: '/accounting/reports', label: 'Reports & Export', icon: FileSpreadsheet },
  { id: 'audit', path: '/accounting/audit', label: 'Audit Trail', icon: ShieldCheck },
];

const PIE_COLORS = ['#0f4c3a', '#0ea5e9', '#f59e0b', '#8b5cf6', '#ef4444', '#14b8a6'];

function resolveTabFromPath(path: string): PrintingAccountingTab {
  const rest = path.replace(/^\/accounting\/?/, '').split('/')[0] || '';
  const match = TAB_ITEMS.find((t) => t.id === rest);
  return match ? match.id : 'dashboard';
}

export function PrintingAccountingPage() {
  const { activeBusiness, workspace, user, path, navigate, toast, refreshWorkspace } = useApp();
  const isPrinting = activeBusiness?.industry === 'printing_press';
  const currentTab = resolveTabFromPath(path);

  const [preset, setPreset] = useState<AccountingDatePreset>('this_month');
  const [customStart, setCustomStart] = useState(() => `${new Date().toISOString().slice(0, 7)}-01`);
  const [customEnd, setCustomEnd] = useState(() => new Date().toISOString().slice(0, 10));
  const [loading, setLoading] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [error, setError] = useState('');
  const [data, setData] = useState<{
    accessLevel: 'full' | 'cashier';
    canApproveExpenses: boolean;
    canManageAccounts: boolean;
    canReverseEntries: boolean;
    report: PrintingAccountingReport;
    ledgerAccounts: LedgerAccount[];
    journalEntries: JournalEntry[];
    accountTransfers: AccountTransfer[];
    suppliers: Supplier[];
    payrollRuns: PayrollRun[];
    auditLogs: AuditLogEntry[];
  } | null>(null);

  const loadOverview = useCallback(async () => {
    if (!activeBusiness?.id || !isPrinting) return;
    setLoading(true);
    setError('');
    try {
      const res = await api.getPrintingAccountingOverview({
        businessId: activeBusiness.id,
        preset,
        startDate: preset === 'custom' ? customStart : undefined,
        endDate: preset === 'custom' ? customEnd : undefined,
      });
      setData(res);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  }, [activeBusiness?.id, isPrinting, preset, customStart, customEnd]);

  useEffect(() => {
    void loadOverview();
  }, [loadOverview]);

  async function handleSyncBooks() {
    if (!activeBusiness?.id) return;
    setSyncing(true);
    try {
      const res = await api.syncPostPrintingJournals(activeBusiness.id);
      await Promise.all([loadOverview(), refreshWorkspace()]);
      toast(
        res.createdCount > 0
          ? `Synced ${res.createdCount} unposted transaction(s) to the double-entry journal.`
          : 'All sales, receipts, approved expenses & payroll are already synced!'
      );
    } catch (err) {
      toast((err as Error).message, 'error');
    } finally {
      setSyncing(false);
    }
  }

  // Strictly block non-Printing Press business units!
  if (!activeBusiness || !isPrinting) {
    const printingBiz = (workspace?.businesses || []).find((b) => b.industry === 'printing_press');
    return (
      <div className="mx-auto my-12 max-w-xl rounded-xl border border-border bg-card p-8 text-center space-y-4">
        <div className="mx-auto flex size-12 items-center justify-center rounded-full bg-primary/10 text-primary">
          <Printer className="size-6" />
        </div>
        <h1 className="text-xl font-bold text-foreground">G&apos;GAP Printing Press Only</h1>
        <p className="text-sm text-muted-foreground">
          This dedicated accounting module applies strictly to <strong>G&apos;GAP Printing Press</strong> and never mixes financial records with other business units ({activeBusiness?.name || 'another business'} is currently selected).
        </p>
        <div className="flex flex-wrap justify-center gap-2">
          {printingBiz ? (
            <button
              type="button"
              onClick={() => navigate(`/businesses/${printingBiz.id}`)}
              className="inline-flex h-10 items-center gap-2 rounded-md bg-primary px-4 text-xs font-semibold text-primary-foreground cursor-pointer"
            >
              <Building2 className="size-4" /> Switch to {printingBiz.name}
            </button>
          ) : (
            <button
              type="button"
              onClick={() => navigate('/businesses')}
              className="inline-flex h-10 items-center gap-2 rounded-md border border-border px-4 text-xs font-medium cursor-pointer"
            >
              Back to Businesses
            </button>
          )}
        </div>
      </div>
    );
  }

  if (error && !data) {
    return (
      <div className="mx-auto my-12 max-w-lg rounded-xl border border-border bg-card p-8 text-center space-y-3">
        <ShieldAlert className="mx-auto size-10 text-destructive" />
        <h1 className="text-lg font-bold">Accounting Access Restricted</h1>
        <p className="text-sm text-muted-foreground">{error}</p>
        <button type="button" onClick={() => void loadOverview()} className="h-9 rounded-md bg-primary px-4 text-xs font-semibold text-primary-foreground cursor-pointer">
          Retry
        </button>
      </div>
    );
  }

  const report = data?.report;
  const currency = report?.currency || activeBusiness.currency || 'GHS';
  const isCashierOnly = data?.accessLevel === 'cashier';
  const visibleTabs = TAB_ITEMS.filter((t) => !isCashierOnly || t.cashierAllowed);
  const activeTab: PrintingAccountingTab =
    isCashierOnly && !TAB_ITEMS.find((t) => t.id === currentTab)?.cashierAllowed
      ? 'sales'
      : currentTab;

  const totalUnposted = report
    ? report.reconciliation.unpostedInvoices +
      report.reconciliation.unpostedPayments +
      report.reconciliation.unpostedExpenses +
      report.reconciliation.unpostedPayrollRuns
    : 0;

  return (
    <div className="space-y-5 pb-12">
      {/* Header Band */}
      <header className="flex flex-wrap items-start justify-between gap-4 border-b border-border pb-4">
        <div className="flex items-start gap-3">
          {activeBusiness.logoUrl ? (
            <img
              src={activeBusiness.logoUrl}
              alt={activeBusiness.name}
              className="size-11 rounded-lg border border-border object-contain bg-white p-1 shrink-0"
            />
          ) : (
            <div className="flex size-11 items-center justify-center rounded-lg bg-primary text-primary-foreground shrink-0">
              <Printer className="size-5" />
            </div>
          )}
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-xl font-bold tracking-tight text-foreground">
                {activeBusiness.tradingName || activeBusiness.name} — Accounting
              </h1>
              <span className="inline-flex items-center rounded-md border border-primary/35 bg-primary/10 px-2 py-0.5 text-[10px] font-semibold text-primary">
                Printing Press Exclusive · {currency}
              </span>
            </div>
            <p className="text-xs text-muted-foreground mt-0.5">
              Complete double-entry bookkeeping, live cash/bank/MoMo tracking, and easy-to-read financial statements — completely isolated from other business units.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {data?.canManageAccounts && (
            <button
              type="button"
              disabled={syncing || loading}
              onClick={() => void handleSyncBooks()}
              className="inline-flex h-9 items-center gap-1.5 rounded-md bg-primary px-3.5 text-xs font-semibold text-primary-foreground hover:bg-primary/90 cursor-pointer disabled:opacity-50"
            >
              <RefreshCw className={`size-3.5 ${syncing ? 'animate-spin' : ''}`} />
              {syncing ? 'Syncing...' : totalUnposted > 0 ? `Sync Books (${totalUnposted})` : 'Sync Books'}
            </button>
          )}
          <button
            type="button"
            disabled={loading}
            onClick={() => void loadOverview()}
            className="inline-flex h-9 items-center gap-1.5 rounded-md border border-border bg-card px-3 text-xs font-medium hover:bg-muted cursor-pointer"
          >
            <RefreshCw className={`size-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        </div>
      </header>

      {/* Date Range Filter Bar (shown on period-based accounting reports & ledgers) */}
      {!STANDALONE_TOOL_TABS.has(activeTab) && (
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex flex-wrap rounded-lg border border-border bg-muted/60 p-1 gap-0.5">
            {DATE_PRESETS.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => setPreset(p.id)}
                className={`rounded-md px-2.5 py-1.5 text-xs font-medium whitespace-nowrap cursor-pointer transition-colors ${
                  preset === p.id ? 'bg-card text-foreground shadow-xs font-semibold' : 'text-muted-foreground hover:text-foreground'
                }`}
              >
                {p.label}
              </button>
            ))}
          </div>
          {preset === 'custom' && (
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <input type="date" value={customStart} onChange={(e) => setCustomStart(e.target.value)} className="h-8 rounded-md border border-input bg-card px-2" />
              <span className="text-muted-foreground">to</span>
              <input type="date" value={customEnd} onChange={(e) => setCustomEnd(e.target.value)} className="h-8 rounded-md border border-input bg-card px-2" />
            </div>
          )}
          {report && (
            <span className="text-[11px] text-muted-foreground ml-auto tabular-nums">
              Showing: <strong>{report.range.label}</strong> ({report.range.startDate} → {report.range.endDate})
            </span>
          )}
        </div>
      )}

      {/* Module Tabs */}
      <nav aria-label="Printing Press Accounting Sections" className="flex gap-1.5 overflow-x-auto pb-1 border-b border-border">
        {visibleTabs.map((t) => {
          const Icon = t.icon;
          const active = activeTab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => navigate(t.path)}
              className={`inline-flex shrink-0 items-center gap-1.5 rounded-t-md border-b-2 px-3 py-2 text-xs font-medium whitespace-nowrap cursor-pointer transition-colors ${
                active
                  ? 'border-primary bg-primary/[0.06] text-primary font-semibold'
                  : 'border-transparent text-muted-foreground hover:text-foreground hover:bg-muted/40'
              }`}
            >
              <Icon className="size-3.5" />
              {t.label}
            </button>
          );
        })}
      </nav>

      {/* Main Content */}
      {!report ? (
        <div className="rounded-xl border border-border bg-card p-12 text-center text-sm text-muted-foreground">
          Loading G&apos;GAP Printing Press accounting books...
        </div>
      ) : activeTab === 'dashboard' ? (
        <DashboardView report={report} currency={currency} onNavigate={navigate} userRole={user?.role} />
      ) : activeTab === 'accounts' ? (
        <ChartOfAccountsPrintingView
          businessId={activeBusiness.id}
          ledgerAccounts={data.ledgerAccounts}
          currency={currency}
          canManageAccounts={data.canManageAccounts}
          onRefresh={loadOverview}
          toast={toast}
        />
      ) : activeTab === 'sales' ? (
        <DailySalesAccountView report={report} currency={currency} />
      ) : activeTab === 'expenses' ? (
        <DailyExpensesAccountView
          businessId={activeBusiness.id}
          report={report}
          currency={currency}
          suppliers={data.suppliers}
          accountTransfers={data.accountTransfers}
          canApproveExpenses={data.canApproveExpenses}
          canReverseEntries={data.canReverseEntries}
          canManageAccounts={data.canManageAccounts}
          isCashierOnly={isCashierOnly}
          onRefresh={loadOverview}
          onNavigate={navigate}
          toast={toast}
        />
      ) : activeTab === 'receivables' ? (
        <ReceivablesView report={report} currency={currency} onRefresh={loadOverview} toast={toast} />
      ) : activeTab === 'payables' ? (
        <PayablesView
          businessId={activeBusiness.id}
          report={report}
          currency={currency}
          suppliers={data.suppliers}
          accountTransfers={data.accountTransfers}
          canApproveExpenses={data.canApproveExpenses}
          canReverseEntries={data.canReverseEntries}
          canManageAccounts={data.canManageAccounts}
          isCashierOnly={isCashierOnly}
          onRefresh={loadOverview}
          onNavigate={navigate}
          toast={toast}
        />
      ) : activeTab === 'cash-bank' ? (
        <CashBankMomoView
          businessId={activeBusiness.id}
          report={report}
          currency={currency}
          suppliers={data.suppliers}
          accountTransfers={data.accountTransfers}
          canApproveExpenses={data.canApproveExpenses}
          canReverseEntries={data.canReverseEntries}
          canManageAccounts={data.canManageAccounts}
          isCashierOnly={isCashierOnly}
          onRefresh={loadOverview}
          onNavigate={navigate}
          toast={toast}
        />
      ) : activeTab === 'payroll' ? (
        <PayrollAccountView
          businessId={activeBusiness.id}
          report={report}
          payrollRuns={data.payrollRuns || []}
          currency={currency}
          canManageAccounts={data.canManageAccounts}
          isCeo={user?.role === 'ceo'}
          onRefresh={loadOverview}
          toast={toast}
        />
      ) : activeTab === 'assets' ? (
        <FixedAssetsAccountingView report={report} currency={currency} onRefresh={loadOverview} />
      ) : activeTab === 'taxes' ? (
        <GraTaxesPage />
      ) : activeTab === 'closing' ? (
        <DailyClosingPage />
      ) : activeTab === 'year-end' ? (
        <YearEndClosePage />
      ) : activeTab === 'loans' ? (
        <BusinessLoansPage />
      ) : activeTab === 'insurance' ? (
        <InsuranceManagementPage />
      ) : activeTab === 'statements' ? (
        <FinancialStatementsView report={report} business={activeBusiness} currency={currency} />
      ) : activeTab === 'ledger' ? (
        <GeneralLedgerAndJournalView
          businessId={activeBusiness.id}
          report={report}
          journalEntries={data.journalEntries}
          ledgerAccounts={data.ledgerAccounts}
          currency={currency}
          canManageAccounts={data.canManageAccounts}
          canReverseEntries={data.canReverseEntries}
          onRefresh={loadOverview}
          toast={toast}
        />
      ) : activeTab === 'reports' ? (
        <AccountingReportsExportsView report={report} business={activeBusiness} />
      ) : (
        <AccountingAuditView report={report} auditLogs={data.auditLogs} />
      )}
    </div>
  );
}

function DashboardView({
  report,
  currency,
  onNavigate,
}: {
  report: PrintingAccountingReport;
  currency: string;
  onNavigate: (p: string) => void;
  userRole?: string;
}) {
  const k = report.kpis;
  const totalLiquid = k.cashInHand + k.bankBalance + k.momoBalance;

  const liquidPie = useMemo(
    () =>
      [
        { name: 'Cash in Hand', value: k.cashInHand },
        { name: 'Bank Balance', value: k.bankBalance },
        { name: 'Mobile Money', value: k.momoBalance },
      ].filter((x) => x.value > 0),
    [k.cashInHand, k.bankBalance, k.momoBalance]
  );

  const expensePie = useMemo(
    () =>
      [...report.incomeStatement.costOfSalesLines, ...report.incomeStatement.operatingExpenseLines]
        .sort((a, b) => b.amount - a.amount)
        .slice(0, 6)
        .map((x) => ({ name: x.name, value: x.amount })),
    [report.incomeStatement.costOfSalesLines, report.incomeStatement.operatingExpenseLines]
  );

  const kpiCards = [
    { label: 'Total Revenue (Sales)', value: k.totalRevenue, guide: ACCOUNTING_EXPLANATIONS.revenue, tone: 'text-emerald-700 dark:text-emerald-400', link: '/accounting/sales' },
    { label: 'Total Cost of Sales', value: k.costOfSales, guide: ACCOUNTING_EXPLANATIONS.costOfSales, tone: 'text-amber-700 dark:text-amber-400', link: '/accounting/statements' },
    { label: 'Gross Profit', value: k.grossProfit, guide: `${ACCOUNTING_EXPLANATIONS.grossProfit} (${k.grossMarginPct}% margin)`, tone: k.grossProfit >= 0 ? 'text-emerald-700 dark:text-emerald-400' : 'text-destructive', link: '/accounting/statements' },
    { label: 'Total Operating Expenses', value: k.operatingExpenses, guide: ACCOUNTING_EXPLANATIONS.operatingExpenses, tone: 'text-rose-700 dark:text-rose-400', link: '/accounting/expenses' },
    { label: k.netProfit >= 0 ? 'Net Profit' : 'Net Loss', value: k.netProfit, guide: `${ACCOUNTING_EXPLANATIONS.netProfit} (${k.netMarginPct}% margin)`, tone: k.netProfit >= 0 ? 'text-emerald-700 dark:text-emerald-400' : 'text-destructive', link: '/accounting/statements' },
    { label: 'Cash in Hand', value: k.cashInHand, guide: ACCOUNTING_EXPLANATIONS.cashInHand, tone: 'text-foreground', link: '/accounting/cash-bank' },
    { label: 'Bank Balance', value: k.bankBalance, guide: ACCOUNTING_EXPLANATIONS.bankBalance, tone: 'text-foreground', link: '/accounting/cash-bank' },
    { label: 'Mobile Money Balance', value: k.momoBalance, guide: ACCOUNTING_EXPLANATIONS.momoBalance, tone: 'text-foreground', link: '/accounting/cash-bank' },
    { label: 'Total Customer Debts', value: k.customerDebts, guide: ACCOUNTING_EXPLANATIONS.customerDebts, tone: 'text-amber-700 dark:text-amber-400', link: '/accounting/receivables' },
    { label: 'Total Supplier Debts', value: k.supplierDebts, guide: ACCOUNTING_EXPLANATIONS.supplierDebts, tone: 'text-rose-700 dark:text-rose-400', link: '/accounting/payables' },
    { label: 'Total Business Assets', value: k.totalAssets, guide: ACCOUNTING_EXPLANATIONS.assets, tone: 'text-primary', link: '/accounting/assets' },
    { label: 'Total Business Liabilities', value: k.totalLiabilities, guide: ACCOUNTING_EXPLANATIONS.liabilities, tone: 'text-rose-700 dark:text-rose-400', link: '/accounting/statements' },
  ];

  const TrendIcon = k.trend === 'growing' ? ArrowUpRight : k.trend === 'declining' ? ArrowDownRight : Minus;

  return (
    <div className="space-y-5">
      {/* Executive Health Banner */}
      <div
        className={`rounded-xl border p-4 flex flex-wrap items-center justify-between gap-3 ${
          k.trend === 'growing'
            ? 'border-emerald-500/35 bg-emerald-500/[0.06]'
            : k.trend === 'declining'
            ? 'border-rose-500/35 bg-rose-500/[0.06]'
            : 'border-border bg-card'
        }`}
      >
        <div className="flex items-start gap-3">
          <div className="flex size-9 items-center justify-center rounded-lg bg-background border border-border shrink-0">
            <TrendIcon className={`size-5 ${k.trend === 'growing' ? 'text-emerald-700' : k.trend === 'declining' ? 'text-rose-700' : 'text-muted-foreground'}`} />
          </div>
          <div>
            <div className="text-sm font-semibold text-foreground">
              {k.trend === 'growing'
                ? 'Business is financially growing compared to the previous period'
                : k.trend === 'declining'
                ? 'Business performance declined compared to the previous period'
                : 'Business performance is steady for this period'}
            </div>
            <div className="text-xs text-muted-foreground mt-0.5">
              Revenue change: <strong>{k.revenueChangePct >= 0 ? '+' : ''}{k.revenueChangePct}%</strong> · Available money (Cash + Bank + MoMo): <strong>{formatMoney(totalLiquid, currency)}</strong> · Owner&apos;s Equity: <strong>{formatMoney(k.totalEquity, currency)}</strong>
            </div>
          </div>
        </div>
        {(report.reconciliation.pendingExpenseApprovals > 0 || !report.balanceSheet.isBalanced) && (
          <button
            type="button"
            onClick={() => onNavigate(report.reconciliation.pendingExpenseApprovals > 0 ? '/accounting/expenses' : '/accounting/audit')}
            className="inline-flex items-center gap-1.5 rounded-md border border-amber-500/40 bg-amber-500/10 px-3 py-1.5 text-xs font-semibold text-amber-800 cursor-pointer"
          >
            <AlertTriangle className="size-3.5" />
            {report.reconciliation.pendingExpenseApprovals > 0
              ? `${report.reconciliation.pendingExpenseApprovals} expense(s) awaiting approval`
              : 'Review reconciliation'}
          </button>
        )}
      </div>

      {/* 12 Clear KPI Cards */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
        {kpiCards.map((card) => (
          <button
            key={card.label}
            type="button"
            onClick={() => onNavigate(card.link)}
            className="rounded-xl border border-border bg-card p-4 text-left hover:border-primary/45 transition-colors cursor-pointer space-y-1.5"
          >
            <div className="text-xs font-medium text-muted-foreground">{card.label}</div>
            <div className={`text-xl font-bold tabular-nums ${card.tone}`}>
              {formatMoney(card.value, currency)}
            </div>
            <p className="text-[11px] leading-snug text-muted-foreground line-clamp-2">{card.guide}</p>
          </button>
        ))}
      </div>

      {/* Charts Row */}
      <div className="grid gap-4 lg:grid-cols-3">
        <div className="rounded-xl border border-border bg-card p-4 lg:col-span-2 space-y-3">
          <div>
            <h2 className="text-sm font-semibold">6-Month Revenue, Costs &amp; Profit Trend</h2>
            <p className="text-[11px] text-muted-foreground">Computed strictly from real G&apos;GAP Printing Press recorded transactions.</p>
          </div>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={report.monthlyTrend}>
                <CartesianGrid strokeDasharray="3 3" opacity={0.25} />
                <XAxis dataKey="month" fontSize={11} />
                <YAxis fontSize={11} />
                <Tooltip formatter={(val) => formatMoney(Number(val || 0), currency)} />
                <Legend wrapperStyle={{ fontSize: 11 }} />
                <Bar dataKey="revenue" name="Revenue" fill="#0f4c3a" radius={[4, 4, 0, 0]} />
                <Bar dataKey="costOfSales" name="Cost of Sales" fill="#f59e0b" radius={[4, 4, 0, 0]} />
                <Bar dataKey="operatingExpenses" name="Operating Exp." fill="#ef4444" radius={[4, 4, 0, 0]} />
                <Bar dataKey="netProfit" name="Net Profit" fill="#0ea5e9" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="space-y-4">
          <div className="rounded-xl border border-border bg-card p-4 space-y-2">
            <h2 className="text-sm font-semibold flex items-center gap-1.5">
              <Smartphone className="size-4 text-primary" /> Cash, Bank &amp; MoMo Split
            </h2>
            {liquidPie.length === 0 ? (
              <div className="h-36 flex items-center justify-center text-xs text-muted-foreground">No cash/bank balances yet.</div>
            ) : (
              <div className="h-40 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie data={liquidPie} dataKey="value" nameKey="name" innerRadius={36} outerRadius={60} paddingAngle={2}>
                      {liquidPie.map((_, i) => <Cell key={i} fill={PIE_COLORS[i % PIE_COLORS.length]} />)}
                    </Pie>
                    <Tooltip formatter={(val) => formatMoney(Number(val || 0), currency)} />
                    <Legend wrapperStyle={{ fontSize: 10 }} />
                  </PieChart>
                </ResponsiveContainer>
              </div>
            )}
          </div>

          <div className="rounded-xl border border-border bg-card p-4 space-y-2">
            <h2 className="text-sm font-semibold">Top Spending Categories</h2>
            {expensePie.length === 0 ? (
              <div className="py-4 text-xs text-muted-foreground">No expenses recorded in this period.</div>
            ) : (
              <div className="space-y-1.5 text-xs tabular-nums">
                {expensePie.map((item, i) => (
                  <div key={item.name} className="flex items-center justify-between gap-2">
                    <span className="truncate flex items-center gap-1.5">
                      <span className="size-2 rounded-full shrink-0" style={{ backgroundColor: PIE_COLORS[i % PIE_COLORS.length] }} />
                      {item.name}
                    </span>
                    <span className="font-semibold shrink-0">{formatMoney(item.value, currency)}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
