import React, { useMemo, useState } from 'react';
import {
  Award,
  CheckCircle2,
  Copy,
  ExternalLink,
  MessageSquare,
  Plus,
  Save,
  SlidersHorizontal,
  Trash2,
  Trophy,
  Users,
  X,
} from 'lucide-react';
import type {
  Business,
  Customer,
  CustomerRewardRange,
  Invoice,
  Payment,
} from '../types/ggap';
import { formatMoney } from '../lib/format';
import { getInvoiceCollectibleBalance } from '../lib/writtenOffDebt';

export type CustomerPerfPeriod = 'week' | 'quarter' | 'year';

interface RankedCustomerRow {
  key: string;
  customerId?: string;
  customerName: string;
  phone: string;
  businessNames: string[];
  totalPaid: number;
  totalInvoiced: number;
  metricVal: number;
  outstandingAllTime: number;
  invoiceCount: number;
  paymentCount: number;
  sharePct: number;
  isFullyPaid: boolean;
  matchedTier: CustomerRewardRange | null;
  amountToQualify: number | null;
}

interface DraftRangeRow {
  id: string;
  period: CustomerPerfPeriod;
  label: string;
  minAmount: string;
  maxAmount: string;
  rewardDescription: string;
  active: boolean;
}

function getPeriodBounds(period: CustomerPerfPeriod, now = new Date()): {
  startIso: string;
  endIso: string;
  label: string;
} {
  const y = now.getFullYear();
  const m = now.getMonth();
  const d = now.getDate();

  const fmtIso = (dt: Date) => {
    const yy = dt.getFullYear();
    const mm = String(dt.getMonth() + 1).padStart(2, '0');
    const dd = String(dt.getDate()).padStart(2, '0');
    return `${yy}-${mm}-${dd}`;
  };
  const fmtHuman = (dt: Date) =>
    dt.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });

  if (period === 'week') {
    const dayOfWeek = (now.getDay() + 6) % 7;
    const start = new Date(y, m, d - dayOfWeek);
    const end = new Date(y, m, d - dayOfWeek + 6);
    return {
      startIso: fmtIso(start),
      endIso: fmtIso(end),
      label: `${fmtHuman(start)} – ${fmtHuman(end)}`,
    };
  }

  if (period === 'quarter') {
    const qIndex = Math.floor(m / 3);
    const start = new Date(y, qIndex * 3, 1);
    const end = new Date(y, qIndex * 3 + 3, 0);
    return {
      startIso: fmtIso(start),
      endIso: fmtIso(end),
      label: `Q${qIndex + 1} ${y} (${fmtHuman(start)} – ${fmtHuman(end)})`,
    };
  }

  const start = new Date(y, 0, 1);
  const end = new Date(y, 11, 31);
  return {
    startIso: fmtIso(start),
    endIso: fmtIso(end),
    label: `Year ${y} (${fmtHuman(start)} – ${fmtHuman(end)})`,
  };
}

function formatWaPhone(phone: string): string {
  const digits = phone.replace(/[^\d]/g, '');
  if (!digits) return '';
  if (digits.startsWith('0') && digits.length === 10) return `233${digits.slice(1)}`;
  return digits;
}

function formatRangeBounds(range: CustomerRewardRange, currency: string): string {
  const minStr = formatMoney(range.minAmount, currency);
  if (range.maxAmount === undefined || range.maxAmount === null) {
    return `${minStr}+`;
  }
  return `${minStr} – ${formatMoney(range.maxAmount, currency)}`;
}

function matchRewardTier(
  amount: number,
  activeRanges: CustomerRewardRange[]
): CustomerRewardRange | null {
  if (activeRanges.length === 0) return null;
  const matches = activeRanges.filter(
    (r) =>
      amount >= r.minAmount &&
      (r.maxAmount === undefined || r.maxAmount === null || amount <= r.maxAmount)
  );
  if (matches.length === 0) return null;
  // Pick the highest achieved tier when ranges overlap
  return matches.sort((a, b) => b.minAmount - a.minAmount)[0];
}

export function TopCustomersPerformanceCard({
  businesses,
  customers,
  invoices,
  payments,
  currency = 'GHS',
  rewardRanges = [],
  isCeo = false,
  onSaveRewardRanges,
  onOpenCustomers,
  onToast,
}: {
  businesses: Business[];
  customers: Customer[];
  invoices: Invoice[];
  payments: Payment[];
  currency?: string;
  rewardRanges?: CustomerRewardRange[];
  isCeo?: boolean;
  onSaveRewardRanges?: (ranges: CustomerRewardRange[]) => Promise<void>;
  onOpenCustomers?: () => void;
  onToast?: (msg: string) => void;
}) {
  const [period, setPeriod] = useState<CustomerPerfPeriod>('quarter');
  const [bizFilter, setBizFilter] = useState<string>('all');
  const [viewMode, setViewMode] = useState<'top5' | 'qualifying'>('top5');
  const [editorOpen, setEditorOpen] = useState(false);
  const [savingRanges, setSavingRanges] = useState(false);
  const [draftRanges, setDraftRanges] = useState<DraftRangeRow[]>([]);

  const bounds = useMemo(() => getPeriodBounds(period), [period]);

  const activePeriodRanges = useMemo(
    () =>
      rewardRanges
        .filter((r) => r.period === period && r.active)
        .sort((a, b) => a.minAmount - b.minAmount),
    [rewardRanges, period]
  );

  const openEditor = () => {
    const existing: DraftRangeRow[] = rewardRanges.map((r) => ({
      id: r.id,
      period: r.period,
      label: r.label,
      minAmount: String(r.minAmount),
      maxAmount: r.maxAmount === undefined || r.maxAmount === null ? '' : String(r.maxAmount),
      rewardDescription: r.rewardDescription || '',
      active: r.active,
    }));
    setDraftRanges(existing);
    setEditorOpen(true);
  };

  const addDraftRange = () => {
    const currentCount = draftRanges.filter((r) => r.period === period).length;
    setDraftRanges((prev) => [
      ...prev,
      {
        id: `rwd-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        period,
        label: currentCount === 0 ? 'Standard Reward' : `Tier ${currentCount + 1}`,
        minAmount: '',
        maxAmount: '',
        rewardDescription: '',
        active: true,
      },
    ]);
  };

  const updateDraftRow = (id: string, patch: Partial<DraftRangeRow>) => {
    setDraftRanges((prev) => prev.map((r) => (r.id === id ? { ...r, ...patch } : r)));
  };

  const removeDraftRow = (id: string) => {
    setDraftRanges((prev) => prev.filter((r) => r.id !== id));
  };

  const handleSaveRanges = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!onSaveRewardRanges) return;
    const payload: CustomerRewardRange[] = [];
    for (const row of draftRanges) {
      const label = row.label.trim();
      if (!label) {
        onToast?.('Each reward range must have a tier label.');
        return;
      }
      const minAmount = Number(row.minAmount);
      if (!Number.isFinite(minAmount) || minAmount < 0 || row.minAmount.trim() === '') {
        onToast?.(`Enter a valid minimum amount for "${label}".`);
        return;
      }
      let maxAmount: number | null = null;
      if (row.maxAmount.trim() !== '') {
        const parsedMax = Number(row.maxAmount);
        if (!Number.isFinite(parsedMax) || parsedMax < minAmount) {
          onToast?.(`Maximum amount for "${label}" must be empty or >= minimum.`);
          return;
        }
        maxAmount = parsedMax;
      }
      payload.push({
        id: row.id,
        period: row.period,
        label,
        minAmount,
        maxAmount,
        rewardDescription: row.rewardDescription.trim(),
        active: row.active,
      });
    }
    setSavingRanges(true);
    try {
      await onSaveRewardRanges(payload);
      setEditorOpen(false);
      onToast?.('Customer reward limits saved.');
    } catch (err) {
      onToast?.((err as Error).message || 'Could not save reward limits.');
    } finally {
      setSavingRanges(false);
    }
  };

  const stats = useMemo(() => {
    const bizMap = new Map(businesses.map((b) => [b.id, b.name]));
    const custById = new Map(customers.map((c) => [c.id, c]));
    const custByName = new Map(customers.map((c) => [c.name.trim().toLowerCase(), c]));

    const resolveKey = (customerId?: string, customerName?: string) => {
      if (customerId && custById.has(customerId)) return `id:${customerId}`;
      const norm = String(customerName || '').trim().toLowerCase();
      const matched = norm ? custByName.get(norm) : undefined;
      if (matched) return `id:${matched.id}`;
      return `name:${norm || 'walk-in'}`;
    };

    const inRange = (isoDate?: string) => {
      if (!isoDate) return false;
      const d = isoDate.slice(0, 10);
      return d >= bounds.startIso && d <= bounds.endIso;
    };

    const matchesBiz = (bizId: string) => bizFilter === 'all' || bizId === bizFilter;

    const outstandingByKey = new Map<string, number>();
    for (const inv of invoices) {
      if (!matchesBiz(inv.businessId)) continue;
      const bal = getInvoiceCollectibleBalance(inv);
      if (bal <= 0.01) continue;
      const k = resolveKey(inv.customerId, inv.customerName);
      outstandingByKey.set(k, (outstandingByKey.get(k) || 0) + bal);
    }

    const agg = new Map<
      string,
      {
        key: string;
        customerId?: string;
        customerName: string;
        phone: string;
        bizSet: Set<string>;
        totalPaid: number;
        totalInvoiced: number;
        invoiceCount: number;
        paymentCount: number;
      }
    >();

    const ensureEntry = (
      customerId: string | undefined,
      customerName: string,
      businessId: string
    ) => {
      const key = resolveKey(customerId, customerName);
      const cust =
        (customerId && custById.get(customerId)) ||
        custByName.get(String(customerName || '').trim().toLowerCase());
      let rec = agg.get(key);
      if (!rec) {
        rec = {
          key,
          customerId: cust?.id || customerId,
          customerName: cust?.name || customerName || 'Walk-in Customer',
          phone: cust?.phone || '',
          bizSet: new Set<string>(),
          totalPaid: 0,
          totalInvoiced: 0,
          invoiceCount: 0,
          paymentCount: 0,
        };
        agg.set(key, rec);
      }
      const bName = bizMap.get(businessId);
      if (bName) rec.bizSet.add(bName);
      return rec;
    };

    let periodTotalPaid = 0;
    for (const pay of payments) {
      if (!matchesBiz(pay.businessId) || !inRange(pay.paymentDate)) continue;
      const amt = Number(pay.amount || 0);
      if (amt <= 0) continue;
      const linkedInv = pay.invoiceId
        ? invoices.find((i) => i.id === pay.invoiceId)
        : undefined;
      const rec = ensureEntry(
        linkedInv?.customerId,
        pay.customerName || linkedInv?.customerName || 'Customer',
        pay.businessId
      );
      rec.totalPaid += amt;
      rec.paymentCount += 1;
      periodTotalPaid += amt;
    }

    let periodTotalInvoiced = 0;
    for (const inv of invoices) {
      if (!matchesBiz(inv.businessId) || !inRange(inv.issueDate)) continue;
      if (inv.status === 'draft' || inv.status === 'written_off') continue;
      const amt = Number(inv.total || 0);
      if (amt <= 0) continue;
      const rec = ensureEntry(inv.customerId, inv.customerName || 'Customer', inv.businessId);
      rec.totalInvoiced += amt;
      rec.invoiceCount += 1;
      periodTotalInvoiced += amt;
    }

    const lowestMin =
      activePeriodRanges.length > 0
        ? Math.min(...activePeriodRanges.map((r) => r.minAmount))
        : null;

    // Only consider customers with verified payments > 0 in the selected period.
    // Never fall back to invoiced totals.
    const eligibleRows: RankedCustomerRow[] = [];
    for (const r of agg.values()) {
      const roundedPaid = Math.round(r.totalPaid * 100) / 100;
      if (roundedPaid <= 0) continue;

      const roundedInvoiced = Math.round(r.totalInvoiced * 100) / 100;
      const outstanding = Math.round((outstandingByKey.get(r.key) || 0) * 100) / 100;
      const isFullyPaid = outstanding <= 0.01;
      const matchedTier = matchRewardTier(roundedPaid, activePeriodRanges);

      // If the customer has NOT paid in full, only show them if their actual
      // part payment falls within an active CEO reward limit range.
      if (!isFullyPaid && matchedTier === null) continue;

      const amountToQualify =
        !matchedTier && lowestMin !== null && roundedPaid < lowestMin
          ? Math.round((lowestMin - roundedPaid) * 100) / 100
          : null;

      eligibleRows.push({
        key: r.key,
        customerId: r.customerId,
        customerName: r.customerName,
        phone: r.phone,
        businessNames: Array.from(r.bizSet),
        totalPaid: roundedPaid,
        totalInvoiced: roundedInvoiced,
        metricVal: roundedPaid,
        outstandingAllTime: outstanding,
        invoiceCount: r.invoiceCount,
        paymentCount: r.paymentCount,
        sharePct:
          periodTotalPaid > 0 ? Math.round((roundedPaid / periodTotalPaid) * 1000) / 10 : 0,
        isFullyPaid,
        matchedTier,
        amountToQualify,
      });
    }

    const allRanked = eligibleRows.sort(
      (a, b) =>
        b.totalPaid - a.totalPaid ||
        b.paymentCount - a.paymentCount ||
        b.invoiceCount - a.invoiceCount
    );

    const top5 = allRanked.slice(0, 5);
    const qualifying = allRanked.filter((r) => r.matchedTier !== null);
    const top5Paid = top5.reduce((s, r) => s + r.totalPaid, 0);
    const top5Share =
      periodTotalPaid > 0 ? Math.round((top5Paid / periodTotalPaid) * 1000) / 10 : 0;

    return {
      top5,
      qualifying,
      periodTotalPaid,
      periodTotalInvoiced,
      top5Paid,
      top5Share,
      totalActiveCustomers: allRanked.length,
      maxMetric: Math.max(1, ...allRanked.map((r) => r.metricVal)),
    };
  }, [businesses, customers, invoices, payments, bounds, bizFilter, activePeriodRanges]);

  const displayedRows =
    viewMode === 'qualifying' && activePeriodRanges.length > 0
      ? stats.qualifying
      : stats.top5;

  const periodDraftRows = draftRanges.filter((r) => r.period === period);

  const rankBadgeClass = (idx: number) => {
    if (idx === 0) return 'bg-amber-400/20 text-amber-800 dark:text-amber-300 border-amber-400/50';
    if (idx === 1) return 'bg-slate-300/35 text-slate-800 dark:text-slate-200 border-slate-400/40';
    if (idx === 2) return 'bg-orange-400/20 text-orange-800 dark:text-orange-300 border-orange-400/40';
    return 'bg-muted text-muted-foreground border-border';
  };

  const periodTabs: Array<{ id: CustomerPerfPeriod; label: string }> = [
    { id: 'week', label: 'Week' },
    { id: 'quarter', label: 'Quarter' },
    { id: 'year', label: 'Year' },
  ];

  const periodTitle = period === 'week' ? 'Weekly' : period === 'quarter' ? 'Quarterly' : 'Yearly';

  return (
    <section
      className="rounded-xl border border-border bg-card p-3.5 sm:p-5 space-y-3.5 sm:space-y-4 overflow-hidden"
      aria-labelledby="ceo-top-customers-heading"
    >
      <div className="flex flex-col gap-3 border-b border-border pb-3 lg:flex-row lg:items-start lg:justify-between">
        <div className="min-w-0">
          <h2
            id="ceo-top-customers-heading"
            className="flex items-start sm:items-center gap-2 text-sm sm:text-base font-semibold leading-snug"
          >
            <Trophy className="size-4 sm:size-5 shrink-0 mt-0.5 sm:mt-0 text-amber-500" />
            <span>Customers Performance — Top 5 &amp; Reward Qualifiers</span>
          </h2>
          <p className="text-xs text-muted-foreground mt-1 leading-relaxed">
            Paid customers for <strong>{bounds.label}</strong> — fully paid jobs, plus part payments that meet a CEO reward limit.
          </p>
        </div>

        <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row sm:flex-wrap sm:items-center lg:shrink-0 lg:justify-end">
          {businesses.length > 1 && (
            <select
              value={bizFilter}
              onChange={(e) => setBizFilter(e.target.value)}
              aria-label="Filter top customers by business"
              className="h-9 w-full sm:w-auto rounded-md border border-border bg-background px-2.5 text-xs font-medium cursor-pointer"
            >
              <option value="all">All businesses</option>
              {businesses.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </select>
          )}
          <div className="grid w-full grid-cols-3 sm:inline-flex sm:w-auto rounded-md border border-border bg-muted/40 p-0.5">
            {periodTabs.map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setPeriod(t.id)}
                className={`rounded-sm px-2.5 sm:px-3 py-1.5 text-xs font-semibold cursor-pointer transition-colors ${
                  period === t.id
                    ? 'bg-primary text-primary-foreground shadow-xs'
                    : 'text-muted-foreground hover:text-foreground'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>
          {((isCeo && onSaveRewardRanges) || onOpenCustomers) && (
            <div className="flex w-full sm:w-auto items-center gap-2">
              {isCeo && onSaveRewardRanges && (
                <button
                  type="button"
                  onClick={() => (editorOpen ? setEditorOpen(false) : openEditor())}
                  className={`inline-flex h-9 flex-1 sm:flex-none items-center justify-center gap-1.5 rounded-md border px-3 text-xs font-semibold whitespace-nowrap cursor-pointer transition-colors ${
                    editorOpen
                      ? 'border-primary bg-primary/10 text-primary'
                      : 'border-border bg-background hover:bg-secondary'
                  }`}
                >
                  <SlidersHorizontal className="size-3.5 shrink-0" />
                  Reward Limits
                </button>
              )}
              {onOpenCustomers && (
                <button
                  type="button"
                  onClick={onOpenCustomers}
                  className="inline-flex h-9 flex-1 sm:flex-none items-center justify-center gap-1 rounded-md border border-border bg-background px-3 text-xs font-medium whitespace-nowrap hover:bg-secondary cursor-pointer"
                >
                  Directory
                  <ExternalLink className="size-3 shrink-0" />
                </button>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Active reward range strip for current period */}
      {!editorOpen && (
        <div
          className={`flex flex-col gap-2.5 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between rounded-lg border px-3 py-2.5 sm:px-3.5 sm:py-2 text-xs ${
            activePeriodRanges.length > 0
              ? 'border-emerald-500/30 bg-emerald-500/5'
              : 'border-dashed border-border bg-muted/20'
          }`}
        >
          {activePeriodRanges.length > 0 ? (
            <div className="flex flex-wrap items-center gap-1.5 sm:gap-2 min-w-0">
              <span className="font-semibold text-foreground">
                Active {periodTitle} Reward Limits:
              </span>
              {activePeriodRanges.map((r) => (
                <span
                  key={r.id}
                  title={r.rewardDescription || undefined}
                  className="inline-flex flex-wrap items-center gap-x-1 gap-y-0.5 rounded border border-emerald-500/35 bg-card px-2 py-0.5 text-[11px] font-medium text-foreground max-w-full"
                >
                  <strong className="text-emerald-700 dark:text-emerald-300">{r.label}:</strong>
                  <span className="tabular-nums">{formatRangeBounds(r, currency)}</span>
                  {r.rewardDescription ? (
                    <span className="text-muted-foreground">({r.rewardDescription})</span>
                  ) : null}
                </span>
              ))}
            </div>
          ) : (
            <span className="text-muted-foreground leading-relaxed">
              No {period} reward limits set yet.{' '}
              {isCeo && onSaveRewardRanges
                ? 'Tap "Reward Limits" to set minimum and maximum qualifying amounts.'
                : 'Ask the CEO to configure reward limits for this period.'}
            </span>
          )}

          {activePeriodRanges.length > 0 && (
            <div className="grid w-full grid-cols-2 sm:inline-flex sm:w-auto shrink-0 rounded-md border border-border bg-background p-0.5">
              <button
                type="button"
                onClick={() => setViewMode('top5')}
                className={`rounded-sm px-2.5 py-1.5 sm:py-1 text-[11px] font-semibold cursor-pointer ${
                  viewMode === 'top5'
                    ? 'bg-primary text-primary-foreground'
                    : 'text-muted-foreground hover:text-foreground'
                }`}
              >
                Top 5
              </button>
              <button
                type="button"
                onClick={() => setViewMode('qualifying')}
                className={`rounded-sm px-2.5 py-1.5 sm:py-1 text-[11px] font-semibold cursor-pointer whitespace-nowrap ${
                  viewMode === 'qualifying'
                    ? 'bg-emerald-600 text-white'
                    : 'text-muted-foreground hover:text-foreground'
                }`}
              >
                All Qualifying ({stats.qualifying.length})
              </button>
            </div>
          )}
        </div>
      )}

      {/* CEO Inline Reward Limit Editor */}
      {editorOpen && isCeo && onSaveRewardRanges && (
        <form
          onSubmit={handleSaveRanges}
          className="rounded-lg border border-primary/30 bg-muted/25 p-4 space-y-3"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-foreground">
                Configure {periodTitle} Customer Reward Limits
              </h3>
              <p className="text-[11px] text-muted-foreground">
                Ranked strictly by <strong>verified payments received</strong> in the{' '}
                <strong>{period}</strong>. Unpaid customers are excluded; part payments qualify only if the paid amount falls within a range. Leave Max blank for &ldquo;and above&rdquo;.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setEditorOpen(false)}
              aria-label="Close reward limits editor"
              className="rounded-md p-1.5 text-muted-foreground hover:bg-secondary hover:text-foreground cursor-pointer"
            >
              <X className="size-4" />
            </button>
          </div>

          {periodDraftRows.length === 0 ? (
            <div className="rounded-md border border-dashed border-border bg-card px-4 py-5 text-center text-xs text-muted-foreground">
              No reward limits configured for <strong>{periodTitle}</strong> yet. Add a range below.
            </div>
          ) : (
            <div className="space-y-2.5">
              {periodDraftRows.map((row) => (
                <div
                  key={row.id}
                  className="grid grid-cols-2 gap-2.5 rounded-md border border-border bg-card p-3 sm:grid-cols-12 items-end"
                >
                  <div className="col-span-2 sm:col-span-3">
                    <label className="block text-[10px] font-semibold uppercase tracking-wide text-muted-foreground mb-1">
                      Tier / Label *
                    </label>
                    <input
                      type="text"
                      required
                      value={row.label}
                      onChange={(e) => updateDraftRow(row.id, { label: e.target.value })}
                      placeholder="e.g. Gold Reward"
                      className="h-9 w-full rounded-md border border-border bg-background px-2.5 text-xs focus:outline-none focus:ring-2 focus:ring-primary/25"
                    />
                  </div>
                  <div className="col-span-1 sm:col-span-2">
                    <label className="block text-[10px] font-semibold uppercase tracking-wide text-muted-foreground mb-1">
                      Min ({currency}) *
                    </label>
                    <input
                      type="number"
                      required
                      min="0"
                      step="0.01"
                      value={row.minAmount}
                      onChange={(e) => updateDraftRow(row.id, { minAmount: e.target.value })}
                      placeholder="1000"
                      className="h-9 w-full rounded-md border border-border bg-background px-2.5 text-xs tabular-nums focus:outline-none focus:ring-2 focus:ring-primary/25"
                    />
                  </div>
                  <div className="col-span-1 sm:col-span-2">
                    <label className="block text-[10px] font-semibold uppercase tracking-wide text-muted-foreground mb-1">
                      Max ({currency})
                    </label>
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      value={row.maxAmount}
                      onChange={(e) => updateDraftRow(row.id, { maxAmount: e.target.value })}
                      placeholder="No limit"
                      className="h-9 w-full rounded-md border border-border bg-background px-2.5 text-xs tabular-nums focus:outline-none focus:ring-2 focus:ring-primary/25"
                    />
                  </div>
                  <div className="col-span-2 sm:col-span-3">
                    <label className="block text-[10px] font-semibold uppercase tracking-wide text-muted-foreground mb-1">
                      Reward Description
                    </label>
                    <input
                      type="text"
                      value={row.rewardDescription}
                      onChange={(e) =>
                        updateDraftRow(row.id, { rewardDescription: e.target.value })
                      }
                      placeholder="e.g. 5% discount / Gift hamper"
                      className="h-9 w-full rounded-md border border-border bg-background px-2.5 text-xs focus:outline-none focus:ring-2 focus:ring-primary/25"
                    />
                  </div>
                  <div className="col-span-2 sm:col-span-2 flex items-center justify-between sm:justify-end gap-2 h-9 pt-1 sm:pt-0">
                    <label className="inline-flex items-center gap-1.5 text-[11px] font-medium cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={row.active}
                        onChange={(e) => updateDraftRow(row.id, { active: e.target.checked })}
                        className="rounded border-border"
                      />
                      Active
                    </label>
                    <button
                      type="button"
                      onClick={() => removeDraftRow(row.id)}
                      aria-label="Remove reward limit"
                      className="rounded-md p-1.5 text-muted-foreground hover:bg-destructive/10 hover:text-destructive cursor-pointer"
                    >
                      <Trash2 className="size-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}

          <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center sm:justify-between gap-2 pt-1">
            <button
              type="button"
              onClick={addDraftRange}
              className="inline-flex h-9 w-full sm:w-auto items-center justify-center gap-1.5 rounded-md border border-border bg-card px-3 text-xs font-semibold hover:bg-secondary cursor-pointer"
            >
              <Plus className="size-3.5" />
              Add {periodTitle} Range
            </button>
            <div className="flex w-full sm:w-auto items-center gap-2">
              <button
                type="button"
                onClick={() => setEditorOpen(false)}
                className="h-9 flex-1 sm:flex-none rounded-md border border-border px-3 text-xs font-medium hover:bg-secondary cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingRanges}
                className="inline-flex h-9 flex-1 sm:flex-none items-center justify-center gap-1.5 rounded-md bg-primary px-4 text-xs font-semibold text-primary-foreground hover:opacity-95 disabled:opacity-60 cursor-pointer"
              >
                <Save className="size-3.5" />
                {savingRanges ? 'Saving…' : 'Save Reward Limits'}
              </button>
            </div>
          </div>
        </form>
      )}

      {/* Period Summary Strip */}
      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 sm:gap-3">
        <div className="rounded-lg border border-border bg-muted/25 px-3 py-2.5 sm:px-3.5 min-w-0">
          <div className="text-[10px] sm:text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
            Top 5 Total Paid
          </div>
          <div className="mt-0.5 text-base sm:text-lg font-semibold tabular-nums text-primary truncate">
            {formatMoney(stats.top5Paid, currency)}
          </div>
          <div className="text-[11px] text-muted-foreground">
            {stats.top5Share}% of period collections
          </div>
        </div>
        <div className="rounded-lg border border-border bg-muted/25 px-3 py-2.5 sm:px-3.5 min-w-0">
          <div className="text-[10px] sm:text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
            Total Period Collected
          </div>
          <div className="mt-0.5 text-base sm:text-lg font-semibold tabular-nums truncate">
            {formatMoney(stats.periodTotalPaid, currency)}
          </div>
          <div className="text-[11px] text-muted-foreground tabular-nums truncate">
            Invoiced: {formatMoney(stats.periodTotalInvoiced, currency)}
          </div>
        </div>
        <div className="col-span-2 sm:col-span-1 flex items-center justify-between sm:block rounded-lg border border-border bg-muted/25 px-3 py-2.5 sm:px-3.5 min-w-0">
          <div>
            <div className="text-[10px] sm:text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
              Qualifying for Reward
            </div>
            <div className="text-[11px] text-muted-foreground sm:hidden mt-0.5">
              {activePeriodRanges.length > 0
                ? `of ${stats.totalActiveCustomers} eligible paid customers`
                : `${stats.totalActiveCustomers} fully paid customers`}
            </div>
          </div>
          <div className="sm:mt-0.5 text-lg font-semibold tabular-nums text-emerald-700 dark:text-emerald-300">
            {activePeriodRanges.length > 0 ? stats.qualifying.length : '—'}
          </div>
          <div className="hidden sm:block text-[11px] text-muted-foreground">
            {activePeriodRanges.length > 0
              ? `of ${stats.totalActiveCustomers} eligible paid customers`
              : `${stats.totalActiveCustomers} fully paid customers`}
          </div>
        </div>
      </div>

      {/* Leaderboard / Qualifiers */}
      {displayedRows.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-lg border border-dashed border-border px-4 py-8 sm:py-10 text-center">
          <Users className="size-8 text-muted-foreground/45 mb-2" />
          <p className="text-sm font-medium text-foreground">
            {viewMode === 'qualifying' && activePeriodRanges.length > 0
              ? `No customers have paid enough to reach a ${period} reward limit yet`
              : `No fully paid customers (or qualifying part payments) for this ${period} yet`}
          </p>
          <p className="text-xs text-muted-foreground mt-0.5">
            Unpaid balances are excluded — only verified payments received are counted.
          </p>
        </div>
      ) : (
        <div className="space-y-2.5">
          {displayedRows.map((row, idx) => {
            const barWidth = Math.max(4, (row.metricVal / stats.maxMetric) * 100);
            const waPhone = formatWaPhone(row.phone);
            const rewardNote = row.matchedTier
              ? ` You qualified for our ${row.matchedTier.label}${
                  row.matchedTier.rewardDescription
                    ? ` (${row.matchedTier.rewardDescription})`
                    : ''
                }!`
              : '';
            const thankYouMsg = encodeURIComponent(
              `Hello ${row.customerName}, thank you for being one of our valued customers this ${period}!${rewardNote} We truly appreciate your continued loyalty.`
            );
            return (
              <div
                key={row.key}
                className={`rounded-lg border p-3 sm:p-3.5 transition-colors ${
                  row.matchedTier
                    ? 'border-emerald-500/40 bg-emerald-50/35 dark:bg-emerald-950/15'
                    : idx === 0
                      ? 'border-amber-400/45 bg-amber-50/40 dark:bg-amber-950/15'
                      : 'border-border bg-background/60'
                }`}
              >
                <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between sm:gap-3">
                  <div className="flex items-start sm:items-center gap-2.5 sm:gap-3 min-w-0 flex-1">
                    <div
                      className={`flex h-8 sm:h-9 min-w-[34px] sm:min-w-[36px] shrink-0 items-center justify-center rounded-md border px-1.5 sm:px-2 text-[11px] sm:text-xs font-bold tabular-nums ${rankBadgeClass(idx)}`}
                    >
                      {idx === 0 ? <Award className="size-3.5 sm:size-4 mr-0.5" /> : null}#{idx + 1}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-col gap-1 sm:flex-row sm:flex-wrap sm:items-center sm:gap-2">
                        <span className="text-sm font-semibold text-foreground leading-snug break-words sm:truncate">
                          {row.customerName}
                        </span>
                        <div className="flex flex-wrap items-center gap-1.5">
                          {row.matchedTier ? (
                            <span
                              title={row.matchedTier.rewardDescription || undefined}
                              className="inline-flex items-center gap-1 rounded border border-emerald-500/40 bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-emerald-800 dark:text-emerald-200"
                            >
                              <Award className="size-3 shrink-0" />
                              Qualifies: {row.matchedTier.label}
                            </span>
                          ) : activePeriodRanges.length > 0 ? (
                            <span className="rounded border border-border bg-card px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground tabular-nums">
                              {row.amountToQualify !== null
                                ? `${formatMoney(row.amountToQualify, currency)} to qualify`
                                : 'Outside range'}
                            </span>
                          ) : (
                            <span className="rounded border border-border bg-card px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
                              #{idx + 1}
                            </span>
                          )}
                          {row.isFullyPaid ? (
                            <span className="inline-flex items-center gap-0.5 rounded border border-emerald-500/30 bg-emerald-500/10 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-700 dark:text-emerald-300">
                              <CheckCircle2 className="size-3 shrink-0" />
                              Fully paid
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-0.5 rounded border border-amber-500/40 bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-amber-800 dark:text-amber-300">
                              Part payment counted
                            </span>
                          )}
                        </div>
                      </div>
                      <div className="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[11px] text-muted-foreground">
                        {row.phone && <span className="tabular-nums">{row.phone}</span>}
                        <span className="tabular-nums">
                          {row.invoiceCount} invoice{row.invoiceCount === 1 ? '' : 's'} · {row.paymentCount} payment{row.paymentCount === 1 ? '' : 's'}
                        </span>
                        {row.matchedTier?.rewardDescription && (
                          <span className="font-medium text-emerald-700 dark:text-emerald-300">
                            Reward: {row.matchedTier.rewardDescription}
                          </span>
                        )}
                        {bizFilter === 'all' && row.businessNames.length > 0 && (
                          <span className="truncate max-w-full sm:max-w-[260px]">
                            {row.businessNames.join(', ')}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-3 border-t border-border/60 pt-2.5 sm:border-t-0 sm:pt-0 sm:justify-end sm:gap-4 shrink-0">
                    <div className="text-left sm:text-right min-w-0">
                      <div className="text-sm font-bold tabular-nums text-primary">
                        {formatMoney(row.totalPaid, currency)}{' '}
                        <span className="text-[10px] font-medium text-muted-foreground">
                          {row.isFullyPaid ? 'paid' : 'part paid'}
                        </span>
                      </div>
                      <div className="text-[11px] text-muted-foreground tabular-nums">
                        {row.sharePct}% of period paid
                      </div>
                      {!row.isFullyPaid && (
                        <div className="text-[10px] font-medium text-amber-700 dark:text-amber-300 tabular-nums">
                          Balance unpaid: {formatMoney(row.outstandingAllTime, currency)} (excluded)
                        </div>
                      )}
                    </div>

                    {row.phone && (
                      <div className="flex items-center gap-1.5 shrink-0">
                        <a
                          href={`https://wa.me/${waPhone}?text=${thankYouMsg}`}
                          target="_blank"
                          rel="noreferrer"
                          title="Send thank-you / reward message on WhatsApp"
                          className="inline-flex h-8 items-center gap-1 rounded-md border border-emerald-500/35 bg-emerald-500/10 px-2.5 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/20 whitespace-nowrap"
                        >
                          <MessageSquare className="size-3.5 shrink-0" />
                          Reward
                        </a>
                        <button
                          type="button"
                          title="Copy phone number"
                          onClick={() => {
                            void navigator.clipboard
                              ?.writeText(row.phone)
                              .then(() => onToast?.(`Copied ${row.customerName}'s number`))
                              .catch(() => onToast?.(row.phone));
                          }}
                          className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-border bg-card text-muted-foreground hover:text-foreground hover:bg-secondary cursor-pointer"
                        >
                          <Copy className="size-3.5" />
                        </button>
                      </div>
                    )}
                  </div>
                </div>

                {/* Visual performance share bar */}
                <div className="mt-2.5 h-1.5 w-full overflow-hidden rounded-full bg-muted">
                  <div
                    className={`h-full rounded-full transition-all ${
                      row.matchedTier
                        ? 'bg-emerald-500'
                        : idx === 0
                          ? 'bg-amber-500'
                          : idx === 1
                            ? 'bg-primary'
                            : idx === 2
                              ? 'bg-orange-400'
                              : 'bg-primary/65'
                    }`}
                    style={{ width: `${barWidth}%` }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
