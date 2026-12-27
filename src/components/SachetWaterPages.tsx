import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Banknote,
  Boxes,
  CheckCircle2,
  Droplets,
  Factory,
  FlaskConical,
  Lock,
  Package,
  Plus,
  RefreshCw,
  RotateCcw,
  Save,
  Settings,
  ShieldCheck,
  Truck,
  Users,
  Wallet,
  Wrench,
  X,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { api } from '../lib/api';
import { formatDateTime, formatMoney } from '../lib/format';
import {
  WATER_DEFAULT_PRODUCT,
  buildDefaultWaterSettings,
  canSetWaterSellingPrice,
} from '../lib/sachetWaterConfig';
import type { Business, WaterProductConfig, WaterSettings } from '../types/ggap';

type WaterPeriod = 'daily' | 'weekly' | 'monthly' | 'quarterly' | 'annual';

const PERIOD_OPTIONS: Array<{ key: WaterPeriod; label: string }> = [
  { key: 'daily', label: 'Daily' },
  { key: 'weekly', label: 'Weekly' },
  { key: 'monthly', label: 'Monthly' },
  { key: 'quarterly', label: 'Quarterly' },
  { key: 'annual', label: 'Annual' },
];

type WaterSummaryPayload = Awaited<ReturnType<typeof api.getWaterSummary>>;

function MetricCard({
  label,
  value,
  sub,
  tone = 'default',
}: {
  label: string;
  value: string | number;
  sub?: string;
  tone?: 'default' | 'sky' | 'emerald' | 'amber' | 'rose';
}) {
  const valueTone =
    tone === 'sky'
      ? 'text-sky-700 dark:text-sky-300'
      : tone === 'emerald'
        ? 'text-emerald-700 dark:text-emerald-400'
        : tone === 'amber'
          ? 'text-amber-700 dark:text-amber-400'
          : tone === 'rose'
            ? 'text-rose-700 dark:text-rose-400'
            : 'text-foreground';
  return (
    <div className="rounded-lg border border-border bg-card p-3.5">
      <div className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
        {label}
      </div>
      <div className={`mt-1 text-lg font-bold tabular-nums ${valueTone}`}>{value}</div>
      {sub ? <div className="mt-0.5 text-[11px] text-muted-foreground">{sub}</div> : null}
    </div>
  );
}

export function SachetWaterDashboard({
  biz,
  navigate,
}: {
  biz: Business;
  navigate: (to: string) => void;
}) {
  const { workspace, user } = useApp();
  const [period, setPeriod] = useState<WaterPeriod>('monthly');
  const [summary, setSummary] = useState<WaterSummaryPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const canPrice = canSetWaterSellingPrice(user?.role);

  const waterProducts = useMemo(
    () => (workspace?.waterProducts || []).filter((p) => p.businessId === biz.id),
    [workspace?.waterProducts, biz.id]
  );

  const needsPriceSetup = useMemo(() => {
    if (waterProducts.length === 0) return true;
    return waterProducts.every((p) => Number(p.sellingPrice || 0) <= 0);
  }, [waterProducts]);

  const plantHealth = useMemo(() => {
    const qc = (workspace?.waterQualityRecords || []).filter((q) => q.businessId === biz.id);
    const qcPassed = qc.filter((q) => q.outcome === 'passed').length;
    const qcFailed = qc.filter((q) => q.outcome === 'failed').length;
    const qcPending = qc.filter((q) => q.outcome === 'pending').length;

    const maint = (workspace?.waterMaintenanceLogs || []).filter((m) => m.businessId === biz.id);
    const openFaults = maint.filter((m) => m.status === 'open').length;
    const inProgress = maint.filter((m) => m.status === 'in_progress').length;
    const maintCost = maint.reduce((s, m) => s + Number(m.maintenanceCost || 0), 0);

    const todayMs = new Date(`${new Date().toISOString().slice(0, 10)}T00:00:00`).getTime();
    const overdueServices = maint.filter((m) => {
      if (!m.nextServiceDate) return false;
      const d = new Date(`${m.nextServiceDate.slice(0, 10)}T00:00:00`).getTime();
      return !Number.isNaN(d) && d < todayMs;
    }).length;

    const pendingReturns = (workspace?.waterReturns || []).filter(
      (r) => r.businessId === biz.id && r.status === 'pending_inspection'
    ).length;

    return {
      qcTotal: qc.length,
      qcPassed,
      qcFailed,
      qcPending,
      maintTotal: maint.length,
      openFaults,
      inProgress,
      overdueServices,
      maintCost,
      pendingReturns,
    };
  }, [workspace?.waterQualityRecords, workspace?.waterMaintenanceLogs, workspace?.waterReturns, biz.id]);

  const loadSummary = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const data = await api.getWaterSummary(biz.id, period);
      setSummary(data);
    } catch (err) {
      setError((err as Error).message || 'Could not load sachet water dashboard metrics.');
    } finally {
      setLoading(false);
    }
  }, [biz.id, period]);

  useEffect(() => {
    loadSummary();
  }, [loadSummary]);

  const prod = summary?.production;
  const inv = summary?.inventory;
  const sales = summary?.sales;
  const fin = summary?.finance;
  const dist = summary?.distribution;

  return (
    <div className="space-y-6">
      {/* Header & Period Filter */}
      <div className="flex flex-col gap-3 rounded-xl border border-sky-200/80 bg-gradient-to-r from-sky-50/90 via-card to-cyan-50/60 p-4 dark:border-sky-900/60 dark:from-sky-950/40 dark:via-card dark:to-cyan-950/20 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-sky-600 text-white dark:bg-sky-500">
            <Droplets className="h-5 w-5" />
          </div>
          <div>
            <h2 className="text-base font-bold text-foreground">
              Sachet Water Production & Distribution Overview
            </h2>
            <p className="text-xs text-muted-foreground">
              Live figures from database records
              {summary ? ` · ${summary.fromDate} to ${summary.toDate}` : ''}
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center rounded-lg border border-sky-200 bg-card p-0.5 dark:border-sky-800/70">
            {PERIOD_OPTIONS.map((opt) => (
              <button
                key={opt.key}
                type="button"
                onClick={() => setPeriod(opt.key)}
                className={`rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                  period === opt.key
                    ? 'bg-sky-600 text-white dark:bg-sky-500'
                    : 'text-muted-foreground hover:text-foreground'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={loadSummary}
            disabled={loading}
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-border bg-card text-muted-foreground hover:bg-muted hover:text-foreground cursor-pointer disabled:opacity-50"
            title="Refresh metrics"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {/* CEO/Manager Price Configuration Callout */}
      {canPrice && needsPriceSetup && (
        <div className="flex flex-col gap-3 rounded-xl border border-amber-300/80 bg-amber-50/70 p-4 dark:border-amber-800/60 dark:bg-amber-950/25 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-2.5">
            <Lock className="mt-0.5 h-4 w-4 shrink-0 text-amber-700 dark:text-amber-400" />
            <div>
              <div className="text-sm font-semibold text-amber-900 dark:text-amber-200">
                Set your sachet water selling price
              </div>
              <p className="text-xs text-amber-800/90 dark:text-amber-300/90">
                Selling prices are restricted to the CEO and Business Manager. Configure your default
                500ml (30 sachets/bag) price and any other sizes in Sachet Water Settings.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => navigate('/water/settings')}
            className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-amber-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-amber-700 cursor-pointer"
          >
            Configure Pricing
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {error && (
        <div className="rounded-lg border border-rose-300 bg-rose-50 p-3 text-xs text-rose-700 dark:border-rose-800 dark:bg-rose-950/30 dark:text-rose-300">
          {error}
        </div>
      )}

      {/* 1. Production Statistics */}
      <section className="space-y-2.5">
        <div className="flex items-center justify-between">
          <h3 className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-sky-800 dark:text-sky-300">
            <Factory className="h-4 w-4" />
            Production Statistics
          </h3>
          <button
            type="button"
            onClick={() => navigate('/water/production')}
            className="text-xs font-medium text-sky-700 hover:underline dark:text-sky-400 cursor-pointer"
          >
            Open Production
          </button>
        </div>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <MetricCard
            label="Today's Production"
            value={`${(prod?.todayBags ?? 0).toLocaleString()} bags`}
            sub="Actual output recorded today"
            tone="sky"
          />
          <MetricCard
            label="Total Bags Produced"
            value={`${(prod?.totalBags ?? 0).toLocaleString()}`}
            sub={`${prod?.batchCount ?? 0} batch(es) in period`}
          />
          <MetricCard
            label="Total Sachets Produced"
            value={`${(prod?.totalSachets ?? 0).toLocaleString()}`}
            sub="Bags × sachets per bag"
          />
          <MetricCard
            label="Production Target"
            value={`${(prod?.targetBags ?? 0).toLocaleString()} bags`}
            sub="Planned or daily target"
          />
          <MetricCard
            label="Production Efficiency"
            value={`${(prod?.efficiencyPct ?? 0).toFixed(1)}%`}
            sub="Actual ÷ target"
            tone={(prod?.efficiencyPct ?? 0) >= 90 ? 'emerald' : (prod?.efficiencyPct ?? 0) > 0 ? 'amber' : 'default'}
          />
          <MetricCard
            label="Rejected / Damaged"
            value={`${(prod?.rejectedOrDamagedBags ?? 0).toLocaleString()} bags`}
            sub={`${(prod?.rejectedSachets ?? 0).toLocaleString()} rejected sachets`}
            tone={(prod?.rejectedOrDamagedBags ?? 0) > 0 ? 'rose' : 'default'}
          />
          <MetricCard
            label="Machine Downtime"
            value={`${(prod?.downtimeMins ?? 0).toLocaleString()} mins`}
            sub="Recorded across batches"
          />
          <MetricCard
            label="Production Cost"
            value={formatMoney(prod?.productionCost ?? 0)}
            sub="Materials, labour & utilities"
          />
        </div>
      </section>

      {/* 2. Inventory Statistics */}
      <section className="space-y-2.5">
        <div className="flex items-center justify-between">
          <h3 className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-sky-800 dark:text-sky-300">
            <Boxes className="h-4 w-4" />
            Inventory Statistics
          </h3>
          <button
            type="button"
            onClick={() => navigate('/inventory/stock')}
            className="text-xs font-medium text-sky-700 hover:underline dark:text-sky-400 cursor-pointer"
          >
            Manage Stock
          </button>
        </div>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <MetricCard
            label="Available Raw Materials"
            value={`${inv?.rawMaterialItems ?? 0} items`}
            sub={`Value: ${formatMoney(inv?.rawMaterialValue ?? 0)}`}
          />
          <MetricCard
            label="Sachet Packaging Film"
            value={`${(inv?.packagingFilmQty ?? 0).toLocaleString()}`}
            sub="Rolls / units on hand"
            tone="sky"
          />
          <MetricCard
            label="Finished Goods Stock"
            value={`${(inv?.finishedGoodsBags ?? 0).toLocaleString()} bags`}
            sub="Approved & ready for sale"
            tone="emerald"
          />
          <MetricCard
            label="Bags Sold"
            value={`${(inv?.bagsSold ?? 0).toLocaleString()}`}
            sub="Cumulative approved sales"
          />
          <MetricCard
            label="Bags Dispatched"
            value={`${(inv?.bagsDispatched ?? 0).toLocaleString()}`}
            sub="Moved via delivery orders"
          />
          <MetricCard
            label="Damaged Stock"
            value={`${(inv?.damagedStockBags ?? 0).toLocaleString()} bags`}
            sub="Excluded from saleable stock"
            tone={(inv?.damagedStockBags ?? 0) > 0 ? 'rose' : 'default'}
          />
          <MetricCard
            label="Low-Stock Alerts"
            value={`${inv?.lowStockAlerts.length ?? 0}`}
            sub="Items at or below reorder level"
            tone={(inv?.lowStockAlerts.length ?? 0) > 0 ? 'amber' : 'emerald'}
          />
          <MetricCard
            label="Configured Products"
            value={`${waterProducts.length}`}
            sub="Active sachet formats"
          />
        </div>

        {inv && inv.lowStockAlerts.length > 0 && (
          <div className="rounded-xl border border-amber-200 bg-card p-3.5 dark:border-amber-900/60">
            <div className="mb-2 flex items-center gap-1.5 text-xs font-semibold text-amber-800 dark:text-amber-300">
              <AlertTriangle className="h-3.5 w-3.5" />
              Low-Stock Replenishment Alerts
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-border text-muted-foreground">
                    <th className="py-1.5 pr-3 font-medium">Item</th>
                    <th className="py-1.5 px-3 text-right font-medium">Current Qty</th>
                    <th className="py-1.5 px-3 text-right font-medium">Reorder Level</th>
                    <th className="py-1.5 pl-3 text-right font-medium">Recommended Qty</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/60">
                  {inv.lowStockAlerts.map((a) => (
                    <tr key={a.id}>
                      <td className="py-1.5 pr-3 font-medium text-foreground">{a.name}</td>
                      <td className="py-1.5 px-3 text-right tabular-nums text-rose-600 dark:text-rose-400">
                        {a.quantity} {a.unit}
                      </td>
                      <td className="py-1.5 px-3 text-right tabular-nums text-muted-foreground">
                        {a.reorderLevel} {a.unit}
                      </td>
                      <td className="py-1.5 pl-3 text-right tabular-nums font-semibold text-sky-700 dark:text-sky-300">
                        {a.recommendedQty} {a.unit}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </section>

      {/* 3. Sales Statistics */}
      <section className="space-y-2.5">
        <div className="flex items-center justify-between">
          <h3 className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-sky-800 dark:text-sky-300">
            <Banknote className="h-4 w-4" />
            Sales Statistics
          </h3>
          <button
            type="button"
            onClick={() => navigate('/sales/invoices')}
            className="text-xs font-medium text-sky-700 hover:underline dark:text-sky-400 cursor-pointer"
          >
            Open Invoices
          </button>
        </div>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <MetricCard
            label="Today's Total Sales"
            value={formatMoney(sales?.todaySales ?? 0)}
            tone="sky"
          />
          <MetricCard
            label="Total Sales (Period)"
            value={formatMoney(sales?.totalSales ?? 0)}
            sub={`${sales?.totalInvoices ?? 0} invoice(s)`}
          />
          <MetricCard
            label="Cash Received"
            value={formatMoney(sales?.cashReceived ?? 0)}
            tone="emerald"
          />
          <MetricCard
            label="Mobile Money Received"
            value={formatMoney(sales?.momoReceived ?? 0)}
            tone="emerald"
          />
          <MetricCard
            label="Bank Payments Received"
            value={formatMoney(sales?.bankReceived ?? 0)}
            tone="emerald"
          />
          <MetricCard
            label="Credit Sales (Period)"
            value={formatMoney(sales?.creditSales ?? 0)}
            sub="Unpaid portion in period"
            tone={(sales?.creditSales ?? 0) > 0 ? 'amber' : 'default'}
          />
          <MetricCard
            label="Outstanding Balances"
            value={formatMoney(sales?.outstandingBalances ?? 0)}
            sub="Total customer receivables"
            tone={(sales?.outstandingBalances ?? 0) > 0 ? 'rose' : 'default'}
          />
          <MetricCard
            label="Invoice Status Breakdown"
            value={`${sales?.paidInvoices ?? 0} / ${sales?.partialInvoices ?? 0} / ${sales?.unpaidInvoices ?? 0}`}
            sub="Paid / Partial / Unpaid"
          />
        </div>
      </section>

      {/* 4. Financial Statistics */}
      <section className="space-y-2.5">
        <div className="flex items-center justify-between">
          <h3 className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-sky-800 dark:text-sky-300">
            <Wallet className="h-4 w-4" />
            Financial Statistics
          </h3>
          <button
            type="button"
            onClick={() => navigate('/finance/liquidity')}
            className="text-xs font-medium text-sky-700 hover:underline dark:text-sky-400 cursor-pointer"
          >
            Cash & Bank
          </button>
        </div>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
          <MetricCard label="Total Revenue" value={formatMoney(fin?.totalRevenue ?? 0)} tone="sky" />
          <MetricCard label="Cost of Production" value={formatMoney(fin?.costOfProduction ?? 0)} />
          <MetricCard label="Cost of Goods Sold" value={formatMoney(fin?.cogs ?? 0)} />
          <MetricCard label="Operating Expenses" value={formatMoney(fin?.operatingExpenses ?? 0)} />
          <MetricCard
            label="Gross Profit"
            value={formatMoney(fin?.grossProfit ?? 0)}
            tone={(fin?.grossProfit ?? 0) >= 0 ? 'emerald' : 'rose'}
          />
          <MetricCard
            label="Net Operating Profit"
            value={formatMoney(fin?.netOperatingProfit ?? 0)}
            tone={(fin?.netOperatingProfit ?? 0) >= 0 ? 'emerald' : 'rose'}
          />
          <MetricCard label="Cash Balance" value={formatMoney(fin?.cashBalance ?? 0)} />
          <MetricCard label="Bank Balance" value={formatMoney(fin?.bankBalance ?? 0)} />
          <MetricCard label="Mobile Money Balance" value={formatMoney(fin?.momoBalance ?? 0)} />
        </div>
      </section>

      {/* 5. Distribution Statistics */}
      <section className="space-y-2.5">
        <div className="flex items-center justify-between">
          <h3 className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-sky-800 dark:text-sky-300">
            <Truck className="h-4 w-4" />
            Distribution Statistics
          </h3>
          <button
            type="button"
            onClick={() => navigate('/water/deliveries')}
            className="text-xs font-medium text-sky-700 hover:underline dark:text-sky-400 cursor-pointer"
          >
            Open Deliveries
          </button>
        </div>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
          <MetricCard label="Awaiting Delivery" value={dist?.awaitingDelivery ?? 0} tone="amber" />
          <MetricCard label="Orders Dispatched" value={dist?.dispatched ?? 0} tone="sky" />
          <MetricCard label="Successful Deliveries" value={dist?.delivered ?? 0} tone="emerald" />
          <MetricCard
            label="Returned Products"
            value={`${(dist?.returnedBags ?? 0).toLocaleString()} bags`}
            tone={(dist?.returnedBags ?? 0) > 0 ? 'rose' : 'default'}
          />
          <MetricCard label="Delivery Expenses" value={formatMoney(dist?.deliveryExpenses ?? 0)} />
        </div>

        <div className="rounded-xl border border-border bg-card p-4">
          <div className="mb-2 text-xs font-semibold text-foreground">Driver Performance</div>
          {!dist || dist.driverPerformance.length === 0 ? (
            <p className="text-xs text-muted-foreground">
              No delivery dispatches recorded in this period yet. Driver trips, delivered bags, and
              returns will populate automatically from Delivery & Distribution orders.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-border text-muted-foreground">
                    <th className="py-1.5 pr-3 font-medium">Driver</th>
                    <th className="py-1.5 px-3 text-right font-medium">Trips</th>
                    <th className="py-1.5 px-3 text-right font-medium">Delivered Bags</th>
                    <th className="py-1.5 pl-3 text-right font-medium">Returned Bags</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/60">
                  {dist.driverPerformance.map((dr) => (
                    <tr key={dr.driverName}>
                      <td className="py-1.5 pr-3 font-medium text-foreground">{dr.driverName}</td>
                      <td className="py-1.5 px-3 text-right tabular-nums">{dr.trips}</td>
                      <td className="py-1.5 px-3 text-right tabular-nums text-emerald-700 dark:text-emerald-400">
                        {dr.deliveredBags.toLocaleString()}
                      </td>
                      <td className="py-1.5 pl-3 text-right tabular-nums text-rose-600 dark:text-rose-400">
                        {dr.returnedBags.toLocaleString()}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </section>

      {/* 6. Quality Control, Maintenance & Quick Actions */}
      <section className="space-y-2.5">
        <div className="flex items-center justify-between">
          <h3 className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-sky-800 dark:text-sky-300">
            <FlaskConical className="h-4 w-4" />
            Quality Control &amp; Plant Health
          </h3>
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => navigate('/water/quality')}
              className="text-xs font-medium text-sky-700 hover:underline dark:text-sky-400 cursor-pointer"
            >
              Open QC
            </button>
            <button
              type="button"
              onClick={() => navigate('/water/maintenance')}
              className="text-xs font-medium text-sky-700 hover:underline dark:text-sky-400 cursor-pointer"
            >
              Open Maintenance
            </button>
          </div>
        </div>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
          <MetricCard
            label="QC Checks Logged"
            value={plantHealth.qcTotal}
            sub={`${plantHealth.qcPassed} passed · ${plantHealth.qcPending} pending`}
            tone={plantHealth.qcTotal > 0 && plantHealth.qcFailed === 0 ? 'emerald' : 'default'}
          />
          <MetricCard
            label="QC Failed Batches"
            value={plantHealth.qcFailed}
            sub="Require review / hold"
            tone={plantHealth.qcFailed > 0 ? 'rose' : 'emerald'}
          />
          <MetricCard
            label="Open Machine Faults"
            value={plantHealth.openFaults}
            sub={`${plantHealth.inProgress} in progress`}
            tone={plantHealth.openFaults > 0 ? 'rose' : 'emerald'}
          />
          <MetricCard
            label="Overdue Services"
            value={plantHealth.overdueServices}
            sub={`Maint. cost: ${formatMoney(plantHealth.maintCost)}`}
            tone={plantHealth.overdueServices > 0 ? 'amber' : 'default'}
          />
          <MetricCard
            label="Returns Pending QC"
            value={plantHealth.pendingReturns}
            sub="Awaiting inspection"
            tone={plantHealth.pendingReturns > 0 ? 'amber' : 'default'}
          />
        </div>

        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
          {[
            { label: 'Water Reports & Analytics', to: '/water/reports', icon: CheckCircle2 },
            { label: 'Returns & Damaged', to: '/water/returns', icon: RotateCcw },
            { label: 'Distributors', to: '/water/distributors', icon: Users },
            { label: 'Plant Settings & Pricing', to: '/water/settings', icon: Wrench },
          ].map((action) => {
            const Icon = action.icon;
            return (
              <button
                key={action.to}
                type="button"
                onClick={() => navigate(action.to)}
                className="flex items-center justify-between gap-2 rounded-lg border border-border bg-card px-3.5 py-2.5 text-left text-xs font-medium text-foreground hover:border-sky-400 hover:bg-sky-50/60 dark:hover:bg-sky-950/30 transition-colors cursor-pointer"
              >
                <span className="flex items-center gap-2 truncate">
                  <Icon className="h-3.5 w-3.5 shrink-0 text-sky-600 dark:text-sky-400" />
                  <span className="truncate">{action.label}</span>
                </span>
                <ArrowRight className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
              </button>
            );
          })}
        </div>
      </section>
    </div>
  );
}

export function SachetWaterSettingsPage() {
  const { activeBusiness, workspace, refreshWorkspace, toast, user } = useApp();
  const businessId = activeBusiness?.id || '';
  const canPrice = canSetWaterSellingPrice(user?.role);

  const products = useMemo(
    () => (workspace?.waterProducts || []).filter((p) => p.businessId === businessId),
    [workspace?.waterProducts, businessId]
  );

  const existingSettings: WaterSettings = useMemo(() => {
    const found = (workspace?.waterSettings || []).find((s) => s.businessId === businessId);
    return found || buildDefaultWaterSettings(businessId);
  }, [workspace?.waterSettings, businessId]);

  const [settingsForm, setSettingsForm] = useState<WaterSettings>(existingSettings);
  const [shiftsText, setShiftsText] = useState(existingSettings.shifts.join(', '));
  const [savingSettings, setSavingSettings] = useState(false);

  const [editorOpen, setEditorOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState<WaterProductConfig | null>(null);
  const [savingProduct, setSavingProduct] = useState(false);
  const [productForm, setProductForm] = useState({
    name: WATER_DEFAULT_PRODUCT.name,
    sachetSizeMl: String(WATER_DEFAULT_PRODUCT.sachetSizeMl),
    sachetsPerBag: String(WATER_DEFAULT_PRODUCT.sachetsPerBag),
    sellingPrice: '',
    wholesalePrice: '',
    distributorPrice: '',
    isDefault: true,
    active: true,
  });

  useEffect(() => {
    setSettingsForm(existingSettings);
    setShiftsText(existingSettings.shifts.join(', '));
  }, [existingSettings]);

  function openNewProduct(useDefault = false) {
    setEditingProduct(null);
    setProductForm({
      name: useDefault ? WATER_DEFAULT_PRODUCT.name : '',
      sachetSizeMl: String(WATER_DEFAULT_PRODUCT.sachetSizeMl),
      sachetsPerBag: String(WATER_DEFAULT_PRODUCT.sachetsPerBag),
      sellingPrice: '',
      wholesalePrice: '',
      distributorPrice: '',
      isDefault: products.length === 0 || useDefault,
      active: true,
    });
    setEditorOpen(true);
  }

  function openEditProduct(p: WaterProductConfig) {
    setEditingProduct(p);
    setProductForm({
      name: p.name,
      sachetSizeMl: String(p.sachetSizeMl),
      sachetsPerBag: String(p.sachetsPerBag),
      sellingPrice: p.sellingPrice > 0 ? String(p.sellingPrice) : '',
      wholesalePrice: p.wholesalePrice !== undefined ? String(p.wholesalePrice) : '',
      distributorPrice: p.distributorPrice !== undefined ? String(p.distributorPrice) : '',
      isDefault: Boolean(p.isDefault),
      active: p.active !== false,
    });
    setEditorOpen(true);
  }

  async function saveProduct(e: React.FormEvent) {
    e.preventDefault();
    if (!businessId) return;
    if (!productForm.name.trim()) {
      toast('Enter a product name.', 'error');
      return;
    }
    setSavingProduct(true);
    try {
      const payload: Record<string, unknown> = {
        businessId,
        name: productForm.name.trim(),
        sachetSizeMl: Number(productForm.sachetSizeMl || 500),
        sachetsPerBag: Number(productForm.sachetsPerBag || 30),
        isDefault: productForm.isDefault,
        active: productForm.active,
      };
      if (canPrice) {
        payload.sellingPrice = productForm.sellingPrice === '' ? 0 : Number(productForm.sellingPrice);
        payload.wholesalePrice = productForm.wholesalePrice === '' ? null : Number(productForm.wholesalePrice);
        payload.distributorPrice =
          productForm.distributorPrice === '' ? null : Number(productForm.distributorPrice);
      }
      if (editingProduct) {
        await api.updateWaterProduct(editingProduct.id, payload);
        toast('Water product updated.');
      } else {
        await api.createWaterProduct(payload);
        toast('Water product created.');
      }
      setEditorOpen(false);
      await refreshWorkspace();
    } catch (err) {
      toast((err as Error).message || 'Could not save water product.', 'error');
    } finally {
      setSavingProduct(false);
    }
  }

  async function saveSettings(e: React.FormEvent) {
    e.preventDefault();
    if (!businessId) return;
    if (!canPrice) {
      toast('Only the CEO or Business Manager can update plant settings.', 'error');
      return;
    }
    setSavingSettings(true);
    try {
      const shifts = shiftsText
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
      await api.updateWaterSettings(businessId, {
        defaultProductName: settingsForm.defaultProductName,
        defaultSachetSizeMl: Number(settingsForm.defaultSachetSizeMl || 500),
        defaultSachetsPerBag: Number(settingsForm.defaultSachetsPerBag || 30),
        dailyProductionTargetBags: Number(settingsForm.dailyProductionTargetBags || 0),
        shifts: shifts.length > 0 ? shifts : ['Morning Shift', 'Afternoon Shift', 'Night Shift'],
        lowStockAlertsEnabled: settingsForm.lowStockAlertsEnabled,
        qcLimits: settingsForm.qcLimits,
      });
      toast('Sachet water settings saved.');
      await refreshWorkspace();
    } catch (err) {
      toast((err as Error).message || 'Could not save settings.', 'error');
    } finally {
      setSavingSettings(false);
    }
  }

  if (!activeBusiness) {
    return (
      <div className="rounded-xl border border-border bg-card p-6 text-sm text-muted-foreground">
        Select a Sachet Water business unit to configure settings.
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="flex items-center gap-2 text-xl font-bold text-foreground">
            <Settings className="h-5 w-5 text-sky-600 dark:text-sky-400" />
            Sachet Water Settings
          </h1>
          <p className="text-xs text-muted-foreground">
            Product sizes, packaging defaults, CEO/Manager pricing controls, shifts, and Ghana
            Standards quality limits for {activeBusiness.name}.
          </p>
        </div>
        <button
          type="button"
          onClick={() => openNewProduct(products.length === 0)}
          className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-sky-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-sky-700 cursor-pointer"
        >
          <Plus className="h-3.5 w-3.5" />
          {products.length === 0 ? 'Set up Default 500ml × 30' : 'Add Product Size'}
        </button>
      </div>

      {/* Pricing Authority Banner */}
      <div
        className={`flex items-start gap-2.5 rounded-xl border p-3.5 text-xs ${
          canPrice
            ? 'border-sky-200 bg-sky-50/70 text-sky-900 dark:border-sky-900/60 dark:bg-sky-950/30 dark:text-sky-200'
            : 'border-amber-200 bg-amber-50/70 text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/30 dark:text-amber-200'
        }`}
      >
        {canPrice ? (
          <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-sky-600 dark:text-sky-400" />
        ) : (
          <Lock className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
        )}
        <div>
          <span className="font-semibold">
            {canPrice ? 'Pricing Authority Enabled:' : 'Read-Only Selling Prices:'}
          </span>{' '}
          {canPrice
            ? 'As CEO or Business Manager, you can set and edit factory-gate, wholesale, and distributor selling prices. All price changes are recorded in the audit log.'
            : 'Selling prices for Sachet Water products can only be set or changed by the CEO or Business Manager.'}
        </div>
      </div>

      {/* Products & Packaging Table */}
      <div className="rounded-xl border border-border bg-card">
        <div className="flex items-center justify-between border-b border-border px-4 py-3">
          <div>
            <h2 className="text-sm font-bold text-foreground">Water Products & Packaging Sizes</h2>
            <p className="text-xs text-muted-foreground">
              Default standard: 500ml Sachet Drinking Water · 30 sachets per bag.
            </p>
          </div>
          {products.length === 0 && (
            <button
              type="button"
              onClick={() => openNewProduct(true)}
              className="rounded-md border border-sky-300 bg-sky-50 px-2.5 py-1.5 text-xs font-semibold text-sky-700 hover:bg-sky-100 dark:border-sky-800 dark:bg-sky-950/40 dark:text-sky-300 cursor-pointer"
            >
              Add 500ml × 30 Default
            </button>
          )}
        </div>
        {products.length === 0 ? (
          <div className="p-6 text-center text-xs text-muted-foreground">
            No sachet water product sizes configured yet. Click{' '}
            <span className="font-semibold text-foreground">Set up Default 500ml × 30</span> to add
            your first product and set its selling price.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-border bg-muted/40 text-muted-foreground">
                  <th className="px-4 py-2.5 font-medium">Product</th>
                  <th className="px-3 py-2.5 font-medium">Size</th>
                  <th className="px-3 py-2.5 text-right font-medium">Sachets / Bag</th>
                  <th className="px-3 py-2.5 text-right font-medium">Selling Price</th>
                  <th className="px-3 py-2.5 text-right font-medium">Wholesale</th>
                  <th className="px-3 py-2.5 text-right font-medium">Distributor</th>
                  <th className="px-3 py-2.5 font-medium">Price Updated By</th>
                  <th className="px-4 py-2.5 text-right font-medium">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/70">
                {products.map((p) => (
                  <tr key={p.id} className="hover:bg-muted/20">
                    <td className="px-4 py-2.5">
                      <div className="font-semibold text-foreground">{p.name}</div>
                      <div className="text-[11px] text-muted-foreground">
                        {p.isDefault ? 'Default product · ' : ''}
                        {p.active ? 'Active' : 'Inactive'}
                      </div>
                    </td>
                    <td className="px-3 py-2.5 tabular-nums">{p.sachetSizeMl} ml</td>
                    <td className="px-3 py-2.5 text-right tabular-nums">{p.sachetsPerBag}</td>
                    <td className="px-3 py-2.5 text-right font-semibold tabular-nums text-sky-700 dark:text-sky-300">
                      {p.sellingPrice > 0 ? formatMoney(p.sellingPrice) : 'Not set'}
                    </td>
                    <td className="px-3 py-2.5 text-right tabular-nums text-muted-foreground">
                      {p.wholesalePrice !== undefined ? formatMoney(p.wholesalePrice) : '—'}
                    </td>
                    <td className="px-3 py-2.5 text-right tabular-nums text-muted-foreground">
                      {p.distributorPrice !== undefined ? formatMoney(p.distributorPrice) : '—'}
                    </td>
                    <td className="px-3 py-2.5 text-[11px] text-muted-foreground">
                      {p.priceUpdatedBy ? (
                        <div>
                          <div>{p.priceUpdatedBy}</div>
                          {p.priceUpdatedAt && <div>{formatDateTime(p.priceUpdatedAt)}</div>}
                        </div>
                      ) : (
                        '—'
                      )}
                    </td>
                    <td className="px-4 py-2.5 text-right">
                      <button
                        type="button"
                        onClick={() => openEditProduct(p)}
                        className="rounded-md border border-border px-2.5 py-1 text-xs font-medium text-foreground hover:bg-muted cursor-pointer"
                      >
                        {canPrice ? 'Edit / Price' : 'View / Edit'}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Inline Product Editor Modal */}
      {editorOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <form
            onSubmit={saveProduct}
            className="w-full max-w-lg rounded-xl border border-border bg-card p-5 shadow-lg space-y-4"
          >
            <div className="flex items-center justify-between border-b border-border pb-3">
              <h3 className="text-sm font-bold text-foreground">
                {editingProduct ? 'Edit Water Product' : 'Add Water Product'}
              </h3>
              <button
                type="button"
                onClick={() => setEditorOpen(false)}
                className="rounded p-1 text-muted-foreground hover:bg-muted hover:text-foreground cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <label className="sm:col-span-2 block space-y-1 text-xs">
                <span className="font-medium text-foreground">Product Name</span>
                <input
                  required
                  value={productForm.name}
                  onChange={(e) => setProductForm((f) => ({ ...f, name: e.target.value }))}
                  placeholder="500ml Sachet Drinking Water"
                  className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm"
                />
              </label>
              <label className="block space-y-1 text-xs">
                <span className="font-medium text-foreground">Sachet Size (ml)</span>
                <input
                  type="number"
                  min={1}
                  required
                  value={productForm.sachetSizeMl}
                  onChange={(e) => setProductForm((f) => ({ ...f, sachetSizeMl: e.target.value }))}
                  className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm tabular-nums"
                />
              </label>
              <label className="block space-y-1 text-xs">
                <span className="font-medium text-foreground">Sachets per Bag</span>
                <input
                  type="number"
                  min={1}
                  required
                  value={productForm.sachetsPerBag}
                  onChange={(e) => setProductForm((f) => ({ ...f, sachetsPerBag: e.target.value }))}
                  className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm tabular-nums"
                />
              </label>
            </div>

            <div className="rounded-lg border border-sky-200/80 bg-sky-50/50 p-3 dark:border-sky-900/60 dark:bg-sky-950/20 space-y-3">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-sky-900 dark:text-sky-200">
                {canPrice ? <ShieldCheck className="h-3.5 w-3.5" /> : <Lock className="h-3.5 w-3.5" />}
                Selling Prices (per bag, GHS) — CEO & Manager Only
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <label className="block space-y-1 text-xs">
                  <span className="font-medium text-foreground">Standard Price</span>
                  <input
                    type="number"
                    min={0}
                    step="0.01"
                    disabled={!canPrice}
                    value={productForm.sellingPrice}
                    onChange={(e) => setProductForm((f) => ({ ...f, sellingPrice: e.target.value }))}
                    placeholder="0.00"
                    className="h-9 w-full rounded-md border border-input bg-background px-2.5 text-sm tabular-nums disabled:opacity-60"
                  />
                </label>
                <label className="block space-y-1 text-xs">
                  <span className="font-medium text-foreground">Wholesale</span>
                  <input
                    type="number"
                    min={0}
                    step="0.01"
                    disabled={!canPrice}
                    value={productForm.wholesalePrice}
                    onChange={(e) => setProductForm((f) => ({ ...f, wholesalePrice: e.target.value }))}
                    placeholder="Optional"
                    className="h-9 w-full rounded-md border border-input bg-background px-2.5 text-sm tabular-nums disabled:opacity-60"
                  />
                </label>
                <label className="block space-y-1 text-xs">
                  <span className="font-medium text-foreground">Distributor</span>
                  <input
                    type="number"
                    min={0}
                    step="0.01"
                    disabled={!canPrice}
                    value={productForm.distributorPrice}
                    onChange={(e) => setProductForm((f) => ({ ...f, distributorPrice: e.target.value }))}
                    placeholder="Optional"
                    className="h-9 w-full rounded-md border border-input bg-background px-2.5 text-sm tabular-nums disabled:opacity-60"
                  />
                </label>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-4 text-xs">
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={productForm.isDefault}
                  onChange={(e) => setProductForm((f) => ({ ...f, isDefault: e.target.checked }))}
                />
                Set as default production product
              </label>
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={productForm.active}
                  onChange={(e) => setProductForm((f) => ({ ...f, active: e.target.checked }))}
                />
                Active
              </label>
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-border">
              <button
                type="button"
                onClick={() => setEditorOpen(false)}
                className="rounded-lg border border-border px-3.5 py-2 text-xs font-medium hover:bg-muted cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingProduct}
                className="inline-flex items-center gap-1.5 rounded-lg bg-sky-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-sky-700 disabled:opacity-60 cursor-pointer"
              >
                <Save className="h-3.5 w-3.5" />
                {savingProduct ? 'Saving...' : 'Save Product'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Plant Defaults & Ghana Standards QC Limits */}
      <form onSubmit={saveSettings} className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <div className="rounded-xl border border-border bg-card p-4 space-y-4">
          <div>
            <h2 className="text-sm font-bold text-foreground">Production Defaults & Shifts</h2>
            <p className="text-xs text-muted-foreground">
              Used as default values when creating new production batches.
            </p>
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <label className="sm:col-span-2 block space-y-1 text-xs">
              <span className="font-medium">Default Product Name</span>
              <input
                disabled={!canPrice}
                value={settingsForm.defaultProductName}
                onChange={(e) =>
                  setSettingsForm((s) => ({ ...s, defaultProductName: e.target.value }))
                }
                className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm disabled:opacity-60"
              />
            </label>
            <label className="block space-y-1 text-xs">
              <span className="font-medium">Default Size (ml)</span>
              <input
                type="number"
                min={1}
                disabled={!canPrice}
                value={settingsForm.defaultSachetSizeMl}
                onChange={(e) =>
                  setSettingsForm((s) => ({ ...s, defaultSachetSizeMl: Number(e.target.value || 500) }))
                }
                className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm tabular-nums disabled:opacity-60"
              />
            </label>
            <label className="block space-y-1 text-xs">
              <span className="font-medium">Default Sachets / Bag</span>
              <input
                type="number"
                min={1}
                disabled={!canPrice}
                value={settingsForm.defaultSachetsPerBag}
                onChange={(e) =>
                  setSettingsForm((s) => ({ ...s, defaultSachetsPerBag: Number(e.target.value || 30) }))
                }
                className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm tabular-nums disabled:opacity-60"
              />
            </label>
            <label className="block space-y-1 text-xs">
              <span className="font-medium">Daily Target (Bags)</span>
              <input
                type="number"
                min={0}
                disabled={!canPrice}
                value={settingsForm.dailyProductionTargetBags}
                onChange={(e) =>
                  setSettingsForm((s) => ({
                    ...s,
                    dailyProductionTargetBags: Number(e.target.value || 0),
                  }))
                }
                className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm tabular-nums disabled:opacity-60"
              />
            </label>
            <label className="block space-y-1 text-xs">
              <span className="font-medium">Production Shifts (comma separated)</span>
              <input
                disabled={!canPrice}
                value={shiftsText}
                onChange={(e) => setShiftsText(e.target.value)}
                className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm disabled:opacity-60"
              />
            </label>
          </div>
          <label className="inline-flex items-center gap-2 text-xs cursor-pointer">
            <input
              type="checkbox"
              disabled={!canPrice}
              checked={settingsForm.lowStockAlertsEnabled}
              onChange={(e) =>
                setSettingsForm((s) => ({ ...s, lowStockAlertsEnabled: e.target.checked }))
              }
            />
            Enable automatic low-stock replenishment alerts on the dashboard
          </label>
        </div>

        <div className="rounded-xl border border-border bg-card p-4 space-y-4">
          <div>
            <h2 className="text-sm font-bold text-foreground">
              Quality Control Limits (Configurable)
            </h2>
            <p className="text-xs text-muted-foreground">
              Enter your approved Ghana Standards Authority / FDA drinking water specification
              limits. Leave blank until verified by your lab.
            </p>
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <label className="sm:col-span-2 block space-y-1 text-xs">
              <span className="font-medium">Authority / Standard Reference</span>
              <input
                disabled={!canPrice}
                value={settingsForm.qcLimits.authorityReference || ''}
                onChange={(e) =>
                  setSettingsForm((s) => ({
                    ...s,
                    qcLimits: { ...s.qcLimits, authorityReference: e.target.value },
                  }))
                }
                placeholder="e.g., GSA Drinking Water Standard ref."
                className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm disabled:opacity-60"
              />
            </label>
            <label className="block space-y-1 text-xs">
              <span className="font-medium">pH Minimum</span>
              <input
                type="number"
                step="0.1"
                disabled={!canPrice}
                value={settingsForm.qcLimits.phMin ?? ''}
                onChange={(e) =>
                  setSettingsForm((s) => ({
                    ...s,
                    qcLimits: {
                      ...s.qcLimits,
                      phMin: e.target.value === '' ? undefined : Number(e.target.value),
                    },
                  }))
                }
                placeholder="Unset"
                className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm tabular-nums disabled:opacity-60"
              />
            </label>
            <label className="block space-y-1 text-xs">
              <span className="font-medium">pH Maximum</span>
              <input
                type="number"
                step="0.1"
                disabled={!canPrice}
                value={settingsForm.qcLimits.phMax ?? ''}
                onChange={(e) =>
                  setSettingsForm((s) => ({
                    ...s,
                    qcLimits: {
                      ...s.qcLimits,
                      phMax: e.target.value === '' ? undefined : Number(e.target.value),
                    },
                  }))
                }
                placeholder="Unset"
                className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm tabular-nums disabled:opacity-60"
              />
            </label>
            <label className="block space-y-1 text-xs">
              <span className="font-medium">Turbidity Max (NTU)</span>
              <input
                type="number"
                step="0.1"
                disabled={!canPrice}
                value={settingsForm.qcLimits.turbidityMaxNtu ?? ''}
                onChange={(e) =>
                  setSettingsForm((s) => ({
                    ...s,
                    qcLimits: {
                      ...s.qcLimits,
                      turbidityMaxNtu: e.target.value === '' ? undefined : Number(e.target.value),
                    },
                  }))
                }
                placeholder="Unset"
                className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm tabular-nums disabled:opacity-60"
              />
            </label>
            <label className="block space-y-1 text-xs">
              <span className="font-medium">TDS Max (mg/L)</span>
              <input
                type="number"
                step="1"
                disabled={!canPrice}
                value={settingsForm.qcLimits.tdsMaxMgL ?? ''}
                onChange={(e) =>
                  setSettingsForm((s) => ({
                    ...s,
                    qcLimits: {
                      ...s.qcLimits,
                      tdsMaxMgL: e.target.value === '' ? undefined : Number(e.target.value),
                    },
                  }))
                }
                placeholder="Unset"
                className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm tabular-nums disabled:opacity-60"
              />
            </label>
            <label className="sm:col-span-2 block space-y-1 text-xs">
              <span className="font-medium">Microbial Standard / Notes</span>
              <input
                disabled={!canPrice}
                value={settingsForm.qcLimits.microbialStandard || ''}
                onChange={(e) =>
                  setSettingsForm((s) => ({
                    ...s,
                    qcLimits: { ...s.qcLimits, microbialStandard: e.target.value },
                  }))
                }
                placeholder="Enter lab specification requirement"
                className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm disabled:opacity-60"
              />
            </label>
          </div>
        </div>

        {canPrice && (
          <div className="lg:col-span-2 flex items-center justify-between rounded-xl border border-border bg-card px-4 py-3">
            <div className="text-xs text-muted-foreground">
              {settingsForm.updatedBy
                ? `Last updated by ${settingsForm.updatedBy}${settingsForm.updatedAt ? ` · ${formatDateTime(settingsForm.updatedAt)}` : ''}`
                : 'Not saved yet — using default 500ml × 30 sachets/bag configuration.'}
            </div>
            <button
              type="submit"
              disabled={savingSettings}
              className="inline-flex items-center gap-1.5 rounded-lg bg-sky-600 px-4 py-2 text-xs font-semibold text-white hover:bg-sky-700 disabled:opacity-60 cursor-pointer"
            >
              <Save className="h-3.5 w-3.5" />
              {savingSettings ? 'Saving...' : 'Save Settings'}
            </button>
          </div>
        )}
      </form>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Connected Phase 2–5 Route Views (Live database counts, zero mock data)
// ---------------------------------------------------------------------------

function PhaseWorkspaceShell({
  icon: Icon,
  title,
  phaseLabel,
  description,
  stats,
  primaryAction,
  secondaryAction,
}: {
  icon: React.ComponentType<{ className?: string }>;
  title: string;
  phaseLabel: string;
  description: string;
  stats: Array<{ label: string; value: string | number }>;
  primaryAction: { label: string; to: string };
  secondaryAction?: { label: string; to: string };
}) {
  const { navigate } = useApp();
  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 rounded-xl border border-sky-200/80 bg-gradient-to-r from-sky-50/80 via-card to-cyan-50/50 p-5 dark:border-sky-900/60 dark:from-sky-950/35 dark:via-card dark:to-cyan-950/20 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-sky-600 text-white dark:bg-sky-500">
            <Icon className="h-5 w-5" />
          </div>
          <div>
            <div className="text-[11px] font-semibold uppercase tracking-wider text-sky-700 dark:text-sky-300">
              {phaseLabel}
            </div>
            <h1 className="text-lg font-bold text-foreground">{title}</h1>
            <p className="mt-0.5 text-xs text-muted-foreground">{description}</p>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          {secondaryAction && (
            <button
              type="button"
              onClick={() => navigate(secondaryAction.to)}
              className="rounded-lg border border-border bg-card px-3.5 py-2 text-xs font-medium text-foreground hover:bg-muted cursor-pointer"
            >
              {secondaryAction.label}
            </button>
          )}
          <button
            type="button"
            onClick={() => navigate(primaryAction.to)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-sky-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-sky-700 cursor-pointer"
          >
            {primaryAction.label}
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {stats.map((s) => (
          <MetricCard key={s.label} label={s.label} value={s.value} />
        ))}
      </div>

      <div className="rounded-xl border border-border bg-card p-5 text-xs text-muted-foreground flex items-start gap-2.5">
        <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-sky-600 dark:text-sky-400" />
        <div>
          Database collections and business-unit scoping for <span className="font-semibold text-foreground">{title}</span> are
          ready in Phase 1. Full interactive workflows and printable reports for this screen roll out
          in the next phase without affecting any existing records.
        </div>
      </div>
    </div>
  );
}

export function WaterProductionPage() {
  const { workspace, activeBusiness } = useApp();
  const bizId = activeBusiness?.id || '';
  const batches = (workspace?.waterProductionBatches || []).filter((b) => b.businessId === bizId);
  const products = (workspace?.waterProducts || []).filter((p) => p.businessId === bizId);
  return (
    <PhaseWorkspaceShell
      icon={Factory}
      title="Production Management"
      phaseLabel="Scheduled for Phase 2"
      description="Production planning, batch numbers, operator recording, efficiency tracking, downtime logs, and approval-only transfer to finished goods."
      stats={[
        { label: 'Configured Products', value: products.length },
        { label: 'Production Batches', value: batches.length },
        { label: 'Approved Batches', value: batches.filter((b) => b.status === 'approved').length },
        { label: 'Total Bags Produced', value: batches.reduce((s, b) => s + Number(b.actualBags || 0), 0) },
      ]}
      primaryAction={{ label: 'Sachet Water Settings', to: '/water/settings' }}
      secondaryAction={{ label: 'Business Overview', to: bizId ? `/businesses/${bizId}` : '/businesses' }}
    />
  );
}

export function WaterMaterialsPage() {
  const { workspace, activeBusiness } = useApp();
  const bizId = activeBusiness?.id || '';
  const stock = (workspace?.stockItems || []).filter((i) => i.businessId === bizId);
  const txs = (workspace?.waterInventoryTransactions || []).filter(
    (t) => t.businessId === bizId && t.itemKind === 'raw_material'
  );
  return (
    <PhaseWorkspaceShell
      icon={Boxes}
      title="Raw Materials & Inventory Ledger"
      phaseLabel="Scheduled for Phase 2"
      description="Packaging film, filters, water treatment chemicals, spare parts, transaction ledger, automatic batch consumption, and low-stock alerts."
      stats={[
        { label: 'Stock Items', value: stock.length },
        { label: 'Ledger Movements', value: txs.length },
        {
          label: 'Total Inventory Value',
          value: formatMoney(stock.reduce((s, i) => s + Number(i.quantityOnHand || 0) * Number(i.unitCost || 0), 0)),
        },
        {
          label: 'Low-Stock Items',
          value: stock.filter((i) => Number(i.reorderLevel || 0) > 0 && Number(i.quantityOnHand || 0) <= Number(i.reorderLevel || 0)).length,
        },
      ]}
      primaryAction={{ label: 'Open Stock Levels', to: '/inventory/stock' }}
      secondaryAction={{ label: 'Purchase Orders', to: '/inventory/purchases' }}
    />
  );
}

export function WaterFinishedGoodsPage() {
  const { workspace, activeBusiness } = useApp();
  const bizId = activeBusiness?.id || '';
  const fg = (workspace?.waterFinishedGoods || []).filter((f) => f.businessId === bizId);
  return (
    <PhaseWorkspaceShell
      icon={Package}
      title="Finished Products Inventory"
      phaseLabel="Scheduled for Phase 2"
      description="Approved production stock, saleable returns, sales deductions (no double deduction with delivery orders), damaged bags, and closing balances."
      stats={[
        { label: 'Tracked SKUs', value: fg.length },
        { label: 'Available Bags', value: fg.reduce((s, f) => s + Number(f.closingBags || 0), 0) },
        { label: 'Bags Sold', value: fg.reduce((s, f) => s + Number(f.bagsSold || 0), 0) },
        { label: 'Damaged Bags', value: fg.reduce((s, f) => s + Number(f.damagedBags || 0), 0) },
      ]}
      primaryAction={{ label: 'Configure Products', to: '/water/settings' }}
      secondaryAction={{ label: 'Open Invoices', to: '/sales/invoices' }}
    />
  );
}

export function WaterQualityPage() {
  const { workspace, activeBusiness } = useApp();
  const bizId = activeBusiness?.id || '';
  const records = (workspace?.waterQualityRecords || []).filter((q) => q.businessId === bizId);
  return (
    <PhaseWorkspaceShell
      icon={FlaskConical}
      title="Water Treatment & Quality Control"
      phaseLabel="Scheduled for Phase 2"
      description="Water testing logs (pH, turbidity, TDS, microbial), UV/filter checks, sanitation schedules, lab reports, and batch pass/fail approvals."
      stats={[
        { label: 'QC Records', value: records.length },
        { label: 'Passed', value: records.filter((r) => r.outcome === 'passed').length },
        { label: 'Failed', value: records.filter((r) => r.outcome === 'failed').length },
        { label: 'Pending', value: records.filter((r) => r.outcome === 'pending').length },
      ]}
      primaryAction={{ label: 'Configure QC Limits', to: '/water/settings' }}
      secondaryAction={{ label: 'Business Overview', to: bizId ? `/businesses/${bizId}` : '/businesses' }}
    />
  );
}

export function WaterDeliveriesPage() {
  const { workspace, activeBusiness } = useApp();
  const bizId = activeBusiness?.id || '';
  const deliveries = (workspace?.waterDeliveries || []).filter((d) => d.businessId === bizId);
  return (
    <PhaseWorkspaceShell
      icon={Truck}
      title="Delivery & Distribution"
      phaseLabel="Scheduled for Phase 3"
      description="Dispatch orders linked to invoices without double stock deduction, driver/vehicle assignment, delivery confirmation, and printable delivery notes."
      stats={[
        { label: 'Total Deliveries', value: deliveries.length },
        {
          label: 'Pending Dispatch',
          value: deliveries.filter((d) => d.status === 'pending' || d.status === 'ready_for_dispatch').length,
        },
        {
          label: 'In Transit',
          value: deliveries.filter((d) => d.status === 'dispatched' || d.status === 'in_transit').length,
        },
        { label: 'Delivered', value: deliveries.filter((d) => d.status === 'delivered').length },
      ]}
      primaryAction={{ label: 'Sales Invoices', to: '/sales/invoices' }}
      secondaryAction={{ label: 'Business Overview', to: bizId ? `/businesses/${bizId}` : '/businesses' }}
    />
  );
}

export function WaterDistributorsPage() {
  const { workspace, activeBusiness } = useApp();
  const bizId = activeBusiness?.id || '';
  const distributors = (workspace?.waterDistributors || []).filter((d) => d.businessId === bizId);
  const customers = (workspace?.customers || []).filter((c) => c.businessId === bizId);
  return (
    <PhaseWorkspaceShell
      icon={Users}
      title="Customers & Distributors"
      phaseLabel="Scheduled for Phase 3"
      description="Distributor territories, credit limits, discount/commission percentages, purchase history, and customer statements."
      stats={[
        { label: 'Distributors', value: distributors.length },
        { label: 'Active Distributors', value: distributors.filter((d) => d.status === 'active').length },
        { label: 'Total Customers', value: customers.length },
        { label: 'Territories', value: new Set(distributors.map((d) => d.territory).filter(Boolean)).size },
      ]}
      primaryAction={{ label: 'Manage Customers', to: '/sales/customers' }}
      secondaryAction={{ label: 'Debtors & Balances', to: '/sales/debtors' }}
    />
  );
}

export function WaterReturnsPage() {
  const { workspace, activeBusiness } = useApp();
  const bizId = activeBusiness?.id || '';
  const returns = (workspace?.waterReturns || []).filter((r) => r.businessId === bizId);
  return (
    <PhaseWorkspaceShell
      icon={RotateCcw}
      title="Returns & Damaged Products"
      phaseLabel="Scheduled for Phase 3"
      description="Track returned bags from deliveries or customers, separate saleable vs damaged stock, and restock only approved saleable returns."
      stats={[
        { label: 'Return Records', value: returns.length },
        { label: 'Returned Bags', value: returns.reduce((s, r) => s + Number(r.returnedBags || 0), 0) },
        { label: 'Saleable Bags', value: returns.reduce((s, r) => s + Number(r.saleableBags || 0), 0) },
        { label: 'Damaged Bags', value: returns.reduce((s, r) => s + Number(r.damagedBags || 0), 0) },
      ]}
      primaryAction={{ label: 'Open Deliveries', to: '/water/deliveries' }}
      secondaryAction={{ label: 'Business Overview', to: bizId ? `/businesses/${bizId}` : '/businesses' }}
    />
  );
}

export function WaterMaintenancePage() {
  const { workspace, activeBusiness } = useApp();
  const bizId = activeBusiness?.id || '';
  const logs = (workspace?.waterMaintenanceLogs || []).filter((m) => m.businessId === bizId);
  const assets = (workspace?.assets || []).filter((a) => a.businessId === bizId);
  return (
    <PhaseWorkspaceShell
      icon={Wrench}
      title="Machine Maintenance"
      phaseLabel="Scheduled for Phase 5"
      description="Maintenance logs, fault reporting, spare parts used, repair costs, downtime tracking, and next service dates for sachet machines, RO plants, UV, pumps, and generators."
      stats={[
        { label: 'Maintenance Logs', value: logs.length },
        { label: 'Open Issues', value: logs.filter((m) => m.status === 'open').length },
        { label: 'Fixed Assets', value: assets.length },
        {
          label: 'Total Repair Cost',
          value: formatMoney(logs.reduce((s, m) => s + Number(m.maintenanceCost || 0), 0)),
        },
      ]}
      primaryAction={{ label: 'Open Fixed Assets', to: '/finance/assets' }}
      secondaryAction={{ label: 'Business Overview', to: bizId ? `/businesses/${bizId}` : '/businesses' }}
    />
  );
}
