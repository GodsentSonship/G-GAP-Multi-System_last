import React, { useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  Award,
  BarChart3,
  Calendar,
  Download,
  FileSpreadsheet,
  Printer,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { exportCsv, formatDate, formatMoney } from '../lib/format';
import { downloadFinancialReportPdf, type ReportPdfRow } from '../lib/receiptPdf';

type ReportKey =
  | 'pnl'
  | 'cashflow'
  | 'balance_sheet'
  | 'sales_register'
  | 'receipts_method'
  | 'expenses'
  | 'debtors_aging'
  | 'customer_product'
  | 'payroll'
  | 'trial_balance';

const REPORT_CATALOG: { key: ReportKey; label: string; group: string; summary: string }[] = [
  {
    key: 'pnl',
    label: 'Profit & Loss Statement',
    group: 'Core Statements',
    summary: 'Unified revenue, direct production costs, operating expenses, payroll, and net profit.',
  },
  {
    key: 'cashflow',
    label: 'Cash Flow Summary',
    group: 'Core Statements',
    summary: 'Actual cash inflows from receipts minus cash outflows for expenses and payroll.',
  },
  {
    key: 'balance_sheet',
    label: 'Balance Sheet',
    group: 'Core Statements',
    summary: 'Assets (cash, receivables, stock), liabilities (loans), and retained equity snapshot.',
  },
  {
    key: 'sales_register',
    label: 'Sales & Invoice Register',
    group: 'Sales & Receivables',
    summary: 'Every invoice issued in the selected period with paid amounts and balances.',
  },
  {
    key: 'receipts_method',
    label: 'Receipts by Payment Method',
    group: 'Sales & Receivables',
    summary: 'Breakdown of cash, Mobile Money, Paystack/card, and bank transfer collections.',
  },
  {
    key: 'debtors_aging',
    label: 'Debtors Aging Report',
    group: 'Sales & Receivables',
    summary: 'Unpaid customer balances grouped into 0–30, 31–60, 61–90, and 90+ day buckets.',
  },
  {
    key: 'customer_product',
    label: 'Customer & Product Revenue',
    group: 'Sales & Receivables',
    summary: 'Top-paying customers and most patronised products & services ranked by revenue.',
  },
  {
    key: 'expenses',
    label: 'Expense Breakdown',
    group: 'Costs & Payroll',
    summary: 'Operating costs, supplier payouts, and walk-in POs grouped by category.',
  },
  {
    key: 'payroll',
    label: 'Payroll & Statutory Summary',
    group: 'Costs & Payroll',
    summary: 'Gross salaries, SSNIT employee/employer contributions, PAYE tax, and net payouts.',
  },
  {
    key: 'trial_balance',
    label: 'Trial Balance Extract',
    group: 'Accounting',
    summary: 'Debit and credit balances across all active chart of accounts.',
  },
];

const CHART_COLORS = ['#7c185c', '#0f766e', '#d97706', '#2563eb', '#64748b', '#dc2626'];

function inRange(dateStr: string | undefined, from: string, to: string) {
  if (!dateStr) return true;
  const d = dateStr.slice(0, 10);
  if (from && d < from) return false;
  if (to && d > to) return false;
  return true;
}

export function ReportsCentrePage() {
  const { workspace, activeBusiness } = useApp();
  const bizId = activeBusiness?.id || '';
  const currency = activeBusiness?.currency || 'GHS';
  const prodCostPct = (activeBusiness?.productionCostPercent ?? 74) / 100;

  const [selected, setSelected] = useState<ReportKey>('pnl');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');

  const invoices = useMemo(
    () =>
      (workspace?.invoices || []).filter(
        (i) => i.businessId === bizId && inRange(i.issueDate, fromDate, toDate)
      ),
    [workspace?.invoices, bizId, fromDate, toDate]
  );
  const allInvoices = useMemo(
    () => (workspace?.invoices || []).filter((i) => i.businessId === bizId),
    [workspace?.invoices, bizId]
  );
  const payments = useMemo(
    () =>
      (workspace?.payments || []).filter(
        (p) => p.businessId === bizId && inRange(p.paymentDate, fromDate, toDate)
      ),
    [workspace?.payments, bizId, fromDate, toDate]
  );
  const expenses = useMemo(
    () =>
      (workspace?.expenses || []).filter(
        (e) => e.businessId === bizId && inRange(e.date, fromDate, toDate)
      ),
    [workspace?.expenses, bizId, fromDate, toDate]
  );
  const payrollRuns = useMemo(
    () =>
      (workspace?.payrollRuns || []).filter(
        (r) => r.businessId === bizId && inRange(r.runDate, fromDate, toDate)
      ),
    [workspace?.payrollRuns, bizId, fromDate, toDate]
  );
  const accounts = useMemo(
    () => (workspace?.moneyAccounts || []).filter((m) => m.businessId === bizId),
    [workspace?.moneyAccounts, bizId]
  );
  const stockItems = useMemo(
    () => (workspace?.stockItems || []).filter((s) => s.businessId === bizId),
    [workspace?.stockItems, bizId]
  );
  const loans = useMemo(
    () => (workspace?.businessLoans || []).filter((l) => l.businessId === bizId && l.status === 'active'),
    [workspace?.businessLoans, bizId]
  );
  const ledgerAccounts = useMemo(
    () => (workspace?.ledgerAccounts || []).filter((a) => a.businessId === bizId),
    [workspace?.ledgerAccounts, bizId]
  );

  const periodLabel =
    fromDate || toDate ? `${fromDate || 'Start'} to ${toDate || 'Present'}` : 'All Time';

  const totalBilled = invoices.reduce((s, i) => s + Number(i.total || 0), 0);
  const totalTax = invoices.reduce((s, i) => s + Number(i.taxAmount || 0), 0);
  const totalCollected = payments.reduce((s, p) => s + Number(p.amount || 0), 0);
  const totalExpenses = expenses.reduce((s, e) => s + Number(e.amount || 0), 0);
  const totalPayrollGross = payrollRuns.reduce((s, r) => s + Number(r.totalGross || 0), 0);
  const totalPayrollEmployerSsnit = payrollRuns.reduce(
    (s, r) => s + Number(r.totalSsnitEmployer || 0),
    0
  );
  const directProdCost = Math.round(totalBilled * prodCostPct * 100) / 100;
  const grossProfit = totalBilled - directProdCost;
  const netProfit = totalBilled - totalExpenses - totalPayrollGross - totalPayrollEmployerSsnit;

  const cashBalance = accounts.reduce((s, a) => s + Number(a.balance || 0), 0);
  const receivablesTotal = allInvoices.reduce(
    (s, i) => s + Math.max(0, Number(i.total || 0) - Number(i.paidAmount || 0)),
    0
  );
  const stockValue = stockItems.reduce(
    (s, i) => s + Number(i.quantityOnHand || 0) * Number(i.unitCost || 0),
    0
  );
  const loanBalance = loans.reduce((s, l) => s + Number(l.balanceRemaining || 0), 0);

  const expenseByCat = useMemo(() => {
    const map = new Map<string, number>();
    expenses.forEach((e) => {
      const k = e.category || 'Uncategorised';
      map.set(k, (map.get(k) || 0) + Number(e.amount || 0));
    });
    return Array.from(map.entries())
      .map(([name, value]) => ({ name, value }))
      .sort((a, b) => b.value - a.value);
  }, [expenses]);

  const receiptsByMethod = useMemo(() => {
    const map = new Map<string, { count: number; total: number }>();
    payments.forEach((p) => {
      const k = p.method.replace('_', ' ');
      const cur = map.get(k) || { count: 0, total: 0 };
      cur.count += 1;
      cur.total += Number(p.amount || 0);
      map.set(k, cur);
    });
    return Array.from(map.entries()).map(([method, v]) => ({
      method,
      count: v.count,
      total: v.total,
    }));
  }, [payments]);

  const productRevenue = useMemo(() => {
    const map = new Map<string, { qty: number; revenue: number; orders: number }>();
    invoices.forEach((inv) => {
      inv.lines.forEach((ln) => {
        const name = (ln.description || 'Item').trim();
        const cur = map.get(name) || { qty: 0, revenue: 0, orders: 0 };
        cur.qty += Number(ln.quantity || 0);
        cur.revenue += Number(ln.total || 0);
        cur.orders += 1;
        map.set(name, cur);
      });
    });
    return Array.from(map.entries())
      .map(([name, v]) => ({ name, ...v }))
      .sort((a, b) => b.revenue - a.revenue);
  }, [invoices]);

  const agingRows = useMemo(() => {
    const now = Date.now();
    return allInvoices
      .map((inv) => {
        const balance = Math.max(0, Number(inv.total || 0) - Number(inv.paidAmount || 0));
        const days = Math.max(
          0,
          Math.floor((now - new Date(inv.dueDate || inv.issueDate).getTime()) / 86400000)
        );
        const bucket =
          days <= 30 ? '0–30 days' : days <= 60 ? '31–60 days' : days <= 90 ? '61–90 days' : '90+ days';
        return { inv, balance, days, bucket };
      })
      .filter((r) => r.balance > 0)
      .sort((a, b) => b.days - a.days);
  }, [allInvoices]);

  const activeMeta = REPORT_CATALOG.find((r) => r.key === selected)!;

  function buildExportTable(): { headers: string[]; rows: ReportPdfRow[]; csvRows: (string | number)[][] } {
    if (selected === 'pnl') {
      const headers = ['Line Item', `Amount (${currency})`];
      const rows: ReportPdfRow[] = [
        { cells: ['REVENUE'], isSection: true },
        { cells: ['Gross Sales / Billed Invoices', formatMoney(totalBilled, currency)] },
        { cells: ['VAT / Taxes Included', formatMoney(totalTax, currency)] },
        { cells: ['DIRECT PRODUCTION COST ESTIMATE'], isSection: true },
        { cells: [`Estimated Production Cost (${Math.round(prodCostPct * 100)}%)`, formatMoney(directProdCost, currency)] },
        { cells: ['Estimated Gross Margin', formatMoney(grossProfit, currency)], isTotal: true },
        { cells: ['OPERATING EXPENSES (RECORDED)'], isSection: true },
        ...expenseByCat.map((c) => ({ cells: [c.name, formatMoney(c.value, currency)] })),
        { cells: ['Total Operating Expenses', formatMoney(totalExpenses, currency)], isTotal: true },
        { cells: ['PAYROLL & STATUTORY'], isSection: true },
        { cells: ['Gross Staff Salaries', formatMoney(totalPayrollGross, currency)] },
        { cells: ['Employer SSNIT (13%)', formatMoney(totalPayrollEmployerSsnit, currency)] },
        {
          cells: ['Net Profit / (Loss)', formatMoney(netProfit, currency)],
          isTotal: true,
          highlight: netProfit >= 0 ? 'positive' : 'negative',
        },
      ];
      return {
        headers,
        rows,
        csvRows: rows.filter((r) => !r.isSection).map((r) => [r.cells[0], r.cells[1] ?? '']),
      };
    }
    if (selected === 'cashflow') {
      const netCash = totalCollected - totalExpenses - payrollRuns.reduce((s, r) => s + r.totalNet, 0);
      const headers = ['Cash Flow Activity', `Amount (${currency})`];
      const rows: ReportPdfRow[] = [
        { cells: ['OPERATING INFLOWS'], isSection: true },
        { cells: ['Customer Payment Receipts', formatMoney(totalCollected, currency)] },
        { cells: ['OPERATING OUTFLOWS'], isSection: true },
        { cells: ['Recorded Expenses & Supplier Payouts', formatMoney(totalExpenses, currency)] },
        {
          cells: [
            'Net Salaries Paid',
            formatMoney(payrollRuns.reduce((s, r) => s + r.totalNet, 0), currency),
          ],
        },
        {
          cells: ['Net Cash Movement (Period)', formatMoney(netCash, currency)],
          isTotal: true,
          highlight: netCash >= 0 ? 'positive' : 'negative',
        },
        { cells: ['Current Cash, MoMo & Bank Balance', formatMoney(cashBalance, currency)], isTotal: true },
      ];
      return { headers, rows, csvRows: rows.filter((r) => !r.isSection).map((r) => [r.cells[0], r.cells[1] ?? '']) };
    }
    if (selected === 'balance_sheet') {
      const totalAssets = cashBalance + receivablesTotal + stockValue;
      const equity = totalAssets - loanBalance;
      const headers = ['Account', `Balance (${currency})`];
      const rows: ReportPdfRow[] = [
        { cells: ['ASSETS'], isSection: true },
        { cells: ['Cash, MoMo & Bank Balances', formatMoney(cashBalance, currency)] },
        { cells: ['Accounts Receivable (Debtors)', formatMoney(receivablesTotal, currency)] },
        { cells: ['Inventory / Stock on Hand', formatMoney(stockValue, currency)] },
        { cells: ['Total Assets', formatMoney(totalAssets, currency)], isTotal: true },
        { cells: ['LIABILITIES'], isSection: true },
        { cells: ['Active Business Loans', formatMoney(loanBalance, currency)] },
        { cells: ['Total Liabilities', formatMoney(loanBalance, currency)], isTotal: true },
        { cells: ['EQUITY'], isSection: true },
        {
          cells: ['Net Worth / Retained Equity', formatMoney(equity, currency)],
          isTotal: true,
          highlight: equity >= 0 ? 'positive' : 'negative',
        },
      ];
      return { headers, rows, csvRows: rows.filter((r) => !r.isSection).map((r) => [r.cells[0], r.cells[1] ?? '']) };
    }
    if (selected === 'sales_register') {
      const headers = ['Invoice #', 'Customer', 'Date', 'Total', 'Paid', 'Balance'];
      const rows: ReportPdfRow[] = invoices.map((i) => ({
        cells: [
          i.invoiceNumber,
          i.customerName,
          i.issueDate,
          formatMoney(i.total, currency),
          formatMoney(i.paidAmount, currency),
          formatMoney(Math.max(0, i.total - i.paidAmount), currency),
        ],
      }));
      return { headers, rows, csvRows: rows.map((r) => r.cells) };
    }
    if (selected === 'receipts_method') {
      const headers = ['Payment Method', 'Transactions', `Total (${currency})`];
      const rows: ReportPdfRow[] = receiptsByMethod.map((r) => ({
        cells: [r.method.toUpperCase(), String(r.count), formatMoney(r.total, currency)],
      }));
      return { headers, rows, csvRows: rows.map((r) => r.cells) };
    }
    if (selected === 'debtors_aging') {
      const headers = ['Invoice #', 'Customer', 'Due Date', 'Days', 'Bucket', 'Balance'];
      const rows: ReportPdfRow[] = agingRows.map((r) => ({
        cells: [
          r.inv.invoiceNumber,
          r.inv.customerName,
          r.inv.dueDate,
          String(r.days),
          r.bucket,
          formatMoney(r.balance, currency),
        ],
      }));
      return { headers, rows, csvRows: rows.map((r) => r.cells) };
    }
    if (selected === 'customer_product') {
      const headers = ['Product / Service', 'Orders', 'Total Qty', `Revenue (${currency})`];
      const rows: ReportPdfRow[] = productRevenue.slice(0, 30).map((p) => ({
        cells: [p.name, String(p.orders), String(p.qty), formatMoney(p.revenue, currency)],
      }));
      return { headers, rows, csvRows: rows.map((r) => r.cells) };
    }
    if (selected === 'expenses') {
      const headers = ['Category', `Amount (${currency})`];
      const rows: ReportPdfRow[] = [
        ...expenseByCat.map((c) => ({ cells: [c.name, formatMoney(c.value, currency)] })),
        { cells: ['Total Expenses', formatMoney(totalExpenses, currency)], isTotal: true },
      ];
      return { headers, rows, csvRows: rows.map((r) => r.cells) };
    }
    if (selected === 'payroll') {
      const headers = ['Period', 'Staff', 'Gross', 'SSNIT (Emp)', 'PAYE', 'Net Pay'];
      const rows: ReportPdfRow[] = payrollRuns.map((r) => ({
        cells: [
          r.monthLabel,
          String(r.staffCount),
          formatMoney(r.totalGross, currency),
          formatMoney(r.totalSsnitEmployee, currency),
          formatMoney(r.totalPaye, currency),
          formatMoney(r.totalNet, currency),
        ],
      }));
      return { headers, rows, csvRows: rows.map((r) => r.cells) };
    }
    const headers = ['Code', 'Account', 'Type', 'Debit', 'Credit'];
    const rows: ReportPdfRow[] = ledgerAccounts.map((a) => {
      const isDebit = a.type === 'asset' || a.type === 'expense';
      return {
        cells: [
          a.code,
          a.name,
          a.type.toUpperCase(),
          isDebit ? formatMoney(Math.abs(a.balance), currency) : '—',
          !isDebit ? formatMoney(Math.abs(a.balance), currency) : '—',
        ],
      };
    });
    return { headers, rows, csvRows: rows.map((r) => r.cells) };
  }

  const exported = buildExportTable();

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight flex items-center gap-2">
            <FileSpreadsheet className="size-6 text-primary" />
            Reports Centre
          </h1>
          <p className="text-sm text-muted-foreground">
            10 unified financial, sales, expense, payroll, and accounting reports with PDF, CSV, and print support.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 print:hidden">
          <button
            type="button"
            onClick={() => exportCsv(`${selected}-${activeBusiness?.name || 'ggap'}.csv`, exported.headers, exported.csvRows)}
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
                reportTitle: activeMeta.label,
                periodLabel,
                headers: exported.headers,
                rows: exported.rows,
                filenameSlug: selected,
              })
            }
            className="inline-flex h-9 items-center gap-1.5 rounded-md border border-border bg-card px-3 text-xs font-medium hover:bg-secondary cursor-pointer"
          >
            <Download className="size-3.5" />
            Download PDF
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex h-9 items-center gap-1.5 rounded-md bg-primary px-3.5 text-xs font-medium text-primary-foreground cursor-pointer"
          >
            <Printer className="size-3.5" />
            Print
          </button>
        </div>
      </div>

      {/* Period Filters */}
      <div className="flex flex-wrap items-end gap-3 rounded-xl border border-border bg-card p-4 print:hidden">
        <label className="block space-y-1 text-xs font-medium">
          <span>From Date</span>
          <input
            type="date"
            value={fromDate}
            onChange={(e) => setFromDate(e.target.value)}
            className="h-9 rounded-md border border-input bg-background px-3 text-xs"
          />
        </label>
        <label className="block space-y-1 text-xs font-medium">
          <span>To Date</span>
          <input
            type="date"
            value={toDate}
            onChange={(e) => setToDate(e.target.value)}
            className="h-9 rounded-md border border-input bg-background px-3 text-xs"
          />
        </label>
        {(fromDate || toDate) && (
          <button
            type="button"
            onClick={() => {
              setFromDate('');
              setToDate('');
            }}
            className="h-9 rounded-md border border-border px-3 text-xs hover:bg-secondary cursor-pointer"
          >
            Clear dates
          </button>
        )}
        <div className="ml-auto text-xs text-muted-foreground">
          Showing: <strong className="text-foreground">{periodLabel}</strong>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-4">
        {/* Report Selector Sidebar */}
        <div className="space-y-1.5 print:hidden">
          {REPORT_CATALOG.map((r) => (
            <button
              key={r.key}
              type="button"
              onClick={() => setSelected(r.key)}
              className={`w-full rounded-lg border px-3.5 py-2.5 text-left transition-colors cursor-pointer ${
                selected === r.key
                  ? 'border-primary bg-primary text-primary-foreground'
                  : 'border-border bg-card hover:bg-secondary'
              }`}
            >
              <div className="text-xs font-semibold">{r.label}</div>
              <div
                className={`text-[11px] mt-0.5 ${
                  selected === r.key ? 'text-primary-foreground/80' : 'text-muted-foreground'
                }`}
              >
                {r.group}
              </div>
            </button>
          ))}
        </div>

        {/* Active Report Preview */}
        <div className="lg:col-span-3 space-y-4">
          <div className="rounded-xl border border-border bg-card p-5 space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-2 border-b border-border pb-3">
              <div className="flex items-center gap-3">
                {activeBusiness?.logoUrl && (
                  <img
                    src={activeBusiness.logoUrl}
                    alt={`${activeBusiness.name} logo`}
                    className="size-11 shrink-0 rounded-lg border border-border bg-white p-1 object-contain"
                  />
                )}
                <div>
                  <h2 className="text-lg font-semibold">{activeMeta.label}</h2>
                  <p className="text-xs text-muted-foreground">{activeMeta.summary}</p>
                </div>
              </div>
              <span className="text-xs font-medium text-muted-foreground">{periodLabel}</span>
            </div>

            {/* Contextual Chart */}
            {selected === 'pnl' && (
              <div className="h-52 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={[
                      { name: 'Billed Revenue', amount: totalBilled },
                      { name: 'Collected', amount: totalCollected },
                      { name: 'Expenses', amount: totalExpenses },
                      { name: 'Payroll', amount: totalPayrollGross + totalPayrollEmployerSsnit },
                      { name: 'Net Profit', amount: netProfit },
                    ]}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="#e4e4e7" />
                    <XAxis dataKey="name" tick={{ fontSize: 11 }} />
                    <YAxis tick={{ fontSize: 11 }} />
                    <Tooltip formatter={(v) => formatMoney(Number(v ?? 0), currency)} />
                    <Bar dataKey="amount" fill="#7c185c" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}

            {selected === 'expenses' && expenseByCat.length > 0 && (
              <div className="h-52 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={expenseByCat.slice(0, 8)}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e4e4e7" />
                    <XAxis dataKey="name" tick={{ fontSize: 11 }} />
                    <YAxis tick={{ fontSize: 11 }} />
                    <Tooltip formatter={(v) => formatMoney(Number(v ?? 0), currency)} />
                    <Bar dataKey="value" fill="#0f766e" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}

            {selected === 'receipts_method' && receiptsByMethod.length > 0 && (
              <div className="h-52 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={receiptsByMethod}
                      dataKey="total"
                      nameKey="method"
                      cx="50%"
                      cy="50%"
                      outerRadius={76}
                      label={(d) => `${d.method}`}
                    >
                      {receiptsByMethod.map((_, idx) => (
                        <Cell key={idx} fill={CHART_COLORS[idx % CHART_COLORS.length]} />
                      ))}
                    </Pie>
                    <Tooltip formatter={(v) => formatMoney(Number(v ?? 0), currency)} />
                  </PieChart>
                </ResponsiveContainer>
              </div>
            )}

            {selected === 'customer_product' && productRevenue.length > 0 && (
              <div className="h-56 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={productRevenue.slice(0, 8)} layout="vertical" margin={{ left: 20 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e4e4e7" />
                    <XAxis type="number" tick={{ fontSize: 11 }} />
                    <YAxis
                      dataKey="name"
                      type="category"
                      width={130}
                      tick={{ fontSize: 10 }}
                      tickFormatter={(v: string) => (v.length > 20 ? `${v.slice(0, 18)}…` : v)}
                    />
                    <Tooltip formatter={(v) => formatMoney(Number(v ?? 0), currency)} />
                    <Bar dataKey="revenue" fill="#7c185c" radius={[0, 4, 4, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}

            {/* Data Table */}
            <div className="overflow-x-auto rounded-lg border border-border">
              <table className="w-full text-sm">
                <thead className="bg-muted/50 text-xs text-muted-foreground">
                  <tr>
                    {exported.headers.map((h, i) => (
                      <th
                        key={h}
                        className={`px-3.5 py-2.5 font-medium ${i === 0 ? 'text-left' : 'text-right'}`}
                      >
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {exported.rows.length === 0 ? (
                    <tr>
                      <td colSpan={exported.headers.length} className="px-4 py-8 text-center text-xs text-muted-foreground">
                        No records found for the selected period.
                      </td>
                    </tr>
                  ) : (
                    exported.rows.map((row, idx) =>
                      row.isSection ? (
                        <tr key={idx} className="bg-primary/5">
                          <td
                            colSpan={exported.headers.length}
                            className="px-3.5 py-2 text-[11px] font-bold uppercase tracking-wider text-primary"
                          >
                            {row.cells[0]}
                          </td>
                        </tr>
                      ) : (
                        <tr key={idx} className={row.isTotal ? 'bg-muted/40 font-semibold' : ''}>
                          {row.cells.map((cell, ci) => (
                            <td
                              key={ci}
                              className={`px-3.5 py-2.5 text-xs ${
                                ci === 0 ? 'text-left' : 'text-right tabular-nums'
                              } ${
                                row.highlight === 'negative'
                                  ? 'text-destructive'
                                  : row.highlight === 'positive'
                                    ? 'text-emerald-700'
                                    : ''
                              }`}
                            >
                              {cell}
                            </td>
                          ))}
                        </tr>
                      )
                    )
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

export function MonthlyReportPage() {
  const { workspace, activeBusiness } = useApp();
  const bizId = activeBusiness?.id || '';
  const currency = activeBusiness?.currency || 'GHS';

  const defaultMonth = new Date().toISOString().slice(0, 7);
  const [month, setMonth] = useState(defaultMonth);

  const prevMonth = useMemo(() => {
    const [y, m] = month.split('-').map(Number);
    if (!y || !m) return '';
    const d = new Date(y, m - 2, 1);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
  }, [month]);

  const invoices = useMemo(
    () => (workspace?.invoices || []).filter((i) => i.businessId === bizId),
    [workspace?.invoices, bizId]
  );
  const payments = useMemo(
    () => (workspace?.payments || []).filter((p) => p.businessId === bizId),
    [workspace?.payments, bizId]
  );
  const expenses = useMemo(
    () => (workspace?.expenses || []).filter((e) => e.businessId === bizId),
    [workspace?.expenses, bizId]
  );

  const curInv = invoices.filter((i) => (i.issueDate || '').startsWith(month));
  const prvInv = invoices.filter((i) => (i.issueDate || '').startsWith(prevMonth));
  const curPay = payments.filter((p) => (p.paymentDate || '').startsWith(month));
  const prvPay = payments.filter((p) => (p.paymentDate || '').startsWith(prevMonth));
  const curExp = expenses.filter((e) => (e.date || '').startsWith(month));
  const prvExp = expenses.filter((e) => (e.date || '').startsWith(prevMonth));

  const billed = curInv.reduce((s, i) => s + Number(i.total || 0), 0);
  const prevBilled = prvInv.reduce((s, i) => s + Number(i.total || 0), 0);
  const collected = curPay.reduce((s, p) => s + Number(p.amount || 0), 0);
  const prevCollected = prvPay.reduce((s, p) => s + Number(p.amount || 0), 0);
  const spent = curExp.reduce((s, e) => s + Number(e.amount || 0), 0);
  const prevSpent = prvExp.reduce((s, e) => s + Number(e.amount || 0), 0);
  const net = collected - spent;
  const prevNet = prevCollected - prevSpent;

  const pctDelta = (cur: number, prev: number) => {
    if (prev === 0) return cur > 0 ? 100 : 0;
    return Math.round(((cur - prev) / Math.abs(prev)) * 100);
  };

  const weekly = useMemo(() => {
    const weeks = [
      { week: 'Week 1 (1–7)', billed: 0, collected: 0, expenses: 0 },
      { week: 'Week 2 (8–14)', billed: 0, collected: 0, expenses: 0 },
      { week: 'Week 3 (15–21)', billed: 0, collected: 0, expenses: 0 },
      { week: 'Week 4 (22–31)', billed: 0, collected: 0, expenses: 0 },
    ];
    const idxFor = (iso: string) => {
      const day = Number(iso.slice(8, 10)) || 1;
      return Math.min(3, Math.floor((day - 1) / 7));
    };
    curInv.forEach((i) => (weeks[idxFor(i.issueDate)].billed += Number(i.total || 0)));
    curPay.forEach((p) => (weeks[idxFor(p.paymentDate)].collected += Number(p.amount || 0)));
    curExp.forEach((e) => (weeks[idxFor(e.date)].expenses += Number(e.amount || 0)));
    return weeks;
  }, [curInv, curPay, curExp]);

  const topCustomers = useMemo(() => {
    const map = new Map<string, number>();
    curInv.forEach((i) => map.set(i.customerName, (map.get(i.customerName) || 0) + Number(i.total || 0)));
    return Array.from(map.entries())
      .map(([name, total]) => ({ name, total }))
      .sort((a, b) => b.total - a.total)
      .slice(0, 6);
  }, [curInv]);

  const topExpenses = useMemo(() => {
    const map = new Map<string, number>();
    curExp.forEach((e) => map.set(e.category || 'Other', (map.get(e.category || 'Other') || 0) + Number(e.amount || 0)));
    return Array.from(map.entries())
      .map(([category, total]) => ({ category, total }))
      .sort((a, b) => b.total - a.total)
      .slice(0, 6);
  }, [curExp]);

  const unpaidMonth = curInv.filter((i) => i.total - i.paidAmount > 0);

  function exportPdf() {
    const rows: ReportPdfRow[] = [
      { cells: ['MONTHLY SUMMARY'], isSection: true },
      { cells: ['Invoiced Revenue', formatMoney(billed, currency), `${pctDelta(billed, prevBilled)}% vs ${prevMonth}`] },
      { cells: ['Cash Collected', formatMoney(collected, currency), `${pctDelta(collected, prevCollected)}% vs ${prevMonth}`] },
      { cells: ['Expenses & Payouts', formatMoney(spent, currency), `${pctDelta(spent, prevSpent)}% vs ${prevMonth}`] },
      {
        cells: ['Net Cash Result', formatMoney(net, currency), `${pctDelta(net, prevNet)}% vs ${prevMonth}`],
        isTotal: true,
        highlight: net >= 0 ? 'positive' : 'negative',
      },
      { cells: ['TOP CUSTOMERS'], isSection: true },
      ...topCustomers.map((c) => ({ cells: [c.name, formatMoney(c.total, currency), 'Invoiced'] })),
      { cells: ['TOP EXPENSE CATEGORIES'], isSection: true },
      ...topExpenses.map((e) => ({ cells: [e.category, formatMoney(e.total, currency), 'Expense'] })),
    ];
    void downloadFinancialReportPdf({
      business: activeBusiness || undefined,
      reportTitle: `Monthly Report (${month})`,
      periodLabel: `Compared to ${prevMonth}`,
      headers: ['Metric / Item', `Amount (${currency})`, 'Comparison / Note'],
      rows,
      filenameSlug: `monthly-${month}`,
    });
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight flex items-center gap-2">
            <Calendar className="size-6 text-primary" />
            Monthly Report
          </h1>
          <p className="text-sm text-muted-foreground">
            Month-over-month performance comparison, weekly velocity, top customers, and unpaid invoices.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 print:hidden">
          <input
            type="month"
            value={month}
            onChange={(e) => setMonth(e.target.value)}
            className="h-9 rounded-md border border-input bg-card px-3 text-xs font-medium"
          />
          <button
            type="button"
            onClick={exportPdf}
            className="inline-flex h-9 items-center gap-1.5 rounded-md border border-border bg-card px-3 text-xs font-medium hover:bg-secondary cursor-pointer"
          >
            <Download className="size-3.5" />
            PDF
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex h-9 items-center gap-1.5 rounded-md bg-primary px-3.5 text-xs font-medium text-primary-foreground cursor-pointer"
          >
            <Printer className="size-3.5" />
            Print
          </button>
        </div>
      </div>

      {/* MoM KPIs */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {[
          { label: 'Invoiced Revenue', value: billed, prev: prevBilled },
          { label: 'Cash Collected', value: collected, prev: prevCollected },
          { label: 'Operating Expenses', value: spent, prev: prevSpent, inverse: true },
          { label: 'Net Cash Position', value: net, prev: prevNet },
        ].map((k) => {
          const d = pctDelta(k.value, k.prev);
          const good = k.inverse ? d <= 0 : d >= 0;
          return (
            <div key={k.label} className="rounded-xl border border-border bg-card p-4 space-y-1">
              <div className="text-xs font-medium text-muted-foreground">{k.label}</div>
              <div className="text-2xl font-semibold tabular-nums">{formatMoney(k.value, currency)}</div>
              <div className={`inline-flex items-center gap-1 text-xs font-medium ${good ? 'text-emerald-700' : 'text-destructive'}`}>
                {d >= 0 ? <TrendingUp className="size-3.5" /> : <TrendingDown className="size-3.5" />}
                {d >= 0 ? `+${d}%` : `${d}%`} vs {prevMonth} ({formatMoney(k.prev, currency)})
              </div>
            </div>
          );
        })}
      </div>

      {/* Weekly Breakdown Chart */}
      <div className="rounded-xl border border-border bg-card p-5 space-y-3">
        <h2 className="text-sm font-semibold">Weekly Performance Breakdown ({month})</h2>
        <div className="h-60 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={weekly}>
              <CartesianGrid strokeDasharray="3 3" stroke="#e4e4e7" />
              <XAxis dataKey="week" tick={{ fontSize: 11 }} />
              <YAxis tick={{ fontSize: 11 }} />
              <Tooltip formatter={(v) => formatMoney(Number(v ?? 0), currency)} />
              <Bar dataKey="billed" name="Billed" fill="#7c185c" radius={[4, 4, 0, 0]} />
              <Bar dataKey="collected" name="Collected" fill="#0f766e" radius={[4, 4, 0, 0]} />
              <Bar dataKey="expenses" name="Expenses" fill="#d97706" radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>

      <div className="grid gap-5 md:grid-cols-2">
        <div className="rounded-xl border border-border bg-card p-5 space-y-3">
          <h3 className="text-sm font-semibold">Top Customers This Month</h3>
          {topCustomers.length === 0 ? (
            <p className="text-xs text-muted-foreground">No invoices issued in {month}.</p>
          ) : (
            <div className="divide-y divide-border text-sm">
              {topCustomers.map((c) => (
                <div key={c.name} className="flex items-center justify-between py-2">
                  <span className="font-medium">{c.name}</span>
                  <span className="tabular-nums font-semibold">{formatMoney(c.total, currency)}</span>
                </div>
              ))}
            </div>
          )}
        </div>
        <div className="rounded-xl border border-border bg-card p-5 space-y-3">
          <h3 className="text-sm font-semibold">Top Expense Categories</h3>
          {topExpenses.length === 0 ? (
            <p className="text-xs text-muted-foreground">No expenses recorded in {month}.</p>
          ) : (
            <div className="divide-y divide-border text-sm">
              {topExpenses.map((e) => (
                <div key={e.category} className="flex items-center justify-between py-2">
                  <span className="font-medium">{e.category}</span>
                  <span className="tabular-nums font-semibold">{formatMoney(e.total, currency)}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {unpaidMonth.length > 0 && (
        <div className="rounded-xl border border-border bg-card overflow-x-auto">
          <div className="border-b border-border px-4 py-3">
            <h3 className="text-sm font-semibold">Unpaid Invoices Issued in {month} ({unpaidMonth.length})</h3>
          </div>
          <table className="w-full text-sm">
            <thead className="bg-muted/50 text-xs text-muted-foreground">
              <tr>
                <th className="px-4 py-2.5 text-left font-medium">Invoice #</th>
                <th className="px-4 py-2.5 text-left font-medium">Customer</th>
                <th className="px-4 py-2.5 text-left font-medium">Due Date</th>
                <th className="px-4 py-2.5 text-right font-medium">Total</th>
                <th className="px-4 py-2.5 text-right font-medium">Balance</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {unpaidMonth.map((i) => (
                <tr key={i.id}>
                  <td className="px-4 py-2.5 font-mono text-xs">{i.invoiceNumber}</td>
                  <td className="px-4 py-2.5">{i.customerName}</td>
                  <td className="px-4 py-2.5 text-xs text-muted-foreground">{formatDate(i.dueDate)}</td>
                  <td className="px-4 py-2.5 text-right tabular-nums">{formatMoney(i.total, currency)}</td>
                  <td className="px-4 py-2.5 text-right tabular-nums font-semibold text-destructive">
                    {formatMoney(i.total - i.paidAmount, currency)}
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

export function FinancialSummaryPage() {
  const { workspace, activeBusiness, navigate } = useApp();
  const bizId = activeBusiness?.id || '';
  const currency = activeBusiness?.currency || 'GHS';

  const invoices = useMemo(
    () => (workspace?.invoices || []).filter((i) => i.businessId === bizId),
    [workspace?.invoices, bizId]
  );
  const payments = useMemo(
    () => (workspace?.payments || []).filter((p) => p.businessId === bizId),
    [workspace?.payments, bizId]
  );
  const expenses = useMemo(
    () => (workspace?.expenses || []).filter((e) => e.businessId === bizId),
    [workspace?.expenses, bizId]
  );

  const totalRevenue = invoices.reduce((s, i) => s + Number(i.total || 0), 0);
  const totalCollected = payments.reduce((s, p) => s + Number(p.amount || 0), 0);
  const totalExpenses = expenses.reduce((s, e) => s + Number(e.amount || 0), 0);
  const netSurplus = totalCollected - totalExpenses;
  const collectionRate = totalRevenue > 0 ? (totalCollected / totalRevenue) * 100 : 0;
  const profitMargin = totalRevenue > 0 ? ((totalRevenue - totalExpenses) / totalRevenue) * 100 : 0;

  // Most Patronised Products & Services
  const patronised = useMemo(() => {
    const map = new Map<string, { orders: number; qty: number; revenue: number }>();
    invoices.forEach((inv) => {
      inv.lines.forEach((ln) => {
        const key = (ln.description || 'Unnamed item').trim();
        const cur = map.get(key) || { orders: 0, qty: 0, revenue: 0 };
        cur.orders += 1;
        cur.qty += Number(ln.quantity || 0);
        cur.revenue += Number(ln.total || 0);
        map.set(key, cur);
      });
    });
    return Array.from(map.entries())
      .map(([name, v]) => ({ name, ...v }))
      .sort((a, b) => b.revenue - a.revenue);
  }, [invoices]);

  // Payment methods breakdown
  const methodMix = useMemo(() => {
    const map = new Map<string, number>();
    payments.forEach((p) => {
      const k = p.method.replace('_', ' ').toUpperCase();
      map.set(k, (map.get(k) || 0) + Number(p.amount || 0));
    });
    return Array.from(map.entries()).map(([name, value]) => ({ name, value }));
  }, [payments]);

  // Monthly trend (last 6 months with data)
  const monthlySeries = useMemo(() => {
    const map = new Map<string, { month: string; revenue: number; collected: number; expenses: number }>();
    const touch = (m: string) => {
      if (!m) return null;
      if (!map.has(m)) map.set(m, { month: m, revenue: 0, collected: 0, expenses: 0 });
      return map.get(m)!;
    };
    invoices.forEach((i) => {
      const slot = touch((i.issueDate || '').slice(0, 7));
      if (slot) slot.revenue += Number(i.total || 0);
    });
    payments.forEach((p) => {
      const slot = touch((p.paymentDate || '').slice(0, 7));
      if (slot) slot.collected += Number(p.amount || 0);
    });
    expenses.forEach((e) => {
      const slot = touch((e.date || '').slice(0, 7));
      if (slot) slot.expenses += Number(e.amount || 0);
    });
    return Array.from(map.values())
      .sort((a, b) => a.month.localeCompare(b.month))
      .slice(-6);
  }, [invoices, payments, expenses]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight flex items-center gap-2">
            <BarChart3 className="size-6 text-primary" />
            Financial Summary &amp; Top Services
          </h1>
          <p className="text-sm text-muted-foreground">
            Visual executive dashboard showing revenue vs expenses vs collections and your most patronised products &amp; services.
          </p>
        </div>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => navigate('/reports')}
            className="h-9 rounded-md border border-border bg-card px-3.5 text-xs font-medium hover:bg-secondary cursor-pointer"
          >
            Open Reports Centre →
          </button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
        <div className="rounded-xl border border-border bg-card p-4">
          <div className="text-xs font-medium text-muted-foreground">Total Billed</div>
          <div className="mt-1 text-xl font-semibold tabular-nums">{formatMoney(totalRevenue, currency)}</div>
        </div>
        <div className="rounded-xl border border-border bg-card p-4">
          <div className="text-xs font-medium text-muted-foreground">Cash Collected</div>
          <div className="mt-1 text-xl font-semibold tabular-nums text-emerald-700">
            {formatMoney(totalCollected, currency)}
          </div>
        </div>
        <div className="rounded-xl border border-border bg-card p-4">
          <div className="text-xs font-medium text-muted-foreground">Total Expenses</div>
          <div className="mt-1 text-xl font-semibold tabular-nums">{formatMoney(totalExpenses, currency)}</div>
        </div>
        <div className="rounded-xl border border-border bg-card p-4">
          <div className="text-xs font-medium text-muted-foreground">Collection Rate</div>
          <div className="mt-1 text-xl font-semibold tabular-nums">{collectionRate.toFixed(1)}%</div>
        </div>
        <div className="rounded-xl border border-border bg-card p-4">
          <div className="text-xs font-medium text-muted-foreground">Operating Margin</div>
          <div className={`mt-1 text-xl font-semibold tabular-nums ${profitMargin >= 0 ? 'text-primary' : 'text-destructive'}`}>
            {profitMargin.toFixed(1)}%
          </div>
          <div className="text-[11px] text-muted-foreground tabular-nums">
            Net cash: {formatMoney(netSurplus, currency)}
          </div>
        </div>
      </div>

      {/* Revenue vs Collections vs Expenses */}
      <div className="grid gap-5 lg:grid-cols-3">
        <div className="lg:col-span-2 rounded-xl border border-border bg-card p-5 space-y-3">
          <h2 className="text-sm font-semibold">Revenue vs Collections vs Expenses</h2>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={monthlySeries}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e4e4e7" />
                <XAxis dataKey="month" tick={{ fontSize: 11 }} />
                <YAxis tick={{ fontSize: 11 }} />
                <Tooltip formatter={(v) => formatMoney(Number(v ?? 0), currency)} />
                <Bar dataKey="revenue" name="Billed Revenue" fill="#7c185c" radius={[4, 4, 0, 0]} />
                <Bar dataKey="collected" name="Cash Collected" fill="#0f766e" radius={[4, 4, 0, 0]} />
                <Bar dataKey="expenses" name="Expenses" fill="#d97706" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="rounded-xl border border-border bg-card p-5 space-y-3">
          <h2 className="text-sm font-semibold">Payment Methods Share</h2>
          {methodMix.length === 0 ? (
            <p className="text-xs text-muted-foreground pt-8 text-center">No receipts recorded yet.</p>
          ) : (
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={methodMix}
                    dataKey="value"
                    nameKey="name"
                    cx="50%"
                    cy="50%"
                    outerRadius={80}
                    label={(d) => d.name}
                  >
                    {methodMix.map((_, idx) => (
                      <Cell key={idx} fill={CHART_COLORS[idx % CHART_COLORS.length]} />
                    ))}
                  </Pie>
                  <Tooltip formatter={(v) => formatMoney(Number(v ?? 0), currency)} />
                </PieChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>
      </div>

      {/* Most Patronised Products & Services */}
      <div className="rounded-xl border border-border bg-card p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-semibold flex items-center gap-2">
              <Award className="size-4 text-primary" />
              Most Patronised Products &amp; Services
            </h2>
            <p className="text-xs text-muted-foreground">
              Ranked by total billed revenue and order frequency so management can focus on high-demand services.
            </p>
          </div>
        </div>
        {patronised.length === 0 ? (
          <p className="text-xs text-muted-foreground">Create invoices to see which products and services customers buy most.</p>
        ) : (
          <div className="grid gap-5 lg:grid-cols-2">
            <div className="h-72 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={patronised.slice(0, 8)} layout="vertical" margin={{ left: 10 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e4e4e7" />
                  <XAxis type="number" tick={{ fontSize: 11 }} />
                  <YAxis
                    dataKey="name"
                    type="category"
                    width={140}
                    tick={{ fontSize: 10 }}
                    tickFormatter={(v: string) => (v.length > 22 ? `${v.slice(0, 20)}…` : v)}
                  />
                  <Tooltip formatter={(v) => formatMoney(Number(v ?? 0), currency)} />
                  <Bar dataKey="revenue" name="Revenue" fill="#7c185c" radius={[0, 4, 4, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
            <div className="overflow-x-auto rounded-lg border border-border">
              <table className="w-full text-sm">
                <thead className="bg-muted/50 text-xs text-muted-foreground">
                  <tr>
                    <th className="px-3 py-2 text-left font-medium">#</th>
                    <th className="px-3 py-2 text-left font-medium">Product / Service</th>
                    <th className="px-3 py-2 text-right font-medium">Orders</th>
                    <th className="px-3 py-2 text-right font-medium">Qty</th>
                    <th className="px-3 py-2 text-right font-medium">Revenue</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {patronised.slice(0, 10).map((p, idx) => (
                    <tr key={p.name}>
                      <td className="px-3 py-2 text-xs text-muted-foreground tabular-nums">{idx + 1}</td>
                      <td className="px-3 py-2 text-xs font-medium">{p.name}</td>
                      <td className="px-3 py-2 text-right text-xs tabular-nums">{p.orders}</td>
                      <td className="px-3 py-2 text-right text-xs tabular-nums">{p.qty}</td>
                      <td className="px-3 py-2 text-right text-xs font-semibold tabular-nums">
                        {formatMoney(p.revenue, currency)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
