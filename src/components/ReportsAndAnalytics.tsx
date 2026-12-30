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
import { ASSET_CATEGORY_LABELS, ASSET_STATUS_LABELS, computeAssetValuation, computeDepreciationInRange } from '../lib/assets';
import { exportCsv, formatDate, formatMoney } from '../lib/format';
import { downloadFinancialReportPdf, type ReportPdfRow } from '../lib/receiptPdf';
import { getInvoiceCollectibleBalance } from '../lib/writtenOffDebt';
import { getDebtorCollectibleBalance } from '../lib/invoiceJobGate';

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
  | 'fixed_assets'
  | 'trial_balance';

const REPORT_CATALOG: { key: ReportKey; label: string; group: string; summary: string }[] = [
  {
    key: 'pnl',
    label: 'Profit & Loss Statement',
    group: 'Core Statements',
    summary: 'Net revenue (ex-tax), direct material costs, operating expenses, payroll, depreciation, and reconciled net profit.',
  },
  {
    key: 'cashflow',
    label: 'Cash Flow Summary',
    group: 'Core Statements',
    summary: 'Actual cash collected minus paid operating expenses, statutory remittances, net payroll, and asset capex.',
  },
  {
    key: 'balance_sheet',
    label: 'Balance Sheet',
    group: 'Core Statements',
    summary: 'Snapshot of cash, receivables, staff loans, stock, fixed assets (NBV), liabilities, and equity.',
  },
  {
    key: 'sales_register',
    label: 'Sales & Invoice Register',
    group: 'Sales & Receivables',
    summary: 'Finalized invoices issued in the period with tax, billed total, paid amounts, and balances.',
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
    summary: 'Unpaid finalized customer balances grouped into Current, 1–30, 31–60, 61–90, and 90+ day buckets.',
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
    summary: 'Operating costs, supplier payouts, statutory remittances, and walk-in POs by category.',
  },
  {
    key: 'payroll',
    label: 'Payroll & Statutory Summary',
    group: 'Costs & Payroll',
    summary: 'Finalized payroll runs with gross pay, SSNIT employee/employer (13%), PAYE, and net payouts.',
  },
  {
    key: 'fixed_assets',
    label: 'Fixed Assets & Depreciation',
    group: 'Assets & Accounting',
    summary: 'Registered machinery, equipment, vehicles & IT with accumulated depreciation and net book value.',
  },
  {
    key: 'trial_balance',
    label: 'Trial Balance Extract',
    group: 'Assets & Accounting',
    summary: 'Debit and credit balances across all active chart of accounts with balance variance check.',
  },
];

const CHART_COLORS = ['#7c185c', '#0f766e', '#d97706', '#2563eb', '#64748b', '#dc2626'];

function round2(n: number): number {
  return Math.round((Number.isFinite(n) ? n : 0) * 100) / 100;
}

function inRange(dateStr: string | undefined, from: string, to: string): boolean {
  if (!from && !to) return true;
  if (!dateStr) return false;
  const d = dateStr.slice(0, 10);
  if (from && d < from) return false;
  if (to && d > to) return false;
  return true;
}

function isoDateOffset(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return d.toISOString().slice(0, 10);
}

function getWeekBounds(): { from: string; to: string } {
  const now = new Date();
  const fmt = (d: Date) =>
    `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const dayOfWeek = (now.getDay() + 6) % 7;
  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate() - dayOfWeek);
  const end = new Date(now.getFullYear(), now.getMonth(), now.getDate() - dayOfWeek + 6);
  return { from: fmt(start), to: fmt(end) };
}

function getMonthBounds(offsetMonths = 0): { from: string; to: string } {
  const now = new Date();
  const start = new Date(now.getFullYear(), now.getMonth() + offsetMonths, 1);
  const end = new Date(now.getFullYear(), now.getMonth() + offsetMonths + 1, 0);
  const fmt = (d: Date) =>
    `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  return { from: fmt(start), to: fmt(end) };
}

function getQuarterBounds(): { from: string; to: string } {
  const now = new Date();
  const qStartMonth = Math.floor(now.getMonth() / 3) * 3;
  const start = new Date(now.getFullYear(), qStartMonth, 1);
  const end = new Date(now.getFullYear(), qStartMonth + 3, 0);
  const fmt = (d: Date) =>
    `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  return { from: fmt(start), to: fmt(end) };
}

export function ReportsCentrePage() {
  const { workspace, activeBusiness } = useApp();
  const bizId = activeBusiness?.id || '';
  const currency = activeBusiness?.currency || 'GHS';
  const prodCostPct = (activeBusiness?.productionCostPercent ?? 74) / 100;

  const [selected, setSelected] = useState<ReportKey>('pnl');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');

  // Exclude draft invoices from financial & sales reports
  const allInvoices = useMemo(
    () => (workspace?.invoices || []).filter((i) => i.businessId === bizId && i.status !== 'draft'),
    [workspace?.invoices, bizId]
  );
  const invoices = useMemo(
    () => allInvoices.filter((i) => !i.isOpeningBalance && inRange(i.issueDate, fromDate, toDate)),
    [allInvoices, fromDate, toDate]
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
  // Exclude draft payroll runs from financial/payroll totals
  const allPayrollRuns = useMemo(
    () => (workspace?.payrollRuns || []).filter((r) => r.businessId === bizId && r.status !== 'draft'),
    [workspace?.payrollRuns, bizId]
  );
  const payrollRuns = useMemo(
    () => allPayrollRuns.filter((r) => inRange(r.runDate, fromDate, toDate)),
    [allPayrollRuns, fromDate, toDate]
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
  const staffLoans = useMemo(
    () =>
      (workspace?.staffLoans || []).filter(
        (l) => l.businessId === bizId && l.status === 'approved' && Number(l.balanceRemaining || 0) > 0
      ),
    [workspace?.staffLoans, bizId]
  );
  const employees = useMemo(
    () => (workspace?.employees || []).filter((e) => e.businessId === bizId),
    [workspace?.employees, bizId]
  );
  const assets = useMemo(
    () => (workspace?.assets || []).filter((a) => a.businessId === bizId),
    [workspace?.assets, bizId]
  );
  const ledgerAccounts = useMemo(
    () =>
      (workspace?.ledgerAccounts || [])
        .filter((a) => a.businessId === bizId)
        .slice()
        .sort((a, b) => a.code.localeCompare(b.code)),
    [workspace?.ledgerAccounts, bizId]
  );
  const printJobs = useMemo(
    () => (workspace?.printJobs || []).filter((j) => j.businessId === bizId),
    [workspace?.printJobs, bizId]
  );

  const periodLabel =
    fromDate || toDate ? `${fromDate || 'Start'} to ${toDate || 'Present'}` : 'All Time';
  const asOfDate = toDate || new Date().toISOString().slice(0, 10);

  // Core P&L metrics (taxes excluded from net revenue; statutory remittances excluded from P&L expenses to prevent double-counting payroll taxes)
  const totalBilled = round2(invoices.reduce((s, i) => s + Number(i.total || 0), 0));
  const totalTax = round2(invoices.reduce((s, i) => s + Number(i.taxAmount || 0), 0));
  const netRevenue = round2(Math.max(0, totalBilled - totalTax));
  const totalCollected = round2(payments.reduce((s, p) => s + Number(p.amount || 0), 0));

  const directMaterialExpenses = expenses.filter(
    (e) =>
      e.source === 'supplier_payment' ||
      e.source === 'purchase_order' ||
      e.category === 'Production Materials' ||
      e.category === 'Materials & consumables'
  );
  const directMaterialTotal = round2(
    directMaterialExpenses.reduce((s, e) => s + Number(e.amount || 0), 0)
  );
  const operatingExpensesList = expenses.filter(
    (e) =>
      !directMaterialExpenses.includes(e) &&
      e.source !== 'paye_payment' &&
      e.source !== 'ssnit_payment'
  );
  const operatingExpensesTotal = round2(
    operatingExpensesList.reduce((s, e) => s + Number(e.amount || 0), 0)
  );
  const totalExpensesAllCash = round2(expenses.reduce((s, e) => s + Number(e.amount || 0), 0));
  const totalPayrollGross = round2(payrollRuns.reduce((s, r) => s + Number(r.totalGross || 0), 0));
  const totalPayrollEmployerSsnit = round2(
    payrollRuns.reduce((s, r) => s + Number(r.totalSsnitEmployer || 0), 0)
  );
  const totalPayrollNetPaid = round2(
    payrollRuns
      .filter((r) => r.status === 'paid')
      .reduce((s, r) => s + Number(r.totalNet || 0), 0)
  );
  const periodDepreciation = round2(
    assets.reduce((s, a) => s + computeDepreciationInRange(a, fromDate || undefined, toDate || undefined), 0)
  );
  const benchmarkDirectCost = round2(netRevenue * prodCostPct);
  const grossProfit = round2(netRevenue - directMaterialTotal);
  const netProfit = round2(
    grossProfit -
      operatingExpensesTotal -
      totalPayrollGross -
      totalPayrollEmployerSsnit -
      periodDepreciation
  );

  // Asset Capex cash outflow during period (only when explicitly deducted from an account)
  const assetCashCapex = round2(
    assets
      .filter((a) => a.moneyAccountId && inRange(a.purchaseDate, fromDate, toDate))
      .reduce((s, a) => s + Number(a.purchaseCost || 0), 0)
  );

  // Balance sheet items (respecting asOfDate)
  const cashBalance = round2(accounts.reduce((s, a) => s + Number(a.balance || 0), 0));
  const receivablesTotal = round2(
    allInvoices
      .filter((i) => i.status !== 'draft' && i.status !== 'written_off' && (!toDate || (i.issueDate || '').slice(0, 10) <= asOfDate))
      .reduce((s, i) => s + getInvoiceCollectibleBalance(i), 0)
  );
  const staffLoansReceivable = round2(
    staffLoans.reduce((s, l) => s + Number(l.balanceRemaining || 0), 0)
  );
  const stockValue = round2(
    stockItems.reduce((s, i) => s + Number(i.quantityOnHand || 0) * Number(i.unitCost || 0), 0)
  );
  const assetValuations = useMemo(
    () => assets.map((asset) => ({ asset, val: computeAssetValuation(asset, asOfDate) })),
    [assets, asOfDate]
  );
  const fixedAssetsGross = round2(
    assetValuations
      .filter((x) => !x.val.isDisposedAsOfDate && (x.asset.purchaseDate || '') <= asOfDate)
      .reduce((s, x) => s + x.val.purchaseCost, 0)
  );
  const fixedAssetsAccumDepr = round2(
    assetValuations
      .filter((x) => !x.val.isDisposedAsOfDate && (x.asset.purchaseDate || '') <= asOfDate)
      .reduce((s, x) => s + x.val.accumulatedDepr, 0)
  );
  const fixedAssetsNbv = round2(
    assetValuations.reduce((s, x) => s + x.val.netBookValue, 0)
  );
  const loanBalance = round2(loans.reduce((s, l) => s + Number(l.balanceRemaining || 0), 0));
  const employeeSavingsPayable = round2(
    employees.reduce((s, e) => s + Math.max(0, Number(e.savingsBalance || 0)), 0)
  );
  const unpaidPayeLiability = round2(
    allPayrollRuns
      .filter((r) => r.payeStatus !== 'paid')
      .reduce((s, r) => s + Math.max(0, Number(r.totalPaye || 0) - Number(r.payePaidAmount || 0)), 0)
  );
  const unpaidSsnitLiability = round2(
    allPayrollRuns
      .filter((r) => r.ssnitStatus !== 'paid')
      .reduce(
        (s, r) =>
          s +
          Math.max(
            0,
            Number(r.totalSsnitEmployee || 0) +
              Number(r.totalSsnitEmployer || 0) -
              Number(r.ssnitPaidAmount || 0)
          ),
        0
      )
  );

  const operatingExpenseByCat = useMemo(() => {
    const map = new Map<string, { value: number; count: number }>();
    operatingExpensesList.forEach((e) => {
      const k = e.category || 'Uncategorised';
      const cur = map.get(k) || { value: 0, count: 0 };
      cur.value += Number(e.amount || 0);
      cur.count += 1;
      map.set(k, cur);
    });
    return Array.from(map.entries())
      .map(([name, v]) => ({ name, value: round2(v.value), count: v.count }))
      .sort((a, b) => b.value - a.value);
  }, [operatingExpensesList]);

  const allExpenseByCat = useMemo(() => {
    const map = new Map<string, { value: number; count: number }>();
    expenses.forEach((e) => {
      const k = e.category || 'Uncategorised';
      const cur = map.get(k) || { value: 0, count: 0 };
      cur.value += Number(e.amount || 0);
      cur.count += 1;
      map.set(k, cur);
    });
    return Array.from(map.entries())
      .map(([name, v]) => ({ name, value: round2(v.value), count: v.count }))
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
    return Array.from(map.entries())
      .map(([method, v]) => ({ method, count: v.count, total: round2(v.total) }))
      .sort((a, b) => b.total - a.total);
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
      .map(([name, v]) => ({ name, qty: v.qty, orders: v.orders, revenue: round2(v.revenue) }))
      .sort((a, b) => b.revenue - a.revenue);
  }, [invoices]);

  const customerRevenue = useMemo(() => {
    const map = new Map<string, { orders: number; billed: number; paid: number; balance: number }>();
    invoices.forEach((inv) => {
      const name = (inv.customerName || 'Walk-in Customer').trim();
      const cur = map.get(name) || { orders: 0, billed: 0, paid: 0, balance: 0 };
      cur.orders += 1;
      cur.billed += Number(inv.total || 0);
      cur.paid += Number(inv.paidAmount || 0);
      cur.balance += getInvoiceCollectibleBalance(inv);
      map.set(name, cur);
    });
    return Array.from(map.entries())
      .map(([name, v]) => ({
        name,
        orders: v.orders,
        billed: round2(v.billed),
        paid: round2(v.paid),
        balance: round2(v.balance),
      }))
      .sort((a, b) => b.billed - a.billed);
  }, [invoices]);

  const agingRows = useMemo(() => {
    const refMs = new Date(`${asOfDate}T23:59:59`).getTime();
    return allInvoices
      .filter((inv) => inv.status !== 'draft' && inv.status !== 'written_off' && (!toDate || (inv.issueDate || '').slice(0, 10) <= asOfDate))
      .map((inv) => {
        const balance = round2(getDebtorCollectibleBalance(inv, printJobs));
        const dueStr = (inv.dueDate || inv.issueDate || asOfDate).slice(0, 10);
        const dueMs = new Date(`${dueStr}T00:00:00`).getTime();
        const daysPastDue = Math.max(0, Math.floor((refMs - dueMs) / 86400000));
        const isNotDue = asOfDate <= dueStr;
        const bucket = isNotDue
          ? 'Current (Not due)'
          : daysPastDue <= 30
            ? '1–30 days overdue'
            : daysPastDue <= 60
              ? '31–60 days overdue'
              : daysPastDue <= 90
                ? '61–90 days overdue'
                : '90+ days overdue';
        return { inv, balance, days: isNotDue ? 0 : daysPastDue, bucket };
      })
      .filter((r) => r.balance > 0.01)
      .sort((a, b) => b.days - a.days);
  }, [allInvoices, asOfDate, toDate]);

  const agingSummary = useMemo(() => {
    const order = [
      'Current (Not due)',
      '1–30 days overdue',
      '31–60 days overdue',
      '61–90 days overdue',
      '90+ days overdue',
    ];
    const map = new Map<string, number>(order.map((b) => [b, 0]));
    agingRows.forEach((r) => {
      map.set(r.bucket, round2((map.get(r.bucket) || 0) + r.balance));
    });
    return order.map((bucket) => ({ bucket, total: map.get(bucket) || 0 }));
  }, [agingRows]);

  const assetByCategoryChart = useMemo(() => {
    const map = new Map<string, { category: string; cost: number; nbv: number }>();
    assetValuations.forEach(({ asset, val }) => {
      if (val.isDisposedAsOfDate) return;
      const label = ASSET_CATEGORY_LABELS[asset.category] || asset.category;
      const cur = map.get(label) || { category: label, cost: 0, nbv: 0 };
      cur.cost = round2(cur.cost + val.purchaseCost);
      cur.nbv = round2(cur.nbv + val.netBookValue);
      map.set(label, cur);
    });
    return Array.from(map.values()).sort((a, b) => b.cost - a.cost);
  }, [assetValuations]);

  const trialRows = useMemo(
    () =>
      ledgerAccounts.map((a) => {
        const bal = Number(a.balance || 0);
        const normalDebit = a.type === 'asset' || a.type === 'expense';
        const debit = normalDebit ? (bal >= 0 ? bal : 0) : bal < 0 ? Math.abs(bal) : 0;
        const credit = !normalDebit ? (bal >= 0 ? bal : 0) : bal < 0 ? Math.abs(bal) : 0;
        return { account: a, debit: round2(debit), credit: round2(credit) };
      }),
    [ledgerAccounts]
  );

  const activeMeta = REPORT_CATALOG.find((r) => r.key === selected)!;

  function buildExportTable(): { headers: string[]; rows: ReportPdfRow[]; csvRows: (string | number)[][] } {
    if (selected === 'pnl') {
      const headers = ['Line Item', `Amount (${currency})`];
      const rows: ReportPdfRow[] = [
        { cells: ['REVENUE'], isSection: true },
        { cells: ['Gross Invoiced Sales (Finalized)', formatMoney(totalBilled, currency)] },
        { cells: ['Less: VAT / NHIL / GETFund Tax Levies', formatMoney(-totalTax, currency)] },
        { cells: ['Net Earned Revenue', formatMoney(netRevenue, currency)], isTotal: true },
        { cells: ['DIRECT COST OF SALES & MATERIALS'], isSection: true },
        { cells: ['Direct Materials & Supplier Purchases', formatMoney(directMaterialTotal, currency)] },
        { cells: ['Gross Profit', formatMoney(grossProfit, currency)], isTotal: true },
        { cells: ['OPERATING EXPENSES'], isSection: true },
        ...(operatingExpenseByCat.length === 0
          ? [{ cells: ['No operating expenses in period', formatMoney(0, currency)] }]
          : operatingExpenseByCat.map((c) => ({
              cells: [`${c.name} (${c.count})`, formatMoney(c.value, currency)],
            }))),
        { cells: ['Total Operating Expenses', formatMoney(operatingExpensesTotal, currency)], isTotal: true },
        { cells: ['PAYROLL & FIXED ASSET DEPRECIATION'], isSection: true },
        { cells: ['Gross Staff Salaries (Finalized Runs)', formatMoney(totalPayrollGross, currency)] },
        { cells: ['Employer SSNIT Contribution (13%)', formatMoney(totalPayrollEmployerSsnit, currency)] },
        { cells: ['Fixed Asset Depreciation Expense', formatMoney(periodDepreciation, currency)] },
        {
          cells: ['Net Profit / (Loss)', formatMoney(netProfit, currency)],
          isTotal: true,
          highlight: netProfit >= 0 ? 'positive' : 'negative',
        },
        { cells: ['BENCHMARK REFERENCE (NON-GL)'], isSection: true },
        {
          cells: [
            `Industry Production Cost Benchmark (${Math.round(prodCostPct * 100)}% of Net Revenue)`,
            formatMoney(benchmarkDirectCost, currency),
          ],
        },
      ];
      return {
        headers,
        rows,
        csvRows: rows.filter((r) => !r.isSection).map((r) => [r.cells[0], r.cells[1] ?? '']),
      };
    }

    if (selected === 'cashflow') {
      const netCash = round2(totalCollected - totalExpensesAllCash - totalPayrollNetPaid - assetCashCapex);
      const headers = ['Cash Flow Activity', `Amount (${currency})`];
      const rows: ReportPdfRow[] = [
        { cells: ['CASH INFLOWS'], isSection: true },
        { cells: ['Customer Payment Receipts', formatMoney(totalCollected, currency)] },
        { cells: ['OPERATING & STATUTORY CASH OUTFLOWS'], isSection: true },
        { cells: ['Expenses, Supplier Payouts & Remittances', formatMoney(totalExpensesAllCash, currency)] },
        { cells: ['Net Staff Salaries Paid', formatMoney(totalPayrollNetPaid, currency)] },
        { cells: ['INVESTING OUTFLOWS (CAPITAL EXPENDITURE)'], isSection: true },
        { cells: ['Fixed Asset Purchases Paid from Accounts', formatMoney(assetCashCapex, currency)] },
        {
          cells: ['Net Cash Movement (Period)', formatMoney(netCash, currency)],
          isTotal: true,
          highlight: netCash >= 0 ? 'positive' : 'negative',
        },
        { cells: ['Closing Cash, MoMo & Bank Balances (Live)', formatMoney(cashBalance, currency)], isTotal: true },
      ];
      return {
        headers,
        rows,
        csvRows: rows.filter((r) => !r.isSection).map((r) => [r.cells[0], r.cells[1] ?? '']),
      };
    }

    if (selected === 'balance_sheet') {
      const totalAssets = round2(
        cashBalance + receivablesTotal + staffLoansReceivable + stockValue + fixedAssetsNbv
      );
      const totalLiabilities = round2(
        loanBalance + employeeSavingsPayable + unpaidPayeLiability + unpaidSsnitLiability
      );
      const equity = round2(totalAssets - totalLiabilities);
      const headers = ['Balance Sheet Line', `Balance (${currency})`];
      const rows: ReportPdfRow[] = [
        { cells: [`ASSETS (AS OF ${asOfDate})`], isSection: true },
        { cells: ['Cash, MoMo & Bank Balances (Current)', formatMoney(cashBalance, currency)] },
        { cells: ['Accounts Receivable (Debtors)', formatMoney(receivablesTotal, currency)] },
        { cells: ['Approved Staff Loans Receivable', formatMoney(staffLoansReceivable, currency)] },
        { cells: ['Inventory / Stock on Hand', formatMoney(stockValue, currency)] },
        { cells: ['Fixed Assets — Gross Cost', formatMoney(fixedAssetsGross, currency)] },
        { cells: ['Less: Accumulated Depreciation', formatMoney(-fixedAssetsAccumDepr, currency)] },
        { cells: ['Fixed Assets — Net Book Value', formatMoney(fixedAssetsNbv, currency)] },
        { cells: ['Total Assets', formatMoney(totalAssets, currency)], isTotal: true },
        { cells: ['LIABILITIES'], isSection: true },
        { cells: ['Active Business Loans', formatMoney(loanBalance, currency)] },
        { cells: ['Employee Savings Payable', formatMoney(employeeSavingsPayable, currency)] },
        { cells: ['Unpaid PAYE Payable (GRA)', formatMoney(unpaidPayeLiability, currency)] },
        { cells: ['Unpaid SSNIT Payable', formatMoney(unpaidSsnitLiability, currency)] },
        { cells: ['Total Liabilities', formatMoney(totalLiabilities, currency)], isTotal: true },
        { cells: ['EQUITY'], isSection: true },
        {
          cells: ['Net Worth / Retained Equity (Assets − Liabilities)', formatMoney(equity, currency)],
          isTotal: true,
          highlight: equity >= 0 ? 'positive' : 'negative',
        },
      ];
      return {
        headers,
        rows,
        csvRows: rows.filter((r) => !r.isSection).map((r) => [r.cells[0], r.cells[1] ?? '']),
      };
    }

    if (selected === 'sales_register') {
      const headers = ['Invoice #', 'Customer', 'Date', 'Total', 'Paid', 'Balance'];
      const regPaid = round2(invoices.reduce((s, i) => s + Number(i.paidAmount || 0), 0));
      const regBal = round2(invoices.reduce((s, i) => s + Math.max(0, Number(i.total || 0) - Number(i.creditApplied || 0) - Number(i.paidAmount || 0)), 0));
      const rows: ReportPdfRow[] = [
        ...invoices.map((i) => ({
          cells: [
            i.invoiceNumber,
            i.customerName,
            i.issueDate,
            formatMoney(i.total, currency),
            formatMoney(i.paidAmount, currency),
            formatMoney(Math.max(0, i.total - Number(i.creditApplied || 0) - i.paidAmount), currency),
          ],
        })),
        ...(invoices.length > 0
          ? [
              {
                cells: [
                  `TOTALS (${invoices.length} invoices)`,
                  '',
                  '',
                  formatMoney(totalBilled, currency),
                  formatMoney(regPaid, currency),
                  formatMoney(regBal, currency),
                ],
                isTotal: true,
              } satisfies ReportPdfRow,
            ]
          : []),
      ];
      return { headers, rows, csvRows: rows.map((r) => r.cells) };
    }

    if (selected === 'receipts_method') {
      const headers = ['Payment Method', 'Transactions', 'Share', `Total (${currency})`];
      const totalCount = receiptsByMethod.reduce((s, r) => s + r.count, 0);
      const rows: ReportPdfRow[] = [
        ...receiptsByMethod.map((r) => ({
          cells: [
            r.method.toUpperCase(),
            String(r.count),
            totalCollected > 0 ? `${((r.total / totalCollected) * 100).toFixed(1)}%` : '0.0%',
            formatMoney(r.total, currency),
          ],
        })),
        ...(receiptsByMethod.length > 0
          ? [
              {
                cells: ['TOTALS', String(totalCount), '100.0%', formatMoney(totalCollected, currency)],
                isTotal: true,
              } satisfies ReportPdfRow,
            ]
          : []),
      ];
      return { headers, rows, csvRows: rows.map((r) => r.cells) };
    }

    if (selected === 'debtors_aging') {
      const headers = ['Invoice #', 'Customer', 'Due Date', 'Days Overdue', 'Bucket', 'Balance'];
      const agingTotal = round2(agingRows.reduce((s, r) => s + r.balance, 0));
      const rows: ReportPdfRow[] = [
        ...agingRows.map((r) => ({
          cells: [
            r.inv.invoiceNumber,
            r.inv.customerName,
            r.inv.dueDate || r.inv.issueDate,
            String(r.days),
            r.bucket,
            formatMoney(r.balance, currency),
          ],
        })),
        ...(agingRows.length > 0
          ? [
              {
                cells: [
                  `TOTAL RECEIVABLES (${agingRows.length})`,
                  '',
                  '',
                  '',
                  '',
                  formatMoney(agingTotal, currency),
                ],
                isTotal: true,
              } satisfies ReportPdfRow,
            ]
          : []),
      ];
      return { headers, rows, csvRows: rows.map((r) => r.cells) };
    }

    if (selected === 'customer_product') {
      const headers = ['Customer / Product', 'Orders', 'Qty / Paid', `Billed (${currency})`, 'Balance'];
      const rows: ReportPdfRow[] = [
        { cells: ['TOP CUSTOMERS BY BILLED REVENUE'], isSection: true },
        ...(customerRevenue.length === 0
          ? [{ cells: ['No customer invoices in period', '0', formatMoney(0, currency), formatMoney(0, currency), formatMoney(0, currency)] }]
          : customerRevenue.slice(0, 20).map((c) => ({
              cells: [
                c.name,
                String(c.orders),
                formatMoney(c.paid, currency),
                formatMoney(c.billed, currency),
                formatMoney(c.balance, currency),
              ],
            }))),
        { cells: ['TOP PRODUCTS & SERVICES'], isSection: true },
        ...(productRevenue.length === 0
          ? [{ cells: ['No billed items in period', '0', '0', formatMoney(0, currency), '—'] }]
          : productRevenue.slice(0, 20).map((p) => ({
              cells: [
                p.name,
                String(p.orders),
                `${p.qty} units`,
                formatMoney(p.revenue, currency),
                totalBilled > 0 ? `${((p.revenue / totalBilled) * 100).toFixed(1)}%` : '0.0%',
              ],
            }))),
      ];
      return {
        headers,
        rows,
        csvRows: rows.filter((r) => !r.isSection).map((r) => r.cells),
      };
    }

    if (selected === 'expenses') {
      const headers = ['Category', 'Entries', 'Share', `Amount (${currency})`];
      const totalCount = allExpenseByCat.reduce((s, c) => s + c.count, 0);
      const rows: ReportPdfRow[] = [
        ...allExpenseByCat.map((c) => ({
          cells: [
            c.name,
            String(c.count),
            totalExpensesAllCash > 0 ? `${((c.value / totalExpensesAllCash) * 100).toFixed(1)}%` : '0.0%',
            formatMoney(c.value, currency),
          ],
        })),
        {
          cells: ['Total Recorded Expenses', String(totalCount), '100.0%', formatMoney(totalExpensesAllCash, currency)],
          isTotal: true,
        },
      ];
      return { headers, rows, csvRows: rows.map((r) => r.cells) };
    }

    if (selected === 'payroll') {
      const headers = ['Period', 'Staff', 'Gross', 'Emp. SSNIT', 'Empr. SSNIT (13%)', 'PAYE', 'Net Pay'];
      const sumStaff = payrollRuns.reduce((s, r) => s + Number(r.staffCount || 0), 0);
      const sumSsnitEmp = round2(payrollRuns.reduce((s, r) => s + Number(r.totalSsnitEmployee || 0), 0));
      const sumPaye = round2(payrollRuns.reduce((s, r) => s + Number(r.totalPaye || 0), 0));
      const sumNet = round2(payrollRuns.reduce((s, r) => s + Number(r.totalNet || 0), 0));
      const rows: ReportPdfRow[] = [
        ...payrollRuns.map((r) => ({
          cells: [
            `${r.monthLabel} (${r.status})`,
            String(r.staffCount),
            formatMoney(r.totalGross, currency),
            formatMoney(r.totalSsnitEmployee, currency),
            formatMoney(r.totalSsnitEmployer, currency),
            formatMoney(r.totalPaye, currency),
            formatMoney(r.totalNet, currency),
          ],
        })),
        ...(payrollRuns.length > 0
          ? [
              {
                cells: [
                  'TOTALS',
                  String(sumStaff),
                  formatMoney(totalPayrollGross, currency),
                  formatMoney(sumSsnitEmp, currency),
                  formatMoney(totalPayrollEmployerSsnit, currency),
                  formatMoney(sumPaye, currency),
                  formatMoney(sumNet, currency),
                ],
                isTotal: true,
              } satisfies ReportPdfRow,
            ]
          : []),
      ];
      return { headers, rows, csvRows: rows.map((r) => r.cells) };
    }

    if (selected === 'fixed_assets') {
      const headers = ['Asset Tag', 'Asset Name', 'Category', 'Purchased', 'Cost', 'Accum. Depr.', 'Net Book Value'];
      const filteredAssets = assetValuations.filter(
        ({ asset }) => !toDate || (asset.purchaseDate || '').slice(0, 10) <= asOfDate
      );
      const totCost = round2(filteredAssets.reduce((s, x) => s + x.val.purchaseCost, 0));
      const totDepr = round2(filteredAssets.reduce((s, x) => s + x.val.accumulatedDepr, 0));
      const totNbv = round2(filteredAssets.reduce((s, x) => s + x.val.netBookValue, 0));
      const rows: ReportPdfRow[] = [
        ...filteredAssets.map(({ asset, val }) => ({
          cells: [
            asset.assetTag,
            `${asset.name}${asset.status !== 'active' ? ` (${ASSET_STATUS_LABELS[asset.status]})` : ''}`,
            ASSET_CATEGORY_LABELS[asset.category] || asset.category,
            asset.purchaseDate,
            formatMoney(val.purchaseCost, currency),
            formatMoney(val.accumulatedDepr, currency),
            formatMoney(val.netBookValue, currency),
          ],
        })),
        ...(filteredAssets.length > 0
          ? [
              {
                cells: [
                  `TOTALS (${filteredAssets.length})`,
                  '',
                  '',
                  '',
                  formatMoney(totCost, currency),
                  formatMoney(totDepr, currency),
                  formatMoney(totNbv, currency),
                ],
                isTotal: true,
              } satisfies ReportPdfRow,
            ]
          : []),
      ];
      return { headers, rows, csvRows: rows.map((r) => r.cells) };
    }

    // trial_balance
    const headers = ['Code', 'Account', 'Type', 'Debit', 'Credit'];
    const totalDr = round2(trialRows.reduce((s, r) => s + r.debit, 0));
    const totalCr = round2(trialRows.reduce((s, r) => s + r.credit, 0));
    const variance = round2(Math.abs(totalDr - totalCr));
    const rows: ReportPdfRow[] = [
      ...trialRows.map(({ account: a, debit, credit }) => ({
        cells: [
          a.code,
          a.name,
          a.type.toUpperCase(),
          debit > 0 ? formatMoney(debit, currency) : '—',
          credit > 0 ? formatMoney(credit, currency) : '—',
        ],
      })),
      ...(trialRows.length > 0
        ? [
            {
              cells: ['TOTALS', '', '', formatMoney(totalDr, currency), formatMoney(totalCr, currency)],
              isTotal: true,
            } satisfies ReportPdfRow,
            {
              cells: [
                'VARIANCE',
                variance < 0.01 ? 'Trial Balance Balanced' : 'Out of Balance (Post Journals / Opening Equity)',
                '',
                '',
                formatMoney(variance, currency),
              ],
              highlight: variance < 0.01 ? 'positive' : 'negative',
            } satisfies ReportPdfRow,
          ]
        : []),
    ];
    return { headers, rows, csvRows: rows.map((r) => r.cells) };
  }

  const exported = buildExportTable();
  const netCashMovement = round2(
    totalCollected - totalExpensesAllCash - totalPayrollNetPaid - assetCashCapex
  );
  const totalBalanceAssets = round2(
    cashBalance + receivablesTotal + staffLoansReceivable + stockValue + fixedAssetsNbv
  );
  const totalBalanceLiabilities = round2(
    loanBalance + employeeSavingsPayable + unpaidPayeLiability + unpaidSsnitLiability
  );
  const totalBalanceEquity = round2(totalBalanceAssets - totalBalanceLiabilities);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight flex items-center gap-2">
            <FileSpreadsheet className="size-6 text-primary" />
            Reports Centre
          </h1>
          <p className="text-sm text-muted-foreground">
            11 unified financial, sales, fixed asset, payroll, and accounting reports with PDF, CSV, and print support.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 print:hidden">
          <button
            type="button"
            onClick={() => exportCsv(`${selected}-${activeBusiness?.name || 'ggap'}.csv`, exported.headers, exported.csvRows)}
            className="inline-flex h-9 items-center gap-1.5 rounded-md border border-border bg-card px-3 text-xs font-medium hover:bg-secondary cursor-pointer whitespace-nowrap"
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
            className="inline-flex h-9 items-center gap-1.5 rounded-md border border-border bg-card px-3 text-xs font-medium hover:bg-secondary cursor-pointer whitespace-nowrap"
          >
            <Download className="size-3.5" />
            Download PDF
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex h-9 items-center gap-1.5 rounded-md bg-primary px-3.5 text-xs font-medium text-primary-foreground cursor-pointer whitespace-nowrap"
          >
            <Printer className="size-3.5" />
            Print
          </button>
        </div>
      </div>

      {/* Period Filters & Presets */}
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
        <div className="flex flex-wrap items-center gap-1.5 pb-0.5">
          <button
            type="button"
            onClick={() => {
              setFromDate('');
              setToDate('');
            }}
            className={`h-8 rounded-md border px-2.5 text-xs font-medium cursor-pointer whitespace-nowrap ${
              !fromDate && !toDate ? 'border-primary bg-primary/10 text-primary' : 'border-border hover:bg-secondary'
            }`}
          >
            All Time
          </button>
          <button
            type="button"
            onClick={() => {
              const b = getWeekBounds();
              setFromDate(b.from);
              setToDate(b.to);
            }}
            className="h-8 rounded-md border border-border px-2.5 text-xs font-medium hover:bg-secondary cursor-pointer whitespace-nowrap"
          >
            This Week
          </button>
          <button
            type="button"
            onClick={() => {
              const b = getMonthBounds(0);
              setFromDate(b.from);
              setToDate(b.to);
            }}
            className="h-8 rounded-md border border-border px-2.5 text-xs font-medium hover:bg-secondary cursor-pointer whitespace-nowrap"
          >
            This Month
          </button>
          <button
            type="button"
            onClick={() => {
              const b = getMonthBounds(-1);
              setFromDate(b.from);
              setToDate(b.to);
            }}
            className="h-8 rounded-md border border-border px-2.5 text-xs font-medium hover:bg-secondary cursor-pointer whitespace-nowrap"
          >
            Last Month
          </button>
          <button
            type="button"
            onClick={() => {
              const b = getQuarterBounds();
              setFromDate(b.from);
              setToDate(b.to);
            }}
            className="h-8 rounded-md border border-border px-2.5 text-xs font-medium hover:bg-secondary cursor-pointer whitespace-nowrap"
          >
            This Quarter
          </button>
          <button
            type="button"
            onClick={() => {
              const y = new Date().getFullYear();
              setFromDate(`${y}-01-01`);
              setToDate(isoDateOffset(0));
            }}
            className="h-8 rounded-md border border-border px-2.5 text-xs font-medium hover:bg-secondary cursor-pointer whitespace-nowrap"
          >
            Year to Date
          </button>
        </div>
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

            {/* Contextual Charts */}
            {selected === 'pnl' && (
              <div className="h-56 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={[
                      { name: 'Net Revenue', amount: netRevenue },
                      { name: 'Direct Costs', amount: directMaterialTotal },
                      { name: 'Op. Expenses', amount: operatingExpensesTotal },
                      { name: 'Payroll & Depr.', amount: round2(totalPayrollGross + totalPayrollEmployerSsnit + periodDepreciation) },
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

            {selected === 'cashflow' && (
              <div className="h-56 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={[
                      { name: 'Receipts In', amount: totalCollected },
                      { name: 'Cash Expenses', amount: totalExpensesAllCash },
                      { name: 'Payroll Paid', amount: totalPayrollNetPaid },
                      { name: 'Asset Capex', amount: assetCashCapex },
                      { name: 'Net Cash', amount: netCashMovement },
                    ]}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="#e4e4e7" />
                    <XAxis dataKey="name" tick={{ fontSize: 11 }} />
                    <YAxis tick={{ fontSize: 11 }} />
                    <Tooltip formatter={(v) => formatMoney(Number(v ?? 0), currency)} />
                    <Bar dataKey="amount" fill="#0f766e" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}

            {selected === 'balance_sheet' && (
              <div className="h-56 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={[
                      { name: 'Cash & Bank', amount: cashBalance },
                      { name: 'Receivables', amount: receivablesTotal + staffLoansReceivable },
                      { name: 'Inventory', amount: stockValue },
                      { name: 'Fixed Assets NBV', amount: fixedAssetsNbv },
                      { name: 'Liabilities', amount: totalBalanceLiabilities },
                      { name: 'Net Equity', amount: totalBalanceEquity },
                    ]}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="#e4e4e7" />
                    <XAxis dataKey="name" tick={{ fontSize: 11 }} />
                    <YAxis tick={{ fontSize: 11 }} />
                    <Tooltip formatter={(v) => formatMoney(Number(v ?? 0), currency)} />
                    <Bar dataKey="amount" fill="#2563eb" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}

            {selected === 'debtors_aging' && agingRows.length > 0 && (
              <div className="h-52 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={agingSummary}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e4e4e7" />
                    <XAxis dataKey="bucket" tick={{ fontSize: 10 }} />
                    <YAxis tick={{ fontSize: 11 }} />
                    <Tooltip formatter={(v) => formatMoney(Number(v ?? 0), currency)} />
                    <Bar dataKey="total" name="Balance Due" fill="#dc2626" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}

            {selected === 'expenses' && allExpenseByCat.length > 0 && (
              <div className="h-52 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={allExpenseByCat.slice(0, 8)}>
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

            {selected === 'customer_product' && (customerRevenue.length > 0 || productRevenue.length > 0) && (
              <div className="grid gap-4 md:grid-cols-2">
                {customerRevenue.length > 0 && (
                  <div className="h-52 w-full">
                    <div className="text-xs font-medium text-muted-foreground mb-1">Top Customers</div>
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={customerRevenue.slice(0, 6)} layout="vertical" margin={{ left: 10 }}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#e4e4e7" />
                        <XAxis type="number" tick={{ fontSize: 10 }} />
                        <YAxis
                          dataKey="name"
                          type="category"
                          width={110}
                          tick={{ fontSize: 10 }}
                          tickFormatter={(v: string) => (v.length > 16 ? `${v.slice(0, 15)}…` : v)}
                        />
                        <Tooltip formatter={(v) => formatMoney(Number(v ?? 0), currency)} />
                        <Bar dataKey="billed" name="Billed" fill="#0f766e" radius={[0, 4, 4, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                )}
                {productRevenue.length > 0 && (
                  <div className="h-52 w-full">
                    <div className="text-xs font-medium text-muted-foreground mb-1">Top Products &amp; Services</div>
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={productRevenue.slice(0, 6)} layout="vertical" margin={{ left: 10 }}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#e4e4e7" />
                        <XAxis type="number" tick={{ fontSize: 10 }} />
                        <YAxis
                          dataKey="name"
                          type="category"
                          width={110}
                          tick={{ fontSize: 10 }}
                          tickFormatter={(v: string) => (v.length > 16 ? `${v.slice(0, 15)}…` : v)}
                        />
                        <Tooltip formatter={(v) => formatMoney(Number(v ?? 0), currency)} />
                        <Bar dataKey="revenue" name="Revenue" fill="#7c185c" radius={[0, 4, 4, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                )}
              </div>
            )}

            {selected === 'fixed_assets' && assetByCategoryChart.length > 0 && (
              <div className="h-56 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={assetByCategoryChart}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e4e4e7" />
                    <XAxis
                      dataKey="category"
                      tick={{ fontSize: 10 }}
                      tickFormatter={(v: string) => (v.length > 16 ? `${v.slice(0, 15)}…` : v)}
                    />
                    <YAxis tick={{ fontSize: 11 }} />
                    <Tooltip formatter={(v) => formatMoney(Number(v ?? 0), currency)} />
                    <Bar dataKey="cost" name="Acquisition Cost" fill="#64748b" radius={[4, 4, 0, 0]} />
                    <Bar dataKey="nbv" name="Net Book Value" fill="#7c185c" radius={[4, 4, 0, 0]} />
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
    () =>
      (workspace?.invoices || []).filter(
        (i) => i.businessId === bizId && i.status !== 'draft' && !i.isOpeningBalance
      ),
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
  const paidPayrolls = useMemo(
    () => (workspace?.payrollRuns || []).filter((r) => r.businessId === bizId && r.status === 'paid'),
    [workspace?.payrollRuns, bizId]
  );

  const curInv = invoices.filter((i) => (i.issueDate || '').startsWith(month));
  const prvInv = invoices.filter((i) => (i.issueDate || '').startsWith(prevMonth));
  const curPay = payments.filter((p) => (p.paymentDate || '').startsWith(month));
  const prvPay = payments.filter((p) => (p.paymentDate || '').startsWith(prevMonth));
  const curExp = expenses.filter((e) => (e.date || '').startsWith(month));
  const prvExp = expenses.filter((e) => (e.date || '').startsWith(prevMonth));
  const curPr = paidPayrolls.filter((r) => (r.runDate || '').startsWith(month));
  const prvPr = paidPayrolls.filter((r) => (r.runDate || '').startsWith(prevMonth));

  const billed = round2(curInv.reduce((s, i) => s + Number(i.total || 0), 0));
  const prevBilled = round2(prvInv.reduce((s, i) => s + Number(i.total || 0), 0));
  const collected = round2(curPay.reduce((s, p) => s + Number(p.amount || 0), 0));
  const prevCollected = round2(prvPay.reduce((s, p) => s + Number(p.amount || 0), 0));
  const spent = round2(
    curExp.reduce((s, e) => s + Number(e.amount || 0), 0) +
      curPr.reduce((s, r) => s + Number(r.totalNet || 0), 0)
  );
  const prevSpent = round2(
    prvExp.reduce((s, e) => s + Number(e.amount || 0), 0) +
      prvPr.reduce((s, r) => s + Number(r.totalNet || 0), 0)
  );
  const net = round2(collected - spent);
  const prevNet = round2(prevCollected - prevSpent);

  const pctDelta = (cur: number, prev: number) => {
    if (prev === 0) return cur > 0 ? 100 : cur < 0 ? -100 : 0;
    return Math.round(((cur - prev) / Math.abs(prev)) * 100);
  };

  const weekly = useMemo(() => {
    const weeks = [
      { week: 'Week 1 (1–7)', billed: 0, collected: 0, expenses: 0 },
      { week: 'Week 2 (8–14)', billed: 0, collected: 0, expenses: 0 },
      { week: 'Week 3 (15–21)', billed: 0, collected: 0, expenses: 0 },
      { week: 'Week 4 (22–31)', billed: 0, collected: 0, expenses: 0 },
    ];
    const idxFor = (iso?: string) => {
      if (!iso || iso.length < 10) return 0;
      const day = Number(iso.slice(8, 10)) || 1;
      return Math.min(3, Math.max(0, Math.floor((day - 1) / 7)));
    };
    curInv.forEach((i) => (weeks[idxFor(i.issueDate)].billed += Number(i.total || 0)));
    curPay.forEach((p) => (weeks[idxFor(p.paymentDate)].collected += Number(p.amount || 0)));
    curExp.forEach((e) => (weeks[idxFor(e.date)].expenses += Number(e.amount || 0)));
    curPr.forEach((r) => (weeks[idxFor(r.runDate)].expenses += Number(r.totalNet || 0)));
    return weeks;
  }, [curInv, curPay, curExp, curPr]);

  const topCustomers = useMemo(() => {
    const map = new Map<string, number>();
    curInv.forEach((i) => map.set(i.customerName, (map.get(i.customerName) || 0) + Number(i.total || 0)));
    return Array.from(map.entries())
      .map(([name, total]) => ({ name, total: round2(total) }))
      .sort((a, b) => b.total - a.total)
      .slice(0, 6);
  }, [curInv]);

  const topExpenses = useMemo(() => {
    const map = new Map<string, number>();
    curExp.forEach((e) => map.set(e.category || 'Other', (map.get(e.category || 'Other') || 0) + Number(e.amount || 0)));
    const payrollOut = curPr.reduce((s, r) => s + Number(r.totalNet || 0), 0);
    if (payrollOut > 0) map.set('Net Staff Salaries', (map.get('Net Staff Salaries') || 0) + payrollOut);
    return Array.from(map.entries())
      .map(([category, total]) => ({ category, total: round2(total) }))
      .sort((a, b) => b.total - a.total)
      .slice(0, 6);
  }, [curExp, curPr]);

  const unpaidMonth = curInv.filter(
    (i) => i.status !== 'draft' && i.status !== 'written_off' && i.total - Number(i.creditApplied || 0) - i.paidAmount > 0.01
  );

  function exportPdf() {
    const rows: ReportPdfRow[] = [
      { cells: ['MONTHLY SUMMARY'], isSection: true },
      { cells: ['Invoiced Revenue (Finalized)', formatMoney(billed, currency), `${pctDelta(billed, prevBilled)}% vs ${prevMonth}`] },
      { cells: ['Cash Collected', formatMoney(collected, currency), `${pctDelta(collected, prevCollected)}% vs ${prevMonth}`] },
      { cells: ['Expenses & Net Payroll Outflows', formatMoney(spent, currency), `${pctDelta(spent, prevSpent)}% vs ${prevMonth}`] },
      {
        cells: ['Net Cash Result', formatMoney(net, currency), `${pctDelta(net, prevNet)}% vs ${prevMonth}`],
        isTotal: true,
        highlight: net >= 0 ? 'positive' : 'negative',
      },
      { cells: ['TOP CUSTOMERS'], isSection: true },
      ...topCustomers.map((c) => ({ cells: [c.name, formatMoney(c.total, currency), 'Invoiced'] })),
      { cells: ['TOP OUTFLOW CATEGORIES'], isSection: true },
      ...topExpenses.map((e) => ({ cells: [e.category, formatMoney(e.total, currency), 'Outflow'] })),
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
            className="inline-flex h-9 items-center gap-1.5 rounded-md border border-border bg-card px-3 text-xs font-medium hover:bg-secondary cursor-pointer whitespace-nowrap"
          >
            <Download className="size-3.5" />
            PDF
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex h-9 items-center gap-1.5 rounded-md bg-primary px-3.5 text-xs font-medium text-primary-foreground cursor-pointer whitespace-nowrap"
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
          { label: 'Expenses & Payroll Out', value: spent, prev: prevSpent, inverse: true },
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
              <Bar dataKey="expenses" name="Expenses & Payroll" fill="#d97706" radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>

      <div className="grid gap-5 md:grid-cols-2">
        <div className="rounded-xl border border-border bg-card p-5 space-y-3">
          <h3 className="text-sm font-semibold">Top Customers This Month</h3>
          {topCustomers.length === 0 ? (
            <p className="text-xs text-muted-foreground">No finalized invoices issued in {month}.</p>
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
          <h3 className="text-sm font-semibold">Top Cash Outflow Categories</h3>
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
                    {formatMoney(Math.max(0, i.total - Number(i.creditApplied || 0) - i.paidAmount), currency)}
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
    () =>
      (workspace?.invoices || []).filter(
        (i) => i.businessId === bizId && i.status !== 'draft' && !i.isOpeningBalance
      ),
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
  const payrollRuns = useMemo(
    () => (workspace?.payrollRuns || []).filter((r) => r.businessId === bizId && r.status !== 'draft'),
    [workspace?.payrollRuns, bizId]
  );
  const assets = useMemo(
    () => (workspace?.assets || []).filter((a) => a.businessId === bizId),
    [workspace?.assets, bizId]
  );

  const totalRevenue = round2(invoices.reduce((s, i) => s + Number(i.total || 0), 0));
  const totalTax = round2(invoices.reduce((s, i) => s + Number(i.taxAmount || 0), 0));
  const netEarnedRevenue = round2(Math.max(0, totalRevenue - totalTax));
  const totalCollected = round2(payments.reduce((s, p) => s + Number(p.amount || 0), 0));
  const totalCashExpenses = round2(expenses.reduce((s, e) => s + Number(e.amount || 0), 0));
  const totalPayrollNetPaid = round2(
    payrollRuns.filter((r) => r.status === 'paid').reduce((s, r) => s + Number(r.totalNet || 0), 0)
  );
  const operatingCostsExRemittance = round2(
    expenses
      .filter((e) => e.source !== 'paye_payment' && e.source !== 'ssnit_payment')
      .reduce((s, e) => s + Number(e.amount || 0), 0) +
      payrollRuns.reduce((s, r) => s + Number(r.totalGross || 0) + Number(r.totalSsnitEmployer || 0), 0)
  );
  const totalAssetNbv = round2(
    assets.reduce((s, a) => s + computeAssetValuation(a).netBookValue, 0)
  );
  const netSurplus = round2(totalCollected - totalCashExpenses - totalPayrollNetPaid);
  const collectionRate = totalRevenue > 0 ? Math.min(100, (totalCollected / totalRevenue) * 100) : 0;
  const profitMargin =
    netEarnedRevenue > 0 ? ((netEarnedRevenue - operatingCostsExRemittance) / netEarnedRevenue) * 100 : 0;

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
            Executive summary of finalized sales, collections, operating &amp; payroll expenses, fixed assets, and top services.
          </p>
        </div>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => navigate('/finance/assets')}
            className="h-9 rounded-md border border-border bg-card px-3.5 text-xs font-medium hover:bg-secondary cursor-pointer whitespace-nowrap"
          >
            Fixed Assets ({assets.length})
          </button>
          <button
            type="button"
            onClick={() => navigate('/reports')}
            className="h-9 rounded-md border border-border bg-card px-3.5 text-xs font-medium hover:bg-secondary cursor-pointer whitespace-nowrap"
          >
            Open Reports Centre →
          </button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
        <div className="rounded-xl border border-border bg-card p-4">
          <div className="text-xs font-medium text-muted-foreground">Finalized Billed</div>
          <div className="mt-1 text-xl font-semibold tabular-nums">{formatMoney(totalRevenue, currency)}</div>
          <div className="text-[11px] text-muted-foreground tabular-nums">
            Ex-tax: {formatMoney(netEarnedRevenue, currency)}
          </div>
        </div>
        <div className="rounded-xl border border-border bg-card p-4">
          <div className="text-xs font-medium text-muted-foreground">Cash Collected</div>
          <div className="mt-1 text-xl font-semibold tabular-nums text-emerald-700">
            {formatMoney(totalCollected, currency)}
          </div>
          <div className="text-[11px] text-muted-foreground tabular-nums">
            Collection rate: {collectionRate.toFixed(1)}%
          </div>
        </div>
        <div className="rounded-xl border border-border bg-card p-4">
          <div className="text-xs font-medium text-muted-foreground">Expenses &amp; Payroll</div>
          <div className="mt-1 text-xl font-semibold tabular-nums">{formatMoney(operatingCostsExRemittance, currency)}</div>
          <div className="text-[11px] text-muted-foreground tabular-nums">
            Cash spent: {formatMoney(totalCashExpenses + totalPayrollNetPaid, currency)}
          </div>
        </div>
        <div className="rounded-xl border border-border bg-card p-4">
          <div className="text-xs font-medium text-muted-foreground">Fixed Assets (NBV)</div>
          <div className="mt-1 text-xl font-semibold tabular-nums">{formatMoney(totalAssetNbv, currency)}</div>
          <div className="text-[11px] text-muted-foreground tabular-nums">
            {assets.filter((a) => a.status === 'active').length} active assets
          </div>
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
        <div className="min-w-0 lg:col-span-2 rounded-xl border border-border bg-card p-5 space-y-3">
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

        <div className="min-w-0 rounded-xl border border-border bg-card p-5 space-y-3">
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
          <p className="text-xs text-muted-foreground">Create finalized invoices to see which products and services customers buy most.</p>
        ) : (
          <div className="grid gap-5 lg:grid-cols-2">
            <div className="min-w-0 h-72 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={patronised.slice(0, 8)} layout="vertical" margin={{ left: 10 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e4e4e7" />
                  <XAxis type="number" tick={{ fontSize: 11 }} />
                  <YAxis
                    dataKey="name"
                    type="category"
                    width={110}
                    tick={{ fontSize: 10 }}
                    tickFormatter={(v: string) => (v.length > 18 ? `${v.slice(0, 16)}…` : v)}
                  />
                  <Tooltip formatter={(v) => formatMoney(Number(v ?? 0), currency)} />
                  <Bar dataKey="revenue" name="Revenue" fill="#7c185c" radius={[0, 4, 4, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
            <div className="min-w-0 overflow-x-auto rounded-lg border border-border">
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
