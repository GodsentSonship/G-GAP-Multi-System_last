import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Archive,
  ArrowRight,
  Banknote,
  Building2,
  ClipboardCheck,
  HardHat,
  Plus,
  ShieldAlert,
  Shirt,
  Smartphone,
  Snowflake,
  Thermometer,
  Truck,
  Wallet,
  Warehouse,
  Wrench,
  Zap,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { formatDate, formatMoney } from '../lib/format';
import { COLD_STORE_ORDER_STAGES } from '../lib/coldStoreConfig';
import { WAREHOUSE_ORDER_STAGES } from '../lib/warehouseConfig';
import { getInvoiceCollectibleBalance } from '../lib/writtenOffDebt';
import type { Business, ExpenseRecord, Invoice, Payment } from '../types/ggap';

export interface BusinessDashboardProps {
  biz: Business;
  invoices: Invoice[];
  payments: Payment[];
  expenses: ExpenseRecord[];
  invoicedThisMonth: number;
  receiptsThisMonth: number;
  expensesThisMonth: number;
  owed: number;
  debtors: Invoice[];
  navigate: (path: string) => void;
}

const LAUNDRY_STAGES = [
  { key: 'Dropped Off', label: 'Dropped Off' },
  { key: 'Washing', label: 'Washing' },
  { key: 'Drying', label: 'Drying' },
  { key: 'Ironing / Pressing', label: 'Ironing' },
  { key: 'Ready for Pickup', label: 'Ready Rack' },
  { key: 'Collected / Delivered', label: 'Collected' },
];

function todayIso() {
  return new Date().toISOString().slice(0, 10);
}

function daysSince(iso: string): number {
  const a = new Date(iso.slice(0, 10) + 'T00:00:00Z').getTime();
  const b = new Date(todayIso() + 'T00:00:00Z').getTime();
  if (!Number.isFinite(a) || !Number.isFinite(b)) return 0;
  return Math.max(0, Math.round((b - a) / 86400000));
}

function parseTemp(text?: string): number | null {
  if (!text) return null;
  const m = text.match(/(-?\d+(?:\.\d+)?)\s*°?\s*C\b/i);
  if (!m) return null;
  const v = Number(m[1]);
  return Number.isFinite(v) ? v : null;
}

/* ========================================================================== */
/* 1. LAUNDRY SERVICE DASHBOARD — Fresh Teal & Aqua Counter Board             */
/* ========================================================================== */
export function LaundryDashboard({
  biz,
  invoices,
  payments,
  expenses,
  invoicedThisMonth,
  receiptsThisMonth,
  expensesThisMonth,
  owed,
  debtors,
  navigate,
}: BusinessDashboardProps) {
  const { workspace } = useApp();
  const today = todayIso();
  const activeOrders = useMemo(
    () => invoices.filter((i) => i.status !== 'draft' && i.status !== 'written_off'),
    [invoices]
  );

  const stageCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const s of LAUNDRY_STAGES) counts[s.key] = 0;
    for (const inv of activeOrders) {
      const st = inv.artworkStatus || 'Dropped Off';
      const key = LAUNDRY_STAGES.find((x) => x.key === st)?.key || 'Dropped Off';
      counts[key] += 1;
    }
    return counts;
  }, [activeOrders]);

  const readyRack = useMemo(
    () =>
      activeOrders
        .filter((i) => (i.artworkStatus || '').toLowerCase().includes('ready'))
        .sort((a, b) => (a.issueDate || '').localeCompare(b.issueDate || ''))
        .slice(0, 6),
    [activeOrders]
  );

  const collectedToday = payments
    .filter((p) => (p.paymentDate || '').slice(0, 10) === today)
    .reduce((s, p) => s + p.amount, 0);
  const cashoutsToday = expenses
    .filter((e) => e.date === today)
    .reduce((s, e) => s + e.amount, 0);
  const totalAccounts = (workspace?.moneyAccounts || [])
    .filter((m) => m.businessId === biz.id && m.status !== 'inactive')
    .reduce((s, m) => s + m.balance, 0);
  const collectionPct =
    invoicedThisMonth > 0 ? Math.min(100, Math.round((receiptsThisMonth / invoicedThisMonth) * 100)) : 0;

  return (
    <div className="space-y-6">
      {/* Teal Airy Hero Strip */}
      <div className="rounded-xl border border-teal-200 dark:border-teal-800/60 bg-gradient-to-br from-teal-700 via-teal-600 to-cyan-700 p-6 text-white">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="space-y-1">
            <p className="text-xs font-medium text-teal-100">
              Laundry Service · Live Garment Care Counter
            </p>
            <h2 className="text-2xl font-bold tracking-tight">
              {stageCounts['Ready for Pickup'] || 0} bags ready on the rack
            </h2>
            <p className="text-sm text-teal-100/90 tabular-nums">
              {formatMoney(collectedToday, biz.currency)} collected today · {formatMoney(cashoutsToday, biz.currency)} paid out · {debtors.length} unpaid tickets
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => navigate('/sales/invoices/new')}
              className="inline-flex items-center gap-1.5 rounded-lg bg-white px-4 py-2 text-xs font-semibold text-teal-800 hover:bg-teal-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Plus className="size-3.5" /> New Order Ticket
            </button>
            <button
              type="button"
              onClick={() => navigate('/laundry/ready-rack')}
              className="inline-flex items-center gap-1.5 rounded-lg border border-white/30 bg-white/10 px-4 py-2 text-xs font-semibold text-white hover:bg-white/20 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Archive className="size-3.5" /> Open Ready Rack
            </button>
          </div>
        </div>

        {/* Horizontal 6-stage garment workflow ribbon */}
        <div className="mt-6 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2 border-t border-white/20 pt-4">
          {LAUNDRY_STAGES.map((stage) => (
            <button
              key={stage.key}
              type="button"
              onClick={() => navigate('/industry/laundry-board')}
              className="rounded-lg bg-white/10 hover:bg-white/20 px-3 py-2.5 text-left transition-colors cursor-pointer"
            >
              <div className="text-[11px] text-teal-100 truncate">{stage.label}</div>
              <div className="mt-0.5 text-xl font-bold tabular-nums">{stageCounts[stage.key] || 0}</div>
            </button>
          ))}
        </div>
      </div>

      {/* 2-Column Split: Ready Rack Table (Left) + Treasury & Shortcuts (Right) */}
      <div className="grid gap-6 lg:grid-cols-3 items-start">
        <div className="lg:col-span-2 rounded-xl border border-teal-200/80 dark:border-teal-800/50 bg-card overflow-hidden">
          <div className="flex items-center justify-between gap-2 border-b border-border px-5 py-4">
            <div>
              <h3 className="text-sm font-semibold text-foreground">Ready for Pickup Queue</h3>
              <p className="text-xs text-muted-foreground">Garments washed, pressed, and waiting at the counter</p>
            </div>
            <button
              type="button"
              onClick={() => navigate('/laundry/ready-rack')}
              className="inline-flex items-center gap-1 text-xs font-semibold text-teal-700 dark:text-teal-400 hover:underline whitespace-nowrap shrink-0 cursor-pointer"
            >
              View all <ArrowRight className="size-3.5" />
            </button>
          </div>

          {readyRack.length === 0 ? (
            <div className="p-10 text-center">
              <Shirt className="mx-auto size-8 text-teal-600/50" />
              <p className="mt-2 text-sm font-medium text-foreground">No garments waiting on the rack</p>
              <p className="mt-1 text-xs text-muted-foreground">
                Orders moved to Ready for Pickup on the Order Board will appear here automatically.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-teal-50/70 dark:bg-teal-950/30 text-muted-foreground">
                  <tr>
                    <th className="px-4 py-2.5 font-medium">Ticket / Tag</th>
                    <th className="px-4 py-2.5 font-medium">Client</th>
                    <th className="px-4 py-2.5 font-medium text-right">Waiting</th>
                    <th className="px-4 py-2.5 font-medium text-right">Balance Due</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {readyRack.map((inv) => {
                    const due = getInvoiceCollectibleBalance(inv);
                    const wait = daysSince(inv.issueDate);
                    return (
                      <tr
                        key={inv.id}
                        onClick={() => navigate(`/sales/invoices/${inv.id}`)}
                        className="hover:bg-teal-50/40 dark:hover:bg-teal-950/20 cursor-pointer"
                      >
                        <td className="px-4 py-3 font-medium text-teal-700 dark:text-teal-400 whitespace-nowrap">
                          {inv.invoiceNumber}
                          {inv.jobReference ? (
                            <span className="text-muted-foreground"> · {inv.jobReference}</span>
                          ) : null}
                        </td>
                        <td className="px-4 py-3 font-medium text-foreground">{inv.customerName}</td>
                        <td className="px-4 py-3 text-right tabular-nums text-muted-foreground">
                          {wait}d
                        </td>
                        <td className="px-4 py-3 text-right font-semibold tabular-nums">
                          <span className={due > 0 ? 'text-destructive' : 'text-teal-700 dark:text-teal-400'}>
                            {due > 0 ? formatMoney(due, biz.currency) : 'Paid'}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Right Side: Monthly Cashflow & Quick Actions */}
        <div className="space-y-5">
          <div className="rounded-xl border border-teal-200/80 dark:border-teal-800/50 bg-card p-5 space-y-4">
            <h3 className="text-sm font-semibold text-foreground">This Month Summary</h3>
            <div className="divide-y divide-border text-xs">
              <div className="flex justify-between py-2.5">
                <span className="text-muted-foreground">Billed tickets</span>
                <span className="font-semibold tabular-nums text-foreground">{formatMoney(invoicedThisMonth, biz.currency)}</span>
              </div>
              <div className="flex justify-between py-2.5">
                <span className="text-muted-foreground">Collected</span>
                <span className="font-semibold tabular-nums text-teal-700 dark:text-teal-400">{formatMoney(receiptsThisMonth, biz.currency)}</span>
              </div>
              <div className="flex justify-between py-2.5">
                <span className="text-muted-foreground">Operating expenses</span>
                <span className="font-semibold tabular-nums text-foreground">{formatMoney(expensesThisMonth, biz.currency)}</span>
              </div>
              <div className="flex justify-between py-2.5">
                <span className="text-muted-foreground">Unpaid tickets</span>
                <span className={`font-semibold tabular-nums ${owed > 0 ? 'text-destructive' : 'text-foreground'}`}>{formatMoney(owed, biz.currency)}</span>
              </div>
              <div className="flex justify-between py-2.5">
                <span className="text-muted-foreground">Cash &amp; MoMo balance</span>
                <span className="font-bold tabular-nums text-foreground">{formatMoney(totalAccounts, biz.currency)}</span>
              </div>
            </div>
            <div className="space-y-1.5 pt-1">
              <div className="flex justify-between text-[11px] text-muted-foreground">
                <span>Collection rate</span>
                <span className="font-semibold tabular-nums text-foreground">{collectionPct}%</span>
              </div>
              <div className="h-2 w-full rounded bg-teal-100 dark:bg-teal-950 overflow-hidden">
                <div className="h-full bg-teal-600 dark:bg-teal-400" style={{ width: `${collectionPct}%` }} />
              </div>
            </div>
          </div>

          <div className="rounded-xl border border-border bg-card p-4 space-y-2">
            <h3 className="text-xs font-semibold text-muted-foreground px-1">Quick Laundry Actions</h3>
            {[
              { label: 'Order Board', to: '/industry/laundry-board', icon: Shirt },
              { label: 'Pickup & Delivery', to: '/laundry/deliveries', icon: Truck },
              { label: 'Corporate & Hotel Accounts', to: '/laundry/contracts', icon: Building2 },
              { label: 'Claims & Re-Wash', to: '/laundry/claims', icon: ShieldAlert },
              { label: 'Cashout & Petty Cash', to: '/laundry/cashout', icon: Banknote },
            ].map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.to}
                  type="button"
                  onClick={() => navigate(item.to)}
                  className="flex w-full items-center justify-between rounded-lg px-3 py-2 text-xs font-medium text-foreground hover:bg-teal-50 dark:hover:bg-teal-950/30 transition-colors cursor-pointer"
                >
                  <span className="flex items-center gap-2.5">
                    <Icon className="size-4 text-teal-600 dark:text-teal-400" />
                    {item.label}
                  </span>
                  <ArrowRight className="size-3.5 text-muted-foreground" />
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}

/* ========================================================================== */
/* 2. COLD STORE DASHBOARD — Arctic Navy & Ice Blue Thermal Console           */
/* ========================================================================== */
export function ColdStoreDashboard({
  biz,
  invoices,
  invoicedThisMonth,
  receiptsThisMonth,
  expensesThisMonth,
  owed,
  navigate,
}: BusinessDashboardProps) {
  const { workspace } = useApp();

  const rooms = useMemo(
    () =>
      (workspace?.assets || []).filter(
        (a) =>
          a.businessId === biz.id &&
          (a.category === 'machinery_equipment' ||
            a.category === 'buildings_land' ||
            /cold|freez|chill|blast|ice|gen/i.test(`${a.name} ${a.brandModel || ''}`))
      ),
    [workspace?.assets, biz.id]
  );

  const stockItems = useMemo(
    () => (workspace?.stockItems || []).filter((s) => s.businessId === biz.id),
    [workspace?.stockItems, biz.id]
  );
  const stockValue = stockItems.reduce((s, i) => s + i.quantityOnHand * i.unitCost, 0);
  const lowStock = stockItems.filter((i) => i.quantityOnHand <= i.reorderLevel);

  const thermalAlerts = useMemo(
    () =>
      rooms.filter((r) => {
        const latest = [...(r.maintenanceLogs || [])].sort((a, b) =>
          (b.createdAt || b.date).localeCompare(a.createdAt || a.date)
        )[0];
        const t = parseTemp(latest?.summary);
        if (t === null) return false;
        const isChiller = /chiller/i.test(`${r.name} ${r.brandModel || ''}`);
        return isChiller ? t > 4 : t > -15;
      }),
    [rooms]
  );

  const pendingDispatch = useMemo(
    () =>
      invoices
        .filter(
          (i) =>
            i.status !== 'draft' &&
            i.status !== 'written_off' &&
            (i.artworkStatus || 'Order Taken') !== 'Delivered / Collected'
        )
        .slice(0, 6),
    [invoices]
  );

  return (
    <div className="space-y-6">
      {/* Deep Arctic Navy Command Banner */}
      <div className="rounded-xl bg-gradient-to-r from-[#0b1f3a] via-[#0f3460] to-[#0369a1] p-6 text-white">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-1">
            <p className="text-xs font-medium text-sky-200">
              Cold Store · Thermal Control Console
            </p>
            <h2 className="text-2xl font-bold tracking-tight">
              {thermalAlerts.length > 0
                ? `${thermalAlerts.length} cold room warning(s) need attention`
                : rooms.length > 0
                ? 'All registered cold rooms within safe range'
                : 'Register your cold rooms to begin thermal monitoring'}
            </h2>
            <p className="text-sm text-sky-100/85 tabular-nums">
              {rooms.length} cooling units · {lowStock.length} low-stock carton alerts · {pendingDispatch.length} active dispatches
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => navigate('/cold-store/rooms')}
              className="inline-flex items-center gap-1.5 rounded-lg bg-sky-400 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-sky-300 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Thermometer className="size-3.5" /> Log Temperature
            </button>
            <button
              type="button"
              onClick={() => navigate('/sales/invoices/new')}
              className="inline-flex items-center gap-1.5 rounded-lg border border-white/25 bg-white/10 px-4 py-2 text-xs font-semibold text-white hover:bg-white/20 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Plus className="size-3.5" /> New Order
            </button>
          </div>
        </div>
      </div>

      {/* Flat Hairline Financial Metrics Row (no heavy boxed borders) */}
      <div className="grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-sky-200/80 dark:divide-sky-900 rounded-xl border border-sky-200/80 dark:border-sky-800/60 bg-sky-50/40 dark:bg-sky-950/20">
        {[
          { label: 'Sales this month', value: formatMoney(invoicedThisMonth, biz.currency), note: 'all order invoices' },
          { label: 'Collected this month', value: formatMoney(receiptsThisMonth, biz.currency), note: 'cash, MoMo & bank' },
          { label: 'Frozen stock value', value: formatMoney(stockValue, biz.currency), note: `${stockItems.length} carton SKUs` },
          { label: 'Buyer credit owed', value: formatMoney(owed, biz.currency), note: `Expenses: ${formatMoney(expensesThisMonth, biz.currency)}`, alert: owed > 0 },
        ].map((kpi) => (
          <div key={kpi.label} className="p-5">
            <div className="text-xs font-medium text-muted-foreground">{kpi.label}</div>
            <div className={`mt-1 text-xl font-bold font-mono tabular-nums ${kpi.alert ? 'text-destructive' : 'text-foreground'}`}>
              {kpi.value}
            </div>
            <div className="mt-1 text-[11px] text-muted-foreground">{kpi.note}</div>
          </div>
        ))}
      </div>

      {/* Main Console Grid: Rooms (Left) + Dispatch & Low Cartons (Right) */}
      <div className="grid gap-6 lg:grid-cols-12 items-start">
        <div className="lg:col-span-7 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-foreground">Cold Rooms &amp; Freezers</h3>
            <button
              type="button"
              onClick={() => navigate('/cold-store/rooms')}
              className="text-xs font-semibold text-sky-700 dark:text-sky-400 hover:underline whitespace-nowrap cursor-pointer"
            >
              Manage rooms
            </button>
          </div>
          {rooms.length === 0 ? (
            <div className="rounded-xl border border-dashed border-sky-300 dark:border-sky-800 bg-card p-8 text-center">
              <Snowflake className="mx-auto size-8 text-sky-600/60" />
              <p className="mt-2 text-sm font-medium text-foreground">No cold rooms registered yet</p>
              <button
                type="button"
                onClick={() => navigate('/cold-store/rooms')}
                className="mt-3 rounded-lg bg-sky-700 px-4 py-2 text-xs font-semibold text-white hover:bg-sky-800 cursor-pointer"
              >
                Add Cold Room or Freezer
              </button>
            </div>
          ) : (
            <div className="grid gap-3 sm:grid-cols-2">
              {rooms.slice(0, 6).map((room) => {
                const latest = [...(room.maintenanceLogs || [])].sort((a, b) =>
                  (b.createdAt || b.date).localeCompare(a.createdAt || a.date)
                )[0];
                const temp = parseTemp(latest?.summary);
                const isGen = /generator/i.test(`${room.name} ${room.brandModel || ''}`);
                const isChiller = /chiller/i.test(`${room.name} ${room.brandModel || ''}`);
                const warn = temp !== null && (isChiller ? temp > 4 : temp > -15);
                return (
                  <button
                    key={room.id}
                    type="button"
                    onClick={() => navigate('/cold-store/rooms')}
                    className={`rounded-xl border p-4 text-left transition-colors cursor-pointer ${
                      warn
                        ? 'border-destructive/50 bg-destructive/5 hover:bg-destructive/10'
                        : 'border-sky-200/80 dark:border-sky-800/60 bg-card hover:bg-sky-50/40 dark:hover:bg-sky-950/20'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate text-xs font-semibold text-foreground">{room.name}</span>
                      {isGen ? (
                        <Zap className="size-4 text-amber-500 shrink-0" />
                      ) : (
                        <Snowflake className={`size-4 shrink-0 ${warn ? 'text-destructive' : 'text-sky-600'}`} />
                      )}
                    </div>
                    <div className="mt-2 font-mono text-2xl font-bold tabular-nums text-foreground">
                      {isGen ? (room.status === 'active' ? 'Standby' : room.status) : temp !== null ? `${temp.toFixed(1)}°C` : '—'}
                    </div>
                    <p className="mt-1 text-[11px] text-muted-foreground truncate">
                      {warn ? 'Warm Alert · Check compressor' : latest ? `Checked ${formatDate(latest.date)}` : 'No reading logged'}
                    </p>
                  </button>
                );
              })}
            </div>
          )}

          {/* Horizontal dispatch stage summary */}
          <div className="rounded-xl border border-border bg-card p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-foreground">Order Pipeline</h3>
              <button
                type="button"
                onClick={() => navigate('/cold-store/dispatch')}
                className="text-xs font-semibold text-sky-700 dark:text-sky-400 hover:underline cursor-pointer"
              >
                Open board
              </button>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
              {COLD_STORE_ORDER_STAGES.map((st) => {
                const count = invoices.filter(
                  (i) => i.status !== 'draft' && (i.artworkStatus || 'Order Taken') === st.key
                ).length;
                return (
                  <div key={st.key} className="rounded-lg bg-muted/50 px-3 py-2">
                    <div className="text-[11px] text-muted-foreground truncate">{st.label}</div>
                    <div className="text-lg font-bold tabular-nums text-foreground">{count}</div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        <div className="lg:col-span-5 space-y-5">
          {/* Low Carton Stock Watch */}
          <div className="rounded-xl border border-border bg-card overflow-hidden">
            <div className="flex items-center justify-between border-b border-border px-4 py-3.5">
              <h3 className="text-sm font-semibold text-foreground">Low Carton Stock Alerts</h3>
              <button
                type="button"
                onClick={() => navigate('/inventory/stock')}
                className="text-xs font-semibold text-sky-700 dark:text-sky-400 hover:underline cursor-pointer"
              >
                Stock page
              </button>
            </div>
            {lowStock.length === 0 ? (
              <p className="p-5 text-xs text-muted-foreground">
                {stockItems.length === 0
                  ? 'Add frozen stock items to track reorder alerts.'
                  : 'All frozen products are above reorder levels.'}
              </p>
            ) : (
              <div className="divide-y divide-border text-xs">
                {lowStock.slice(0, 5).map((item) => (
                  <div key={item.id} className="flex items-center justify-between gap-2 px-4 py-2.5">
                    <div className="min-w-0">
                      <p className="truncate font-medium text-foreground">{item.name}</p>
                      <p className="text-[11px] text-muted-foreground">Reorder at {item.reorderLevel} {item.unit}</p>
                    </div>
                    <span className="font-mono font-bold tabular-nums text-destructive shrink-0">
                      {item.quantityOnHand} left
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Cold Store Quick Actions */}
          <div className="rounded-xl border border-border bg-card p-4 space-y-1.5">
            <h3 className="text-xs font-semibold text-muted-foreground px-1 pb-1">Cold Store Modules</h3>
            {[
              { label: 'Order & Dispatch Board', to: '/cold-store/dispatch', icon: Snowflake },
              { label: 'Wholesale Buyers', to: '/cold-store/wholesale', icon: Building2 },
              { label: 'Spoilage & Claims', to: '/cold-store/claims', icon: ShieldAlert },
              { label: 'Cashout & Petty Cash', to: '/cold-store/cashout', icon: Banknote },
            ].map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.to}
                  type="button"
                  onClick={() => navigate(item.to)}
                  className="flex w-full items-center justify-between rounded-lg px-3 py-2 text-xs font-medium text-foreground hover:bg-sky-50 dark:hover:bg-sky-950/30 cursor-pointer"
                >
                  <span className="flex items-center gap-2.5">
                    <Icon className="size-4 text-sky-700 dark:text-sky-400" />
                    {item.label}
                  </span>
                  <ArrowRight className="size-3.5 text-muted-foreground" />
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}

/* ========================================================================== */
/* 3. BUILDING CONSTRUCTION WAREHOUSE — Industrial Amber & Graphite Ledger    */
/* ========================================================================== */
export function WarehouseDashboard({
  biz,
  invoices,
  invoicedThisMonth,
  receiptsThisMonth,
  expensesThisMonth,
  owed,
  navigate,
}: BusinessDashboardProps) {
  const { workspace } = useApp();

  const stockItems = useMemo(
    () => (workspace?.stockItems || []).filter((s) => s.businessId === biz.id),
    [workspace?.stockItems, biz.id]
  );
  const yardValue = stockItems.reduce((s, i) => s + i.quantityOnHand * i.unitCost, 0);
  const lowMaterials = stockItems.filter((i) => i.quantityOnHand <= i.reorderLevel);

  const equipment = useMemo(
    () => (workspace?.assets || []).filter((a) => a.businessId === biz.id),
    [workspace?.assets, biz.id]
  );

  const stageBars = useMemo(() => {
    const active = invoices.filter((i) => i.status !== 'draft' && i.status !== 'written_off');
    const data = WAREHOUSE_ORDER_STAGES.map((st) => ({
      label: st.label,
      count: active.filter((i) => (i.artworkStatus || 'Order Confirmed') === st.key).length,
    }));
    const max = Math.max(1, ...data.map((d) => d.count));
    return data.map((d) => ({ ...d, pct: Math.round((d.count / max) * 100) }));
  }, [invoices]);

  const activeDeliveries = useMemo(
    () =>
      invoices
        .filter(
          (i) =>
            i.status !== 'draft' &&
            i.status !== 'written_off' &&
            (i.artworkStatus || 'Order Confirmed') !== 'Delivered & Signed'
        )
        .slice(0, 6),
    [invoices]
  );

  return (
    <div className="space-y-6">
      {/* Graphite & Safety Amber Command Strip */}
      <div className="rounded-xl bg-stone-900 text-stone-100 overflow-hidden">
        <div className="h-1.5 w-full bg-amber-500" />
        <div className="p-6 flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-1">
            <p className="text-xs font-medium text-amber-400">
              Building Construction Warehouse · Yard &amp; Logistics Command
            </p>
            <h2 className="text-2xl font-bold tracking-tight text-white">
              {activeDeliveries.length} active site dispatch(es) in queue
            </h2>
            <p className="text-sm text-stone-300 tabular-nums">
              Yard stock worth {formatMoney(yardValue, biz.currency)} · {lowMaterials.length} materials low · {equipment.length} trucks &amp; forklifts
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => navigate('/warehouse/dispatch')}
              className="inline-flex items-center gap-1.5 rounded-lg bg-amber-500 px-4 py-2 text-xs font-semibold text-stone-950 hover:bg-amber-400 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <ClipboardCheck className="size-3.5" /> Gate Pass Board
            </button>
            <button
              type="button"
              onClick={() => navigate('/sales/invoices/new')}
              className="inline-flex items-center gap-1.5 rounded-lg border border-stone-600 bg-stone-800 px-4 py-2 text-xs font-semibold text-white hover:bg-stone-700 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Plus className="size-3.5" /> New Material Dispatch
            </button>
          </div>
        </div>
      </div>

      {/* Main 2-column Ledger Layout */}
      <div className="grid gap-6 lg:grid-cols-12 items-start">
        <div className="lg:col-span-7 space-y-6">
          {/* Vertical Bar Chart: Gate Pass Flow */}
          <div className="rounded-xl border border-stone-200 dark:border-stone-800 bg-card p-5">
            <div className="flex items-center justify-between mb-4">
              <div>
                <h3 className="text-sm font-semibold text-foreground">Gate Pass &amp; Delivery Flow</h3>
                <p className="text-xs text-muted-foreground">Live order count across warehouse stages</p>
              </div>
              <button
                type="button"
                onClick={() => navigate('/warehouse/dispatch')}
                className="text-xs font-semibold text-amber-700 dark:text-amber-400 hover:underline cursor-pointer"
              >
                Manage dispatch
              </button>
            </div>
            <div className="grid grid-cols-5 gap-3 items-end h-36 pt-2 border-b border-border pb-2">
              {stageBars.map((bar) => (
                <div key={bar.label} className="flex flex-col items-center justify-end h-full gap-1.5">
                  <span className="text-xs font-bold font-mono tabular-nums text-foreground">{bar.count}</span>
                  <div className="w-full max-w-[44px] flex-1 flex items-end">
                    <div
                      className="w-full rounded-t-md bg-amber-600 dark:bg-amber-500 transition-all"
                      style={{ height: bar.count > 0 ? `${Math.max(14, bar.pct)}%` : '4px', opacity: bar.count > 0 ? 1 : 0.25 }}
                    />
                  </div>
                </div>
              ))}
            </div>
            <div className="grid grid-cols-5 gap-3 pt-2 text-center text-[11px] text-muted-foreground">
              {stageBars.map((bar) => (
                <span key={bar.label} className="truncate">{bar.label}</span>
              ))}
            </div>
          </div>

          {/* Active Deliveries Table */}
          <div className="rounded-xl border border-border bg-card overflow-hidden">
            <div className="flex items-center justify-between border-b border-border px-5 py-3.5">
              <h3 className="text-sm font-semibold text-foreground">Active Site Deliveries</h3>
              <span className="text-xs text-muted-foreground tabular-nums">{activeDeliveries.length} pending</span>
            </div>
            {activeDeliveries.length === 0 ? (
              <div className="p-8 text-center">
                <Warehouse className="mx-auto size-7 text-amber-600/50" />
                <p className="mt-2 text-sm font-medium text-foreground">No pending material deliveries</p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-stone-100/70 dark:bg-stone-900 text-muted-foreground">
                    <tr>
                      <th className="px-4 py-2.5 font-medium">LPO / Invoice</th>
                      <th className="px-4 py-2.5 font-medium">Contractor</th>
                      <th className="px-4 py-2.5 font-medium">Stage</th>
                      <th className="px-4 py-2.5 font-medium text-right">Due</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {activeDeliveries.map((inv) => {
                      const due = getInvoiceCollectibleBalance(inv);
                      return (
                        <tr
                          key={inv.id}
                          onClick={() => navigate(`/sales/invoices/${inv.id}`)}
                          className="hover:bg-amber-50/40 dark:hover:bg-amber-950/20 cursor-pointer"
                        >
                          <td className="px-4 py-2.5 font-mono font-medium text-amber-700 dark:text-amber-400">
                            {inv.invoiceNumber}
                          </td>
                          <td className="px-4 py-2.5 font-medium text-foreground">{inv.customerName}</td>
                          <td className="px-4 py-2.5 text-muted-foreground">{inv.artworkStatus || 'Order Confirmed'}</td>
                          <td className="px-4 py-2.5 text-right font-mono font-semibold tabular-nums">
                            {due > 0 ? formatMoney(due, biz.currency) : 'Paid'}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>

        {/* Right Side: Financials, Low Stock & Fleet */}
        <div className="lg:col-span-5 space-y-5">
          <div className="rounded-xl border border-stone-200 dark:border-stone-800 bg-card p-5 space-y-3">
            <h3 className="text-sm font-semibold text-foreground">Yard Financial Pulse</h3>
            <div className="grid grid-cols-2 gap-4 text-xs pt-1">
              <div>
                <p className="text-muted-foreground">Supplied (Month)</p>
                <p className="mt-0.5 text-base font-bold font-mono tabular-nums text-foreground">{formatMoney(invoicedThisMonth, biz.currency)}</p>
              </div>
              <div>
                <p className="text-muted-foreground">Collected</p>
                <p className="mt-0.5 text-base font-bold font-mono tabular-nums text-emerald-700 dark:text-emerald-400">{formatMoney(receiptsThisMonth, biz.currency)}</p>
              </div>
              <div>
                <p className="text-muted-foreground">Expenses &amp; Fuel</p>
                <p className="mt-0.5 text-base font-bold font-mono tabular-nums text-foreground">{formatMoney(expensesThisMonth, biz.currency)}</p>
              </div>
              <div>
                <p className="text-muted-foreground">Contractor Credit</p>
                <p className={`mt-0.5 text-base font-bold font-mono tabular-nums ${owed > 0 ? 'text-destructive' : 'text-foreground'}`}>{formatMoney(owed, biz.currency)}</p>
              </div>
            </div>
          </div>

          <div className="rounded-xl border border-border bg-card overflow-hidden">
            <div className="flex items-center justify-between border-b border-border px-4 py-3.5">
              <h3 className="text-sm font-semibold text-foreground">Reorder Watchlist</h3>
              <button
                type="button"
                onClick={() => navigate('/warehouse/yard')}
                className="text-xs font-semibold text-amber-700 dark:text-amber-400 hover:underline cursor-pointer"
              >
                Yard Stock
              </button>
            </div>
            {lowMaterials.length === 0 ? (
              <p className="p-5 text-xs text-muted-foreground">
                {stockItems.length === 0 ? 'Load starter building materials to track yard levels.' : 'All cement, steel, and yard stock are healthy.'}
              </p>
            ) : (
              <div className="divide-y divide-border text-xs">
                {lowMaterials.slice(0, 5).map((m) => (
                  <div key={m.id} className="flex items-center justify-between gap-2 px-4 py-2.5">
                    <span className="truncate font-medium text-foreground">{m.name}</span>
                    <span className="font-mono font-bold tabular-nums text-amber-700 dark:text-amber-400 shrink-0">
                      {m.quantityOnHand} {m.unit}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="rounded-xl border border-border bg-card p-4 space-y-1.5">
            <h3 className="text-xs font-semibold text-muted-foreground px-1 pb-1">Warehouse Modules</h3>
            {[
              { label: 'Contractors & Projects', to: '/warehouse/contractors', icon: HardHat },
              { label: 'Trucks, Forklifts & Equipment', to: '/warehouse/equipment', icon: Wrench },
              { label: 'Returns & Breakage', to: '/warehouse/claims', icon: AlertTriangle },
              { label: 'Cashout & Petty Cash', to: '/warehouse/cashout', icon: Banknote },
            ].map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.to}
                  type="button"
                  onClick={() => navigate(item.to)}
                  className="flex w-full items-center justify-between rounded-lg px-3 py-2 text-xs font-medium text-foreground hover:bg-amber-50 dark:hover:bg-amber-950/25 cursor-pointer"
                >
                  <span className="flex items-center gap-2.5">
                    <Icon className="size-4 text-amber-600 dark:text-amber-400" />
                    {item.label}
                  </span>
                  <ArrowRight className="size-3.5 text-muted-foreground" />
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}

/* ========================================================================== */
/* 4. MOBILE MONEY SERVICES — Royal Indigo & Violet Digital Float Desk        */
/* ========================================================================== */
export function MomoDashboard({
  biz,
  expensesThisMonth,
  navigate,
}: BusinessDashboardProps) {
  const { workspace } = useApp();

  const accounts = useMemo(
    () => (workspace?.moneyAccounts || []).filter((m) => m.businessId === biz.id && m.status !== 'inactive'),
    [workspace?.moneyAccounts, biz.id]
  );
  const totalLiquidity = accounts.reduce((s, a) => s + a.balance, 0);

  const recentBalances = useMemo(
    () =>
      (workspace?.momoBalances || [])
        .filter((b) => b.businessId === biz.id)
        .sort((a, b) => (b.date || '').localeCompare(a.date || ''))
        .slice(0, 6),
    [workspace?.momoBalances, biz.id]
  );
  const totalCommission = (workspace?.momoBalances || [])
    .filter((b) => b.businessId === biz.id && (b.date || '').startsWith(new Date().toISOString().slice(0, 7)))
    .reduce((s, b) => s + (b.commissionEarned || 0), 0);

  return (
    <div className="space-y-6">
      <div className="rounded-xl bg-gradient-to-br from-[#1e1b4b] via-indigo-800 to-violet-700 p-6 text-white">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="space-y-1">
            <p className="text-xs font-medium text-indigo-200">
              Mobile Money Services · Digital Float Desk
            </p>
            <div className="font-mono text-3xl font-bold tabular-nums">
              {formatMoney(totalLiquidity, biz.currency)}
            </div>
            <p className="text-sm text-indigo-100/90 tabular-nums">
              Total float &amp; cash across {accounts.length} account(s) · Commission this month: {formatMoney(totalCommission, biz.currency)}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => navigate('/momo/balances')}
              className="inline-flex items-center gap-1.5 rounded-lg bg-white px-4 py-2 text-xs font-semibold text-indigo-900 hover:bg-indigo-50 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Smartphone className="size-3.5" /> Record Daily Balances
            </button>
            <button
              type="button"
              onClick={() => navigate('/finance/momo-report')}
              className="inline-flex items-center gap-1.5 rounded-lg border border-white/25 bg-white/10 px-4 py-2 text-xs font-semibold text-white hover:bg-white/20 whitespace-nowrap shrink-0 cursor-pointer"
            >
              MoMo Report
            </button>
          </div>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-12 items-start">
        <div className="lg:col-span-5 space-y-4">
          <div className="rounded-xl border border-indigo-200/80 dark:border-indigo-800/60 bg-card p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-foreground">Account Float Distribution</h3>
              <button
                type="button"
                onClick={() => navigate('/finance/liquidity')}
                className="text-xs font-semibold text-indigo-700 dark:text-indigo-400 hover:underline cursor-pointer"
              >
                Manage
              </button>
            </div>
            {accounts.length === 0 ? (
              <p className="text-xs text-muted-foreground">No cash, MoMo, or bank accounts added yet.</p>
            ) : (
              <div className="space-y-3.5">
                {accounts.map((acc) => {
                  const share = totalLiquidity > 0 ? Math.max(0, Math.round((acc.balance / totalLiquidity) * 100)) : 0;
                  return (
                    <div key={acc.id} className="space-y-1">
                      <div className="flex items-center justify-between text-xs">
                        <span className="flex items-center gap-2 font-medium text-foreground truncate">
                          <Wallet className="size-3.5 text-indigo-600 dark:text-indigo-400 shrink-0" />
                          {acc.name}
                        </span>
                        <span className="font-mono font-semibold tabular-nums text-foreground">
                          {formatMoney(acc.balance, biz.currency)}
                        </span>
                      </div>
                      <div className="h-2 w-full rounded bg-indigo-100 dark:bg-indigo-950 overflow-hidden">
                        <div className="h-full bg-indigo-600 dark:bg-indigo-400" style={{ width: `${share}%` }} />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
            <div className="border-t border-border pt-3 flex justify-between text-xs">
              <span className="text-muted-foreground">Expenses this month</span>
              <span className="font-mono font-semibold tabular-nums text-foreground">{formatMoney(expensesThisMonth, biz.currency)}</span>
            </div>
          </div>
        </div>

        <div className="lg:col-span-7 rounded-xl border border-border bg-card overflow-hidden">
          <div className="flex items-center justify-between border-b border-border px-5 py-4">
            <div>
              <h3 className="text-sm font-semibold text-foreground">Recent Daily Float Balances</h3>
              <p className="text-xs text-muted-foreground">Closing cash, e-float &amp; commission per network</p>
            </div>
            <button
              type="button"
              onClick={() => navigate('/momo/balances')}
              className="text-xs font-semibold text-indigo-700 dark:text-indigo-400 hover:underline cursor-pointer"
            >
              View ledger
            </button>
          </div>
          {recentBalances.length === 0 ? (
            <div className="p-10 text-center text-xs text-muted-foreground">
              No daily MoMo balances recorded yet.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-indigo-50/70 dark:bg-indigo-950/30 text-muted-foreground">
                  <tr>
                    <th className="px-4 py-2.5 font-medium">Date</th>
                    <th className="px-4 py-2.5 font-medium">Network</th>
                    <th className="px-4 py-2.5 font-medium text-right">Closing Cash</th>
                    <th className="px-4 py-2.5 font-medium text-right">Closing Float</th>
                    <th className="px-4 py-2.5 font-medium text-right">Commission</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {recentBalances.map((row) => (
                    <tr key={row.id} className="hover:bg-indigo-50/30 dark:hover:bg-indigo-950/20">
                      <td className="px-4 py-2.5 whitespace-nowrap">{formatDate(row.date)}</td>
                      <td className="px-4 py-2.5 font-medium text-foreground">{row.network}</td>
                      <td className="px-4 py-2.5 text-right font-mono tabular-nums">{formatMoney(row.closingCash, biz.currency)}</td>
                      <td className="px-4 py-2.5 text-right font-mono tabular-nums">{formatMoney(row.closingFloat, biz.currency)}</td>
                      <td className="px-4 py-2.5 text-right font-mono font-semibold tabular-nums text-indigo-700 dark:text-indigo-400">
                        {formatMoney(row.commissionEarned, biz.currency)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

/* ========================================================================== */
/* 5. GENERAL BUSINESS EXECUTIVE BRIEF — Clean Slate & Hairline Grid          */
/* ========================================================================== */
export function GeneralBusinessDashboard({
  biz,
  invoices,
  payments,
  expenses,
  invoicedThisMonth,
  receiptsThisMonth,
  expensesThisMonth,
  owed,
  debtors,
  navigate,
}: BusinessDashboardProps) {
  const [period, setPeriod] = useState<'month' | 'all'>('month');
  const invTotal = period === 'month' ? invoicedThisMonth : invoices.reduce((s, i) => s + i.total, 0);
  const recTotal = period === 'month' ? receiptsThisMonth : payments.reduce((s, p) => s + p.amount, 0);
  const expTotal = period === 'month' ? expensesThisMonth : expenses.reduce((s, e) => s + e.amount, 0);
  const net = recTotal - expTotal;
  const flowSum = recTotal + expTotal;
  const inPct = flowSum > 0 ? Math.round((recTotal / flowSum) * 100) : 0;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-slate-800 dark:bg-slate-900 p-6 text-white">
        <div>
          <p className="text-xs text-slate-300">Executive Brief · {biz.region}</p>
          <h2 className="mt-1 text-2xl font-bold tracking-tight tabular-nums">
            Net movement: {formatMoney(net, biz.currency)}
          </h2>
        </div>
        <div className="inline-flex rounded-lg bg-white/10 p-1 text-xs">
          <button
            type="button"
            onClick={() => setPeriod('month')}
            className={`rounded-md px-3 py-1.5 font-medium cursor-pointer ${
              period === 'month' ? 'bg-white text-slate-900' : 'text-slate-200 hover:text-white'
            }`}
          >
            This Month
          </button>
          <button
            type="button"
            onClick={() => setPeriod('all')}
            className={`rounded-md px-3 py-1.5 font-medium cursor-pointer ${
              period === 'all' ? 'bg-white text-slate-900' : 'text-slate-200 hover:text-white'
            }`}
          >
            All Time
          </button>
        </div>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-border rounded-xl border border-border bg-card">
        <div className="p-5">
          <p className="text-xs text-muted-foreground">Invoiced</p>
          <p className="mt-1 text-xl font-bold font-mono tabular-nums">{formatMoney(invTotal, biz.currency)}</p>
        </div>
        <div className="p-5">
          <p className="text-xs text-muted-foreground">Collected</p>
          <p className="mt-1 text-xl font-bold font-mono tabular-nums text-emerald-700 dark:text-emerald-400">{formatMoney(recTotal, biz.currency)}</p>
        </div>
        <div className="p-5">
          <p className="text-xs text-muted-foreground">Expenses</p>
          <p className="mt-1 text-xl font-bold font-mono tabular-nums">{formatMoney(expTotal, biz.currency)}</p>
        </div>
        <div className="p-5">
          <p className="text-xs text-muted-foreground">Debtors Balance</p>
          <p className={`mt-1 text-xl font-bold font-mono tabular-nums ${owed > 0 ? 'text-destructive' : ''}`}>{formatMoney(owed, biz.currency)}</p>
        </div>
      </div>

      <div className="rounded-xl border border-border bg-card p-5 space-y-3">
        <div className="flex justify-between text-xs">
          <span className="font-medium text-foreground">Cash-In vs Cash-Out Ratio</span>
          <span className="font-mono tabular-nums text-muted-foreground">{inPct}% collected · {100 - inPct}% spent</span>
        </div>
        <div className="flex h-3 w-full overflow-hidden rounded bg-slate-200 dark:bg-slate-800">
          <div className="bg-slate-800 dark:bg-emerald-500" style={{ width: `${inPct}%` }} />
          <div className="bg-amber-600/80" style={{ width: `${100 - inPct}%` }} />
        </div>
      </div>

      <div className="rounded-xl border border-border bg-card overflow-hidden">
        <div className="flex items-center justify-between border-b border-border px-5 py-3.5">
          <h3 className="text-sm font-semibold text-foreground">Unpaid Invoices ({debtors.length})</h3>
          <button
            type="button"
            onClick={() => navigate('/sales/debtors')}
            className="text-xs font-semibold text-slate-700 dark:text-slate-300 hover:underline cursor-pointer"
          >
            Debtors list
          </button>
        </div>
        {debtors.length === 0 ? (
          <p className="p-8 text-center text-xs text-muted-foreground">No outstanding invoices.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <tbody className="divide-y divide-border">
                {debtors.slice(0, 6).map((inv) => (
                  <tr
                    key={inv.id}
                    onClick={() => navigate(`/sales/invoices/${inv.id}`)}
                    className="hover:bg-muted/40 cursor-pointer"
                  >
                    <td className="px-5 py-3 font-mono font-medium">{inv.invoiceNumber}</td>
                    <td className="px-5 py-3 font-medium text-foreground">{inv.customerName}</td>
                    <td className="px-5 py-3 text-muted-foreground">{formatDate(inv.dueDate)}</td>
                    <td className="px-5 py-3 text-right font-mono font-bold tabular-nums text-destructive">
                      {formatMoney(getInvoiceCollectibleBalance(inv), biz.currency)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
