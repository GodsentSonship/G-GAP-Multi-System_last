import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Download,
  Eye,
  Lock,
  Pencil,
  Printer,
  ShieldCheck,
  X,
} from 'lucide-react';
import { formatDate, formatDateTime, formatMoney } from '../lib/format';
import { entryFlowBadge, entryTypeLabel } from './DailyClosingDaybook';
import type { DailyClosingChannel, DailyClosingRecord } from '../types/ggap';

const round2 = (n: number) => Math.round(n * 100) / 100;

interface DailyClosingHistoryProps {
  isCeo: boolean;
  currency: string;
  today: string;
  closings: DailyClosingRecord[];
  busy: boolean;
  viewingClosing: DailyClosingRecord | null;
  onSetViewingClosing: (c: DailyClosingRecord | null) => void;
  onStartEdit: (c: DailyClosingRecord) => void;
  onApprove: (c: DailyClosingRecord) => void;
  onExportCsv: (c: DailyClosingRecord) => void;
  onExportPdf: (c: DailyClosingRecord) => void;
  onExportAllCsv: () => void;
  onAddAdjustment: (
    closingId: string,
    payload: {
      channel: DailyClosingChannel;
      moneyAccountId?: string;
      amount: number;
      reason: string;
      reference?: string;
    }
  ) => Promise<void>;
}

export function DailyClosingHistory({
  isCeo,
  currency,
  today,
  closings,
  busy,
  viewingClosing,
  onSetViewingClosing,
  onStartEdit,
  onApprove,
  onExportCsv,
  onExportPdf,
  onExportAllCsv,
  onAddAdjustment,
}: DailyClosingHistoryProps) {
  const [filterMode, setFilterMode] = useState<'all' | 'date' | 'month' | 'quarter' | 'year'>('all');
  const [filterDate, setFilterDate] = useState(today);
  const [filterMonth, setFilterMonth] = useState(today.slice(0, 7));
  const [filterQuarter, setFilterQuarter] = useState(
    `${today.slice(0, 4)}-Q${Math.floor(Number(today.slice(5, 7)) / 3.01) + 1}`
  );
  const [filterYear, setFilterYear] = useState(today.slice(0, 4));
  const [showRollup, setShowRollup] = useState(false);

  const [adjChannel, setAdjChannel] = useState<DailyClosingChannel>('cash');
  const [adjAmount, setAdjAmount] = useState('');
  const [adjReason, setAdjReason] = useState('');
  const [adjRef, setAdjRef] = useState('');
  const [adjBusy, setAdjBusy] = useState(false);

  const filteredClosings = useMemo(() => {
    if (!isCeo || filterMode === 'all') return closings;
    return closings.filter((c) => {
      const d = c.closingDate || '';
      if (filterMode === 'date') return d === filterDate;
      if (filterMode === 'month') return d.startsWith(filterMonth);
      if (filterMode === 'year') return d.startsWith(filterYear);
      if (filterMode === 'quarter') {
        const [yr, qStr] = filterQuarter.split('-Q');
        const q = Number(qStr);
        if (!d.startsWith(`${yr}-`) || !Number.isFinite(q)) return false;
        const m = Number(d.slice(5, 7));
        return Math.floor((m - 1) / 3) + 1 === q;
      }
      return true;
    });
  }, [closings, isCeo, filterMode, filterDate, filterMonth, filterQuarter, filterYear]);

  const periodTotals = useMemo(() => {
    let receipts = 0;
    let expenses = 0;
    let deposits = 0;
    let netVar = 0;
    for (const c of filteredClosings) {
      receipts += Number(c.totalReceiptsToday || 0);
      expenses += Number(c.totalExpensesToday ?? c.officeExpensesTotal ?? 0);
      deposits +=
        Number(c.cashDepositsToBank || 0) +
        Number(c.momoDepositsToBank || 0) +
        Number(c.cashDepositsToMomo || 0);
      netVar +=
        Number(c.cashVariance || 0) +
        Number(c.momoVariance || 0) +
        Number(c.bankVariance || 0);
    }
    return {
      count: filteredClosings.length,
      receipts: round2(receipts),
      expenses: round2(expenses),
      deposits: round2(deposits),
      netVar: round2(netVar),
    };
  }, [filteredClosings]);

  const rollup = useMemo(() => {
    const byMonth = new Map<string, { label: string; days: number; receipts: number; variance: number }>();
    const byYear = new Map<string, { label: string; days: number; receipts: number; variance: number }>();
    for (const c of closings) {
      const mKey = (c.closingDate || '').slice(0, 7) || 'Unknown';
      const yKey = (c.closingDate || '').slice(0, 4) || 'Unknown';
      const v = round2((c.cashVariance || 0) + (c.momoVariance || 0) + (c.bankVariance || 0));
      const mRow = byMonth.get(mKey) || { label: mKey, days: 0, receipts: 0, variance: 0 };
      mRow.days += 1;
      mRow.receipts = round2(mRow.receipts + Number(c.totalReceiptsToday || 0));
      mRow.variance = round2(mRow.variance + v);
      byMonth.set(mKey, mRow);
      const yRow = byYear.get(yKey) || { label: yKey, days: 0, receipts: 0, variance: 0 };
      yRow.days += 1;
      yRow.receipts = round2(yRow.receipts + Number(c.totalReceiptsToday || 0));
      yRow.variance = round2(yRow.variance + v);
      byYear.set(yKey, yRow);
    }
    return {
      months: Array.from(byMonth.values()).sort((a, b) => b.label.localeCompare(a.label)),
      years: Array.from(byYear.values()).sort((a, b) => b.label.localeCompare(a.label)),
    };
  }, [closings]);

  async function submitAdjustment(e: React.FormEvent) {
    e.preventDefault();
    if (!viewingClosing) return;
    setAdjBusy(true);
    try {
      await onAddAdjustment(viewingClosing.id, {
        channel: adjChannel,
        amount: round2(Number(adjAmount || 0)),
        reason: adjReason.trim(),
        reference: adjRef.trim() || undefined,
      });
      setAdjAmount('');
      setAdjReason('');
      setAdjRef('');
    } finally {
      setAdjBusy(false);
    }
  }

  return (
    <>
      <section className="rounded-xl border border-border bg-card overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-5 py-4">
          <div>
            <h2 className="text-base font-bold text-foreground">Previous Closed Days</h2>
            {!isCeo && closings.length > 0 && (
              <p className="text-[11px] text-muted-foreground">
                Closed days are locked and visible only to the CEO / Administrator.
              </p>
            )}
          </div>
          {isCeo && closings.length > 0 && (
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setShowRollup((v) => !v)}
                className="inline-flex items-center gap-1.5 rounded-md border border-border bg-background px-3 py-1.5 text-xs font-medium hover:bg-secondary cursor-pointer"
              >
                {showRollup ? 'Hide' : 'Monthly / Annual'} Summary
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-1.5 rounded-md border border-border bg-background px-3 py-1.5 text-xs font-medium hover:bg-secondary cursor-pointer"
              >
                <Printer className="size-3.5" />
                Print
              </button>
              <button
                type="button"
                onClick={onExportAllCsv}
                className="inline-flex items-center gap-1.5 rounded-md border border-border bg-background px-3 py-1.5 text-xs font-medium hover:bg-secondary cursor-pointer"
              >
                <Download className="size-3.5" />
                CSV
              </button>
            </div>
          )}
        </div>

        {isCeo && closings.length > 0 && (
          <div className="border-b border-border bg-muted/20 px-5 py-3 space-y-3 text-xs">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-semibold text-muted-foreground mr-1">Filter:</span>
              {(['all', 'date', 'month', 'quarter', 'year'] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setFilterMode(m)}
                  className={`rounded-md px-2.5 py-1 text-xs font-medium capitalize cursor-pointer ${
                    filterMode === m
                      ? 'bg-primary text-primary-foreground'
                      : 'border border-border bg-background text-foreground hover:bg-secondary'
                  }`}
                >
                  {m}
                </button>
              ))}
              {filterMode === 'date' && (
                <input
                  type="date"
                  value={filterDate}
                  onChange={(e) => setFilterDate(e.target.value)}
                  className="h-8 rounded-md border border-input bg-background px-2 text-xs"
                />
              )}
              {filterMode === 'month' && (
                <input
                  type="month"
                  value={filterMonth}
                  onChange={(e) => setFilterMonth(e.target.value)}
                  className="h-8 rounded-md border border-input bg-background px-2 text-xs"
                />
              )}
              {filterMode === 'quarter' && (
                <select
                  value={filterQuarter}
                  onChange={(e) => setFilterQuarter(e.target.value)}
                  className="h-8 rounded-md border border-input bg-background px-2 text-xs"
                >
                  {Array.from(
                    new Set(
                      closings.map((c) => {
                        const y = (c.closingDate || today).slice(0, 4);
                        const q = Math.floor((Number((c.closingDate || today).slice(5, 7)) - 1) / 3) + 1;
                        return `${y}-Q${q}`;
                      })
                    )
                  )
                    .sort()
                    .reverse()
                    .map((qKey) => (
                      <option key={qKey} value={qKey}>
                        {qKey}
                      </option>
                    ))}
                </select>
              )}
              {filterMode === 'year' && (
                <select
                  value={filterYear}
                  onChange={(e) => setFilterYear(e.target.value)}
                  className="h-8 rounded-md border border-input bg-background px-2 text-xs"
                >
                  {Array.from(new Set(closings.map((c) => (c.closingDate || today).slice(0, 4))))
                    .sort()
                    .reverse()
                    .map((yr) => (
                      <option key={yr} value={yr}>
                        {yr}
                      </option>
                    ))}
                </select>
              )}
            </div>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-5 tabular-nums">
              <div className="rounded-md border border-border/70 bg-background px-2.5 py-1.5">
                <span className="text-muted-foreground">Days: </span>
                <strong>{periodTotals.count}</strong>
              </div>
              <div className="rounded-md border border-border/70 bg-background px-2.5 py-1.5">
                <span className="text-muted-foreground">Money In: </span>
                <strong className="text-emerald-700">{formatMoney(periodTotals.receipts, currency)}</strong>
              </div>
              <div className="rounded-md border border-border/70 bg-background px-2.5 py-1.5">
                <span className="text-muted-foreground">Expenses: </span>
                <strong className="text-rose-700">{formatMoney(periodTotals.expenses, currency)}</strong>
              </div>
              <div className="rounded-md border border-border/70 bg-background px-2.5 py-1.5">
                <span className="text-muted-foreground">Deposits: </span>
                <strong className="text-sky-700">{formatMoney(periodTotals.deposits, currency)}</strong>
              </div>
              <div className="rounded-md border border-border/70 bg-background px-2.5 py-1.5">
                <span className="text-muted-foreground">Diff: </span>
                <strong
                  className={
                    Math.abs(periodTotals.netVar) < 0.01 ? 'text-emerald-700' : 'text-destructive'
                  }
                >
                  {periodTotals.netVar >= 0 ? '+' : ''}
                  {formatMoney(periodTotals.netVar, currency)}
                </strong>
              </div>
            </div>

            {showRollup && (
              <div className="grid gap-3 pt-1 sm:grid-cols-2 tabular-nums">
                <div className="rounded-lg border border-border bg-background overflow-hidden">
                  <div className="bg-muted/40 px-3 py-1.5 font-semibold">Monthly Summary</div>
                  <table className="w-full text-[11px]">
                    <thead className="text-muted-foreground border-b border-border/60">
                      <tr>
                        <th className="px-3 py-1 text-left">Month</th>
                        <th className="px-2 py-1 text-right">Days</th>
                        <th className="px-2 py-1 text-right">Money In</th>
                        <th className="px-3 py-1 text-right">Diff</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border/50">
                      {rollup.months.map((m) => (
                        <tr key={m.label}>
                          <td className="px-3 py-1 font-medium">{m.label}</td>
                          <td className="px-2 py-1 text-right">{m.days}</td>
                          <td className="px-2 py-1 text-right text-emerald-700">
                            {formatMoney(m.receipts, currency)}
                          </td>
                          <td className="px-3 py-1 text-right">{formatMoney(m.variance, currency)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <div className="rounded-lg border border-border bg-background overflow-hidden">
                  <div className="bg-muted/40 px-3 py-1.5 font-semibold">Annual Summary</div>
                  <table className="w-full text-[11px]">
                    <thead className="text-muted-foreground border-b border-border/60">
                      <tr>
                        <th className="px-3 py-1 text-left">Year</th>
                        <th className="px-2 py-1 text-right">Days</th>
                        <th className="px-2 py-1 text-right">Money In</th>
                        <th className="px-3 py-1 text-right">Diff</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border/50">
                      {rollup.years.map((y) => (
                        <tr key={y.label}>
                          <td className="px-3 py-1 font-medium">{y.label}</td>
                          <td className="px-2 py-1 text-right">{y.days}</td>
                          <td className="px-2 py-1 text-right text-emerald-700">
                            {formatMoney(y.receipts, currency)}
                          </td>
                          <td className="px-3 py-1 text-right">{formatMoney(y.variance, currency)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>
        )}

        {closings.length === 0 ? (
          <div className="px-5 py-6 text-sm text-muted-foreground">No days closed yet.</div>
        ) : isCeo ? (
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-muted/50 text-muted-foreground">
                <tr>
                  <th className="px-3.5 py-2.5 text-left font-medium">Day</th>
                  <th className="px-3.5 py-2.5 text-right font-medium">Total Money In</th>
                  <th className="px-3.5 py-2.5 text-right font-medium">Expenses</th>
                  <th className="px-3.5 py-2.5 text-right font-medium">Closing (C / M / B)</th>
                  <th className="px-3.5 py-2.5 text-right font-medium">Difference</th>
                  <th className="px-3.5 py-2.5 text-left font-medium">Closed By</th>
                  <th className="px-3.5 py-2.5 text-right font-medium">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border tabular-nums">
                {filteredClosings.map((c) => {
                  const netVar = round2((c.cashVariance || 0) + (c.momoVariance || 0) + (c.bankVariance || 0));
                  return (
                    <tr key={c.id} className="hover:bg-muted/20">
                      <td className="px-3.5 py-2.5 whitespace-nowrap">
                        <div className="font-medium flex items-center gap-1.5 flex-wrap">
                          {formatDate(c.closingDate)}
                          {c.approvalStatus === 'pending_review' ? (
                            <span className="rounded bg-amber-500/15 px-1.5 py-0.5 text-[9px] font-semibold text-amber-800">
                              Pending
                            </span>
                          ) : (
                            <span className="rounded bg-emerald-500/15 px-1.5 py-0.5 text-[9px] font-semibold text-emerald-700">
                              Approved
                            </span>
                          )}
                          {(c.adjustments?.length || 0) > 0 && (
                            <span className="rounded bg-sky-500/15 px-1.5 py-0.5 text-[9px] font-semibold text-sky-700">
                              {c.adjustments!.length} Adj
                            </span>
                          )}
                          {c.lastEditedAt && (
                            <span className="rounded bg-amber-500/15 px-1.5 py-0.5 text-[9px] font-semibold text-amber-800">
                              Edited
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="px-3.5 py-2.5 text-right whitespace-nowrap">
                        <div className="font-semibold text-emerald-700">
                          {formatMoney(c.totalReceiptsToday || 0, currency)}
                        </div>
                        {(c.offSystemTotalSales || 0) > 0 && (
                          <div className="text-[10px] text-muted-foreground">
                            Incl. {formatMoney(c.offSystemTotalSales || 0, currency)} walk-in
                          </div>
                        )}
                      </td>
                      <td className="px-3.5 py-2.5 text-right whitespace-nowrap">
                        <div>{formatMoney(c.officeExpensesTotal || 0, currency)}</div>
                        {(c.personalExpensesTotal || 0) + (c.bankDrawingsPersonal || 0) > 0 && (
                          <div className="text-[10px] text-muted-foreground">
                            Pers: {formatMoney((c.personalExpensesTotal || 0) + (c.bankDrawingsPersonal || 0), currency)}
                          </div>
                        )}
                      </td>
                      <td className="px-3.5 py-2.5 text-right whitespace-nowrap">
                        <div>{formatMoney(c.actualCash, currency)}</div>
                        <div className="text-[10px] text-muted-foreground">
                          M {formatMoney(c.actualMomo, currency)} · B {formatMoney(c.actualBank, currency)}
                        </div>
                      </td>
                      <td
                        className={`px-3.5 py-2.5 text-right font-semibold whitespace-nowrap ${
                          Math.abs(netVar) < 0.01
                            ? 'text-emerald-700'
                            : netVar < 0
                              ? 'text-destructive'
                              : 'text-amber-700'
                        }`}
                      >
                        {netVar >= 0 ? '+' : ''}
                        {formatMoney(netVar, currency)}
                      </td>
                      <td className="px-3.5 py-2.5 whitespace-nowrap">{c.closedBy}</td>
                      <td className="px-3.5 py-2.5 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => onSetViewingClosing(c)}
                            className="inline-flex items-center gap-1 rounded-md border border-border px-2.5 py-1 text-[11px] font-medium hover:bg-secondary cursor-pointer"
                          >
                            <Eye className="size-3" />
                            View
                          </button>
                          {c.approvalStatus === 'pending_review' && (
                            <button
                              type="button"
                              onClick={() => onApprove(c)}
                              disabled={busy}
                              className="inline-flex items-center gap-1 rounded-md bg-emerald-600 px-2.5 py-1 text-[11px] font-medium text-white hover:bg-emerald-700 cursor-pointer disabled:opacity-50"
                            >
                              <CheckCircle2 className="size-3" />
                              Approve
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => onStartEdit(c)}
                            className="inline-flex items-center gap-1 rounded-md border border-primary/40 bg-primary/5 px-2.5 py-1 text-[11px] font-medium text-primary hover:bg-primary/10 cursor-pointer"
                          >
                            <Pencil className="size-3" />
                            Edit
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-muted/50 text-muted-foreground">
                <tr>
                  <th className="px-5 py-2.5 text-left font-medium">Day</th>
                  <th className="px-5 py-2.5 text-left font-medium">Closed By</th>
                  <th className="px-5 py-2.5 text-left font-medium">Submitted At</th>
                  <th className="px-5 py-2.5 text-right font-medium">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {closings.map((c) => (
                  <tr key={c.id}>
                    <td className="px-5 py-2.5 font-medium">{formatDate(c.closingDate)}</td>
                    <td className="px-5 py-2.5 text-muted-foreground">{c.closedBy}</td>
                    <td className="px-5 py-2.5 text-muted-foreground">{formatDateTime(c.createdAt)}</td>
                    <td className="px-5 py-2.5 text-right">
                      <span className="inline-flex items-center gap-1 rounded border border-border bg-muted/60 px-2 py-0.5 text-[10px] font-semibold text-muted-foreground">
                        <Lock className="size-3" />
                        Locked · CEO Only
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* CEO Detail Modal */}
      {isCeo && viewingClosing && !viewingClosing.redacted && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          onClick={() => onSetViewingClosing(null)}
        >
          <div
            className="w-full max-w-3xl max-h-[90vh] overflow-y-auto rounded-xl border border-border bg-card shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="sticky top-0 z-10 flex flex-wrap items-center justify-between gap-2 border-b border-border bg-card px-5 py-4">
              <div>
                <h3 className="text-base font-semibold">
                  Daily Closing — {formatDate(viewingClosing.closingDate)}
                </h3>
                <p className="text-xs text-muted-foreground">
                  Closed by {viewingClosing.closedBy} · {formatDateTime(viewingClosing.createdAt)}
                  {viewingClosing.lastEditedAt
                    ? ` · Edited by ${viewingClosing.lastEditedBy || 'CEO'} (${formatDateTime(viewingClosing.lastEditedAt)})`
                    : ''}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => onStartEdit(viewingClosing)}
                  className="inline-flex items-center gap-1 rounded-md border border-primary/40 bg-primary/5 px-2.5 py-1.5 text-xs font-medium text-primary hover:bg-primary/10 cursor-pointer"
                >
                  <Pencil className="size-3.5" />
                  Edit
                </button>
                <button
                  type="button"
                  onClick={() => onExportCsv(viewingClosing)}
                  className="inline-flex items-center gap-1 rounded-md border border-border px-2.5 py-1.5 text-xs font-medium hover:bg-secondary cursor-pointer"
                >
                  <Download className="size-3.5" />
                  CSV
                </button>
                <button
                  type="button"
                  onClick={() => onExportPdf(viewingClosing)}
                  className="inline-flex items-center gap-1 rounded-md bg-primary px-2.5 py-1.5 text-xs font-medium text-primary-foreground cursor-pointer"
                >
                  <Download className="size-3.5" />
                  PDF
                </button>
                <button
                  type="button"
                  onClick={() => onSetViewingClosing(null)}
                  className="rounded-md p-1.5 text-muted-foreground hover:bg-secondary cursor-pointer"
                >
                  <X className="size-4" />
                </button>
              </div>
            </div>

            <div className="p-5 space-y-5 text-xs">
              <div className="grid gap-3 sm:grid-cols-3 tabular-nums">
                <div className="rounded-lg border border-border p-3">
                  <div className="text-muted-foreground">Total Money Received</div>
                  <div className="text-sm font-bold mt-0.5">
                    {formatMoney(viewingClosing.totalReceiptsToday || 0, currency)}
                  </div>
                </div>
                <div className="rounded-lg border border-border p-3">
                  <div className="text-muted-foreground">Walk-in / Unrecorded Sales</div>
                  <div className="text-sm font-bold text-emerald-700 mt-0.5">
                    {formatMoney(viewingClosing.offSystemTotalSales || 0, currency)}
                  </div>
                  <div className="text-[10px] text-muted-foreground mt-0.5">
                    C {formatMoney(viewingClosing.offSystemCashSales || 0, currency)} · M{' '}
                    {formatMoney(viewingClosing.offSystemMomoSales || 0, currency)} · B{' '}
                    {formatMoney(viewingClosing.offSystemBankSales || 0, currency)}
                  </div>
                </div>
                {viewingClosing.openingCashConfirmed !== undefined ? (
                  <div className="rounded-lg border border-emerald-500/35 bg-emerald-500/5 p-3">
                    <div className="text-muted-foreground">Morning Cash Deducted</div>
                    <div className="text-sm font-bold text-rose-700 dark:text-rose-400 mt-0.5">
                      −{formatMoney(Number(viewingClosing.openingCashConfirmed || 0), currency)}
                    </div>
                    <div className="text-[10px] text-muted-foreground mt-0.5">
                      Net closing:{' '}
                      <strong className="text-foreground">
                        {formatMoney(
                          Number(
                            viewingClosing.closingCashAfterOpeningDeduction ??
                              round2(
                                viewingClosing.actualCash - Number(viewingClosing.openingCashConfirmed || 0)
                              )
                          ),
                          currency
                        )}
                      </strong>
                    </div>
                  </div>
                ) : (
                  <div className="rounded-lg border border-border p-3">
                    <div className="text-muted-foreground">Business / Personal Expenses</div>
                    <div className="text-sm font-bold mt-0.5">
                      {formatMoney(
                        round2((viewingClosing.officeExpensesTotal || 0) + (viewingClosing.personalExpensesTotal || 0)),
                        currency
                      )}
                    </div>
                  </div>
                )}
              </div>

              <div className="overflow-x-auto rounded-lg border border-border">
                <table className="w-full text-xs tabular-nums">
                  <thead className="bg-muted/50 text-muted-foreground">
                    <tr>
                      <th className="px-3 py-2 text-left font-medium">Channel</th>
                      <th className="px-3 py-2 text-right font-medium">Pre-Closing Bal</th>
                      <th className="px-3 py-2 text-right font-medium">Expected</th>
                      <th className="px-3 py-2 text-right font-medium">Counted</th>
                      <th className="px-3 py-2 text-right font-medium">Difference</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {[
                      { label: 'Cash', sys: viewingClosing.systemExpectedCash, exp: viewingClosing.expectedCash, act: viewingClosing.actualCash, v: viewingClosing.cashVariance },
                      { label: 'MoMo', sys: viewingClosing.systemExpectedMomo, exp: viewingClosing.expectedMomo, act: viewingClosing.actualMomo, v: viewingClosing.momoVariance },
                      { label: 'Bank', sys: viewingClosing.systemExpectedBank, exp: viewingClosing.expectedBank, act: viewingClosing.actualBank, v: viewingClosing.bankVariance },
                    ].map((r) => (
                      <tr key={r.label}>
                        <td className="px-3 py-2 font-medium">{r.label}</td>
                        <td className="px-3 py-2 text-right text-muted-foreground">
                          {r.sys !== undefined ? formatMoney(r.sys, currency) : '—'}
                        </td>
                        <td className="px-3 py-2 text-right">{formatMoney(r.exp, currency)}</td>
                        <td className="px-3 py-2 text-right font-semibold">{formatMoney(r.act, currency)}</td>
                        <td
                          className={`px-3 py-2 text-right font-semibold ${
                            Math.abs(r.v) < 0.01 ? 'text-emerald-700' : r.v < 0 ? 'text-destructive' : 'text-amber-700'
                          }`}
                        >
                          {r.v >= 0 ? '+' : ''}
                          {formatMoney(r.v, currency)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {viewingClosing.salaryReserveTotalAmount !== undefined && (
                <div className="rounded-lg border border-primary/30 bg-primary/[0.04] p-3.5 text-xs space-y-1.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 font-semibold text-foreground">
                      <ShieldCheck className="size-4 text-primary shrink-0" />
                      <span>Employee Salary Reserve Allocation</span>
                    </div>
                    <span className="text-sm font-bold text-primary tabular-nums">
                      {formatMoney(Number(viewingClosing.salaryReserveTotalAmount || 0), currency)}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2 text-muted-foreground tabular-nums">
                    <span>
                      Bank:{' '}
                      <strong className="text-foreground">
                        {viewingClosing.salaryReserveBankAccountName || 'Not assigned at close'}
                      </strong>
                    </span>
                    <span>
                      {viewingClosing.salaryReserveLabourPercent ?? 0}% labour (
                      {formatMoney(Number(viewingClosing.salaryReserveLabourAmount || 0), currency)}) +{' '}
                      {viewingClosing.salaryReserveExtraPercent ?? 0}% extra (
                      {formatMoney(Number(viewingClosing.salaryReserveExtraAmount || 0), currency)}) ={' '}
                      <strong className="text-foreground">
                        {viewingClosing.salaryReserveTotalPercent ?? 0}%
                      </strong>{' '}
                      of {formatMoney(Number(viewingClosing.salaryReserveSalesBase || 0), currency)}
                    </span>
                  </div>
                </div>
              )}

              {viewingClosing.bankReconciliations && viewingClosing.bankReconciliations.length > 0 && (
                <div className="space-y-1.5">
                  <div className="font-semibold">Bank Account Reconciliation</div>
                  <div className="overflow-x-auto rounded-lg border border-border">
                    <table className="w-full text-xs tabular-nums">
                      <thead className="bg-muted/50 text-muted-foreground">
                        <tr>
                          <th className="px-3 py-2 text-left font-medium">Bank Account</th>
                          <th className="px-3 py-2 text-right font-medium">Opening</th>
                          <th className="px-3 py-2 text-right font-medium">In (+)</th>
                          <th className="px-3 py-2 text-right font-medium">Out (−)</th>
                          <th className="px-3 py-2 text-right font-medium">Expected</th>
                          <th className="px-3 py-2 text-right font-medium">Actual</th>
                          <th className="px-3 py-2 text-right font-medium">Diff</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border">
                        {viewingClosing.bankReconciliations.map((br) => (
                          <tr key={br.moneyAccountId}>
                            <td className="px-3 py-2 font-medium">{br.accountName}</td>
                            <td className="px-3 py-2 text-right text-muted-foreground">
                              {formatMoney(br.openingBalance, currency)}
                            </td>
                            <td className="px-3 py-2 text-right text-emerald-700">
                              +{formatMoney(br.cashIn, currency)}
                            </td>
                            <td className="px-3 py-2 text-right text-rose-700">
                              −{formatMoney(br.cashOut, currency)}
                            </td>
                            <td className="px-3 py-2 text-right">{formatMoney(br.expectedClosing, currency)}</td>
                            <td className="px-3 py-2 text-right font-semibold">
                              {formatMoney(br.actualClosing, currency)}
                            </td>
                            <td
                              className={`px-3 py-2 text-right font-semibold ${
                                br.reconciled ? 'text-emerald-700' : br.variance < 0 ? 'text-destructive' : 'text-amber-700'
                              }`}
                            >
                              {br.variance >= 0 ? '+' : ''}
                              {formatMoney(br.variance, currency)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {viewingClosing.entries && viewingClosing.entries.length > 0 && (
                <div className="space-y-1.5">
                  <div className="font-semibold">
                    Recorded Entries ({viewingClosing.entries.length})
                  </div>
                  <div className="overflow-x-auto rounded-lg border border-border">
                    <table className="w-full text-xs">
                      <thead className="bg-muted/50 text-muted-foreground">
                        <tr>
                          <th className="px-3 py-2 text-left font-medium">Type</th>
                          <th className="px-3 py-2 text-left font-medium">Description</th>
                          <th className="px-3 py-2 text-left font-medium">Flow</th>
                          <th className="px-3 py-2 text-right font-medium">Amount</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border tabular-nums">
                        {viewingClosing.entries.map((ent) => {
                          const badge = entryFlowBadge(ent);
                          return (
                            <tr key={ent.id}>
                              <td className="px-3 py-2 font-medium whitespace-nowrap">
                                {entryTypeLabel(ent)}
                              </td>
                              <td className="px-3 py-2">
                                <div>{ent.description}</div>
                                {(ent.category || ent.reference) && (
                                  <div className="text-[10px] text-muted-foreground">
                                    {[ent.category, ent.reference].filter(Boolean).join(' · ')}
                                  </div>
                                )}
                              </td>
                              <td className="px-3 py-2 whitespace-nowrap">
                                <span className={`inline-block rounded border px-1.5 py-0.5 text-[10px] font-semibold ${badge.tone}`}>
                                  {badge.text}
                                </span>
                              </td>
                              <td className="px-3 py-2 text-right font-semibold whitespace-nowrap">
                                {formatMoney(ent.amount, currency)}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              <div className="space-y-2 rounded-lg border border-border bg-muted/20 p-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="font-semibold flex items-center gap-1.5">
                    <ShieldCheck className="size-4 text-primary" />
                    Authorized Adjustments ({viewingClosing.adjustments?.length || 0})
                  </div>
                  {viewingClosing.approvalStatus === 'pending_review' ? (
                    <button
                      type="button"
                      onClick={() => onApprove(viewingClosing)}
                      disabled={busy}
                      className="inline-flex items-center gap-1 rounded-md bg-emerald-600 px-3 py-1 text-[11px] font-semibold text-white hover:bg-emerald-700 cursor-pointer disabled:opacity-50"
                    >
                      <CheckCircle2 className="size-3.5" />
                      Approve closing report
                    </button>
                  ) : (
                    <span className="inline-flex items-center gap-1 rounded bg-emerald-500/15 px-2 py-0.5 text-[10px] font-semibold text-emerald-700">
                      Approved {viewingClosing.approvedBy ? `by ${viewingClosing.approvedBy}` : ''}
                    </span>
                  )}
                </div>
                {viewingClosing.adjustments && viewingClosing.adjustments.length > 0 && (
                  <div className="overflow-x-auto rounded border border-border bg-background">
                    <table className="w-full text-[11px] tabular-nums">
                      <thead className="bg-muted/40 text-muted-foreground">
                        <tr>
                          <th className="px-2.5 py-1.5 text-left">Ref</th>
                          <th className="px-2.5 py-1.5 text-left">Channel</th>
                          <th className="px-2.5 py-1.5 text-left">Reason</th>
                          <th className="px-2.5 py-1.5 text-left">By</th>
                          <th className="px-2.5 py-1.5 text-right">Amount</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border/60">
                        {viewingClosing.adjustments.map((a) => (
                          <tr key={a.id}>
                            <td className="px-2.5 py-1.5 font-medium whitespace-nowrap">{a.reference}</td>
                            <td className="px-2.5 py-1.5 uppercase">{a.channel}</td>
                            <td className="px-2.5 py-1.5">{a.reason}</td>
                            <td className="px-2.5 py-1.5 text-muted-foreground whitespace-nowrap">{a.recordedBy}</td>
                            <td className={`px-2.5 py-1.5 text-right font-semibold ${a.amount >= 0 ? 'text-emerald-700' : 'text-rose-700'}`}>
                              {a.amount >= 0 ? '+' : ''}
                              {formatMoney(a.amount, currency)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
                <form onSubmit={submitAdjustment} className="grid gap-2 pt-1 sm:grid-cols-12 items-center">
                  <select
                    value={adjChannel}
                    onChange={(e) => setAdjChannel(e.target.value as DailyClosingChannel)}
                    className="h-8 rounded-md border border-input bg-background px-2 text-xs sm:col-span-2"
                  >
                    <option value="cash">Cash</option>
                    <option value="momo">MoMo</option>
                    <option value="bank">Bank</option>
                  </select>
                  <input
                    type="number"
                    step="0.01"
                    placeholder="+/- amt"
                    value={adjAmount}
                    onChange={(e) => setAdjAmount(e.target.value)}
                    className="h-8 rounded-md border border-input bg-background px-2 text-right text-xs tabular-nums sm:col-span-2"
                  />
                  <input
                    type="text"
                    placeholder="Reason for adjustment"
                    value={adjReason}
                    onChange={(e) => setAdjReason(e.target.value)}
                    className="h-8 rounded-md border border-input bg-background px-2.5 text-xs sm:col-span-4"
                  />
                  <input
                    type="text"
                    placeholder="Ref (auto)"
                    value={adjRef}
                    onChange={(e) => setAdjRef(e.target.value)}
                    className="h-8 rounded-md border border-input bg-background px-2 text-xs sm:col-span-2"
                  />
                  <button
                    type="submit"
                    disabled={adjBusy}
                    className="h-8 rounded-md bg-primary px-2.5 text-[11px] font-semibold text-primary-foreground cursor-pointer disabled:opacity-50 sm:col-span-2"
                  >
                    {adjBusy ? 'Posting...' : 'Post Adj'}
                  </button>
                </form>
              </div>

              {viewingClosing.editReason && (
                <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 p-3">
                  <div className="font-semibold mb-0.5">Last CEO Edit Reason</div>
                  <div className="text-muted-foreground">{viewingClosing.editReason}</div>
                </div>
              )}

              {viewingClosing.notes && (
                <div className="rounded-lg border border-border bg-muted/30 p-3">
                  <div className="font-semibold mb-1">Closing Notes</div>
                  <div className="text-muted-foreground whitespace-pre-wrap">{viewingClosing.notes}</div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
