import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Boxes,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  CreditCard,
  LayoutGrid,
  List,
  MessageSquare,
  Minus,
  Package,
  Plus,
  Printer,
  Search,
  Shirt,
  ShoppingCart,
  Sparkles,
  Star,
  Tag,
  Trash2,
  Truck,
  X,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { api } from '../lib/api';
import { formatDate, formatMoney } from '../lib/format';
import {
  LAUNDRY_ORDER_STATUSES,
  LAUNDRY_SERVICE_CATEGORIES,
  LAUNDRY_STARTER_STOCK,
  LAUNDRY_SUPPLIER_CATEGORIES,
  statusBadgeTone,
} from '../lib/laundryConfig';
import type { Invoice, StockItem } from '../types/ggap';

const round2 = (n: number) => Math.round((Number(n) || 0) * 100) / 100;

function todayIso() {
  return new Date().toISOString().slice(0, 10);
}

function daysBetween(fromIso: string, toIso: string): number {
  const a = new Date(fromIso.slice(0, 10) + 'T00:00:00Z').getTime();
  const b = new Date(toIso.slice(0, 10) + 'T00:00:00Z').getTime();
  if (!Number.isFinite(a) || !Number.isFinite(b)) return 0;
  return Math.round((b - a) / 86400000);
}

function invoiceBalanceDue(inv: Invoice): number {
  if (inv.status === 'written_off') return 0;
  return Math.max(0, round2((inv.total || 0) - (inv.creditApplied || 0) - (inv.paidAmount || 0)));
}

function nextStage(current: string): string | null {
  const idx = (LAUNDRY_ORDER_STATUSES as readonly string[]).indexOf(current);
  if (idx === -1) return LAUNDRY_ORDER_STATUSES[1];
  if (idx >= LAUNDRY_ORDER_STATUSES.length - 1) return null;
  return LAUNDRY_ORDER_STATUSES[idx + 1];
}

function extractCareTags(notes?: string): string[] {
  if (!notes) return [];
  return notes
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)
    .slice(0, 4);
}

/* ============================================================================
   1. LAUNDRY ORDER PIPELINE BOARD (/industry/laundry-board)
   ============================================================================ */
const BOARD_COLUMNS: Array<{
  key: string;
  label: string;
  match: string[];
  accent: string;
}> = [
  {
    key: 'intake',
    label: 'Received & Sorting',
    match: ['Received / Tagged', 'Sorting & Inspection'],
    accent: 'border-t-amber-500',
  },
  {
    key: 'wash',
    label: 'Washing & Drying',
    match: ['Washing', 'Drying'],
    accent: 'border-t-sky-500',
  },
  {
    key: 'press',
    label: 'Ironing & QC',
    match: ['Ironing & Pressing', 'Quality Check'],
    accent: 'border-t-violet-500',
  },
  {
    key: 'ready',
    label: 'Ready / Out for Delivery',
    match: ['Ready for Pickup', 'Out for Delivery'],
    accent: 'border-t-emerald-500',
  },
];

export function LaundryBoardPage() {
  const { workspace, activeBusiness, navigate, refreshWorkspace, toast } = useApp();
  const bizId = activeBusiness?.id || '';
  const currency = activeBusiness?.currency || 'GHS';
  const today = todayIso();

  const invoices = useMemo(
    () => (workspace?.invoices || []).filter((i) => i.businessId === bizId && i.status !== 'written_off'),
    [workspace?.invoices, bizId]
  );
  const customers = useMemo(
    () => (workspace?.customers || []).filter((c) => c.businessId === bizId),
    [workspace?.customers, bizId]
  );

  const [view, setView] = useState<'board' | 'list'>('board');
  const [filter, setFilter] = useState<'active' | 'express' | 'delivery' | 'ready' | 'overdue' | 'unpaid'>('active');
  const [search, setSearch] = useState('');
  const [busyId, setBusyId] = useState('');

  const metrics = useMemo(() => {
    let activeCount = 0;
    let expressCount = 0;
    let readyCount = 0;
    let overdueCount = 0;
    for (const inv of invoices) {
      const st = inv.artworkStatus || 'Received / Tagged';
      const done = st === 'Collected / Delivered';
      if (done) continue;
      activeCount += 1;
      if (/express|same-day/i.test(`${inv.subject || ''} ${inv.notes || ''}`)) expressCount += 1;
      if (st === 'Ready for Pickup' || st === 'Out for Delivery') readyCount += 1;
      const due = inv.deliveryDate || inv.dueDate || '';
      if (due && due < today) overdueCount += 1;
    }
    return { activeCount, expressCount, readyCount, overdueCount };
  }, [invoices, today]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return invoices.filter((inv) => {
      const st = inv.artworkStatus || 'Received / Tagged';
      const isDone = st === 'Collected / Delivered';
      const hay = `${inv.invoiceNumber} ${inv.jobReference || ''} ${inv.customerName} ${inv.subject || ''} ${inv.notes || ''}`.toLowerCase();
      if (filter === 'active' && isDone) return false;
      if (filter === 'express' && (isDone || !/express|same-day/i.test(hay))) return false;
      if (filter === 'delivery' && (isDone || !(/delivery/i.test(hay) || st === 'Out for Delivery'))) return false;
      if (filter === 'ready' && st !== 'Ready for Pickup' && st !== 'Out for Delivery') return false;
      if (filter === 'overdue') {
        const due = inv.deliveryDate || inv.dueDate || '';
        if (isDone || !due || due >= today) return false;
      }
      if (filter === 'unpaid' && invoiceBalanceDue(inv) <= 0.01) return false;
      if (q && !hay.includes(q)) return false;
      return true;
    });
  }, [invoices, filter, search, today]);

  async function advanceOrder(inv: Invoice) {
    const cur = inv.artworkStatus || 'Received / Tagged';
    const next = nextStage(cur);
    if (!next) return;
    setBusyId(inv.id);
    try {
      await api.updateInvoice(inv.id, { artworkStatus: next });
      toast(`${inv.jobReference || inv.invoiceNumber} moved to "${next}".`, 'success');
      await refreshWorkspace();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not update stage.', 'error');
    } finally {
      setBusyId('');
    }
  }

  async function setStage(inv: Invoice, stage: string) {
    setBusyId(inv.id);
    try {
      await api.updateInvoice(inv.id, { artworkStatus: stage });
      toast(`${inv.jobReference || inv.invoiceNumber} marked "${stage}".`, 'success');
      await refreshWorkspace();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not update stage.', 'error');
    } finally {
      setBusyId('');
    }
  }

  async function sendReadySms(inv: Invoice) {
    const cust = customers.find((c) => c.id === inv.customerId);
    const phone = cust?.phone || '';
    if (!phone) {
      toast('Add a phone number for this client to send Ready SMS.', 'error');
      return;
    }
    const bal = invoiceBalanceDue(inv);
    setBusyId(inv.id);
    try {
      const msg = `Hello ${inv.customerName}, your laundry order ${inv.invoiceNumber}${
        inv.jobReference ? ` (Tag ${inv.jobReference})` : ''
      } is clean, pressed, and ready for pickup at ${activeBusiness?.name || 'our laundry'}.${
        bal > 0.01 ? ` Balance due: ${formatMoney(bal, currency)}.` : ' Paid in full.'
      } Thank you!`;
      await api.sendBusinessSms(bizId, { phone, message: msg, kind: 'job_ready', invoiceId: inv.id });
      toast(`Ready SMS sent to ${phone}.`, 'success');
    } catch (err) {
      toast(err instanceof Error ? err.message : 'SMS could not be sent.', 'error');
    } finally {
      setBusyId('');
    }
  }

  function renderCard(inv: Invoice) {
    const st = inv.artworkStatus || 'Received / Tagged';
    const next = nextStage(st);
    const bal = invoiceBalanceDue(inv);
    const due = inv.deliveryDate || inv.dueDate || '';
    const isOverdue = Boolean(due && due < today && st !== 'Collected / Delivered');
    const tags = extractCareTags(inv.notes);
    const isExpress = /express|same-day/i.test(`${inv.subject || ''} ${inv.notes || ''}`);

    return (
      <div
        key={inv.id}
        className="rounded-xl border border-border bg-card p-3.5 shadow-xs space-y-2.5 hover:border-primary/40 transition"
      >
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <button
              type="button"
              onClick={() => navigate(`/sales/invoices/${inv.id}`)}
              className="flex items-center gap-1.5 text-xs font-bold text-primary hover:underline cursor-pointer"
            >
              <Tag className="size-3 shrink-0" />
              <span className="truncate">{inv.jobReference || inv.invoiceNumber}</span>
            </button>
            <div className="truncate text-xs font-semibold text-foreground mt-0.5">
              {inv.customerName}
            </div>
          </div>
          {isExpress && (
            <span className="shrink-0 rounded-full border border-rose-500/30 bg-rose-500/15 px-2 py-0.5 text-[10px] font-bold text-rose-700 dark:text-rose-300">
              EXPRESS
            </span>
          )}
        </div>

        <div className="text-[11px] text-muted-foreground line-clamp-2">
          {inv.subject || `${inv.lines?.length || 0} garment/service item(s)`}
        </div>

        {tags.length > 0 && (
          <div className="flex flex-wrap gap-1">
            {tags.map((t) => (
              <span
                key={t}
                className="rounded border border-border bg-muted/50 px-1.5 py-0.5 text-[10px] text-muted-foreground"
              >
                {t}
              </span>
            ))}
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-1.5 text-[11px]">
          <span
            className={`inline-flex items-center gap-1 font-medium ${
              isOverdue ? 'text-rose-600 dark:text-rose-400 font-semibold' : 'text-muted-foreground'
            }`}
          >
            <Clock className="size-3" />
            {due ? formatDate(due) : 'No date'}
            {isOverdue ? ' (Overdue)' : ''}
          </span>
          {bal > 0.01 ? (
            <span className="font-semibold text-amber-600 dark:text-amber-400">
              Due {formatMoney(bal, currency)}
            </span>
          ) : (
            <span className="font-semibold text-emerald-600 dark:text-emerald-400">Paid</span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1.5 pt-1 border-t border-border">
          <select
            value={st}
            disabled={busyId === inv.id}
            onChange={(e) => setStage(inv, e.target.value)}
            className={`min-w-0 flex-1 rounded-md border px-1.5 py-1 text-[10px] font-medium focus:outline-none cursor-pointer ${statusBadgeTone(st)}`}
          >
            {LAUNDRY_ORDER_STATUSES.map((s) => (
              <option key={s} value={s} className="bg-card text-foreground">
                {s}
              </option>
            ))}
          </select>
          {next && (
            <button
              type="button"
              disabled={busyId === inv.id}
              onClick={() => advanceOrder(inv)}
              title={`Move to ${next}`}
              className="inline-flex items-center gap-0.5 rounded-md bg-primary px-2 py-1 text-[10px] font-semibold text-primary-foreground hover:opacity-90 disabled:opacity-50 cursor-pointer"
            >
              Next
              <ArrowRight className="size-3" />
            </button>
          )}
          {(st === 'Ready for Pickup' || st === 'Out for Delivery') && (
            <button
              type="button"
              disabled={busyId === inv.id}
              onClick={() => sendReadySms(inv)}
              title="Send Ready SMS"
              className="rounded-md border border-emerald-500/40 bg-emerald-500/10 p-1 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/20 disabled:opacity-50 cursor-pointer"
            >
              <MessageSquare className="size-3" />
            </button>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-foreground">Laundry Order Board</h1>
          <p className="text-sm text-muted-foreground">
            Live shop-floor tracker from drop-off tagging through washing, ironing, quality check, pickup, and delivery.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-lg border border-border bg-card p-0.5">
            <button
              type="button"
              onClick={() => setView('board')}
              className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1.5 text-xs font-medium cursor-pointer ${
                view === 'board' ? 'bg-primary text-primary-foreground' : 'text-muted-foreground'
              }`}
            >
              <LayoutGrid className="size-3.5" />
              Board
            </button>
            <button
              type="button"
              onClick={() => setView('list')}
              className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1.5 text-xs font-medium cursor-pointer ${
                view === 'list' ? 'bg-primary text-primary-foreground' : 'text-muted-foreground'
              }`}
            >
              <List className="size-3.5" />
              Queue
            </button>
          </div>
          <button
            type="button"
            onClick={() => navigate('/sales/invoices/new')}
            className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground hover:opacity-90 cursor-pointer"
          >
            <Plus className="size-4" />
            New Drop-Off Ticket
          </button>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <div className="rounded-xl border border-border bg-card p-4">
          <div className="text-xs font-medium text-muted-foreground">Active on Floor</div>
          <div className="mt-1 text-2xl font-bold text-foreground">{metrics.activeCount}</div>
        </div>
        <div className="rounded-xl border border-border bg-card p-4">
          <div className="text-xs font-medium text-muted-foreground">Express Same-Day</div>
          <div className="mt-1 text-2xl font-bold text-rose-600 dark:text-rose-400">{metrics.expressCount}</div>
        </div>
        <div className="rounded-xl border border-border bg-card p-4">
          <div className="text-xs font-medium text-muted-foreground">Ready / Out</div>
          <div className="mt-1 text-2xl font-bold text-emerald-600 dark:text-emerald-400">{metrics.readyCount}</div>
        </div>
        <div className="rounded-xl border border-border bg-card p-4">
          <div className="text-xs font-medium text-muted-foreground">Overdue Pickups</div>
          <div className="mt-1 text-2xl font-bold text-amber-600 dark:text-amber-400">{metrics.overdueCount}</div>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-1.5">
          {[
            ['active', 'Active Orders'],
            ['express', 'Express Same-Day'],
            ['delivery', 'Home Delivery'],
            ['ready', 'Ready / Out'],
            ['overdue', 'Overdue'],
            ['unpaid', 'Unpaid Balance'],
          ].map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setFilter(key as typeof filter)}
              className={`rounded-lg border px-3 py-1.5 text-xs font-medium cursor-pointer ${
                filter === key
                  ? 'border-primary bg-primary text-primary-foreground'
                  : 'border-border bg-card text-muted-foreground hover:text-foreground'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
        <div className="relative min-w-[220px]">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search bag tag, client, care note..."
            className="w-full rounded-lg border border-border bg-card pl-9 pr-3 py-1.5 text-xs text-foreground"
          />
        </div>
      </div>

      {view === 'board' ? (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-4">
          {BOARD_COLUMNS.map((col) => {
            const colItems = filtered.filter((inv) => {
              const st = inv.artworkStatus || 'Received / Tagged';
              return col.match.includes(st);
            });
            return (
              <div
                key={col.key}
                className={`rounded-xl border border-border border-t-4 ${col.accent} bg-muted/25 p-3 flex flex-col gap-3 min-h-[240px]`}
              >
                <div className="flex items-center justify-between px-1">
                  <h2 className="text-xs font-bold uppercase tracking-wide text-foreground">
                    {col.label}
                  </h2>
                  <span className="rounded-full bg-card border border-border px-2 py-0.5 text-[11px] font-bold text-foreground">
                    {colItems.length}
                  </span>
                </div>
                {colItems.length === 0 ? (
                  <div className="rounded-lg border border-dashed border-border p-6 text-center text-[11px] text-muted-foreground">
                    No orders in this stage
                  </div>
                ) : (
                  <div className="space-y-2.5">{colItems.map(renderCard)}</div>
                )}
              </div>
            );
          })}
        </div>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-border bg-card">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-border bg-muted/40 text-[11px] font-semibold uppercase text-muted-foreground">
              <tr>
                <th className="px-4 py-3">Tag / Ticket #</th>
                <th className="px-4 py-3">Client</th>
                <th className="px-4 py-3">Summary &amp; Care</th>
                <th className="px-4 py-3">Ready Date</th>
                <th className="px-4 py-3">Stage</th>
                <th className="px-4 py-3 text-right">Balance</th>
                <th className="px-4 py-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-10 text-center text-muted-foreground">
                    No laundry orders match this filter.
                  </td>
                </tr>
              ) : (
                filtered.map((inv) => {
                  const st = inv.artworkStatus || 'Received / Tagged';
                  const bal = invoiceBalanceDue(inv);
                  const next = nextStage(st);
                  return (
                    <tr key={inv.id} className="hover:bg-muted/20">
                      <td className="px-4 py-3 whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => navigate(`/sales/invoices/${inv.id}`)}
                          className="font-semibold text-primary hover:underline cursor-pointer"
                        >
                          {inv.jobReference || inv.invoiceNumber}
                        </button>
                      </td>
                      <td className="px-4 py-3 font-medium text-foreground">{inv.customerName}</td>
                      <td className="px-4 py-3 text-muted-foreground max-w-[260px] truncate">
                        {inv.subject || inv.notes || `${inv.lines?.length || 0} item(s)`}
                      </td>
                      <td className="px-4 py-3 text-muted-foreground whitespace-nowrap">
                        {formatDate(inv.deliveryDate || inv.dueDate)}
                      </td>
                      <td className="px-4 py-3">
                        <span className={`inline-flex rounded-full border px-2 py-0.5 text-[10px] font-semibold ${statusBadgeTone(st)}`}>
                          {st}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right font-semibold whitespace-nowrap">
                        {bal > 0.01 ? (
                          <span className="text-amber-600 dark:text-amber-400">{formatMoney(bal, currency)}</span>
                        ) : (
                          <span className="text-emerald-600 dark:text-emerald-400">Paid</span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        {next && (
                          <button
                            type="button"
                            disabled={busyId === inv.id}
                            onClick={() => advanceOrder(inv)}
                            className="inline-flex items-center gap-1 rounded-md bg-primary px-2.5 py-1 text-[11px] font-semibold text-primary-foreground hover:opacity-90 cursor-pointer"
                          >
                            Advance
                            <ArrowRight className="size-3" />
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

/* ============================================================================
   2. LAUNDRY CONSUMABLES & STOCK (/inventory/stock)
   ============================================================================ */
export function LaundryStockPage() {
  const { workspace, activeBusiness, refreshWorkspace, toast } = useApp();
  const bizId = activeBusiness?.id || '';
  const currency = activeBusiness?.currency || 'GHS';

  const stock = useMemo(
    () => (workspace?.stockItems || []).filter((s) => s.businessId === bizId),
    [workspace?.stockItems, bizId]
  );

  const [search, setSearch] = useState('');
  const [lowOnly, setLowOnly] = useState(false);
  const [addOpen, setAddOpen] = useState(false);
  const [countOpen, setCountOpen] = useState(false);
  const [counts, setCounts] = useState<Record<string, string>>({});
  const [countNotes, setCountNotes] = useState('');
  const [busy, setBusy] = useState(false);

  const [form, setForm] = useState({
    sku: '',
    name: '',
    unit: 'litre',
    quantityOnHand: '10',
    reorderLevel: '4',
    unitCost: '',
  });

  const stats = useMemo(() => {
    let low = 0;
    let out = 0;
    let value = 0;
    for (const s of stock) {
      if (s.quantityOnHand <= 0) out += 1;
      else if (s.quantityOnHand <= s.reorderLevel) low += 1;
      value += Number(s.quantityOnHand || 0) * Number(s.unitCost || 0);
    }
    return { total: stock.length, low, out, value: round2(value) };
  }, [stock]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return stock.filter((s) => {
      if (lowOnly && s.quantityOnHand > s.reorderLevel) return false;
      if (!q) return true;
      return `${s.name} ${s.sku} ${s.unit}`.toLowerCase().includes(q);
    });
  }, [stock, search, lowOnly]);

  async function loadStarterSupplies() {
    const existingSkus = new Set(stock.map((s) => s.sku.toLowerCase()));
    const missing = LAUNDRY_STARTER_STOCK.filter((p) => !existingSkus.has(p.sku.toLowerCase()));
    if (missing.length === 0) {
      toast('All standard laundry supplies are already in stock.', 'info');
      return;
    }
    setBusy(true);
    try {
      let added = 0;
      for (const p of missing) {
        await api.createStock({
          businessId: bizId,
          sku: p.sku,
          name: p.name,
          unit: p.unit,
          quantityOnHand: 0,
          reorderLevel: p.reorderLevel,
          unitCost: p.unitCost,
        });
        added += 1;
      }
      await refreshWorkspace();
      toast(`Loaded ${added} standard laundry consumables (set opening counts when ready).`, 'success');
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not load starter supplies.', 'error');
    } finally {
      setBusy(false);
    }
  }

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    if (!form.name.trim()) return;
    setBusy(true);
    try {
      await api.createStock({
        businessId: bizId,
        sku: form.sku.trim() || undefined,
        name: form.name.trim(),
        unit: form.unit.trim() || 'piece',
        quantityOnHand: Number(form.quantityOnHand || 0),
        reorderLevel: Number(form.reorderLevel || 2),
        unitCost: Number(form.unitCost || 0),
      });
      setForm({ sku: '', name: '', unit: 'litre', quantityOnHand: '10', reorderLevel: '4', unitCost: '' });
      setAddOpen(false);
      await refreshWorkspace();
      toast('Consumable added to laundry stock.', 'success');
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Failed to add item.', 'error');
    } finally {
      setBusy(false);
    }
  }

  async function adjustQty(item: StockItem, delta: number) {
    const next = Math.max(0, round2(item.quantityOnHand + delta));
    try {
      await api.updateStockQty(item.id, next);
      await refreshWorkspace();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not adjust stock.', 'error');
    }
  }

  async function handleDelete(item: StockItem) {
    try {
      await api.deleteStock(item.id);
      await refreshWorkspace();
      toast(`Removed ${item.name}.`, 'success');
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not delete item.', 'error');
    }
  }

  function openCountModal() {
    const init: Record<string, string> = {};
    for (const s of stock) init[s.id] = String(s.quantityOnHand);
    setCounts(init);
    setCountNotes('');
    setCountOpen(true);
  }

  async function submitCount(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      await api.submitEodStockCount({
        businessId: bizId,
        countDate: todayIso(),
        notes: countNotes.trim() || 'Physical laundry consumables count',
        lines: stock.map((s) => ({
          stockItemId: s.id,
          countedQty: Math.max(0, Number(counts[s.id] ?? s.quantityOnHand)),
        })),
      });
      setCountOpen(false);
      await refreshWorkspace();
      toast('Physical laundry stock count saved.', 'success');
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Count failed.', 'error');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-foreground">Consumables &amp; Stock</h1>
          <p className="text-sm text-muted-foreground">
            Track detergents, bleach, fabric softeners, starch, hangers, polybags, garment tags, and machine care supplies.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            disabled={busy}
            onClick={loadStarterSupplies}
            className="inline-flex items-center gap-1.5 rounded-lg border border-primary/40 bg-primary/10 px-3 py-2 text-xs font-semibold text-primary hover:bg-primary/15 disabled:opacity-50 cursor-pointer"
          >
            <Sparkles className="size-3.5" />
            Load Standard Laundry Supplies
          </button>
          <button
            type="button"
            onClick={openCountModal}
            disabled={stock.length === 0}
            className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-card px-3 py-2 text-xs font-medium text-foreground hover:bg-muted disabled:opacity-50 cursor-pointer"
          >
            <ClipboardCheck className="size-3.5" />
            Physical Count
          </button>
          <button
            type="button"
            onClick={() => setAddOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground hover:opacity-90 cursor-pointer"
          >
            <Plus className="size-4" />
            Add Supply
          </button>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <div className="rounded-xl border border-border bg-card p-4">
          <div className="text-xs font-medium text-muted-foreground">Tracked Supplies</div>
          <div className="mt-1 text-2xl font-bold text-foreground">{stats.total}</div>
        </div>
        <div className="rounded-xl border border-border bg-card p-4">
          <div className="text-xs font-medium text-muted-foreground">Low Stock Alerts</div>
          <div className="mt-1 text-2xl font-bold text-amber-600 dark:text-amber-400">{stats.low}</div>
        </div>
        <div className="rounded-xl border border-border bg-card p-4">
          <div className="text-xs font-medium text-muted-foreground">Out of Stock</div>
          <div className="mt-1 text-2xl font-bold text-rose-600 dark:text-rose-400">{stats.out}</div>
        </div>
        <div className="rounded-xl border border-border bg-card p-4">
          <div className="text-xs font-medium text-muted-foreground">Estimated Stock Value</div>
          <div className="mt-1 text-2xl font-bold text-primary">{formatMoney(stats.value, currency)}</div>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search detergent, hangers, polybags..."
            className="w-full rounded-lg border border-border bg-card pl-9 pr-3 py-2 text-xs text-foreground"
          />
        </div>
        <label className="inline-flex items-center gap-2 rounded-lg border border-border bg-card px-3 py-2 text-xs font-medium text-foreground cursor-pointer">
          <input type="checkbox" checked={lowOnly} onChange={(e) => setLowOnly(e.target.checked)} />
          Low / Out of stock only
        </label>
      </div>

      <div className="overflow-x-auto rounded-xl border border-border bg-card">
        <table className="w-full text-left text-xs">
          <thead className="border-b border-border bg-muted/40 text-[11px] font-semibold uppercase text-muted-foreground">
            <tr>
              <th className="px-4 py-3">SKU</th>
              <th className="px-4 py-3">Laundry Supply / Consumable</th>
              <th className="px-4 py-3 text-right">On Hand</th>
              <th className="px-4 py-3 text-right">Reorder At</th>
              <th className="px-4 py-3 text-right">Unit Cost</th>
              <th className="px-4 py-3">Status</th>
              <th className="px-4 py-3 text-right">Adjust</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {filtered.length === 0 ? (
              <tr>
                <td colSpan={7} className="px-4 py-10 text-center text-muted-foreground">
                  No laundry consumables yet. Click &ldquo;Load Standard Laundry Supplies&rdquo; to populate common items in one click.
                </td>
              </tr>
            ) : (
              filtered.map((s) => {
                const isOut = s.quantityOnHand <= 0;
                const isLow = !isOut && s.quantityOnHand <= s.reorderLevel;
                return (
                  <tr key={s.id} className="hover:bg-muted/20">
                    <td className="px-4 py-3 font-mono text-[11px] text-muted-foreground">{s.sku}</td>
                    <td className="px-4 py-3 font-semibold text-foreground">{s.name}</td>
                    <td className="px-4 py-3 text-right font-bold text-foreground whitespace-nowrap">
                      {s.quantityOnHand} {s.unit}
                    </td>
                    <td className="px-4 py-3 text-right text-muted-foreground whitespace-nowrap">
                      {s.reorderLevel} {s.unit}
                    </td>
                    <td className="px-4 py-3 text-right text-muted-foreground whitespace-nowrap">
                      {formatMoney(s.unitCost, currency)}
                    </td>
                    <td className="px-4 py-3">
                      {isOut ? (
                        <span className="inline-flex items-center gap-1 rounded-full border border-rose-500/30 bg-rose-500/15 px-2 py-0.5 text-[10px] font-semibold text-rose-700 dark:text-rose-300">
                          Out of Stock
                        </span>
                      ) : isLow ? (
                        <span className="inline-flex items-center gap-1 rounded-full border border-amber-500/30 bg-amber-500/15 px-2 py-0.5 text-[10px] font-semibold text-amber-800 dark:text-amber-300">
                          <AlertTriangle className="size-3" />
                          Low Stock
                        </span>
                      ) : (
                        <span className="inline-flex rounded-full border border-emerald-500/30 bg-emerald-500/15 px-2 py-0.5 text-[10px] font-semibold text-emerald-700 dark:text-emerald-300">
                          Healthy
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => adjustQty(s, -1)}
                          className="rounded border border-border p-1 hover:bg-muted cursor-pointer"
                          title="Use 1 unit"
                        >
                          <Minus className="size-3" />
                        </button>
                        <button
                          type="button"
                          onClick={() => adjustQty(s, 1)}
                          className="rounded border border-border p-1 hover:bg-muted cursor-pointer"
                          title="Restock 1 unit"
                        >
                          <Plus className="size-3" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDelete(s)}
                          className="ml-1 rounded border border-border p-1 text-muted-foreground hover:text-destructive cursor-pointer"
                          title="Delete item"
                        >
                          <Trash2 className="size-3" />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {addOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs">
          <form onSubmit={handleCreate} className="w-full max-w-md rounded-2xl border border-border bg-card shadow-xl">
            <div className="flex items-center justify-between border-b border-border px-5 py-4">
              <h2 className="text-base font-bold text-foreground">Add Laundry Supply</h2>
              <button type="button" onClick={() => setAddOpen(false)} className="rounded p-1 hover:bg-muted cursor-pointer">
                <X className="size-4" />
              </button>
            </div>
            <div className="space-y-3 p-5 text-xs">
              <div>
                <label className="mb-1 block font-medium text-foreground">Supply Name</label>
                <input
                  required
                  value={form.name}
                  onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))}
                  placeholder="e.g., Liquid Detergent (5L Jerrycan)"
                  className="w-full rounded-lg border border-border bg-background px-3 py-2 text-foreground"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block font-medium text-foreground">SKU (optional)</label>
                  <input
                    value={form.sku}
                    onChange={(e) => setForm((p) => ({ ...p, sku: e.target.value }))}
                    placeholder="LND-DET-05"
                    className="w-full rounded-lg border border-border bg-background px-3 py-2 text-foreground"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-medium text-foreground">Unit</label>
                  <select
                    value={form.unit}
                    onChange={(e) => setForm((p) => ({ ...p, unit: e.target.value }))}
                    className="w-full rounded-lg border border-border bg-background px-3 py-2 text-foreground"
                  >
                    {['litre', 'kg', 'bottle', 'pack', 'roll', 'piece', 'pair', 'drum', 'sack', 'box'].map((u) => (
                      <option key={u} value={u}>
                        {u}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block font-medium text-foreground">Opening Qty</label>
                  <input
                    type="number"
                    step="0.1"
                    min="0"
                    value={form.quantityOnHand}
                    onChange={(e) => setForm((p) => ({ ...p, quantityOnHand: e.target.value }))}
                    className="w-full rounded-lg border border-border bg-background px-3 py-2 text-foreground"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-medium text-foreground">Reorder Alert At</label>
                  <input
                    type="number"
                    step="0.1"
                    min="0"
                    value={form.reorderLevel}
                    onChange={(e) => setForm((p) => ({ ...p, reorderLevel: e.target.value }))}
                    className="w-full rounded-lg border border-border bg-background px-3 py-2 text-foreground"
                  />
                </div>
              </div>
              <div>
                <label className="mb-1 block font-medium text-foreground">Unit Cost ({currency})</label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  value={form.unitCost}
                  onChange={(e) => setForm((p) => ({ ...p, unitCost: e.target.value }))}
                  placeholder="0.00"
                  className="w-full rounded-lg border border-border bg-background px-3 py-2 text-foreground"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setAddOpen(false)} className="rounded-lg border border-border px-4 py-2 font-medium cursor-pointer">
                  Cancel
                </button>
                <button type="submit" disabled={busy} className="rounded-lg bg-primary px-4 py-2 font-semibold text-primary-foreground cursor-pointer">
                  {busy ? 'Saving...' : 'Save Supply'}
                </button>
              </div>
            </div>
          </form>
        </div>
      )}

      {countOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs">
          <form onSubmit={submitCount} className="w-full max-w-lg rounded-2xl border border-border bg-card shadow-xl">
            <div className="flex items-center justify-between border-b border-border px-5 py-4">
              <h2 className="text-base font-bold text-foreground">End-of-Day Laundry Stock Count</h2>
              <button type="button" onClick={() => setCountOpen(false)} className="rounded p-1 hover:bg-muted cursor-pointer">
                <X className="size-4" />
              </button>
            </div>
            <div className="max-h-80 overflow-y-auto divide-y divide-border px-5">
              {stock.map((s) => (
                <div key={s.id} className="flex items-center justify-between gap-3 py-2.5 text-xs">
                  <div>
                    <div className="font-semibold text-foreground">{s.name}</div>
                    <div className="text-muted-foreground">System: {s.quantityOnHand} {s.unit}</div>
                  </div>
                  <input
                    type="number"
                    step="0.1"
                    min="0"
                    value={counts[s.id] ?? s.quantityOnHand}
                    onChange={(e) => setCounts((p) => ({ ...p, [s.id]: e.target.value }))}
                    className="w-24 rounded-lg border border-border bg-background px-2.5 py-1.5 text-right font-semibold text-foreground"
                  />
                </div>
              ))}
            </div>
            <div className="border-t border-border p-5 space-y-3 text-xs">
              <input
                type="text"
                placeholder="Notes (e.g. spilled softener, restocked from Makola)"
                value={countNotes}
                onChange={(e) => setCountNotes(e.target.value)}
                className="w-full rounded-lg border border-border bg-background px-3 py-2 text-foreground"
              />
              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setCountOpen(false)} className="rounded-lg border border-border px-4 py-2 font-medium cursor-pointer">
                  Cancel
                </button>
                <button type="submit" disabled={busy} className="rounded-lg bg-primary px-4 py-2 font-semibold text-primary-foreground cursor-pointer">
                  {busy ? 'Saving...' : 'Save Physical Count'}
                </button>
              </div>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

/* ============================================================================
   3. LAUNDRY SUPPLY ORDERS / PURCHASE ORDERS (/inventory/purchases)
   ============================================================================ */
export function LaundryPurchaseOrdersPage() {
  const { workspace, activeBusiness, navigate, refreshWorkspace, toast } = useApp();
  const bizId = activeBusiness?.id || '';
  const currency = activeBusiness?.currency || 'GHS';

  const orders = useMemo(
    () => (workspace?.purchaseOrders || []).filter((po) => po.businessId === bizId),
    [workspace?.purchaseOrders, bizId]
  );
  const suppliers = useMemo(
    () => (workspace?.suppliers || []).filter((s) => s.businessId === bizId),
    [workspace?.suppliers, bizId]
  );
  const moneyAccounts = useMemo(
    () => (workspace?.moneyAccounts || []).filter((m) => m.businessId === bizId && m.status !== 'inactive'),
    [workspace?.moneyAccounts, bizId]
  );

  const [showAdd, setShowAdd] = useState(false);
  const [busyId, setBusyId] = useState('');
  const [busy, setBusy] = useState(false);
  const [form, setForm] = useState({
    supplierId: suppliers[0]?.id || '',
    supplierName: '',
    supplierPhone: '',
    supplierCategory: LAUNDRY_SUPPLIER_CATEGORIES[0] as string,
    saveToSupplierList: true,
    orderDate: todayIso(),
    itemsSummary: '',
    totalAmount: '',
    paymentMethod: 'mobile_money' as 'cash' | 'mobile_money' | 'bank_transfer',
    moneyAccountId: moneyAccounts.find((m) => m.kind === 'momo')?.id || moneyAccounts[0]?.id || '',
  });

  const totalOrdered = useMemo(
    () => round2(orders.reduce((s, o) => s + Number(o.totalAmount || 0), 0)),
    [orders]
  );
  const pendingCount = orders.filter((o) => o.status === 'ordered').length;

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    if (!form.itemsSummary.trim() || Number(form.totalAmount) <= 0) {
      toast('Enter supply items description and total cost.', 'error');
      return;
    }
    setBusy(true);
    try {
      await api.createPurchaseOrder({
        businessId: bizId,
        supplierId: form.supplierId || undefined,
        supplierName: form.supplierId ? undefined : form.supplierName.trim() || undefined,
        supplierPhone: form.supplierId ? undefined : form.supplierPhone.trim() || undefined,
        supplierCategory: form.supplierCategory,
        saveToSupplierList: !form.supplierId && form.saveToSupplierList,
        orderDate: form.orderDate,
        itemsSummary: form.itemsSummary.trim(),
        totalAmount: Number(form.totalAmount),
        paymentMethod: form.paymentMethod,
        moneyAccountId: form.moneyAccountId || undefined,
      });
      setShowAdd(false);
      setForm((p) => ({ ...p, itemsSummary: '', totalAmount: '' }));
      await refreshWorkspace();
      toast('Laundry supply order recorded & logged to expenses.', 'success');
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Failed to create supply order.', 'error');
    } finally {
      setBusy(false);
    }
  }

  async function markReceived(id: string) {
    setBusyId(id);
    try {
      await api.receivePurchaseOrder(id);
      await refreshWorkspace();
      toast('Supply order marked as received.', 'success');
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not update order.', 'error');
    } finally {
      setBusyId('');
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-foreground">Laundry Supply Orders</h1>
          <p className="text-sm text-muted-foreground">
            Order detergents, bleach, hangers, polybags, water refills, and machine parts. Purchases automatically log as expenses.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowAdd(true)}
          className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground hover:opacity-90 cursor-pointer"
        >
          <Plus className="size-4" />
          New Supply Order
        </button>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div className="rounded-xl border border-border bg-card p-4">
          <div className="text-xs font-medium text-muted-foreground">Total Supply Orders</div>
          <div className="mt-1 text-2xl font-bold text-foreground">{orders.length}</div>
        </div>
        <div className="rounded-xl border border-border bg-card p-4">
          <div className="text-xs font-medium text-muted-foreground">Awaiting Delivery</div>
          <div className="mt-1 text-2xl font-bold text-amber-600 dark:text-amber-400">{pendingCount}</div>
        </div>
        <div className="rounded-xl border border-border bg-card p-4">
          <div className="text-xs font-medium text-muted-foreground">Total Spend</div>
          <div className="mt-1 text-2xl font-bold text-primary">{formatMoney(totalOrdered, currency)}</div>
        </div>
      </div>

      <div className="overflow-x-auto rounded-xl border border-border bg-card">
        <table className="w-full text-left text-xs">
          <thead className="border-b border-border bg-muted/40 text-[11px] font-semibold uppercase text-muted-foreground">
            <tr>
              <th className="px-4 py-3">Order #</th>
              <th className="px-4 py-3">Date</th>
              <th className="px-4 py-3">Laundry Supplier</th>
              <th className="px-4 py-3">Supplies Ordered</th>
              <th className="px-4 py-3 text-right">Amount</th>
              <th className="px-4 py-3">Status</th>
              <th className="px-4 py-3 text-right">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {orders.length === 0 ? (
              <tr>
                <td colSpan={7} className="px-4 py-10 text-center text-muted-foreground">
                  No laundry supply orders yet.
                </td>
              </tr>
            ) : (
              orders.map((po) => (
                <tr key={po.id} className="hover:bg-muted/20">
                  <td className="px-4 py-3 font-semibold text-primary">
                    <button
                      type="button"
                      onClick={() => navigate(`/inventory/purchases/${po.id}`)}
                      className="hover:underline cursor-pointer"
                    >
                      {po.poNumber}
                    </button>
                  </td>
                  <td className="px-4 py-3 text-muted-foreground whitespace-nowrap">{formatDate(po.orderDate)}</td>
                  <td className="px-4 py-3 font-medium text-foreground">{po.supplierName}</td>
                  <td className="px-4 py-3 text-muted-foreground max-w-[260px] truncate">{po.itemsSummary}</td>
                  <td className="px-4 py-3 text-right font-semibold text-foreground whitespace-nowrap">
                    {formatMoney(po.totalAmount, currency)}
                  </td>
                  <td className="px-4 py-3">
                    <span
                      className={`inline-flex rounded-full border px-2 py-0.5 text-[10px] font-semibold capitalize ${
                        po.status === 'received'
                          ? 'border-emerald-500/30 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                          : po.status === 'cancelled'
                          ? 'border-rose-500/30 bg-rose-500/15 text-rose-700 dark:text-rose-300'
                          : 'border-amber-500/30 bg-amber-500/15 text-amber-800 dark:text-amber-300'
                      }`}
                    >
                      {po.status}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-right whitespace-nowrap">
                    {po.status === 'ordered' && (
                      <button
                        type="button"
                        disabled={busyId === po.id}
                        onClick={() => markReceived(po.id)}
                        className="rounded-md bg-emerald-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-emerald-700 disabled:opacity-50 cursor-pointer"
                      >
                        Mark Received
                      </button>
                    )}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {showAdd && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs">
          <form onSubmit={handleCreate} className="w-full max-w-lg rounded-2xl border border-border bg-card shadow-xl">
            <div className="flex items-center justify-between border-b border-border px-5 py-4">
              <h2 className="text-base font-bold text-foreground">New Laundry Supply Order</h2>
              <button type="button" onClick={() => setShowAdd(false)} className="rounded p-1 hover:bg-muted cursor-pointer">
                <X className="size-4" />
              </button>
            </div>
            <div className="space-y-3 p-5 text-xs">
              <div>
                <label className="mb-1 block font-medium text-foreground">Supplier</label>
                <select
                  value={form.supplierId}
                  onChange={(e) => setForm((p) => ({ ...p, supplierId: e.target.value }))}
                  className="w-full rounded-lg border border-border bg-background px-3 py-2 text-foreground"
                >
                  <option value="">Walk-in / New Supplier</option>
                  {suppliers.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name} ({s.category})
                    </option>
                  ))}
                </select>
              </div>
              {!form.supplierId && (
                <div className="grid grid-cols-2 gap-2">
                  <input
                    placeholder="Supplier name"
                    value={form.supplierName}
                    onChange={(e) => setForm((p) => ({ ...p, supplierName: e.target.value }))}
                    className="rounded-lg border border-border bg-background px-3 py-2 text-foreground"
                  />
                  <input
                    placeholder="Phone / MoMo #"
                    value={form.supplierPhone}
                    onChange={(e) => setForm((p) => ({ ...p, supplierPhone: e.target.value }))}
                    className="rounded-lg border border-border bg-background px-3 py-2 text-foreground"
                  />
                </div>
              )}
              <div>
                <label className="mb-1 block font-medium text-foreground">Quick Laundry Supply Presets</label>
                <div className="flex flex-wrap gap-1.5">
                  {[
                    'Detergent powder & liquid (25kg + 10L)',
                    'Fabric softener & color-safe bleach',
                    'Wire hangers & clear polybags',
                    'Garment tags & laundry sacks',
                    'Water tanker / borehole refill',
                  ].map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setForm((p) => ({ ...p, itemsSummary: preset }))}
                      className="rounded border border-border bg-muted/40 px-2 py-1 text-[10px] hover:border-primary/40 cursor-pointer"
                    >
                      + {preset}
                    </button>
                  ))}
                </div>
              </div>
              <div>
                <label className="mb-1 block font-medium text-foreground">Supplies Summary</label>
                <textarea
                  rows={2}
                  required
                  value={form.itemsSummary}
                  onChange={(e) => setForm((p) => ({ ...p, itemsSummary: e.target.value }))}
                  placeholder="List detergents, hangers, polybags, starch, etc."
                  className="w-full rounded-lg border border-border bg-background px-3 py-2 text-foreground"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block font-medium text-foreground">Total Cost ({currency})</label>
                  <input
                    type="number"
                    step="0.01"
                    min="0.01"
                    required
                    value={form.totalAmount}
                    onChange={(e) => setForm((p) => ({ ...p, totalAmount: e.target.value }))}
                    className="w-full rounded-lg border border-border bg-background px-3 py-2 font-semibold text-foreground"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-medium text-foreground">Order Date</label>
                  <input
                    type="date"
                    value={form.orderDate}
                    onChange={(e) => setForm((p) => ({ ...p, orderDate: e.target.value }))}
                    className="w-full rounded-lg border border-border bg-background px-3 py-2 text-foreground"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-medium text-foreground">Payment Method</label>
                  <select
                    value={form.paymentMethod}
                    onChange={(e) => setForm((p) => ({ ...p, paymentMethod: e.target.value as typeof form.paymentMethod }))}
                    className="w-full rounded-lg border border-border bg-background px-3 py-2 text-foreground"
                  >
                    <option value="mobile_money">Mobile Money</option>
                    <option value="cash">Cash</option>
                    <option value="bank_transfer">Bank Transfer</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1 block font-medium text-foreground">Paid From Account</label>
                  <select
                    value={form.moneyAccountId}
                    onChange={(e) => setForm((p) => ({ ...p, moneyAccountId: e.target.value }))}
                    className="w-full rounded-lg border border-border bg-background px-3 py-2 text-foreground"
                  >
                    {moneyAccounts.length === 0 && <option value="">Default Account</option>}
                    {moneyAccounts.map((acc) => (
                      <option key={acc.id} value={acc.id}>
                        {acc.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setShowAdd(false)} className="rounded-lg border border-border px-4 py-2 font-medium cursor-pointer">
                  Cancel
                </button>
                <button type="submit" disabled={busy} className="rounded-lg bg-primary px-4 py-2 font-semibold text-primary-foreground cursor-pointer">
                  {busy ? 'Saving...' : 'Save Supply Order'}
                </button>
              </div>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

export function LaundryPurchaseOrderDetailPage({ poId }: { poId: string }) {
  const { workspace, activeBusiness, navigate, refreshWorkspace, toast } = useApp();
  const currency = activeBusiness?.currency || 'GHS';
  const po = (workspace?.purchaseOrders || []).find((p) => p.id === poId);
  const [busy, setBusy] = useState(false);

  if (!po) {
    return (
      <div className="rounded-xl border border-border bg-card p-8 text-center space-y-3">
        <p className="text-sm text-muted-foreground">Laundry supply order not found.</p>
        <button type="button" onClick={() => navigate('/inventory/purchases')} className="rounded-lg border border-border px-4 py-2 text-xs font-medium cursor-pointer">
          Back to Supply Orders
        </button>
      </div>
    );
  }

  async function markReceived() {
    if (!po) return;
    setBusy(true);
    try {
      await api.receivePurchaseOrder(po.id);
      await refreshWorkspace();
      toast(`${po.poNumber} marked as received.`, 'success');
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Failed to update.', 'error');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between print:hidden">
        <button
          type="button"
          onClick={() => navigate('/inventory/purchases')}
          className="inline-flex items-center gap-1.5 rounded-lg border border-border px-3 py-1.5 text-xs font-medium hover:bg-muted cursor-pointer"
        >
          <ArrowLeft className="size-3.5" />
          Back
        </button>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-border px-3 py-1.5 text-xs font-medium hover:bg-muted cursor-pointer"
          >
            <Printer className="size-3.5" />
            Print
          </button>
          {po.status === 'ordered' && (
            <button
              type="button"
              disabled={busy}
              onClick={markReceived}
              className="rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 cursor-pointer"
            >
              Mark Supplies Received
            </button>
          )}
        </div>
      </div>

      <div className="rounded-2xl border border-border bg-card p-6 space-y-5">
        <div className="flex flex-wrap justify-between gap-4 border-b border-border pb-4">
          <div>
            <div className="text-xs font-semibold uppercase tracking-wider text-primary">
              {activeBusiness?.name || 'Laundry Service'} · Supply Order
            </div>
            <h1 className="mt-1 text-2xl font-bold text-foreground">{po.poNumber}</h1>
          </div>
          <div className="text-right text-xs">
            <span className="inline-flex rounded-full border border-border bg-muted/50 px-2.5 py-0.5 font-semibold capitalize">
              {po.status}
            </span>
            <div className="mt-1 text-muted-foreground">{formatDate(po.orderDate)}</div>
          </div>
        </div>
        <div className="grid grid-cols-2 gap-4 text-xs">
          <div>
            <div className="font-semibold text-muted-foreground">Supplier</div>
            <div className="mt-0.5 font-semibold text-foreground">{po.supplierName}</div>
            {po.supplierPhone && <div className="text-muted-foreground">{po.supplierPhone}</div>}
          </div>
          <div className="text-right">
            <div className="font-semibold text-muted-foreground">Total Cost</div>
            <div className="mt-0.5 text-xl font-bold text-primary">{formatMoney(po.totalAmount, currency)}</div>
          </div>
        </div>
        <div className="rounded-xl border border-border bg-muted/30 p-4 text-xs">
          <div className="font-semibold text-foreground mb-1">Laundry Supplies Ordered</div>
          <p className="text-muted-foreground">{po.itemsSummary}</p>
        </div>
      </div>
    </div>
  );
}

/* ============================================================================
   4. LAUNDRY REPORTS & ANALYTICS (/reports)
   ============================================================================ */
export function LaundryReportsCentrePage() {
  const { workspace, activeBusiness, navigate } = useApp();
  const bizId = activeBusiness?.id || '';
  const currency = activeBusiness?.currency || 'GHS';
  const today = todayIso();

  const [period, setPeriod] = useState<'month' | '30d' | 'year' | 'all'>('month');

  const inPeriod = (dateStr?: string) => {
    if (period === 'all' || !dateStr) return true;
    const d = dateStr.slice(0, 10);
    if (period === 'month') return d.slice(0, 7) === today.slice(0, 7);
    if (period === 'year') return d.slice(0, 4) === today.slice(0, 4);
    if (period === '30d') return daysBetween(d, today) <= 30 && daysBetween(d, today) >= 0;
    return true;
  };

  const invoices = useMemo(
    () => (workspace?.invoices || []).filter((i) => i.businessId === bizId && i.status !== 'written_off'),
    [workspace?.invoices, bizId]
  );
  const payments = useMemo(
    () => (workspace?.payments || []).filter((p) => p.businessId === bizId && inPeriod(p.paymentDate)),
    [workspace?.payments, bizId, period, today]
  );
  const expenses = useMemo(
    () => (workspace?.expenses || []).filter((e) => e.businessId === bizId && inPeriod(e.date)),
    [workspace?.expenses, bizId, period, today]
  );
  const customers = useMemo(
    () => (workspace?.customers || []).filter((c) => c.businessId === bizId),
    [workspace?.customers, bizId]
  );
  const catalog = useMemo(
    () => (workspace?.items || []).filter((it) => it.businessId === bizId),
    [workspace?.items, bizId]
  );

  const periodInvoices = useMemo(
    () => invoices.filter((i) => inPeriod(i.issueDate)),
    [invoices, period, today]
  );

  const kpis = useMemo(() => {
    const billed = round2(periodInvoices.reduce((s, i) => s + Number(i.total || 0), 0));
    const collected = round2(payments.reduce((s, p) => s + Number(p.amount || 0), 0));
    const spent = round2(expenses.reduce((s, e) => s + Number(e.amount || 0), 0));
    const avg = periodInvoices.length > 0 ? round2(billed / periodInvoices.length) : 0;
    return {
      billed,
      collected,
      spent,
      net: round2(collected - spent),
      tickets: periodInvoices.length,
      avg,
    };
  }, [periodInvoices, payments, expenses]);

  const byCategory = useMemo(() => {
    const map = new Map<string, number>();
    const itemCatMap = new Map<string, string>();
    for (const it of catalog) {
      if (it.category) itemCatMap.set(it.id, it.category);
    }
    for (const inv of periodInvoices) {
      for (const ln of inv.lines || []) {
        let cat = (ln.itemId && itemCatMap.get(ln.itemId)) || '';
        if (!cat) {
          const d = (ln.description || '').toLowerCase();
          if (/dry clean|suit|blazer|gown/.test(d)) cat = 'Dry Cleaning';
          else if (/wash\s*&\s*fold|kg|load/.test(d)) cat = 'Wash & Fold';
          else if (/wash\s*&\s*iron|shirt|trouser|kaftan|dress/.test(d)) cat = 'Wash & Iron';
          else if (/iron|press/.test(d)) cat = 'Ironing Only';
          else if (/duvet|sheet|curtain|towel|bed/.test(d)) cat = 'Bedding & Household';
          else if (/express|same-day/.test(d)) cat = 'Express / Same-Day';
          else if (/kente|sneaker|shoe|delicate/.test(d)) cat = 'Special & Delicate Care';
          else cat = LAUNDRY_SERVICE_CATEGORIES[0];
        }
        map.set(cat, round2((map.get(cat) || 0) + Number(ln.total || 0)));
      }
    }
    return Array.from(map.entries())
      .map(([name, total]) => ({ name, total }))
      .sort((a, b) => b.total - a.total);
  }, [periodInvoices, catalog]);

  const aging = useMemo(() => {
    let inPipeline = 0;
    let ready0to2 = 0;
    let ready3to7 = 0;
    let ready7plus = 0;
    let uncollectedVal = 0;
    for (const inv of invoices) {
      const st = inv.artworkStatus || 'Received / Tagged';
      if (st === 'Collected / Delivered') continue;
      if (st === 'Ready for Pickup' || st === 'Out for Delivery') {
        const age = daysBetween(inv.deliveryDate || inv.issueDate || today, today);
        if (age <= 2) ready0to2 += 1;
        else if (age <= 7) ready3to7 += 1;
        else ready7plus += 1;
        uncollectedVal += invoiceBalanceDue(inv);
      } else {
        inPipeline += 1;
      }
    }
    return { inPipeline, ready0to2, ready3to7, ready7plus, uncollectedVal: round2(uncollectedVal) };
  }, [invoices, today]);

  const byMethod = useMemo(() => {
    const map = new Map<string, number>();
    for (const p of payments) {
      const label =
        p.method === 'mobile_money'
          ? 'Mobile Money'
          : p.method === 'bank_transfer'
          ? 'Bank Transfer'
          : p.method === 'card'
          ? 'Card'
          : 'Cash';
      map.set(label, round2((map.get(label) || 0) + Number(p.amount || 0)));
    }
    return Array.from(map.entries()).sort((a, b) => b[1] - a[1]);
  }, [payments]);

  const topClients = useMemo(() => {
    const map = new Map<string, { id: string; name: string; type: string; count: number; billed: number; due: number; credit: number }>();
    for (const inv of periodInvoices) {
      const cust = customers.find((c) => c.id === inv.customerId);
      const cur = map.get(inv.customerId) || {
        id: inv.customerId,
        name: inv.customerName,
        type: cust?.customerType || 'Walk-In',
        count: 0,
        billed: 0,
        due: 0,
        credit: Number(cust?.creditBalance || 0),
      };
      cur.count += 1;
      cur.billed = round2(cur.billed + Number(inv.total || 0));
      cur.due = round2(cur.due + invoiceBalanceDue(inv));
      map.set(inv.customerId, cur);
    }
    return Array.from(map.values())
      .sort((a, b) => b.billed - a.billed)
      .slice(0, 10);
  }, [periodInvoices, customers]);

  const maxCat = Math.max(1, ...byCategory.map((c) => c.total));
  const maxMethod = Math.max(1, ...byMethod.map(([, v]) => v));

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4 print:hidden">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-foreground">Laundry Reports &amp; Analytics</h1>
          <p className="text-sm text-muted-foreground">
            Track revenue by service category, uncollected garment aging, payment channels, and top household &amp; corporate clients.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-lg border border-border bg-card p-0.5 text-xs">
            {[
              ['month', 'This Month'],
              ['30d', 'Last 30 Days'],
              ['year', 'This Year'],
              ['all', 'All Time'],
            ].map(([k, lbl]) => (
              <button
                key={k}
                type="button"
                onClick={() => setPeriod(k as typeof period)}
                className={`rounded-md px-2.5 py-1.5 font-medium cursor-pointer ${
                  period === k ? 'bg-primary text-primary-foreground' : 'text-muted-foreground'
                }`}
              >
                {lbl}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-card px-3 py-2 text-xs font-medium hover:bg-muted cursor-pointer"
          >
            <Printer className="size-3.5" />
            Print
          </button>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <div className="rounded-xl border border-border bg-card p-4">
          <div className="text-xs font-medium text-muted-foreground">Order Revenue ({kpis.tickets} tickets)</div>
          <div className="mt-1 text-2xl font-bold text-foreground">{formatMoney(kpis.billed, currency)}</div>
          <div className="text-[11px] text-muted-foreground">Avg ticket: {formatMoney(kpis.avg, currency)}</div>
        </div>
        <div className="rounded-xl border border-border bg-card p-4">
          <div className="text-xs font-medium text-muted-foreground">Cash Collected</div>
          <div className="mt-1 text-2xl font-bold text-emerald-600 dark:text-emerald-400">
            {formatMoney(kpis.collected, currency)}
          </div>
        </div>
        <div className="rounded-xl border border-border bg-card p-4">
          <div className="text-xs font-medium text-muted-foreground">Operating Expenses</div>
          <div className="mt-1 text-2xl font-bold text-rose-600 dark:text-rose-400">
            {formatMoney(kpis.spent, currency)}
          </div>
        </div>
        <div className="rounded-xl border border-border bg-card p-4">
          <div className="text-xs font-medium text-muted-foreground">Net Cash Surplus</div>
          <div className={`mt-1 text-2xl font-bold ${kpis.net >= 0 ? 'text-primary' : 'text-rose-600'}`}>
            {formatMoney(kpis.net, currency)}
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <div className="rounded-xl border border-border bg-card p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold text-foreground">Revenue by Laundry Service</h2>
            <Shirt className="size-4 text-primary" />
          </div>
          {byCategory.length === 0 ? (
            <p className="text-xs text-muted-foreground">No order ticket data in this period yet.</p>
          ) : (
            <div className="space-y-3">
              {byCategory.map((c) => (
                <div key={c.name} className="space-y-1">
                  <div className="flex justify-between text-xs">
                    <span className="font-medium text-foreground">{c.name}</span>
                    <span className="font-semibold text-foreground">{formatMoney(c.total, currency)}</span>
                  </div>
                  <div className="h-2 w-full rounded-full bg-muted overflow-hidden">
                    <div
                      className="h-full rounded-full bg-primary"
                      style={{ width: `${Math.max(4, Math.round((c.total / maxCat) * 100))}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="space-y-6">
          <div className="rounded-xl border border-border bg-card p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-bold text-foreground">Uncollected Garment Aging</h2>
              <button
                type="button"
                onClick={() => navigate('/industry/laundry-board')}
                className="text-xs font-medium text-primary hover:underline cursor-pointer print:hidden"
              >
                Open Order Board →
              </button>
            </div>
            <div className="grid grid-cols-2 gap-3 text-xs">
              <div className="rounded-lg border border-border bg-muted/30 p-3">
                <div className="text-muted-foreground">In Wash / Press Pipeline</div>
                <div className="mt-1 text-lg font-bold text-sky-600 dark:text-sky-400">{aging.inPipeline}</div>
              </div>
              <div className="rounded-lg border border-border bg-muted/30 p-3">
                <div className="text-muted-foreground">Ready 0–2 Days</div>
                <div className="mt-1 text-lg font-bold text-emerald-600 dark:text-emerald-400">{aging.ready0to2}</div>
              </div>
              <div className="rounded-lg border border-border bg-muted/30 p-3">
                <div className="text-muted-foreground">Ready 3–7 Days</div>
                <div className="mt-1 text-lg font-bold text-amber-600 dark:text-amber-400">{aging.ready3to7}</div>
              </div>
              <div className="rounded-lg border border-rose-500/30 bg-rose-500/10 p-3">
                <div className="text-rose-700 dark:text-rose-300">Ready 7+ Days (Follow Up)</div>
                <div className="mt-1 text-lg font-bold text-rose-700 dark:text-rose-300">{aging.ready7plus}</div>
              </div>
            </div>
            <div className="flex justify-between pt-1 text-xs">
              <span className="text-muted-foreground">Unpaid value on ready racks</span>
              <span className="font-bold text-foreground">{formatMoney(aging.uncollectedVal, currency)}</span>
            </div>
          </div>

          <div className="rounded-xl border border-border bg-card p-5 space-y-3">
            <h2 className="text-sm font-bold text-foreground">Collections by Payment Method</h2>
            {byMethod.length === 0 ? (
              <p className="text-xs text-muted-foreground">No payments recorded in this period.</p>
            ) : (
              <div className="space-y-2.5">
                {byMethod.map(([name, val]) => (
                  <div key={name} className="space-y-1">
                    <div className="flex justify-between text-xs">
                      <span className="text-foreground font-medium">{name}</span>
                      <span className="font-semibold">{formatMoney(val, currency)}</span>
                    </div>
                    <div className="h-2 w-full rounded-full bg-muted overflow-hidden">
                      <div
                        className="h-full rounded-full bg-emerald-500"
                        style={{ width: `${Math.max(4, Math.round((val / maxMethod) * 100))}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      <div className="rounded-xl border border-border bg-card overflow-hidden">
        <div className="border-b border-border px-5 py-3.5">
          <h2 className="text-sm font-bold text-foreground">Top Laundry Clients</h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-border bg-muted/40 text-[11px] font-semibold uppercase text-muted-foreground">
              <tr>
                <th className="px-4 py-2.5">Client</th>
                <th className="px-4 py-2.5">Type</th>
                <th className="px-4 py-2.5 text-right">Orders</th>
                <th className="px-4 py-2.5 text-right">Total Billed</th>
                <th className="px-4 py-2.5 text-right">Balance Due</th>
                <th className="px-4 py-2.5 text-right">Credit Balance</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {topClients.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-muted-foreground">
                    No client transactions in this period yet.
                  </td>
                </tr>
              ) : (
                topClients.map((c) => (
                  <tr key={c.id} className="hover:bg-muted/20">
                    <td className="px-4 py-2.5 font-semibold text-foreground">{c.name}</td>
                    <td className="px-4 py-2.5 text-muted-foreground">{c.type}</td>
                    <td className="px-4 py-2.5 text-right">{c.count}</td>
                    <td className="px-4 py-2.5 text-right font-semibold">{formatMoney(c.billed, currency)}</td>
                    <td className="px-4 py-2.5 text-right text-amber-600 dark:text-amber-400">
                      {c.due > 0.01 ? formatMoney(c.due, currency) : '—'}
                    </td>
                    <td className="px-4 py-2.5 text-right text-emerald-600 dark:text-emerald-400">
                      {c.credit > 0.01 ? formatMoney(c.credit, currency) : '—'}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

/* ============================================================================
   5. LAUNDRY CLIENT REVIEWS (/reports/service-reviews)
   ============================================================================ */
export function LaundryServiceReviewsPage() {
  const { workspace, activeBusiness } = useApp();
  const bizId = activeBusiness?.id || '';
  const reviews = useMemo(
    () => (workspace?.serviceReviews || []).filter((r) => r.businessId === bizId),
    [workspace?.serviceReviews, bizId]
  );

  const avg = useMemo(() => {
    if (reviews.length === 0) return { service: 0, quality: 0, timeliness: 0, overall: 0 };
    const n = reviews.length;
    const service = reviews.reduce((s, r) => s + Number(r.serviceRating || 0), 0) / n;
    const quality = reviews.reduce((s, r) => s + Number(r.qualityRating || 0), 0) / n;
    const timeliness = reviews.reduce((s, r) => s + Number(r.timelinessRating || 0), 0) / n;
    return {
      service: Math.round(service * 10) / 10,
      quality: Math.round(quality * 10) / 10,
      timeliness: Math.round(timeliness * 10) / 10,
      overall: Math.round(((service + quality + timeliness) / 3) * 10) / 10,
    };
  }, [reviews]);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-foreground">Laundry Client Reviews</h1>
        <p className="text-sm text-muted-foreground">
          Monitor client feedback on customer care, wash &amp; pressing quality, and turnaround time.
        </p>
      </div>

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        {[
          ['Overall Rating', avg.overall],
          ['Client Care', avg.service],
          ['Wash & Pressing Quality', avg.quality],
          ['Turnaround Time', avg.timeliness],
        ].map(([label, val]) => (
          <div key={String(label)} className="rounded-xl border border-border bg-card p-4">
            <div className="text-xs font-medium text-muted-foreground">{label}</div>
            <div className="mt-1 flex items-center gap-1.5 text-2xl font-bold text-foreground">
              {Number(val).toFixed(1)}
              <Star className="size-4 fill-amber-400 text-amber-400" />
            </div>
          </div>
        ))}
      </div>

      <div className="rounded-xl border border-border bg-card overflow-hidden">
        {reviews.length === 0 ? (
          <div className="p-10 text-center text-xs text-muted-foreground">
            No client reviews submitted yet. Clients automatically receive a feedback link after paying for their laundry order online.
          </div>
        ) : (
          <div className="divide-y divide-border">
            {reviews.map((r) => (
              <div key={r.id} className="p-4 flex flex-wrap items-start justify-between gap-3 text-xs">
                <div className="space-y-1">
                  <div className="font-semibold text-foreground">
                    {r.customerName}{' '}
                    <span className="font-normal text-muted-foreground">· {r.invoiceNumber}</span>
                  </div>
                  <p className="text-muted-foreground">{r.comments || 'No comment provided.'}</p>
                </div>
                <div className="flex flex-wrap gap-2 text-[11px] font-medium">
                  <span className="rounded bg-muted px-2 py-0.5">Care: {r.serviceRating}★</span>
                  <span className="rounded bg-muted px-2 py-0.5">Wash/Press: {r.qualityRating}★</span>
                  <span className="rounded bg-muted px-2 py-0.5">Speed: {r.timelinessRating}★</span>
                  <span className="text-muted-foreground">{formatDate(r.submittedAt)}</span>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
