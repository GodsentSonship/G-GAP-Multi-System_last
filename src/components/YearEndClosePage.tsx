import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Archive,
  ArrowRight,
  CalendarCheck,
  CheckCircle2,
  Download,
  Eye,
  FileSearch,
  FileSpreadsheet,
  Info,
  Lock,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  X,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { api } from '../lib/api';
import { formatDateTime, formatMoney } from '../lib/format';
import { downloadFiscalClosePdf } from '../lib/fiscalClosePdf';
import type {
  FiscalPeriodClosePreview,
  FiscalPeriodClosingRecord,
  FiscalPeriodType,
} from '../types/ggap';

type PreviewTab = 'audit' | 'statements' | 'ledger' | 'accounts' | 'partners' | 'inventory';

function nextDayIso(iso: string): string {
  const ms = Date.parse(`${iso}T00:00:00Z`);
  if (!Number.isFinite(ms)) return iso;
  return new Date(ms + 86_400_000).toISOString().slice(0, 10);
}

function downloadCsv(record: FiscalPeriodClosingRecord | FiscalPeriodClosePreview, currency: string) {
  const esc = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const lines: string[] = [];
  const ref = 'reportRef' in record ? record.reportRef : 'PREVIEW';
  lines.push([esc('REPORT REF'), esc(ref), esc('BUSINESS'), esc(record.businessName)].join(','));
  lines.push([esc('PERIOD'), esc(record.periodLabel), esc('RANGE'), esc(`${record.startDate} to ${record.endDate}`)].join(','));
  lines.push([esc('NEXT PERIOD'), esc(record.nextPeriodLabel), esc('STARTS'), esc(record.nextPeriodStartDate)].join(','));
  lines.push([esc('AUDIT HEALTH SCORE'), esc(`${record.auditReport.healthScore}/100`)].join(','));
  lines.push('');
  lines.push(esc('FINANCIAL SUMMARY'));
  const fs = record.financialSummary;
  const summaryRows: Array<[string, number]> = [
    ['Total Revenue', fs.totalRevenue],
    ['Total Collections', fs.totalCollections],
    ['Total Purchases', fs.totalPurchases],
    ['Gross Profit', fs.grossProfit],
    ['Total Operating Expenses', fs.totalExpenses],
    ['Payroll Gross', fs.totalPayrollGross],
    ['Bad Debt Written Off', fs.totalBadDebt],
    ['Net Profit / (Loss)', fs.netProfit],
    ['Closing Cash / MoMo / Bank', fs.closingCashBankMomo],
    ['Total Receivables B/F', fs.totalReceivables],
    ['Total Inventory Value', fs.totalInventoryValue],
    ['Fixed Assets Net Book Value', fs.totalFixedAssetsNet],
    ['Total Assets B/F', fs.totalAssets],
    ['Supplier Payables / Unreceived', fs.totalPayables],
    ['Business Loans Outstanding', fs.totalLoansOutstanding],
    ['PAYE & SSNIT Outstanding', fs.totalTaxOutstanding],
    ['Staff Savings Balance', fs.totalStaffSavings],
    ['Total Liabilities B/F', fs.totalLiabilities],
    ['Retained Earnings Before Close', fs.retainedEarningsBefore],
    ['Retained Earnings After Close (B/F)', fs.retainedEarningsAfter],
    ['Net Equity B/F', fs.totalEquity],
  ];
  summaryRows.forEach(([k, v]) => lines.push([esc(k), esc(`${currency} ${Number(v || 0).toFixed(2)}`)].join(',')));

  lines.push('');
  lines.push(['Code', 'Account Name', 'Type', 'Opening', 'Period Dr', 'Period Cr', 'Closing', 'Opening B/F', 'Action'].map(esc).join(','));
  record.ledgerSnapshots.forEach((a) => {
    lines.push(
      [
        a.code,
        a.name,
        a.type,
        a.openingBalance.toFixed(2),
        a.debitTotal.toFixed(2),
        a.creditTotal.toFixed(2),
        a.closingBalance.toFixed(2),
        a.broughtForwardBalance.toFixed(2),
        a.action === 'closed_to_retained_earnings' ? 'Closed to Retained Earnings' : 'Carried Forward',
      ]
        .map(esc)
        .join(',')
    );
  });

  lines.push('');
  lines.push(['Audit Severity', 'Category', 'Title', 'Detail', 'Metric', 'Solution'].map(esc).join(','));
  record.auditReport.findings.forEach((f) => {
    lines.push([f.severity.toUpperCase(), f.category, f.title, f.detail, f.metric || '', f.solution].map(esc).join(','));
  });

  const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${ref}_${record.periodLabel.replace(/[^a-zA-Z0-9_-]+/g, '_')}.csv`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

function SnapshotDetailTabs({
  data,
  currency,
  activeTab,
  setActiveTab,
}: {
  data: FiscalPeriodClosePreview | FiscalPeriodClosingRecord;
  currency: string;
  activeTab: PreviewTab;
  setActiveTab: (t: PreviewTab) => void;
}) {
  const fs = data.financialSummary;
  const sevStyle = (sev: string) => {
    if (sev === 'critical') return 'border-destructive/40 bg-destructive/5 text-destructive';
    if (sev === 'warning') return 'border-amber-400/50 bg-amber-50/70 dark:bg-amber-950/30 text-amber-800 dark:text-amber-300';
    if (sev === 'pass') return 'border-emerald-300/60 bg-emerald-50/60 dark:bg-emerald-950/30 text-emerald-800 dark:text-emerald-300';
    return 'border-border bg-muted/40 text-foreground';
  };

  const tabs: Array<{ id: PreviewTab; label: string }> = [
    { id: 'audit', label: `Audit Report (${data.auditReport.findings.length})` },
    { id: 'statements', label: 'P&L & Balance Sheet' },
    { id: 'ledger', label: `GL Carry-Forward (${data.ledgerSnapshots.length})` },
    { id: 'accounts', label: `Cash / MoMo / Bank (${data.moneyAccountSnapshots.length})` },
    { id: 'partners', label: `Debtors & Suppliers (${data.debtorSnapshots.length + data.supplierSnapshots.length})` },
    { id: 'inventory', label: 'Inventory, Assets, Loans & Taxes' },
  ];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-1.5 border-b border-border pb-2">
        {tabs.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setActiveTab(t.id)}
            className={`rounded-md px-3 py-1.5 text-xs font-semibold cursor-pointer transition-colors ${
              activeTab === t.id
                ? 'bg-primary text-primary-foreground'
                : 'text-muted-foreground hover:bg-muted hover:text-foreground'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {activeTab === 'audit' && (
        <div className="space-y-3">
          {data.auditReport.findings.map((f) => (
            <div key={f.id} className={`rounded-lg border p-3.5 space-y-1.5 ${sevStyle(f.severity)}`}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  {f.severity === 'critical' ? (
                    <AlertTriangle className="size-4 shrink-0" />
                  ) : f.severity === 'pass' ? (
                    <CheckCircle2 className="size-4 shrink-0" />
                  ) : (
                    <Info className="size-4 shrink-0" />
                  )}
                  <span className="text-xs font-bold uppercase tracking-wide">{f.severity}</span>
                  <span className="text-xs opacity-75">· {f.category}</span>
                </div>
                {f.metric && (
                  <span className="rounded bg-background/70 px-2 py-0.5 text-[11px] font-semibold tabular-nums">
                    {f.metric}
                  </span>
                )}
              </div>
              <p className="text-sm font-semibold">{f.title}</p>
              <p className="text-xs opacity-90">{f.detail}</p>
              <p className="text-xs pt-1 border-t border-current/15">
                <strong>Recommended Action:</strong> {f.solution}
              </p>
            </div>
          ))}
        </div>
      )}

      {activeTab === 'statements' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="rounded-lg border border-border overflow-hidden">
            <div className="bg-muted/60 px-4 py-2.5 text-xs font-bold uppercase tracking-wider text-foreground">
              Income Statement ({data.startDate} to {data.endDate})
            </div>
            <div className="divide-y divide-border text-sm">
              {[
                ['Gross Sales Revenue', fs.totalRevenue, `${fs.invoiceCount} invoices`],
                ['Cash / MoMo / Bank Collections', fs.totalCollections, `${fs.paymentCount} receipts`],
                ['Cost of Materials & Purchases', -fs.totalPurchases, 'Direct cost'],
                ['Gross Profit', fs.grossProfit, ''],
                ['Total Operating Expenses', -fs.totalExpenses, `${fs.expenseCount} entries`],
                ['Payroll Gross Salaries & Wages', -fs.totalPayrollGross, `${fs.payrollRunCount} runs`],
                ['Bad Debt Written Off', -fs.totalBadDebt, ''],
              ].map(([label, val, note]) => (
                <div key={String(label)} className="flex items-center justify-between px-4 py-2.5">
                  <div>
                    <div className="font-medium text-foreground">{label}</div>
                    {note && <div className="text-[11px] text-muted-foreground">{note}</div>}
                  </div>
                  <div className="font-mono text-xs font-semibold tabular-nums">
                    {formatMoney(Number(val), currency)}
                  </div>
                </div>
              ))}
              <div className="flex items-center justify-between bg-primary/5 px-4 py-3 font-bold">
                <span>Net Profit / (Loss) → Retained Earnings</span>
                <span className={`font-mono tabular-nums ${fs.netProfit >= 0 ? 'text-emerald-700 dark:text-emerald-400' : 'text-destructive'}`}>
                  {formatMoney(fs.netProfit, currency)}
                </span>
              </div>
            </div>
          </div>

          <div className="rounded-lg border border-border overflow-hidden">
            <div className="bg-muted/60 px-4 py-2.5 text-xs font-bold uppercase tracking-wider text-foreground">
              Balance Sheet Carried Forward (Opening of {data.nextPeriodLabel})
            </div>
            <div className="divide-y divide-border text-sm">
              {[
                ['Cash, MoMo & Bank Liquidity', fs.closingCashBankMomo],
                ['Customer Receivables (Debtors)', fs.totalReceivables],
                ['Inventory & Stock Valuation', fs.totalInventoryValue],
                ['Staff Loans Receivable', fs.totalStaffLoans],
                ['Fixed Assets (Net Book Value)', fs.totalFixedAssetsNet],
              ].map(([label, val]) => (
                <div key={String(label)} className="flex items-center justify-between px-4 py-2">
                  <span className="text-foreground">{label}</span>
                  <span className="font-mono text-xs tabular-nums">{formatMoney(Number(val), currency)}</span>
                </div>
              ))}
              <div className="flex items-center justify-between bg-muted/40 px-4 py-2.5 font-semibold">
                <span>Total Assets B/F</span>
                <span className="font-mono text-xs tabular-nums">{formatMoney(fs.totalAssets, currency)}</span>
              </div>
              {[
                ['Supplier Payables / Unreceived', fs.totalPayables],
                ['PAYE & SSNIT Tax Due', fs.totalTaxOutstanding],
                ['Staff Savings Balances', fs.totalStaffSavings],
                ['Business Loans Outstanding', fs.totalLoansOutstanding],
              ].map(([label, val]) => (
                <div key={String(label)} className="flex items-center justify-between px-4 py-2">
                  <span className="text-foreground">{label}</span>
                  <span className="font-mono text-xs tabular-nums">{formatMoney(Number(val), currency)}</span>
                </div>
              ))}
              <div className="flex items-center justify-between bg-muted/40 px-4 py-2.5 font-semibold">
                <span>Total Liabilities B/F</span>
                <span className="font-mono text-xs tabular-nums">{formatMoney(fs.totalLiabilities, currency)}</span>
              </div>
              <div className="flex items-center justify-between bg-primary/5 px-4 py-3 font-bold">
                <span>Retained Earnings After Close (B/F)</span>
                <span className="font-mono text-xs tabular-nums text-primary">
                  {formatMoney(fs.retainedEarningsAfter, currency)}
                </span>
              </div>
              <div className="flex items-center justify-between bg-primary/10 px-4 py-3 font-bold">
                <span>Net Equity Carried Forward</span>
                <span className="font-mono text-xs tabular-nums">{formatMoney(fs.totalEquity, currency)}</span>
              </div>
            </div>
          </div>
        </div>
      )}

      {activeTab === 'ledger' && (
        <div className="rounded-lg border border-border overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-muted/60 text-left font-semibold text-muted-foreground">
              <tr>
                <th className="px-3 py-2.5">Code</th>
                <th className="px-3 py-2.5">Account Name</th>
                <th className="px-3 py-2.5">Type</th>
                <th className="px-3 py-2.5 text-right">Opening</th>
                <th className="px-3 py-2.5 text-right">Debits</th>
                <th className="px-3 py-2.5 text-right">Credits</th>
                <th className="px-3 py-2.5 text-right">Closing</th>
                <th className="px-3 py-2.5 text-right">Opening B/F</th>
                <th className="px-3 py-2.5 text-center">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {data.ledgerSnapshots.map((a) => (
                <tr key={a.code} className="hover:bg-muted/20">
                  <td className="px-3 py-2 font-mono font-semibold">{a.code}</td>
                  <td className="px-3 py-2 font-medium text-foreground">{a.name}</td>
                  <td className="px-3 py-2 uppercase text-[10px] font-semibold text-muted-foreground">{a.type}</td>
                  <td className="px-3 py-2 text-right font-mono tabular-nums">{formatMoney(a.openingBalance, currency)}</td>
                  <td className="px-3 py-2 text-right font-mono tabular-nums">{formatMoney(a.debitTotal, currency)}</td>
                  <td className="px-3 py-2 text-right font-mono tabular-nums">{formatMoney(a.creditTotal, currency)}</td>
                  <td className="px-3 py-2 text-right font-mono font-semibold tabular-nums">{formatMoney(a.closingBalance, currency)}</td>
                  <td className="px-3 py-2 text-right font-mono font-bold tabular-nums text-primary">
                    {formatMoney(a.broughtForwardBalance, currency)}
                  </td>
                  <td className="px-3 py-2 text-center">
                    <span
                      className={`inline-block rounded px-2 py-0.5 text-[10px] font-semibold ${
                        a.action === 'closed_to_retained_earnings'
                          ? 'bg-amber-500/15 text-amber-800 dark:text-amber-300'
                          : 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                      }`}
                    >
                      {a.action === 'closed_to_retained_earnings' ? 'Closed → 3100' : 'Carried Fwd'}
                    </span>
                  </td>
                </tr>
              ))}
              {data.ledgerSnapshots.length === 0 && (
                <tr>
                  <td colSpan={9} className="px-4 py-8 text-center text-muted-foreground">
                    No ledger accounts found.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}

      {activeTab === 'accounts' && (
        <div className="rounded-lg border border-border overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-muted/60 text-left font-semibold text-muted-foreground">
              <tr>
                <th className="px-3 py-2.5">Account Name</th>
                <th className="px-3 py-2.5">Kind</th>
                <th className="px-3 py-2.5">Provider</th>
                <th className="px-3 py-2.5">Account Number</th>
                <th className="px-3 py-2.5 text-right">Closing Balance</th>
                <th className="px-3 py-2.5 text-right">Brought Forward</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {data.moneyAccountSnapshots.map((m) => (
                <tr key={m.id}>
                  <td className="px-3 py-2.5 font-medium">{m.name}</td>
                  <td className="px-3 py-2.5 uppercase text-[10px] font-semibold text-muted-foreground">{m.kind}</td>
                  <td className="px-3 py-2.5">{m.provider || '—'}</td>
                  <td className="px-3 py-2.5 font-mono">{m.accountNumber || '—'}</td>
                  <td className="px-3 py-2.5 text-right font-mono tabular-nums">{formatMoney(m.closingBalance, currency)}</td>
                  <td className="px-3 py-2.5 text-right font-mono font-bold tabular-nums text-primary">
                    {formatMoney(m.broughtForwardBalance, currency)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {activeTab === 'partners' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="rounded-lg border border-border overflow-x-auto">
            <div className="bg-muted/60 px-4 py-2.5 text-xs font-bold uppercase tracking-wider">
              Customer Debtors Carried Forward ({data.debtorSnapshots.length})
            </div>
            <table className="w-full text-xs">
              <thead className="border-b border-border text-left text-muted-foreground">
                <tr>
                  <th className="px-3 py-2">Customer</th>
                  <th className="px-3 py-2 text-center">Invoices</th>
                  <th className="px-3 py-2 text-right">Balance B/F</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {data.debtorSnapshots.map((d) => (
                  <tr key={d.customerId}>
                    <td className="px-3 py-2">
                      <div className="font-medium">{d.customerName}</div>
                      {d.phone && <div className="text-[11px] text-muted-foreground">{d.phone}</div>}
                    </td>
                    <td className="px-3 py-2 text-center tabular-nums">{d.unpaidInvoices}</td>
                    <td className="px-3 py-2 text-right font-mono font-semibold tabular-nums">
                      {formatMoney(d.balance, currency)}
                    </td>
                  </tr>
                ))}
                {data.debtorSnapshots.length === 0 && (
                  <tr>
                    <td colSpan={3} className="px-3 py-6 text-center text-muted-foreground">
                      No unpaid customer balances.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          <div className="rounded-lg border border-border overflow-x-auto">
            <div className="bg-muted/60 px-4 py-2.5 text-xs font-bold uppercase tracking-wider">
              Supplier Activity &amp; Unreceived ({data.supplierSnapshots.length})
            </div>
            <table className="w-full text-xs">
              <thead className="border-b border-border text-left text-muted-foreground">
                <tr>
                  <th className="px-3 py-2">Supplier</th>
                  <th className="px-3 py-2 text-right">Paid Total</th>
                  <th className="px-3 py-2 text-right">Unreceived B/F</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {data.supplierSnapshots.map((s) => (
                  <tr key={s.supplierId}>
                    <td className="px-3 py-2">
                      <div className="font-medium">{s.supplierName}</div>
                      {s.phone && <div className="text-[11px] text-muted-foreground">{s.phone}</div>}
                    </td>
                    <td className="px-3 py-2 text-right font-mono tabular-nums">{formatMoney(s.paidAmount, currency)}</td>
                    <td className="px-3 py-2 text-right font-mono font-semibold tabular-nums">
                      {formatMoney(s.unreceivedAmount, currency)}
                    </td>
                  </tr>
                ))}
                {data.supplierSnapshots.length === 0 && (
                  <tr>
                    <td colSpan={3} className="px-3 py-6 text-center text-muted-foreground">
                      No supplier balances to carry forward.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {activeTab === 'inventory' && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="rounded-lg border border-border p-4 space-y-2 text-xs">
              <p className="font-bold uppercase tracking-wider text-muted-foreground">Statutory Taxes (PAYE &amp; SSNIT)</p>
              <div className="flex justify-between py-1 border-b border-border">
                <span>PAYE Liability / Paid</span>
                <span className="font-mono">{formatMoney(data.taxSnapshots.payeLiability, currency)} / {formatMoney(data.taxSnapshots.payePaid, currency)}</span>
              </div>
              <div className="flex justify-between py-1 font-semibold">
                <span>PAYE Outstanding B/F</span>
                <span className="font-mono text-primary">{formatMoney(data.taxSnapshots.payeOutstanding, currency)}</span>
              </div>
              <div className="flex justify-between py-1 border-b border-border pt-2">
                <span>SSNIT Liability / Paid</span>
                <span className="font-mono">{formatMoney(data.taxSnapshots.ssnitLiability, currency)} / {formatMoney(data.taxSnapshots.ssnitPaid, currency)}</span>
              </div>
              <div className="flex justify-between py-1 font-semibold">
                <span>SSNIT Outstanding B/F</span>
                <span className="font-mono text-primary">{formatMoney(data.taxSnapshots.ssnitOutstanding, currency)}</span>
              </div>
            </div>

            <div className="rounded-lg border border-border p-4 space-y-2 text-xs">
              <p className="font-bold uppercase tracking-wider text-muted-foreground">
                Active Business Loans ({data.loanSnapshots.length})
              </p>
              {data.loanSnapshots.map((l) => (
                <div key={l.id} className="flex items-center justify-between py-1.5 border-b border-border last:border-b-0">
                  <div>
                    <div className="font-semibold text-foreground">{l.lender}</div>
                    <div className="text-[11px] text-muted-foreground capitalize">{l.loanType.replace(/_/g, ' ')}</div>
                  </div>
                  <div className="text-right font-mono tabular-nums">
                    <div className="font-bold text-foreground">{formatMoney(l.balanceRemaining, currency)}</div>
                    <div className="text-[10px] text-muted-foreground">of {formatMoney(l.principal, currency)}</div>
                  </div>
                </div>
              ))}
              {data.loanSnapshots.length === 0 && (
                <p className="text-muted-foreground py-3">No active business loans.</p>
              )}
            </div>
          </div>

          <div className="rounded-lg border border-border overflow-x-auto">
            <div className="bg-muted/60 px-4 py-2.5 text-xs font-bold uppercase tracking-wider">
              Inventory Valuation B/F ({data.inventorySnapshots.length} item(s))
            </div>
            <table className="w-full text-xs">
              <thead className="border-b border-border text-left text-muted-foreground">
                <tr>
                  <th className="px-3 py-2">Item / SKU</th>
                  <th className="px-3 py-2 text-right">Qty</th>
                  <th className="px-3 py-2 text-right">Unit Cost</th>
                  <th className="px-3 py-2 text-right">Total Value</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {data.inventorySnapshots.map((s) => (
                  <tr key={s.id}>
                    <td className="px-3 py-2 font-medium">{s.name} <span className="text-muted-foreground font-mono">({s.sku})</span></td>
                    <td className="px-3 py-2 text-right tabular-nums">{s.quantityOnHand} {s.unit}</td>
                    <td className="px-3 py-2 text-right font-mono tabular-nums">{formatMoney(s.unitCost, currency)}</td>
                    <td className="px-3 py-2 text-right font-mono font-semibold tabular-nums">{formatMoney(s.totalValue, currency)}</td>
                  </tr>
                ))}
                {data.inventorySnapshots.length === 0 && (
                  <tr>
                    <td colSpan={4} className="px-3 py-6 text-center text-muted-foreground">No stock items recorded.</td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          {data.fixedAssetSnapshots.length > 0 && (
            <div className="rounded-lg border border-border overflow-x-auto">
              <div className="bg-muted/60 px-4 py-2.5 text-xs font-bold uppercase tracking-wider">
                Fixed Assets Net Book Value B/F ({data.fixedAssetSnapshots.length})
              </div>
              <table className="w-full text-xs">
                <thead className="border-b border-border text-left text-muted-foreground">
                  <tr>
                    <th className="px-3 py-2">Asset</th>
                    <th className="px-3 py-2">Category</th>
                    <th className="px-3 py-2 text-right">Cost</th>
                    <th className="px-3 py-2 text-right">Accum. Dep.</th>
                    <th className="px-3 py-2 text-right">Net Book Value</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {data.fixedAssetSnapshots.map((a) => (
                    <tr key={a.id}>
                      <td className="px-3 py-2 font-medium">{a.assetTag} — {a.name}</td>
                      <td className="px-3 py-2">{a.category}</td>
                      <td className="px-3 py-2 text-right font-mono tabular-nums">{formatMoney(a.purchaseCost, currency)}</td>
                      <td className="px-3 py-2 text-right font-mono tabular-nums">{formatMoney(a.accumulatedDepreciation, currency)}</td>
                      <td className="px-3 py-2 text-right font-mono font-bold tabular-nums text-primary">{formatMoney(a.netBookValue, currency)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export function YearEndClosePage() {
  const { workspace, activeBusiness, user, refreshWorkspace, toast } = useApp();
  const bizId = activeBusiness?.id || '';
  const currency = activeBusiness?.currency || 'GHS';
  const isCeo = user?.role === 'ceo';
  const currentYear = new Date().getUTCFullYear();

  const [mainTab, setMainTab] = useState<'close' | 'archive'>('close');
  const [periodType, setPeriodType] = useState<FiscalPeriodType>('annual');
  const [periodLabel, setPeriodLabel] = useState(`FY ${currentYear}`);
  const [startDate, setStartDate] = useState(`${currentYear}-01-01`);
  const [endDate, setEndDate] = useState(`${currentYear}-12-31`);
  const [nextPeriodLabel, setNextPeriodLabel] = useState(`FY ${currentYear + 1}`);
  const [nextPeriodStartDate, setNextPeriodStartDate] = useState(`${currentYear + 1}-01-01`);
  const [autoPostUnposted, setAutoPostUnposted] = useState(true);
  const [notes, setNotes] = useState('');
  const [acknowledgeCritical, setAcknowledgeCritical] = useState(false);

  const [preview, setPreview] = useState<FiscalPeriodClosePreview | null>(null);
  const [previewTab, setPreviewTab] = useState<PreviewTab>('audit');
  const [busyPreview, setBusyPreview] = useState(false);
  const [busyClose, setBusyClose] = useState(false);
  const [confirmModalOpen, setConfirmModalOpen] = useState(false);

  const [viewingRecord, setViewingRecord] = useState<FiscalPeriodClosingRecord | null>(null);
  const [viewingTab, setViewingTab] = useState<PreviewTab>('statements');
  const [reopenTarget, setReopenTarget] = useState<FiscalPeriodClosingRecord | null>(null);
  const [reopenReason, setReopenReason] = useState('');
  const [busyReopen, setBusyReopen] = useState(false);
  const [busyPdfId, setBusyPdfId] = useState<string | null>(null);

  const closedPeriods = useMemo(
    () =>
      (workspace?.fiscalPeriodClosings || [])
        .filter((c) => c.businessId === bizId)
        .slice()
        .sort((a, b) => (b.closedAt || '').localeCompare(a.closedAt || '')),
    [workspace?.fiscalPeriodClosings, bizId]
  );

  const applyPreset = (preset: 'full_year' | 'prev_year' | 'q1' | 'q2' | 'q3' | 'q4') => {
    setPreview(null);
    setAcknowledgeCritical(false);
    if (preset === 'full_year') {
      setPeriodType('annual');
      setPeriodLabel(`FY ${currentYear}`);
      setStartDate(`${currentYear}-01-01`);
      setEndDate(`${currentYear}-12-31`);
      setNextPeriodLabel(`FY ${currentYear + 1}`);
      setNextPeriodStartDate(`${currentYear + 1}-01-01`);
    } else if (preset === 'prev_year') {
      const y = currentYear - 1;
      setPeriodType('annual');
      setPeriodLabel(`FY ${y}`);
      setStartDate(`${y}-01-01`);
      setEndDate(`${y}-12-31`);
      setNextPeriodLabel(`FY ${currentYear}`);
      setNextPeriodStartDate(`${currentYear}-01-01`);
    } else if (preset === 'q1') {
      setPeriodType('period');
      setPeriodLabel(`Q1 ${currentYear}`);
      setStartDate(`${currentYear}-01-01`);
      setEndDate(`${currentYear}-03-31`);
      setNextPeriodLabel(`Q2 ${currentYear}`);
      setNextPeriodStartDate(`${currentYear}-04-01`);
    } else if (preset === 'q2') {
      setPeriodType('period');
      setPeriodLabel(`Q2 ${currentYear}`);
      setStartDate(`${currentYear}-04-01`);
      setEndDate(`${currentYear}-06-30`);
      setNextPeriodLabel(`Q3 ${currentYear}`);
      setNextPeriodStartDate(`${currentYear}-07-01`);
    } else if (preset === 'q3') {
      setPeriodType('period');
      setPeriodLabel(`Q3 ${currentYear}`);
      setStartDate(`${currentYear}-07-01`);
      setEndDate(`${currentYear}-09-30`);
      setNextPeriodLabel(`Q4 ${currentYear}`);
      setNextPeriodStartDate(`${currentYear}-10-01`);
    } else {
      setPeriodType('period');
      setPeriodLabel(`Q4 ${currentYear}`);
      setStartDate(`${currentYear}-10-01`);
      setEndDate(`${currentYear}-12-31`);
      setNextPeriodLabel(`Q1 ${currentYear + 1}`);
      setNextPeriodStartDate(`${currentYear + 1}-01-01`);
    }
  };

  async function runPreview() {
    if (!bizId) return;
    if (startDate > endDate) {
      toast('Start date must be on or before end date.', 'error');
      return;
    }
    setBusyPreview(true);
    setAcknowledgeCritical(false);
    try {
      const res = await api.previewFiscalPeriodClose({
        businessId: bizId,
        periodType,
        periodLabel: periodLabel.trim() || `FY ${endDate.slice(0, 4)}`,
        startDate,
        endDate,
        nextPeriodLabel: nextPeriodLabel.trim() || `FY ${nextPeriodStartDate.slice(0, 4)}`,
        nextPeriodStartDate: nextPeriodStartDate || nextDayIso(endDate),
      });
      setPreview(res);
      setPreviewTab('audit');
      toast(`Pre-close audit complete — Health Score: ${res.auditReport.healthScore}/100.`);
    } catch (err) {
      toast((err as Error).message, 'error');
    } finally {
      setBusyPreview(false);
    }
  }

  async function executeClose() {
    if (!bizId || !preview) return;
    setBusyClose(true);
    try {
      const rec = await api.closeFiscalPeriod({
        businessId: bizId,
        periodType,
        periodLabel: preview.periodLabel,
        startDate: preview.startDate,
        endDate: preview.endDate,
        nextPeriodLabel: preview.nextPeriodLabel,
        nextPeriodStartDate: preview.nextPeriodStartDate,
        notes: notes.trim(),
        autoPostUnposted,
        acknowledgeCritical,
      });
      await refreshWorkspace();
      setConfirmModalOpen(false);
      setPreview(null);
      setNotes('');
      setAcknowledgeCritical(false);
      setViewingRecord(rec);
      setViewingTab('statements');
      setMainTab('archive');
      toast(
        `${rec.periodLabel} closed (${rec.reportRef}). All balances carried forward into ${rec.nextPeriodLabel}!`
      );
    } catch (err) {
      toast((err as Error).message, 'error');
    } finally {
      setBusyClose(false);
    }
  }

  async function confirmReopen(e: React.FormEvent) {
    e.preventDefault();
    if (!reopenTarget || !reopenReason.trim()) return;
    setBusyReopen(true);
    try {
      await api.reopenFiscalPeriod(reopenTarget.id, reopenReason.trim());
      await refreshWorkspace();
      setReopenTarget(null);
      setReopenReason('');
      toast('Accounting period reopened. Historical report remains archived.');
    } catch (err) {
      toast((err as Error).message, 'error');
    } finally {
      setBusyReopen(false);
    }
  }

  async function exportPdf(rec: FiscalPeriodClosingRecord) {
    setBusyPdfId(rec.id);
    try {
      await downloadFiscalClosePdf({
        record: rec,
        business: activeBusiness,
        allBusinesses: workspace?.businesses,
      });
      toast(`Downloaded ${rec.reportRef}.pdf`);
    } catch (err) {
      toast((err as Error).message || 'Could not generate PDF report.', 'error');
    } finally {
      setBusyPdfId(null);
    }
  }

  if (!isCeo) {
    return (
      <div className="max-w-2xl mx-auto py-16 px-4 text-center space-y-3">
        <div className="mx-auto flex size-12 items-center justify-center rounded-full bg-amber-500/15 text-amber-700">
          <Lock className="size-6" />
        </div>
        <h1 className="text-xl font-semibold">Administrator Access Required</h1>
        <p className="text-sm text-muted-foreground">
          Only the CEO / Administrator can run year-end audits, close accounting periods, bring balances forward into a new financial year, and download closing packs.
        </p>
      </div>
    );
  }

  const criticalCount = preview?.auditReport.summary.critical ?? 0;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight flex items-center gap-2">
            <CalendarCheck className="size-6 text-primary" />
            Year-End &amp; Period Close
          </h1>
          <p className="text-sm text-muted-foreground">
            Run a full system audit, close {activeBusiness?.name || 'the business'}&apos;s accounting year or period, bring all permanent balances forward into the new year, and generate detailed PDF &amp; CSV closing packs.
          </p>
        </div>
        <div className="flex items-center gap-2 rounded-lg border border-border bg-card p-1">
          <button
            type="button"
            onClick={() => setMainTab('close')}
            className={`inline-flex items-center gap-1.5 rounded-md px-3.5 py-2 text-xs font-semibold cursor-pointer ${
              mainTab === 'close' ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:text-foreground'
            }`}
          >
            <CalendarCheck className="size-3.5" />
            Close Year / Period
          </button>
          <button
            type="button"
            onClick={() => setMainTab('archive')}
            className={`inline-flex items-center gap-1.5 rounded-md px-3.5 py-2 text-xs font-semibold cursor-pointer ${
              mainTab === 'archive' ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:text-foreground'
            }`}
          >
            <Archive className="size-3.5" />
            Closed Reports ({closedPeriods.length})
          </button>
        </div>
      </div>

      {mainTab === 'close' && (
        <div className="space-y-6">
          {/* Setup Card */}
          <div className="rounded-xl border border-border bg-card p-5 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-semibold">1. Select Accounting Year or Period</h2>
                <p className="text-xs text-muted-foreground">
                  Income &amp; Expense accounts will close into Retained Earnings (3100) and reset to 0.00. All Assets, Liabilities, Equity, Cash/MoMo/Bank, Debtors, Inventory, Assets &amp; Loans carry forward automatically.
                </p>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {[
                  { id: 'prev_year', label: `FY ${currentYear - 1}` },
                  { id: 'full_year', label: `FY ${currentYear}` },
                  { id: 'q1', label: 'Q1' },
                  { id: 'q2', label: 'Q2' },
                  { id: 'q3', label: 'Q3' },
                  { id: 'q4', label: 'Q4' },
                ].map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => applyPreset(p.id as Parameters<typeof applyPreset>[0])}
                    className="rounded-md border border-border bg-background px-2.5 py-1 text-xs font-medium hover:bg-muted cursor-pointer"
                  >
                    {p.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-semibold text-foreground mb-1">Close Type</label>
                <select
                  value={periodType}
                  onChange={(e) => setPeriodType(e.target.value as FiscalPeriodType)}
                  className="w-full h-10 rounded-md border border-border bg-background px-3 text-sm"
                >
                  <option value="annual">Accounting Year (Annual Close)</option>
                  <option value="period">Interim Period (Month / Quarter)</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-foreground mb-1">Closing Period Label</label>
                <input
                  type="text"
                  value={periodLabel}
                  onChange={(e) => setPeriodLabel(e.target.value)}
                  placeholder="e.g. FY 2026"
                  className="w-full h-10 rounded-md border border-border bg-background px-3 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-foreground mb-1">New Period / Year Label</label>
                <input
                  type="text"
                  value={nextPeriodLabel}
                  onChange={(e) => setNextPeriodLabel(e.target.value)}
                  placeholder="e.g. FY 2027"
                  className="w-full h-10 rounded-md border border-border bg-background px-3 text-sm"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-semibold text-foreground mb-1">Period Start Date</label>
                <input
                  type="date"
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                  className="w-full h-10 rounded-md border border-border bg-background px-3 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-foreground mb-1">Period End Date</label>
                <input
                  type="date"
                  value={endDate}
                  onChange={(e) => {
                    const v = e.target.value;
                    setEndDate(v);
                    if (v) setNextPeriodStartDate(nextDayIso(v));
                  }}
                  className="w-full h-10 rounded-md border border-border bg-background px-3 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-foreground mb-1">New Period Start Date</label>
                <input
                  type="date"
                  value={nextPeriodStartDate}
                  onChange={(e) => setNextPeriodStartDate(e.target.value)}
                  className="w-full h-10 rounded-md border border-border bg-background px-3 text-sm"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-start">
              <div>
                <label className="block text-xs font-semibold text-foreground mb-1">Management Closing Notes (Optional)</label>
                <textarea
                  rows={2}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Notes on year-end adjustments, stock count variance, dividends, or auditor remarks…"
                  className="w-full rounded-md border border-border bg-background px-3 py-2 text-sm"
                />
              </div>
              <div className="space-y-3 pt-1 md:pt-5">
                <label className="flex items-start gap-2.5 text-xs text-foreground cursor-pointer">
                  <input
                    type="checkbox"
                    checked={autoPostUnposted}
                    onChange={(e) => setAutoPostUnposted(e.target.checked)}
                    className="mt-0.5 size-4 rounded border-border accent-primary"
                  />
                  <span>
                    <strong>Auto-post unposted operational records</strong> (invoices, receipts, expenses &amp; payroll) to the General Journal before closing.
                  </span>
                </label>
                <button
                  type="button"
                  disabled={busyPreview}
                  onClick={() => void runPreview()}
                  className="inline-flex h-11 items-center gap-2 rounded-md bg-primary px-5 text-sm font-semibold text-primary-foreground hover:opacity-95 disabled:opacity-60 cursor-pointer"
                >
                  {busyPreview ? <RefreshCw className="size-4 animate-spin" /> : <FileSearch className="size-4" />}
                  {busyPreview ? 'Running Audit & Preview…' : 'Run Pre-Close Audit & Preview'}
                </button>
              </div>
            </div>
          </div>

          {/* Preview Section */}
          {preview && (
            <div className="rounded-xl border border-primary/30 bg-card p-5 space-y-5">
              <div className="flex flex-wrap items-start justify-between gap-4 border-b border-border pb-4">
                <div>
                  <div className="text-xs font-bold uppercase tracking-wider text-primary flex items-center gap-1.5">
                    <ShieldCheck className="size-4" />
                    Pre-Close Audit &amp; Carry-Forward Preview
                  </div>
                  <h2 className="text-lg font-semibold mt-0.5">
                    {preview.periodLabel} ({preview.startDate} to {preview.endDate}) <ArrowRight className="inline size-4 mx-1 text-muted-foreground" /> {preview.nextPeriodLabel}
                  </h2>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    Unposted transactions: <strong>{preview.unpostedCounts.total}</strong> ({preview.unpostedCounts.invoices} invoices, {preview.unpostedCounts.payments} receipts, {preview.unpostedCounts.expenses} expenses, {preview.unpostedCounts.payrollRuns} payroll runs)
                  </p>
                </div>
                <div className="flex items-center gap-3">
                  <div className="text-right">
                    <div className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                      System Health Score
                    </div>
                    <div
                      className={`text-2xl font-bold tabular-nums ${
                        preview.auditReport.healthScore >= 80
                          ? 'text-emerald-600'
                          : preview.auditReport.healthScore >= 55
                            ? 'text-amber-600'
                            : 'text-destructive'
                      }`}
                    >
                      {preview.auditReport.healthScore} / 100
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => downloadCsv(preview, currency)}
                    className="inline-flex h-9 items-center gap-1.5 rounded-md border border-border px-3 text-xs font-medium hover:bg-muted cursor-pointer"
                  >
                    <FileSpreadsheet className="size-3.5" />
                    Preview CSV
                  </button>
                </div>
              </div>

              {/* KPI Strip */}
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                {[
                  { label: 'Total Revenue', val: formatMoney(preview.financialSummary.totalRevenue, currency), sub: `${preview.financialSummary.invoiceCount} invoices` },
                  { label: 'Net Profit / (Loss)', val: formatMoney(preview.financialSummary.netProfit, currency), sub: `${preview.financialSummary.profitMarginPct}% margin` },
                  { label: 'Closing Liquidity B/F', val: formatMoney(preview.financialSummary.closingCashBankMomo, currency), sub: 'Cash + MoMo + Bank' },
                  { label: 'Retained Earnings B/F', val: formatMoney(preview.financialSummary.retainedEarningsAfter, currency), sub: `Prev: ${formatMoney(preview.financialSummary.retainedEarningsBefore, currency)}` },
                  { label: 'Total Assets B/F', val: formatMoney(preview.financialSummary.totalAssets, currency), sub: `Inv: ${formatMoney(preview.financialSummary.totalInventoryValue, currency)}` },
                  { label: 'Receivables B/F', val: formatMoney(preview.financialSummary.totalReceivables, currency), sub: `${preview.debtorSnapshots.length} debtor(s)` },
                  { label: 'Total Liabilities B/F', val: formatMoney(preview.financialSummary.totalLiabilities, currency), sub: `Loans: ${formatMoney(preview.financialSummary.totalLoansOutstanding, currency)}` },
                  { label: 'Audit Summary', val: `${preview.auditReport.summary.pass} Passed`, sub: `${preview.auditReport.summary.critical} critical · ${preview.auditReport.summary.warning} warnings` },
                ].map((k) => (
                  <div key={k.label} className="rounded-lg border border-border bg-muted/25 p-3">
                    <div className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                      {k.label}
                    </div>
                    <div className="text-base font-bold font-mono tabular-nums mt-1">{k.val}</div>
                    <div className="text-[11px] text-muted-foreground mt-0.5">{k.sub}</div>
                  </div>
                ))}
              </div>

              <SnapshotDetailTabs
                data={preview}
                currency={currency}
                activeTab={previewTab}
                setActiveTab={setPreviewTab}
              />

              {/* Close action footer */}
              <div className="rounded-lg border border-border bg-muted/35 p-4 flex flex-wrap items-center justify-between gap-4">
                <div className="space-y-1.5 flex-1 min-w-[260px]">
                  {criticalCount > 0 ? (
                    <label className="flex items-start gap-2 text-xs text-destructive cursor-pointer">
                      <input
                        type="checkbox"
                        checked={acknowledgeCritical}
                        onChange={(e) => setAcknowledgeCritical(e.target.checked)}
                        className="mt-0.5 size-4 accent-destructive"
                      />
                      <span>
                        <strong>{criticalCount} critical audit issue(s) detected.</strong> I have reviewed them and authorize closing {preview.periodLabel} anyway.
                      </span>
                    </label>
                  ) : (
                    <p className="text-xs text-emerald-700 dark:text-emerald-400 font-medium flex items-center gap-1.5">
                      <CheckCircle2 className="size-4 shrink-0" />
                      Audit cleared with zero critical blockers. Ready to close {preview.periodLabel} and begin {preview.nextPeriodLabel}.
                    </p>
                  )}
                </div>
                <button
                  type="button"
                  disabled={criticalCount > 0 && !acknowledgeCritical}
                  onClick={() => setConfirmModalOpen(true)}
                  className="inline-flex h-11 items-center gap-2 rounded-md bg-emerald-600 px-5 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-50 cursor-pointer"
                >
                  <Lock className="size-4" />
                  Close Period, Bring Balances Forward &amp; Start {preview.nextPeriodLabel}
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {mainTab === 'archive' && (
        <div className="rounded-xl border border-border bg-card overflow-x-auto">
          {closedPeriods.length === 0 ? (
            <div className="py-14 px-6 text-center space-y-2">
              <Archive className="mx-auto size-10 text-muted-foreground/50" />
              <p className="text-sm font-semibold">No closed accounting periods yet</p>
              <p className="text-xs text-muted-foreground">
                Use the Close Year / Period tab to run an audit, carry closing balances forward, and archive your first official report pack.
              </p>
            </div>
          ) : (
            <table className="w-full text-sm">
              <thead className="border-b border-border bg-muted/50 text-left text-xs font-semibold text-muted-foreground">
                <tr>
                  <th className="px-4 py-3">Report Ref</th>
                  <th className="px-4 py-3">Period</th>
                  <th className="px-4 py-3">New Period</th>
                  <th className="px-4 py-3 text-right">Net Profit</th>
                  <th className="px-4 py-3 text-right">Retained Earnings B/F</th>
                  <th className="px-4 py-3 text-center">Audit Score</th>
                  <th className="px-4 py-3 text-center">Status</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border text-xs">
                {closedPeriods.map((rec) => (
                  <tr key={rec.id} className="hover:bg-muted/20">
                    <td className="px-4 py-3">
                      <div className="font-mono font-semibold text-foreground">{rec.reportRef}</div>
                      <div className="text-[11px] text-muted-foreground">{formatDateTime(rec.closedAt)}</div>
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-semibold text-foreground">{rec.periodLabel}</div>
                      <div className="text-[11px] text-muted-foreground">
                        {rec.startDate} → {rec.endDate} ({rec.periodType === 'annual' ? 'Annual' : 'Period'})
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-medium">{rec.nextPeriodLabel}</div>
                      <div className="text-[11px] text-muted-foreground">From {rec.nextPeriodStartDate}</div>
                    </td>
                    <td className={`px-4 py-3 text-right font-mono font-semibold tabular-nums ${rec.financialSummary.netProfit >= 0 ? 'text-emerald-700 dark:text-emerald-400' : 'text-destructive'}`}>
                      {formatMoney(rec.financialSummary.netProfit, currency)}
                    </td>
                    <td className="px-4 py-3 text-right font-mono font-semibold tabular-nums text-primary">
                      {formatMoney(rec.financialSummary.retainedEarningsAfter, currency)}
                    </td>
                    <td className="px-4 py-3 text-center font-bold tabular-nums">
                      {rec.auditReport.healthScore}/100
                    </td>
                    <td className="px-4 py-3 text-center">
                      <span
                        className={`inline-block rounded px-2 py-0.5 text-[10px] font-bold uppercase ${
                          rec.status === 'closed'
                            ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                            : 'bg-amber-500/15 text-amber-800 dark:text-amber-300'
                        }`}
                      >
                        {rec.status}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex items-center justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            setViewingRecord(rec);
                            setViewingTab('statements');
                          }}
                          className="inline-flex h-8 items-center gap-1 rounded border border-border px-2.5 text-xs font-medium hover:bg-muted cursor-pointer"
                        >
                          <Eye className="size-3.5" />
                          View
                        </button>
                        <button
                          type="button"
                          disabled={busyPdfId === rec.id}
                          onClick={() => void exportPdf(rec)}
                          className="inline-flex h-8 items-center gap-1 rounded bg-primary px-2.5 text-xs font-semibold text-primary-foreground hover:opacity-95 disabled:opacity-60 cursor-pointer"
                        >
                          <Download className="size-3.5" />
                          {busyPdfId === rec.id ? 'PDF…' : 'PDF'}
                        </button>
                        <button
                          type="button"
                          onClick={() => downloadCsv(rec, currency)}
                          className="inline-flex h-8 items-center gap-1 rounded border border-border px-2.5 text-xs font-medium hover:bg-muted cursor-pointer"
                          title="Export CSV"
                        >
                          <FileSpreadsheet className="size-3.5" />
                        </button>
                        {rec.status === 'closed' && (
                          <button
                            type="button"
                            onClick={() => {
                              setReopenTarget(rec);
                              setReopenReason('');
                            }}
                            className="inline-flex h-8 items-center gap-1 rounded border border-amber-500/40 px-2.5 text-xs font-medium text-amber-800 dark:text-amber-300 hover:bg-amber-500/10 cursor-pointer"
                            title="Reopen Period"
                          >
                            <RotateCcw className="size-3.5" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}

      {/* Final Confirmation Modal */}
      {confirmModalOpen && preview && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-lg rounded-xl border border-border bg-card p-6 shadow-xl space-y-4">
            <div className="flex items-start justify-between gap-2">
              <h3 className="text-lg font-semibold">Confirm Year-End / Period Close</h3>
              <button
                type="button"
                onClick={() => setConfirmModalOpen(false)}
                className="rounded p-1 hover:bg-muted cursor-pointer"
              >
                <X className="size-4" />
              </button>
            </div>
            <p className="text-sm text-muted-foreground">
              You are about to close <strong>{preview.periodLabel}</strong> ({preview.startDate} to {preview.endDate}) for <strong>{activeBusiness?.name}</strong> and begin <strong>{preview.nextPeriodLabel}</strong> ({preview.nextPeriodStartDate}).
            </p>
            <ul className="space-y-1.5 text-xs text-foreground list-disc pl-5">
              <li>
                {autoPostUnposted ? 'Unposted operational entries will be auto-posted to the General Journal first.' : 'Unposted operational entries will NOT be auto-posted.'}
              </li>
              <li>All Income &amp; Expense ledger accounts will close into <strong>3100 Retained Earnings</strong> and reset to <strong>0.00</strong> for {preview.nextPeriodLabel}.</li>
              <li>All Assets, Liabilities, Equity, Cash/MoMo/Bank, Debtors, Inventory, Fixed Assets &amp; Loans will be brought forward as opening balances.</li>
              <li>An immutable Closing Report &amp; Full System Audit snapshot will be saved permanently.</li>
            </ul>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setConfirmModalOpen(false)}
                className="h-10 rounded-md border border-border px-4 text-sm font-medium hover:bg-muted cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={busyClose}
                onClick={() => void executeClose()}
                className="inline-flex h-10 items-center gap-2 rounded-md bg-emerald-600 px-5 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-60 cursor-pointer"
              >
                {busyClose ? <RefreshCw className="size-4 animate-spin" /> : <Lock className="size-4" />}
                {busyClose ? 'Closing & Carrying Forward…' : 'Confirm & Close Period'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Full Report Viewer Modal */}
      {viewingRecord && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-3 sm:p-6">
          <div className="flex max-h-[92vh] w-full max-w-5xl flex-col rounded-xl border border-border bg-card shadow-2xl overflow-hidden">
            <div className="flex flex-wrap items-start justify-between gap-3 border-b border-border px-5 py-4 bg-muted/30">
              <div>
                <div className="flex items-center gap-2">
                  <span className="font-mono text-xs font-bold text-primary">{viewingRecord.reportRef}</span>
                  <span className={`rounded px-2 py-0.5 text-[10px] font-bold uppercase ${viewingRecord.status === 'closed' ? 'bg-emerald-500/15 text-emerald-700' : 'bg-amber-500/15 text-amber-800'}`}>
                    {viewingRecord.status}
                  </span>
                </div>
                <h3 className="text-lg font-semibold mt-0.5">
                  {viewingRecord.businessName} — {viewingRecord.periodLabel} Closing Report
                </h3>
                <p className="text-xs text-muted-foreground">
                  {viewingRecord.startDate} to {viewingRecord.endDate} · Closed by {viewingRecord.closedBy} on {formatDateTime(viewingRecord.closedAt)} · Audit Score: {viewingRecord.auditReport.healthScore}/100
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={busyPdfId === viewingRecord.id}
                  onClick={() => void exportPdf(viewingRecord)}
                  className="inline-flex h-9 items-center gap-1.5 rounded-md bg-primary px-3.5 text-xs font-semibold text-primary-foreground hover:opacity-95 disabled:opacity-60 cursor-pointer"
                >
                  <Download className="size-3.5" />
                  {busyPdfId === viewingRecord.id ? 'Generating PDF…' : 'Download Branded PDF Pack'}
                </button>
                <button
                  type="button"
                  onClick={() => downloadCsv(viewingRecord, currency)}
                  className="inline-flex h-9 items-center gap-1.5 rounded-md border border-border px-3 text-xs font-medium hover:bg-muted cursor-pointer"
                >
                  <FileSpreadsheet className="size-3.5" />
                  Export CSV
                </button>
                <button
                  type="button"
                  onClick={() => setViewingRecord(null)}
                  className="rounded-md p-1.5 hover:bg-muted cursor-pointer"
                >
                  <X className="size-5" />
                </button>
              </div>
            </div>
            <div className="flex-1 overflow-y-auto p-5 space-y-5">
              {viewingRecord.status === 'reopened' && (
                <div className="rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-xs">
                  <strong>Reopened by {viewingRecord.reopenedBy}</strong> on {formatDateTime(viewingRecord.reopenedAt || '')} — Reason: {viewingRecord.reopenReason}
                </div>
              )}
              <div className="rounded-lg border border-border bg-muted/25 px-4 py-2.5 text-xs text-muted-foreground">
                Auto-posted operational vouchers: <strong>{viewingRecord.autoPostedJournalsCount}</strong> · Closing vouchers posted: <strong>{viewingRecord.closingJournalEntryIds.length}</strong> · Opening balance b/f vouchers created for {viewingRecord.nextPeriodLabel}: <strong>{viewingRecord.openingJournalEntryIds.length}</strong>
              </div>
              <SnapshotDetailTabs
                data={viewingRecord}
                currency={currency}
                activeTab={viewingTab}
                setActiveTab={setViewingTab}
              />
              {viewingRecord.notes && (
                <div className="rounded-lg border border-border bg-muted/20 p-3.5 text-xs">
                  <div className="font-bold uppercase tracking-wider text-muted-foreground mb-1">Management Closing Notes</div>
                  <p className="whitespace-pre-line text-foreground">{viewingRecord.notes}</p>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Reopen Period Modal */}
      {reopenTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <form onSubmit={confirmReopen} className="w-full max-w-md rounded-xl border border-border bg-card p-6 shadow-xl space-y-4">
            <h3 className="text-lg font-semibold">Reopen {reopenTarget.periodLabel}</h3>
            <p className="text-xs text-muted-foreground">
              This will mark <strong>{reopenTarget.reportRef}</strong> as reopened in the audit trail while preserving the original report snapshot. Provide a clear reason below.
            </p>
            <div>
              <label className="block text-xs font-semibold mb-1">Reason for reopening *</label>
              <textarea
                required
                rows={3}
                value={reopenReason}
                onChange={(e) => setReopenReason(e.target.value)}
                placeholder="e.g. Late audit adjustment received for supplier invoice…"
                className="w-full rounded-md border border-border bg-background px-3 py-2 text-sm"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setReopenTarget(null)}
                className="h-10 rounded-md border border-border px-4 text-sm font-medium hover:bg-muted cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={busyReopen || !reopenReason.trim()}
                className="h-10 rounded-md bg-amber-600 px-5 text-sm font-semibold text-white hover:bg-amber-700 disabled:opacity-60 cursor-pointer"
              >
                {busyReopen ? 'Reopening…' : 'Confirm Reopen'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
