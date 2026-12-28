import React, { useMemo, useState } from 'react';
import {
  Award,
  CheckCircle2,
  Copy,
  ExternalLink,
  MessageSquare,
  Trophy,
  Users,
} from 'lucide-react';
import type { Business, Customer, Invoice, Payment } from '../types/ggap';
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
  outstandingAllTime: number;
  invoiceCount: number;
  paymentCount: number;
  sharePct: number;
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
    // Monday-based week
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

export function TopCustomersPerformanceCard({
  businesses,
  customers,
  invoices,
  payments,
  currency = 'GHS',
  onOpenCustomers,
  onToast,
}: {
  businesses: Business[];
  customers: Customer[];
  invoices: Invoice[];
  payments: Payment[];
  currency?: string;
  onOpenCustomers?: () => void;
  onToast?: (msg: string) => void;
}) {
  const [period, setPeriod] = useState<CustomerPerfPeriod>('quarter');
  const [bizFilter, setBizFilter] = useState<string>('all');

  const bounds = useMemo(() => getPeriodBounds(period), [period]);

  const stats = useMemo(() => {
    const bizMap = new Map(businesses.map((b) => [b.id, b.name]));
    const custById = new Map(customers.map((c) => [c.id, c]));
    const custByName = new Map(
      customers.map((c) => [c.name.trim().toLowerCase(), c])
    );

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

    // Outstanding balances across active invoices (helps CEO see if a top customer has clean credit)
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

    const baseTotal = periodTotalPaid > 0 ? periodTotalPaid : periodTotalInvoiced;

    const ranked: RankedCustomerRow[] = Array.from(agg.values())
      .sort(
        (a, b) =>
          b.totalPaid - a.totalPaid ||
          b.totalInvoiced - a.totalInvoiced ||
          b.invoiceCount - a.invoiceCount
      )
      .slice(0, 5)
      .map((r) => {
        const scoreVal = periodTotalPaid > 0 ? r.totalPaid : r.totalInvoiced;
        return {
          key: r.key,
          customerId: r.customerId,
          customerName: r.customerName,
          phone: r.phone,
          businessNames: Array.from(r.bizSet),
          totalPaid: Math.round(r.totalPaid * 100) / 100,
          totalInvoiced: Math.round(r.totalInvoiced * 100) / 100,
          outstandingAllTime: Math.round((outstandingByKey.get(r.key) || 0) * 100) / 100,
          invoiceCount: r.invoiceCount,
          paymentCount: r.paymentCount,
          sharePct: baseTotal > 0 ? Math.round((scoreVal / baseTotal) * 1000) / 10 : 0,
        };
      });

    const top5Paid = ranked.reduce((s, r) => s + r.totalPaid, 0);
    const top5Share =
      periodTotalPaid > 0 ? Math.round((top5Paid / periodTotalPaid) * 1000) / 10 : 0;

    return {
      ranked,
      periodTotalPaid,
      periodTotalInvoiced,
      top5Paid,
      top5Share,
      totalActiveCustomers: agg.size,
      maxMetric: Math.max(
        1,
        ...ranked.map((r) => (periodTotalPaid > 0 ? r.totalPaid : r.totalInvoiced))
      ),
    };
  }, [businesses, customers, invoices, payments, bounds, bizFilter]);

  const rankBadgeClass = (idx: number) => {
    if (idx === 0) return 'bg-amber-400/20 text-amber-800 dark:text-amber-300 border-amber-400/50';
    if (idx === 1) return 'bg-slate-300/35 text-slate-800 dark:text-slate-200 border-slate-400/40';
    if (idx === 2) return 'bg-orange-400/20 text-orange-800 dark:text-orange-300 border-orange-400/40';
    return 'bg-muted text-muted-foreground border-border';
  };

  const rewardLabel = (idx: number) => {
    if (idx === 0) return '1st · Top Reward';
    if (idx === 1) return '2nd · Gold Tier';
    if (idx === 2) return '3rd · Silver Tier';
    return `#${idx + 1}`;
  };

  const periodTabs: Array<{ id: CustomerPerfPeriod; label: string }> = [
    { id: 'week', label: 'Week' },
    { id: 'quarter', label: 'Quarter' },
    { id: 'year', label: 'Year' },
  ];

  return (
    <section
      className="rounded-xl border border-border bg-card p-5 space-y-4"
      aria-labelledby="ceo-top-customers-heading"
    >
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-border pb-3">
        <div>
          <h2
            id="ceo-top-customers-heading"
            className="flex items-center gap-2 text-base font-semibold"
          >
            <Trophy className="size-5 text-amber-500" />
            Customers Performance — Top 5 to Reward
          </h2>
          <p className="text-xs text-muted-foreground mt-0.5">
            Highest-paying customers for <strong>{bounds.label}</strong> to recognize and reward.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {businesses.length > 1 && (
            <select
              value={bizFilter}
              onChange={(e) => setBizFilter(e.target.value)}
              aria-label="Filter top customers by business"
              className="h-9 rounded-md border border-border bg-background px-2.5 text-xs font-medium cursor-pointer"
            >
              <option value="all">All businesses</option>
              {businesses.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </select>
          )}
          <div className="inline-flex rounded-md border border-border bg-muted/40 p-0.5">
            {periodTabs.map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setPeriod(t.id)}
                className={`rounded-sm px-3 py-1.5 text-xs font-semibold cursor-pointer transition-colors ${
                  period === t.id
                    ? 'bg-primary text-primary-foreground shadow-xs'
                    : 'text-muted-foreground hover:text-foreground'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>
          {onOpenCustomers && (
            <button
              type="button"
              onClick={onOpenCustomers}
              className="inline-flex h-9 items-center gap-1 rounded-md border border-border bg-background px-3 text-xs font-medium hover:bg-secondary cursor-pointer"
            >
              Directory
              <ExternalLink className="size-3" />
            </button>
          )}
        </div>
      </div>

      {/* Period Summary Strip */}
      <div className="grid gap-3 sm:grid-cols-3">
        <div className="rounded-lg border border-border bg-muted/25 px-3.5 py-2.5">
          <div className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
            Top 5 Total Paid
          </div>
          <div className="mt-0.5 text-lg font-semibold tabular-nums text-primary">
            {formatMoney(stats.top5Paid, currency)}
          </div>
          <div className="text-[11px] text-muted-foreground">
            {stats.top5Share}% of period collections
          </div>
        </div>
        <div className="rounded-lg border border-border bg-muted/25 px-3.5 py-2.5">
          <div className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
            Total Period Collected
          </div>
          <div className="mt-0.5 text-lg font-semibold tabular-nums">
            {formatMoney(stats.periodTotalPaid, currency)}
          </div>
          <div className="text-[11px] text-muted-foreground tabular-nums">
            Invoiced: {formatMoney(stats.periodTotalInvoiced, currency)}
          </div>
        </div>
        <div className="rounded-lg border border-border bg-muted/25 px-3.5 py-2.5">
          <div className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
            Active Buying Customers
          </div>
          <div className="mt-0.5 text-lg font-semibold tabular-nums">
            {stats.totalActiveCustomers}
          </div>
          <div className="text-[11px] text-muted-foreground">
            Ranked by verified payments received
          </div>
        </div>
      </div>

      {/* Top 5 Leaderboard */}
      {stats.ranked.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-lg border border-dashed border-border py-10 text-center">
          <Users className="size-8 text-muted-foreground/45 mb-2" />
          <p className="text-sm font-medium text-foreground">
            No customer sales recorded for this {period} yet
          </p>
          <p className="text-xs text-muted-foreground mt-0.5">
            Switch between Week, Quarter, and Year to compare top-performing customers.
          </p>
        </div>
      ) : (
        <div className="space-y-2.5">
          {stats.ranked.map((row, idx) => {
            const metricVal = stats.periodTotalPaid > 0 ? row.totalPaid : row.totalInvoiced;
            const barWidth = Math.max(4, (metricVal / stats.maxMetric) * 100);
            const waPhone = formatWaPhone(row.phone);
            const thankYouMsg = encodeURIComponent(
              `Hello ${row.customerName}, thank you for being one of our top valued customers this ${period}! We truly appreciate your continued loyalty and would love to recognize you with a special reward.`
            );
            return (
              <div
                key={row.key}
                className={`rounded-lg border p-3.5 transition-colors ${
                  idx === 0
                    ? 'border-amber-400/45 bg-amber-50/40 dark:bg-amber-950/15'
                    : 'border-border bg-background/60'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0 flex-1">
                    <div
                      className={`flex h-9 min-w-[36px] shrink-0 items-center justify-center rounded-md border px-2 text-xs font-bold tabular-nums ${rankBadgeClass(idx)}`}
                    >
                      {idx === 0 ? <Award className="size-4 mr-0.5" /> : null}#{idx + 1}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="truncate text-sm font-semibold text-foreground">
                          {row.customerName}
                        </span>
                        <span className="rounded border border-border bg-card px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
                          {rewardLabel(idx)}
                        </span>
                        {row.outstandingAllTime <= 0.01 && row.totalPaid > 0 && (
                          <span className="inline-flex items-center gap-0.5 rounded border border-emerald-500/30 bg-emerald-500/10 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-700 dark:text-emerald-300">
                            <CheckCircle2 className="size-3" />
                            Zero debt
                          </span>
                        )}
                      </div>
                      <div className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] text-muted-foreground">
                        {row.phone && <span className="tabular-nums">{row.phone}</span>}
                        <span className="tabular-nums">
                          {row.invoiceCount} invoice{row.invoiceCount === 1 ? '' : 's'} · {row.paymentCount} payment{row.paymentCount === 1 ? '' : 's'}
                        </span>
                        {bizFilter === 'all' && row.businessNames.length > 0 && (
                          <span className="truncate max-w-[260px]">
                            {row.businessNames.join(', ')}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-4">
                    <div className="text-right">
                      <div className="text-sm font-bold tabular-nums text-primary">
                        {formatMoney(row.totalPaid, currency)}
                      </div>
                      <div className="text-[11px] text-muted-foreground tabular-nums">
                        Invoiced {formatMoney(row.totalInvoiced, currency)} · {row.sharePct}% share
                      </div>
                      {row.outstandingAllTime > 0.01 && (
                        <div className="text-[10px] font-medium text-destructive tabular-nums">
                          Owes {formatMoney(row.outstandingAllTime, currency)}
                        </div>
                      )}
                    </div>

                    {row.phone && (
                      <div className="flex items-center gap-1.5">
                        <a
                          href={`https://wa.me/${waPhone}?text=${thankYouMsg}`}
                          target="_blank"
                          rel="noreferrer"
                          title="Send thank-you / reward message on WhatsApp"
                          className="inline-flex h-8 items-center gap-1 rounded-md border border-emerald-500/35 bg-emerald-500/10 px-2.5 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/20"
                        >
                          <MessageSquare className="size-3.5" />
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
                          className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-border bg-card text-muted-foreground hover:text-foreground hover:bg-secondary cursor-pointer"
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
                      idx === 0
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
