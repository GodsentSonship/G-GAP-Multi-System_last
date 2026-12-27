import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Banknote,
  Building2,
  CheckCircle2,
  ClipboardCheck,
  CreditCard,
  HardHat,
  MessageSquare,
  Package,
  Phone,
  Plus,
  Printer,
  Search,
  ShieldAlert,
  Trash2,
  Truck,
  Users,
  Wallet,
  Warehouse,
  Wrench,
  X,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { api } from '../lib/api';
import { formatDate, formatMoney } from '../lib/format';
import {
  WAREHOUSE_CASHOUT_TYPES,
  WAREHOUSE_CLAIM_REASONS,
  WAREHOUSE_CUSTOMER_TYPES,
  WAREHOUSE_EQUIPMENT_TYPES,
  WAREHOUSE_ORDER_STAGES,
  WAREHOUSE_STARTER_STOCK,
  warehouseStageTone,
} from '../lib/warehouseConfig';
import type { ExpenseRecord, FixedAsset, Invoice } from '../types/ggap';

const round2 = (n: number) => Math.round((Number(n) || 0) * 100) / 100;
const todayIso = () => new Date().toISOString().slice(0, 10);

function balanceDue(inv: Invoice): number {
  if (inv.status === 'written_off') return 0;
  return Math.max(0, round2((inv.total || 0) - (inv.creditApplied || 0) - (inv.paidAmount || 0)));
}

function parseCashoutTag(description: string) {
  const m = description.match(/^\[Cashout(?:\s*·\s*([^\]]+))?\]\s*(.*)$/i);
  if (m) return { isCashout: true, typeLabel: (m[1] || 'Cashout').trim(), cleanDesc: (m[2] || '').trim() };
  return { isCashout: false, typeLabel: '', cleanDesc: description };
}

function WarehouseQuickCollectModal({
  invoice,
  onClose,
  onDone,
}: {
  invoice: Invoice;
  onClose: () => void;
  onDone: () => Promise<void>;
}) {
  const { workspace, activeBusiness, toast } = useApp();
  const bizId = activeBusiness?.id || invoice.businessId;
  const currency = activeBusiness?.currency || 'GHS';
  const accounts = useMemo(
    () => (workspace?.moneyAccounts || []).filter((m) => m.businessId === bizId && m.status !== 'inactive'),
    [workspace?.moneyAccounts, bizId]
  );
  const due = balanceDue(invoice);
  const [amount, setAmount] = useState(due > 0 ? due.toFixed(2) : '');
  const [method, setMethod] = useState<'cash' | 'mobile_money' | 'bank_transfer' | 'card'>('bank_transfer');
  const [accountId, setAccountId] = useState(accounts[0]?.id || '');
  const [reference, setReference] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const num = Math.max(0, Number(amount) || 0);
    if (num <= 0) {
      toast('Enter an amount greater than zero.', 'error');
      return;
    }
    setBusy(true);
    try {
      await api.recordPayment({
        invoiceId: invoice.id,
        amount: num,
        method,
        moneyAccountId: accountId || undefined,
        reference: reference.trim() || undefined,
        paymentDate: todayIso(),
      });
      toast(`Payment of ${formatMoney(num, currency)} recorded.`, 'success');
      await onDone();
      onClose();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Payment failed.', 'error');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs">
      <form onSubmit={submit} className="w-full max-w-md rounded-2xl border border-border bg-card shadow-xl">
        <div className="flex items-center justify-between border-b border-border px-5 py-4">
          <div>
            <h2 className="text-base font-bold text-foreground">Collect Material Payment</h2>
            <p className="text-xs text-muted-foreground">{invoice.invoiceNumber} · {invoice.customerName}</p>
          </div>
          <button type="button" onClick={onClose} className="rounded p-1 hover:bg-muted cursor-pointer"><X className="size-4" /></button>
        </div>
        <div className="space-y-3 p-5 text-xs">
          <div className="flex justify-between rounded-lg border border-border bg-muted/40 px-3 py-2">
            <span className="text-muted-foreground">Balance due</span>
            <span className="font-bold text-foreground">{formatMoney(due, currency)}</span>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <label className="space-y-1">
              <span className="font-medium">Amount ({currency})</span>
              <input type="number" step="0.01" min="0.01" required value={amount} onChange={(e) => setAmount(e.target.value)} className="w-full rounded-lg border border-border bg-background px-3 py-2 font-semibold text-foreground" />
            </label>
            <label className="space-y-1">
              <span className="font-medium">Method</span>
              <select value={method} onChange={(e) => setMethod(e.target.value as typeof method)} className="w-full rounded-lg border border-border bg-background px-3 py-2 text-foreground">
                <option value="bank_transfer">Bank Transfer</option>
                <option value="mobile_money">Mobile Money</option>
                <option value="cash">Cash</option>
                <option value="card">POS / Card</option>
              </select>
            </label>
          </div>
          <label className="block space-y-1">
            <span className="font-medium">Deposit Account</span>
            <select value={accountId} onChange={(e) => setAccountId(e.target.value)} className="w-full rounded-lg border border-border bg-background px-3 py-2 text-foreground">
              <option value="">Default account</option>
              {accounts.map((a) => (
                <option key={a.id} value={a.id}>{a.name} ({formatMoney(a.balance, currency)})</option>
              ))}
            </select>
          </label>
          <label className="block space-y-1">
            <span className="font-medium">Cheque / Transfer / Ref #</span>
            <input value={reference} onChange={(e) => setReference(e.target.value)} className="w-full rounded-lg border border-border bg-background px-3 py-2 text-foreground" />
          </label>
        </div>
        <div className="flex justify-end gap-2 border-t border-border px-5 py-3.5">
          <button type="button" onClick={onClose} className="rounded-lg border border-border px-4 py-2 text-xs font-medium cursor-pointer">Cancel</button>
          <button type="submit" disabled={busy} className="rounded-lg bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground cursor-pointer">{busy ? 'Saving…' : 'Record Payment'}</button>
        </div>
      </form>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* 1. DISPATCH & GATE PASS BOARD (/warehouse/dispatch)                        */
/* -------------------------------------------------------------------------- */
export function WarehouseDispatchPage() {
  const { workspace, activeBusiness, navigate, refreshWorkspace, toast } = useApp();
  const bizId = activeBusiness?.id || '';
  const currency = activeBusiness?.currency || 'GHS';
  const [stageFilter, setStageFilter] = useState('active');
  const [search, setSearch] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [collectInv, setCollectInv] = useState<Invoice | null>(null);
  const [gatePassInv, setGatePassInv] = useState<Invoice | null>(null);

  const invoices = useMemo(
    () =>
      (workspace?.invoices || [])
        .filter((i) => i.businessId === bizId && i.status !== 'draft' && i.status !== 'written_off')
        .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || '')),
    [workspace?.invoices, bizId]
  );

  const customersById = useMemo(() => {
    const map = new Map<string, { phone?: string; address?: string }>();
    for (const c of workspace?.customers || []) map.set(c.id, c);
    return map;
  }, [workspace?.customers]);

  const stageCounts = useMemo(() => {
    const map: Record<string, number> = {};
    for (const s of WAREHOUSE_ORDER_STAGES) map[s.key] = 0;
    for (const inv of invoices) {
      const stage = inv.artworkStatus || 'Order Confirmed';
      const match = WAREHOUSE_ORDER_STAGES.find((s) => s.key === stage);
      map[match ? match.key : 'Order Confirmed'] += 1;
    }
    return map;
  }, [invoices]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return invoices.filter((inv) => {
      const stage = inv.artworkStatus || 'Order Confirmed';
      if (stageFilter === 'active' && stage === 'Delivered & Signed') return false;
      if (stageFilter !== 'all' && stageFilter !== 'active' && stage !== stageFilter) return false;
      if (!q) return true;
      return (
        inv.invoiceNumber.toLowerCase().includes(q) ||
        inv.customerName.toLowerCase().includes(q) ||
        (inv.jobReference || '').toLowerCase().includes(q) ||
        (inv.subject || '').toLowerCase().includes(q)
      );
    });
  }, [invoices, stageFilter, search]);

  async function moveStage(inv: Invoice, nextStage: string) {
    setBusyId(inv.id);
    try {
      await api.updateInvoice(inv.id, { artworkStatus: nextStage });
      toast(`${inv.invoiceNumber} moved to ${nextStage}.`, 'success');
      await refreshWorkspace();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Update failed.', 'error');
    } finally {
      setBusyId(null);
    }
  }

  async function sendDispatchSms(inv: Invoice) {
    const phone = customersById.get(inv.customerId)?.phone;
    if (!phone) {
      toast('No phone number saved for this contractor.', 'error');
      return;
    }
    setBusyId(inv.id);
    try {
      await api.sendBusinessSms(bizId, {
        phone,
        invoiceId: inv.id,
        message: `Hello ${inv.customerName}, your material order ${inv.invoiceNumber} status is now: ${inv.artworkStatus || 'Order Confirmed'}. Balance: ${formatMoney(balanceDue(inv), currency)}. - ${activeBusiness?.name || ''}`,
      });
      toast(`Dispatch SMS sent to ${inv.customerName}.`, 'success');
    } catch (err) {
      toast(err instanceof Error ? err.message : 'SMS could not be sent.', 'error');
    } finally {
      setBusyId(null);
    }
  }

  const outstanding = invoices.reduce((s, i) => s + balanceDue(i), 0);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-xs font-bold uppercase tracking-wider text-amber-600 dark:text-amber-400">
            Construction Warehouse Operations
          </p>
          <h1 className="text-2xl font-bold tracking-tight text-foreground">
            Dispatch &amp; Gate Pass Board
          </h1>
          <p className="text-sm text-muted-foreground">
            Control material picking, truck loading, printable gate passes, site transit, and signed waybill deliveries.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => navigate('/warehouse/cashout?type=truck_fuel')}
            className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-card px-3.5 py-2 text-xs font-medium hover:bg-muted cursor-pointer"
          >
            <Banknote className="size-3.5 text-amber-600" /> Truck Fuel / Loaders
          </button>
          <button
            type="button"
            onClick={() => navigate('/sales/invoices/new')}
            className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-3.5 py-2 text-xs font-semibold text-primary-foreground cursor-pointer"
          >
            <Plus className="size-3.5" /> New Dispatch Order
          </button>
        </div>
      </div>

      {/* Stage KPIs */}
      <div className="grid gap-3 grid-cols-2 md:grid-cols-3 lg:grid-cols-6">
        {WAREHOUSE_ORDER_STAGES.map((stage) => (
          <button
            key={stage.key}
            type="button"
            onClick={() => setStageFilter(stageFilter === stage.key ? 'active' : stage.key)}
            className={`rounded-xl border p-3.5 text-left transition cursor-pointer ${
              stageFilter === stage.key
                ? 'border-amber-500 bg-amber-500/10 ring-1 ring-amber-500/30'
                : 'border-border bg-card hover:bg-muted/40'
            }`}
          >
            <p className="text-[11px] font-medium text-muted-foreground truncate">{stage.label}</p>
            <p className="mt-1 text-2xl font-bold text-foreground">{stageCounts[stage.key] || 0}</p>
            <p className="mt-0.5 text-[10px] text-muted-foreground truncate">{stage.desc}</p>
          </button>
        ))}
        <div className="rounded-xl border border-border bg-card p-3.5">
          <p className="text-[11px] font-medium text-muted-foreground">Open Credit</p>
          <p className="mt-1 text-lg font-bold text-foreground truncate">{formatMoney(outstanding, currency)}</p>
          <p className="mt-0.5 text-[10px] text-muted-foreground">{invoices.filter((i) => balanceDue(i) > 0).length} unpaid orders</p>
        </div>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-card p-3">
        <div className="flex flex-wrap items-center gap-1.5">
          {[
            { id: 'active', label: 'Active Yard Queue' },
            { id: 'all', label: `All (${invoices.length})` },
            { id: 'Delivered & Signed', label: 'Delivered' },
          ].map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setStageFilter(t.id)}
              className={`rounded-md px-3 py-1.5 text-xs font-medium cursor-pointer ${
                stageFilter === t.id ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:bg-muted'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
        <div className="relative min-w-[220px] flex-1 max-w-sm">
          <Search className="pointer-events-none absolute left-2.5 top-2.5 size-3.5 text-muted-foreground" />
          <input
            placeholder="Search LPO, contractor, waybill…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full rounded-lg border border-border bg-background py-1.5 pl-8 pr-3 text-xs text-foreground"
          />
        </div>
      </div>

      {/* Queue */}
      <div className="space-y-2.5">
        {filtered.length === 0 ? (
          <div className="rounded-xl border border-dashed border-border bg-card p-10 text-center">
            <Warehouse className="mx-auto size-8 text-amber-500/70" />
            <p className="mt-2 text-sm font-semibold text-foreground">No dispatch orders in this queue</p>
          </div>
        ) : (
          filtered.map((inv) => {
            const stage = inv.artworkStatus || 'Order Confirmed';
            const idx = WAREHOUSE_ORDER_STAGES.findIndex((s) => s.key === stage);
            const nextStage = idx >= 0 && idx < WAREHOUSE_ORDER_STAGES.length - 1 ? WAREHOUSE_ORDER_STAGES[idx + 1] : null;
            const due = balanceDue(inv);
            const totalUnits = (inv.lines || []).reduce((s, l) => s + (Number(l.quantity) || 0), 0);
            return (
              <div key={inv.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-card p-4 shadow-2xs">
                <div className="min-w-[230px] flex-1 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <button type="button" onClick={() => navigate(`/sales/invoices/${inv.id}`)} className="text-sm font-bold text-primary hover:underline cursor-pointer">
                      {inv.invoiceNumber}
                    </button>
                    <span className={`inline-flex rounded-md border px-2 py-0.5 text-[11px] font-semibold ${warehouseStageTone(stage)}`}>
                      {stage}
                    </span>
                    {inv.jobReference && (
                      <span className="rounded bg-muted px-2 py-0.5 text-[11px] font-medium text-muted-foreground">
                        Site / LPO: {inv.jobReference}
                      </span>
                    )}
                  </div>
                  <p className="text-xs font-medium text-foreground">{inv.customerName}</p>
                  <p className="text-[11px] text-muted-foreground">
                    {formatDate(inv.issueDate)} · {totalUnits} item(s) · Total {formatMoney(inv.total, currency)}
                    {due > 0 ? <span className="font-semibold text-destructive"> · Due {formatMoney(due, currency)}</span> : <span className="font-semibold text-emerald-600"> · Paid</span>}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setGatePassInv(inv)}
                    className="inline-flex items-center gap-1 rounded-lg border border-border px-2.5 py-1.5 text-xs font-medium hover:bg-muted cursor-pointer"
                  >
                    <ClipboardCheck className="size-3.5" /> Gate Pass
                  </button>
                  {due > 0 && (
                    <button
                      type="button"
                      onClick={() => setCollectInv(inv)}
                      className="inline-flex items-center gap-1 rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-2.5 py-1.5 text-xs font-semibold text-emerald-700 dark:text-emerald-300 cursor-pointer"
                    >
                      <CreditCard className="size-3.5" /> Collect
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={busyId === inv.id}
                    onClick={() => sendDispatchSms(inv)}
                    className="inline-flex items-center gap-1 rounded-lg border border-border px-2.5 py-1.5 text-xs font-medium hover:bg-muted cursor-pointer"
                  >
                    <MessageSquare className="size-3.5" /> SMS
                  </button>
                  {nextStage && (
                    <button
                      type="button"
                      disabled={busyId === inv.id}
                      onClick={() => moveStage(inv, nextStage.key)}
                      className="inline-flex items-center gap-1 rounded-lg bg-primary px-3 py-1.5 text-xs font-semibold text-primary-foreground cursor-pointer"
                    >
                      {nextStage.label} <ArrowRight className="size-3.5" />
                    </button>
                  )}
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Printable Gate Pass / Waybill Modal */}
      {gatePassInv && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs">
          <div className="w-full max-w-lg rounded-2xl border border-border bg-card shadow-xl overflow-hidden">
            <div className="p-6 space-y-4 text-xs">
              <div className="flex items-start justify-between border-b border-dashed border-border pb-3">
                <div>
                  <p className="text-[11px] font-bold uppercase tracking-wider text-amber-600">Warehouse Gate Pass &amp; Waybill</p>
                  <h3 className="text-lg font-bold text-foreground mt-0.5">{activeBusiness?.name}</h3>
                  <p className="text-muted-foreground">{activeBusiness?.address || activeBusiness?.region}</p>
                </div>
                <div className="text-right">
                  <p className="font-mono font-bold text-foreground">{gatePassInv.invoiceNumber}</p>
                  <p className="text-muted-foreground">{formatDate(todayIso())}</p>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3 rounded-lg bg-muted/40 p-3">
                <div>
                  <p className="text-[10px] uppercase text-muted-foreground">Deliver To (Contractor / Site)</p>
                  <p className="font-bold text-foreground">{gatePassInv.customerName}</p>
                  <p className="text-muted-foreground">{customersById.get(gatePassInv.customerId)?.address || gatePassInv.jobReference || '—'}</p>
                </div>
                <div>
                  <p className="text-[10px] uppercase text-muted-foreground">LPO / Site Ref &amp; Stage</p>
                  <p className="font-semibold text-foreground">{gatePassInv.jobReference || 'Counter Pickup'}</p>
                  <p className="text-muted-foreground">{gatePassInv.artworkStatus || 'Order Confirmed'}</p>
                </div>
              </div>
              <table className="w-full text-left text-xs border border-border">
                <thead className="bg-muted/50">
                  <tr>
                    <th className="px-3 py-2 font-medium">Material Description</th>
                    <th className="px-3 py-2 font-medium text-right">Qty Loaded</th>
                    <th className="px-3 py-2 font-medium text-center">Checked</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {(gatePassInv.lines || []).map((l, i) => (
                    <tr key={i}>
                      <td className="px-3 py-2 text-foreground">{l.description}</td>
                      <td className="px-3 py-2 text-right font-bold">{l.quantity}</td>
                      <td className="px-3 py-2 text-center">☐</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <div className="grid grid-cols-3 gap-3 pt-8 text-center text-[10px] text-muted-foreground">
                <div className="border-t border-border pt-1">Storekeeper</div>
                <div className="border-t border-border pt-1">Gate Security</div>
                <div className="border-t border-border pt-1">Driver / Receiver</div>
              </div>
            </div>
            <div className="flex justify-end gap-2 border-t border-border bg-muted/30 px-5 py-3">
              <button type="button" onClick={() => setGatePassInv(null)} className="rounded-lg border border-border px-4 py-1.5 text-xs font-medium cursor-pointer">Close</button>
              <button type="button" onClick={() => window.print()} className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-4 py-1.5 text-xs font-semibold text-primary-foreground cursor-pointer">
                <Printer className="size-3.5" /> Print Gate Pass
              </button>
            </div>
          </div>
        </div>
      )}

      {collectInv && (
        <WarehouseQuickCollectModal invoice={collectInv} onClose={() => setCollectInv(null)} onDone={refreshWorkspace} />
      )}
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* 2. YARD STOCK & BIN LOCATOR (/inventory/stock when isWarehouse)            */
/* -------------------------------------------------------------------------- */
export function WarehouseStockPage() {
  const { workspace, activeBusiness, refreshWorkspace, toast, navigate } = useApp();
  const bizId = activeBusiness?.id || '';
  const currency = activeBusiness?.currency || 'GHS';
  const [search, setSearch] = useState('');
  const [lowOnly, setLowOnly] = useState(false);
  const [showAdd, setShowAdd] = useState(false);
  const [busy, setBusy] = useState(false);
  const [form, setForm] = useState({ sku: '', name: '', bay: 'Bay A1', unit: 'bag', quantityOnHand: '0', reorderLevel: '50', unitCost: '0' });

  const items = useMemo(
    () => (workspace?.stockItems || []).filter((s) => s.businessId === bizId),
    [workspace?.stockItems, bizId]
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items.filter((s) => {
      if (lowOnly && s.quantityOnHand > s.reorderLevel) return false;
      if (!q) return true;
      return s.name.toLowerCase().includes(q) || s.sku.toLowerCase().includes(q);
    });
  }, [items, search, lowOnly]);

  const totalValue = items.reduce((s, i) => s + i.quantityOnHand * i.unitCost, 0);
  const lowCount = items.filter((i) => i.quantityOnHand <= i.reorderLevel).length;

  async function addItem(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      const fullName = form.bay.trim() ? `${form.name.trim()} [${form.bay.trim()}]` : form.name.trim();
      await api.createStock({
        businessId: bizId,
        sku: form.sku.trim() || `WH-${Date.now().toString().slice(-4)}`,
        name: fullName,
        unit: form.unit.trim() || 'bag',
        quantityOnHand: Math.max(0, Number(form.quantityOnHand) || 0),
        reorderLevel: Math.max(0, Number(form.reorderLevel) || 0),
        unitCost: Math.max(0, Number(form.unitCost) || 0),
      });
      toast('Warehouse material added.', 'success');
      setShowAdd(false);
      setForm({ sku: '', name: '', bay: 'Bay A1', unit: 'bag', quantityOnHand: '0', reorderLevel: '50', unitCost: '0' });
      await refreshWorkspace();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Failed to add material.', 'error');
    } finally {
      setBusy(false);
    }
  }

  async function loadStarterMaterials() {
    setBusy(true);
    try {
      const existing = new Set(items.map((i) => i.sku.toUpperCase()));
      let added = 0;
      for (const preset of WAREHOUSE_STARTER_STOCK) {
        if (existing.has(preset.sku.toUpperCase())) continue;
        await api.createStock({ businessId: bizId, ...preset, quantityOnHand: 0 });
        added += 1;
      }
      toast(added > 0 ? `Loaded ${added} construction warehouse SKUs.` : 'Starter materials already loaded.', 'success');
      await refreshWorkspace();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Failed to load starter materials.', 'error');
    } finally {
      setBusy(false);
    }
  }

  async function adjust(id: string, nextQty: number) {
    try {
      await api.updateStockQty(id, Math.max(0, nextQty));
      await refreshWorkspace();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Update failed.', 'error');
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-xs font-bold uppercase tracking-wider text-amber-600 dark:text-amber-400">
            Yard &amp; Inventory Control
          </p>
          <h1 className="text-2xl font-bold tracking-tight text-foreground">
            Yard Stock &amp; Bin Locator
          </h1>
          <p className="text-sm text-muted-foreground">
            Track cement bags, iron rods, timber, roofing sheets, tiles, and blocks by bay/rack location with reorder alerts.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" disabled={busy} onClick={loadStarterMaterials} className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-card px-3.5 py-2 text-xs font-medium hover:bg-muted cursor-pointer">
            <Package className="size-3.5" /> Load Starter Materials
          </button>
          <button type="button" onClick={() => navigate('/inventory/purchases')} className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-card px-3.5 py-2 text-xs font-medium hover:bg-muted cursor-pointer">
            <Truck className="size-3.5" /> Mill / Quarry POs
          </button>
          <button type="button" onClick={() => setShowAdd(true)} className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-3.5 py-2 text-xs font-semibold text-primary-foreground cursor-pointer">
            <Plus className="size-3.5" /> Add Material
          </button>
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-4">
        <div className="rounded-xl border border-border bg-card p-4">
          <p className="text-xs text-muted-foreground">Material SKUs</p>
          <p className="mt-1 text-2xl font-bold text-foreground">{items.length}</p>
        </div>
        <div className="rounded-xl border border-border bg-card p-4">
          <p className="text-xs text-muted-foreground">Total Units in Yard</p>
          <p className="mt-1 text-2xl font-bold text-foreground">{items.reduce((s, i) => s + i.quantityOnHand, 0).toLocaleString()}</p>
        </div>
        <div className="rounded-xl border border-border bg-card p-4">
          <p className="text-xs text-muted-foreground">Yard Valuation</p>
          <p className="mt-1 text-xl font-bold text-foreground">{formatMoney(totalValue, currency)}</p>
        </div>
        <button type="button" onClick={() => setLowOnly((v) => !v)} className={`rounded-xl border p-4 text-left cursor-pointer ${lowCount > 0 ? 'border-amber-500/40 bg-amber-500/10' : 'border-border bg-card'}`}>
          <p className="text-xs text-muted-foreground">Low / Reorder Alert</p>
          <p className="mt-1 text-2xl font-bold text-amber-700 dark:text-amber-300">{lowCount}</p>
        </button>
      </div>

      <div className="flex flex-wrap items-center gap-3 rounded-xl border border-border bg-card p-3">
        <div className="relative flex-1 min-w-[220px] max-w-sm">
          <Search className="pointer-events-none absolute left-2.5 top-2.5 size-3.5 text-muted-foreground" />
          <input placeholder="Search material, SKU, or bay…" value={search} onChange={(e) => setSearch(e.target.value)} className="w-full rounded-lg border border-border bg-background py-1.5 pl-8 pr-3 text-xs text-foreground" />
        </div>
        <button type="button" onClick={() => setLowOnly((v) => !v)} className={`rounded-md px-3 py-1.5 text-xs font-medium cursor-pointer ${lowOnly ? 'bg-amber-500 text-white' : 'border border-border text-muted-foreground hover:bg-muted'}`}>
          {lowOnly ? 'Showing Low Stock Only' : 'Filter Low Stock'}
        </button>
      </div>

      <div className="rounded-xl border border-border bg-card overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-muted/50 text-muted-foreground">
              <tr>
                <th className="px-4 py-2.5 font-medium">SKU</th>
                <th className="px-4 py-2.5 font-medium">Material &amp; Bay / Rack</th>
                <th className="px-4 py-2.5 font-medium">Unit</th>
                <th className="px-4 py-2.5 font-medium text-right">Unit Cost</th>
                <th className="px-4 py-2.5 font-medium text-center">On Hand</th>
                <th className="px-4 py-2.5 font-medium text-right">Value</th>
                <th className="px-4 py-2.5 font-medium">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-8 text-center text-muted-foreground">
                    No materials recorded. Click &ldquo;Load Starter Materials&rdquo; or add a stock item.
                  </td>
                </tr>
              ) : (
                filtered.map((item) => {
                  const low = item.quantityOnHand <= item.reorderLevel;
                  return (
                    <tr key={item.id} className="hover:bg-muted/25">
                      <td className="px-4 py-2.5 font-mono text-[11px] text-muted-foreground">{item.sku}</td>
                      <td className="px-4 py-2.5 font-semibold text-foreground">{item.name}</td>
                      <td className="px-4 py-2.5 text-muted-foreground">{item.unit}</td>
                      <td className="px-4 py-2.5 text-right">{formatMoney(item.unitCost, currency)}</td>
                      <td className="px-4 py-2.5">
                        <div className="flex items-center justify-center gap-1.5">
                          <button type="button" onClick={() => adjust(item.id, item.quantityOnHand - 1)} className="size-6 rounded border border-border bg-background text-xs font-bold hover:bg-muted cursor-pointer">−</button>
                          <span className="min-w-[40px] text-center font-bold text-foreground">{item.quantityOnHand}</span>
                          <button type="button" onClick={() => adjust(item.id, item.quantityOnHand + 1)} className="size-6 rounded border border-border bg-background text-xs font-bold hover:bg-muted cursor-pointer">+</button>
                        </div>
                      </td>
                      <td className="px-4 py-2.5 text-right font-medium">{formatMoney(item.quantityOnHand * item.unitCost, currency)}</td>
                      <td className="px-4 py-2.5">
                        <span className={`inline-flex rounded-md border px-2 py-0.5 text-[10px] font-semibold ${item.quantityOnHand === 0 ? 'bg-destructive/15 text-destructive border-destructive/30' : low ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30' : 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30'}`}>
                          {item.quantityOnHand === 0 ? 'Empty' : low ? `Low (≤${item.reorderLevel})` : 'Stocked'}
                        </span>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {showAdd && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs">
          <form onSubmit={addItem} className="w-full max-w-md rounded-2xl border border-border bg-card shadow-xl">
            <div className="flex items-center justify-between border-b border-border px-5 py-4">
              <h2 className="text-base font-bold text-foreground">Add Building Material</h2>
              <button type="button" onClick={() => setShowAdd(false)} className="rounded p-1 hover:bg-muted cursor-pointer"><X className="size-4" /></button>
            </div>
            <div className="space-y-3 p-5 text-xs">
              <div className="grid grid-cols-3 gap-3">
                <label className="space-y-1">
                  <span className="font-medium">SKU</span>
                  <input value={form.sku} onChange={(e) => setForm({ ...form, sku: e.target.value })} placeholder="WH-CEM-01" className="w-full rounded-lg border border-border bg-background px-3 py-2 text-foreground" />
                </label>
                <label className="col-span-2 space-y-1">
                  <span className="font-medium">Material Name</span>
                  <input required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Portland Cement 42.5N (50kg)" className="w-full rounded-lg border border-border bg-background px-3 py-2 text-foreground" />
                </label>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <label className="space-y-1">
                  <span className="font-medium">Yard Bay / Rack</span>
                  <input value={form.bay} onChange={(e) => setForm({ ...form, bay: e.target.value })} placeholder="Bay A1 / Rack R2" className="w-full rounded-lg border border-border bg-background px-3 py-2 text-foreground" />
                </label>
                <label className="space-y-1">
                  <span className="font-medium">Unit</span>
                  <input value={form.unit} onChange={(e) => setForm({ ...form, unit: e.target.value })} placeholder="bag / length / box" className="w-full rounded-lg border border-border bg-background px-3 py-2 text-foreground" />
                </label>
              </div>
              <div className="grid grid-cols-3 gap-3">
                <label className="space-y-1">
                  <span className="font-medium">Opening Qty</span>
                  <input type="number" min="0" value={form.quantityOnHand} onChange={(e) => setForm({ ...form, quantityOnHand: e.target.value })} className="w-full rounded-lg border border-border bg-background px-3 py-2 text-foreground" />
                </label>
                <label className="space-y-1">
                  <span className="font-medium">Reorder Level</span>
                  <input type="number" min="0" value={form.reorderLevel} onChange={(e) => setForm({ ...form, reorderLevel: e.target.value })} className="w-full rounded-lg border border-border bg-background px-3 py-2 text-foreground" />
                </label>
                <label className="space-y-1">
                  <span className="font-medium">Unit Cost ({currency})</span>
                  <input type="number" min="0" step="0.01" value={form.unitCost} onChange={(e) => setForm({ ...form, unitCost: e.target.value })} className="w-full rounded-lg border border-border bg-background px-3 py-2 text-foreground" />
                </label>
              </div>
            </div>
            <div className="flex justify-end gap-2 border-t border-border px-5 py-3.5">
              <button type="button" onClick={() => setShowAdd(false)} className="rounded-lg border border-border px-4 py-2 text-xs font-medium cursor-pointer">Cancel</button>
              <button type="submit" disabled={busy} className="rounded-lg bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground cursor-pointer">{busy ? 'Saving…' : 'Add Material'}</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* 3. CONTRACTOR & PROJECT ACCOUNTS (/warehouse/contractors)                  */
/* -------------------------------------------------------------------------- */
export function WarehouseContractorsPage() {
  const { workspace, activeBusiness, refreshWorkspace, toast, navigate } = useApp();
  const bizId = activeBusiness?.id || '';
  const currency = activeBusiness?.currency || 'GHS';
  const [search, setSearch] = useState('');
  const [showAdd, setShowAdd] = useState(false);
  const [busy, setBusy] = useState(false);
  const [form, setForm] = useState({ name: '', phone: '', email: '', address: '', type: WAREHOUSE_CUSTOMER_TYPES[0] as string });

  const customers = useMemo(() => (workspace?.customers || []).filter((c) => c.businessId === bizId), [workspace?.customers, bizId]);

  const stats = useMemo(() => {
    const map = new Map<string, { orders: number; supplied: number; owed: number }>();
    for (const inv of workspace?.invoices || []) {
      if (inv.businessId !== bizId || inv.status === 'draft') continue;
      const cur = map.get(inv.customerId) || { orders: 0, supplied: 0, owed: 0 };
      cur.orders += 1;
      cur.supplied += inv.total || 0;
      cur.owed += balanceDue(inv);
      map.set(inv.customerId, cur);
    }
    return map;
  }, [workspace?.invoices, bizId]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return customers.filter((c) => !q || c.name.toLowerCase().includes(q) || (c.phone || '').toLowerCase().includes(q));
  }, [customers, search]);

  async function addContractor(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      await api.createCustomer({
        businessId: bizId,
        name: form.name.trim(),
        phone: form.phone.trim(),
        email: form.email.trim(),
        address: form.address.trim(),
        notes: `[Account: ${form.type}]`,
      });
      toast('Contractor account created.', 'success');
      setShowAdd(false);
      setForm({ name: '', phone: '', email: '', address: '', type: WAREHOUSE_CUSTOMER_TYPES[0] });
      await refreshWorkspace();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Failed to add contractor.', 'error');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-xs font-bold uppercase tracking-wider text-amber-600 dark:text-amber-400">
            Trade &amp; Projects
          </p>
          <h1 className="text-2xl font-bold tracking-tight text-foreground">
            Contractors &amp; Project Accounts
          </h1>
          <p className="text-sm text-muted-foreground">
            Track building contractors, developers, hardware retailers, credit balances, and BOQ supplies.
          </p>
        </div>
        <button type="button" onClick={() => setShowAdd(true)} className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-3.5 py-2 text-xs font-semibold text-primary-foreground cursor-pointer">
          <Plus className="size-3.5" /> Add Contractor
        </button>
      </div>

      <div className="relative max-w-sm">
        <Search className="pointer-events-none absolute left-2.5 top-2.5 size-3.5 text-muted-foreground" />
        <input placeholder="Search contractor or phone…" value={search} onChange={(e) => setSearch(e.target.value)} className="w-full rounded-lg border border-border bg-card py-1.5 pl-8 pr-3 text-xs text-foreground" />
      </div>

      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
        {filtered.length === 0 ? (
          <div className="col-span-full rounded-xl border border-dashed border-border bg-card p-10 text-center">
            <Users className="mx-auto size-8 text-muted-foreground" />
            <p className="mt-2 text-sm font-semibold text-foreground">No contractor accounts found</p>
          </div>
        ) : (
          filtered.map((c) => {
            const st = stats.get(c.id) || { orders: 0, supplied: 0, owed: 0 };
            return (
              <div key={c.id} className="rounded-xl border border-border bg-card p-4 space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-bold text-foreground">{c.name}</h3>
                    <p className="text-xs text-muted-foreground flex items-center gap-1 mt-0.5"><Phone className="size-3" /> {c.phone || 'No phone'}</p>
                  </div>
                  <HardHat className="size-4 text-amber-500 shrink-0" />
                </div>
                <div className="grid grid-cols-3 gap-2 rounded-lg bg-muted/40 p-2.5 text-center text-[11px]">
                  <div><p className="text-muted-foreground">Loads</p><p className="font-bold text-foreground">{st.orders}</p></div>
                  <div><p className="text-muted-foreground">Supplied</p><p className="font-bold text-foreground truncate">{formatMoney(st.supplied, currency)}</p></div>
                  <div><p className="text-muted-foreground">Owed</p><p className={`font-bold truncate ${st.owed > 0 ? 'text-destructive' : 'text-emerald-600'}`}>{formatMoney(st.owed, currency)}</p></div>
                </div>
                <div className="flex flex-wrap gap-2">
                  <button type="button" onClick={() => navigate('/sales/invoices/new')} className="flex-1 rounded-lg bg-primary px-3 py-1.5 text-xs font-semibold text-primary-foreground cursor-pointer">Dispatch Order</button>
                  <button type="button" onClick={() => navigate('/sales/quotations/new')} className="rounded-lg border border-border px-3 py-1.5 text-xs font-medium hover:bg-muted cursor-pointer">BOQ Quote</button>
                  <button type="button" onClick={() => navigate('/sales/statements')} className="rounded-lg border border-border px-3 py-1.5 text-xs font-medium hover:bg-muted cursor-pointer">Ledger</button>
                </div>
              </div>
            );
          })
        )}
      </div>

      {showAdd && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs">
          <form onSubmit={addContractor} className="w-full max-w-md rounded-2xl border border-border bg-card shadow-xl">
            <div className="flex items-center justify-between border-b border-border px-5 py-4">
              <h2 className="text-base font-bold text-foreground">Add Contractor / Project Account</h2>
              <button type="button" onClick={() => setShowAdd(false)} className="rounded p-1 hover:bg-muted cursor-pointer"><X className="size-4" /></button>
            </div>
            <div className="space-y-3 p-5 text-xs">
              <label className="block space-y-1"><span className="font-medium">Company / Contractor Name</span><input required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className="w-full rounded-lg border border-border bg-background px-3 py-2 text-foreground" /></label>
              <label className="block space-y-1">
                <span className="font-medium">Account Type</span>
                <select value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value })} className="w-full rounded-lg border border-border bg-background px-3 py-2 text-foreground">
                  {WAREHOUSE_CUSTOMER_TYPES.map((t) => <option key={t} value={t}>{t}</option>)}
                </select>
              </label>
              <div className="grid grid-cols-2 gap-3">
                <label className="space-y-1"><span className="font-medium">Phone</span><input value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} className="w-full rounded-lg border border-border bg-background px-3 py-2 text-foreground" /></label>
                <label className="space-y-1"><span className="font-medium">Email (optional)</span><input type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} className="w-full rounded-lg border border-border bg-background px-3 py-2 text-foreground" /></label>
              </div>
              <label className="block space-y-1"><span className="font-medium">Active Site / Office Location</span><input value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} className="w-full rounded-lg border border-border bg-background px-3 py-2 text-foreground" /></label>
            </div>
            <div className="flex justify-end gap-2 border-t border-border px-5 py-3.5">
              <button type="button" onClick={() => setShowAdd(false)} className="rounded-lg border border-border px-4 py-2 text-xs font-medium cursor-pointer">Cancel</button>
              <button type="submit" disabled={busy} className="rounded-lg bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground cursor-pointer">{busy ? 'Saving…' : 'Save Contractor'}</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* 4. FLEET, FORKLIFTS & YARD EQUIPMENT (/warehouse/equipment)                */
/* -------------------------------------------------------------------------- */
export function WarehouseFleetPage() {
  const { workspace, activeBusiness, refreshWorkspace, toast } = useApp();
  const bizId = activeBusiness?.id || '';
  const currency = activeBusiness?.currency || 'GHS';
  const [showAdd, setShowAdd] = useState(false);
  const [logTarget, setLogTarget] = useState<FixedAsset | null>(null);
  const [busy, setBusy] = useState(false);

  const [form, setForm] = useState({ name: '', type: WAREHOUSE_EQUIPMENT_TYPES[0] as string, location: 'Main Yard', plate: '', purchaseCost: '0' });
  const [logForm, setLogForm] = useState({ type: 'inspection' as 'inspection' | 'routine_service' | 'repair' | 'upgrade', summary: '', cost: '0', vendor: '', moneyAccountId: '' });

  const accounts = useMemo(() => (workspace?.moneyAccounts || []).filter((m) => m.businessId === bizId && m.status !== 'inactive'), [workspace?.moneyAccounts, bizId]);
  const equipment = useMemo(() => (workspace?.assets || []).filter((a) => a.businessId === bizId), [workspace?.assets, bizId]);

  async function addEquipment(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      const cat = /truck|tipper/i.test(form.type) ? 'vehicles' : 'machinery_equipment';
      await api.createAsset({
        businessId: bizId,
        name: form.name.trim(),
        category: cat,
        brandModel: form.type,
        serialNumber: form.plate.trim() || undefined,
        location: form.location.trim() || 'Main Yard',
        purchaseCost: Math.max(0, Number(form.purchaseCost) || 0),
        salvageValue: 0,
        usefulLifeYears: 8,
        depreciationMethod: 'straight_line',
        condition: 'good',
        status: 'active',
        purchaseDate: todayIso(),
      });
      toast('Warehouse equipment registered.', 'success');
      setShowAdd(false);
      setForm({ name: '', type: WAREHOUSE_EQUIPMENT_TYPES[0], location: 'Main Yard', plate: '', purchaseCost: '0' });
      await refreshWorkspace();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not add equipment.', 'error');
    } finally {
      setBusy(false);
    }
  }

  async function recordService(e: React.FormEvent) {
    e.preventDefault();
    if (!logTarget) return;
    setBusy(true);
    try {
      const costNum = Math.max(0, Number(logForm.cost) || 0);
      await api.addAssetMaintenance(logTarget.id, {
        date: todayIso(),
        type: logForm.type,
        summary: logForm.summary.trim(),
        cost: costNum,
        vendor: logForm.vendor.trim() || undefined,
        moneyAccountId: costNum > 0 && logForm.moneyAccountId ? logForm.moneyAccountId : undefined,
        recordExpense: costNum > 0 && Boolean(logForm.moneyAccountId),
      });
      toast(`Service log saved for ${logTarget.name}.`, 'success');
      setLogTarget(null);
      setLogForm({ type: 'inspection', summary: '', cost: '0', vendor: '', moneyAccountId: '' });
      await refreshWorkspace();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not save log.', 'error');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-xs font-bold uppercase tracking-wider text-amber-600 dark:text-amber-400">
            Fleet &amp; Yard Assets
          </p>
          <h1 className="text-2xl font-bold tracking-tight text-foreground">
            Trucks, Forklifts &amp; Equipment
          </h1>
          <p className="text-sm text-muted-foreground">
            Track tippers, forklifts, cranes, weighbridges, safety checks, and servicing costs across your yard.
          </p>
        </div>
        <button type="button" onClick={() => setShowAdd(true)} className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-3.5 py-2 text-xs font-semibold text-primary-foreground cursor-pointer">
          <Plus className="size-3.5" /> Add Equipment / Truck
        </button>
      </div>

      {equipment.length === 0 ? (
        <div className="rounded-xl border border-dashed border-border bg-card p-10 text-center">
          <Wrench className="mx-auto size-8 text-amber-500/70" />
          <p className="mt-2 text-sm font-semibold text-foreground">No yard equipment or trucks registered</p>
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {equipment.map((eq) => {
            const logs = [...(eq.maintenanceLogs || [])].sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
            const latest = logs[0];
            return (
              <div key={eq.id} className="flex flex-col rounded-xl border border-border bg-card p-5 space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-bold text-foreground">{eq.name}</h3>
                    <p className="text-[11px] text-muted-foreground">{eq.brandModel || eq.category.replace(/_/g, ' ')} · {eq.location}</p>
                    {eq.serialNumber && <p className="font-mono text-[11px] text-muted-foreground">Plate / ID: {eq.serialNumber}</p>}
                  </div>
                  <span className="rounded-md border border-emerald-500/30 bg-emerald-500/15 px-2 py-0.5 text-[10px] font-semibold capitalize text-emerald-700 dark:text-emerald-300">
                    {eq.status}
                  </span>
                </div>
                <div className="rounded-lg bg-muted/40 p-2.5 text-[11px] text-muted-foreground">
                  {latest ? `${formatDate(latest.date)} — ${latest.summary}` : 'No inspection or maintenance log yet.'}
                </div>
                <div className="mt-auto flex items-center justify-between pt-1">
                  <span className="text-[11px] text-muted-foreground">{logs.length} log(s)</span>
                  <button type="button" onClick={() => setLogTarget(eq)} className="inline-flex items-center gap-1 rounded-lg bg-primary px-3 py-1.5 text-xs font-semibold text-primary-foreground cursor-pointer">
                    <Wrench className="size-3.5" /> Log Check / Service
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {showAdd && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs">
          <form onSubmit={addEquipment} className="w-full max-w-md rounded-2xl border border-border bg-card shadow-xl">
            <div className="flex items-center justify-between border-b border-border px-5 py-4">
              <h2 className="text-base font-bold text-foreground">Register Truck / Equipment</h2>
              <button type="button" onClick={() => setShowAdd(false)} className="rounded p-1 hover:bg-muted cursor-pointer"><X className="size-4" /></button>
            </div>
            <div className="space-y-3 p-5 text-xs">
              <label className="block space-y-1"><span className="font-medium">Equipment / Vehicle Name</span><input required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="e.g. Toyota Forklift #1 / Kia Tipper" className="w-full rounded-lg border border-border bg-background px-3 py-2 text-foreground" /></label>
              <label className="block space-y-1">
                <span className="font-medium">Type</span>
                <select value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value })} className="w-full rounded-lg border border-border bg-background px-3 py-2 text-foreground">
                  {WAREHOUSE_EQUIPMENT_TYPES.map((t) => <option key={t} value={t}>{t}</option>)}
                </select>
              </label>
              <div className="grid grid-cols-2 gap-3">
                <label className="space-y-1"><span className="font-medium">Plate / Serial #</span><input value={form.plate} onChange={(e) => setForm({ ...form, plate: e.target.value })} className="w-full rounded-lg border border-border bg-background px-3 py-2 text-foreground" /></label>
                <label className="space-y-1"><span className="font-medium">Yard Bay</span><input value={form.location} onChange={(e) => setForm({ ...form, location: e.target.value })} className="w-full rounded-lg border border-border bg-background px-3 py-2 text-foreground" /></label>
              </div>
              <label className="block space-y-1"><span className="font-medium">Value ({currency})</span><input type="number" min="0" step="0.01" value={form.purchaseCost} onChange={(e) => setForm({ ...form, purchaseCost: e.target.value })} className="w-full rounded-lg border border-border bg-background px-3 py-2 text-foreground" /></label>
            </div>
            <div className="flex justify-end gap-2 border-t border-border px-5 py-3.5">
              <button type="button" onClick={() => setShowAdd(false)} className="rounded-lg border border-border px-4 py-2 text-xs font-medium cursor-pointer">Cancel</button>
              <button type="submit" disabled={busy} className="rounded-lg bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground cursor-pointer">{busy ? 'Saving…' : 'Save Equipment'}</button>
            </div>
          </form>
        </div>
      )}

      {logTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs">
          <form onSubmit={recordService} className="w-full max-w-md rounded-2xl border border-border bg-card shadow-xl">
            <div className="flex items-center justify-between border-b border-border px-5 py-4">
              <div><h2 className="text-base font-bold text-foreground">Log Service / Inspection</h2><p className="text-xs text-muted-foreground">{logTarget.name}</p></div>
              <button type="button" onClick={() => setLogTarget(null)} className="rounded p-1 hover:bg-muted cursor-pointer"><X className="size-4" /></button>
            </div>
            <div className="space-y-3 p-5 text-xs">
              <label className="block space-y-1">
                <span className="font-medium">Type</span>
                <select value={logForm.type} onChange={(e) => setLogForm({ ...logForm, type: e.target.value as typeof logForm.type })} className="w-full rounded-lg border border-border bg-background px-3 py-2 text-foreground">
                  <option value="inspection">Safety Inspection</option>
                  <option value="routine_service">Routine Service / Oil Change</option>
                  <option value="repair">Breakdown / Repair</option>
                  <option value="upgrade">Tyres / Upgrade</option>
                </select>
              </label>
              <label className="block space-y-1"><span className="font-medium">Summary</span><textarea required rows={2} value={logForm.summary} onChange={(e) => setLogForm({ ...logForm, summary: e.target.value })} className="w-full rounded-lg border border-border bg-background px-3 py-2 text-foreground" /></label>
              <div className="grid grid-cols-2 gap-3">
                <label className="space-y-1"><span className="font-medium">Cost ({currency})</span><input type="number" min="0" step="0.01" value={logForm.cost} onChange={(e) => setLogForm({ ...logForm, cost: e.target.value })} className="w-full rounded-lg border border-border bg-background px-3 py-2 text-foreground" /></label>
                <label className="space-y-1"><span className="font-medium">Mechanic / Vendor</span><input value={logForm.vendor} onChange={(e) => setLogForm({ ...logForm, vendor: e.target.value })} className="w-full rounded-lg border border-border bg-background px-3 py-2 text-foreground" /></label>
              </div>
              {Number(logForm.cost) > 0 && (
                <label className="block space-y-1">
                  <span className="font-medium">Pay From Account (optional)</span>
                  <select value={logForm.moneyAccountId} onChange={(e) => setLogForm({ ...logForm, moneyAccountId: e.target.value })} className="w-full rounded-lg border border-border bg-background px-3 py-2 text-foreground">
                    <option value="">Log cost only</option>
                    {accounts.map((a) => <option key={a.id} value={a.id}>{a.name} ({formatMoney(a.balance, currency)})</option>)}
                  </select>
                </label>
              )}
            </div>
            <div className="flex justify-end gap-2 border-t border-border px-5 py-3.5">
              <button type="button" onClick={() => setLogTarget(null)} className="rounded-lg border border-border px-4 py-2 text-xs font-medium cursor-pointer">Cancel</button>
              <button type="submit" disabled={busy} className="rounded-lg bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground cursor-pointer">{busy ? 'Saving…' : 'Save Log'}</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* 5. SITE RETURNS & BREAKAGE CLAIMS (/warehouse/claims)                      */
/* -------------------------------------------------------------------------- */
export function WarehouseClaimsPage() {
  const { workspace, activeBusiness, refreshWorkspace, toast, navigate } = useApp();
  const bizId = activeBusiness?.id || '';
  const currency = activeBusiness?.currency || 'GHS';
  const [showAdd, setShowAdd] = useState(false);
  const [busy, setBusy] = useState(false);
  const [form, setForm] = useState({ invoiceId: '', reason: WAREHOUSE_CLAIM_REASONS[0] as string, detail: '' });

  const invoices = useMemo(() => (workspace?.invoices || []).filter((i) => i.businessId === bizId), [workspace?.invoices, bizId]);
  const claimInvoices = useMemo(
    () => invoices.filter((i) => /\[RETURN|\[BREAKAGE|\[CLAIM\]|burst|chipped|short count|damaged/i.test(i.notes || '')),
    [invoices]
  );

  async function logClaim(e: React.FormEvent) {
    e.preventDefault();
    const target = invoices.find((i) => i.id === form.invoiceId);
    if (!target) return;
    setBusy(true);
    try {
      const stamp = `[RETURN CLAIM · ${todayIso()}] ${form.reason}${form.detail.trim() ? `: ${form.detail.trim()}` : ''}`;
      await api.updateInvoice(target.id, { notes: [target.notes, stamp].filter(Boolean).join('\n') });
      toast('Return / breakage claim recorded.', 'success');
      setShowAdd(false);
      setForm({ invoiceId: '', reason: WAREHOUSE_CLAIM_REASONS[0], detail: '' });
      await refreshWorkspace();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Failed to log claim.', 'error');
    } finally {
      setBusy(false);
    }
  }

  async function resolveClaim(inv: Invoice) {
    setBusy(true);
    try {
      await api.updateInvoice(inv.id, { notes: `${inv.notes || ''}\n[RESOLVED · ${todayIso()}]` });
      toast(`Claim on ${inv.invoiceNumber} marked resolved.`, 'success');
      await refreshWorkspace();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Failed to resolve.', 'error');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-xs font-bold uppercase tracking-wider text-amber-600 dark:text-amber-400">
            Site Quality &amp; Returns
          </p>
          <h1 className="text-2xl font-bold tracking-tight text-foreground">
            Returns &amp; Breakage Claims
          </h1>
          <p className="text-sm text-muted-foreground">
            Log burst cement bags, chipped tiles, short counts, or excess material returned from construction sites.
          </p>
        </div>
        <button type="button" onClick={() => setShowAdd(true)} className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-3.5 py-2 text-xs font-semibold text-primary-foreground cursor-pointer">
          <Plus className="size-3.5" /> Log Return / Breakage
        </button>
      </div>

      <div className="space-y-2.5">
        {claimInvoices.length === 0 ? (
          <div className="rounded-xl border border-dashed border-border bg-card p-10 text-center">
            <ShieldAlert className="mx-auto size-8 text-muted-foreground" />
            <p className="mt-2 text-sm font-semibold text-foreground">No return or breakage claims logged</p>
          </div>
        ) : (
          claimInvoices.map((inv) => {
            const resolved = /\[RESOLVED/i.test(inv.notes || '');
            return (
              <div key={inv.id} className="flex flex-wrap items-start justify-between gap-3 rounded-xl border border-border bg-card p-4">
                <div className="space-y-1 flex-1 min-w-[220px]">
                  <div className="flex items-center gap-2">
                    <button type="button" onClick={() => navigate(`/sales/invoices/${inv.id}`)} className="text-sm font-bold text-primary hover:underline cursor-pointer">{inv.invoiceNumber}</button>
                    <span className={`rounded-md border px-2 py-0.5 text-[10px] font-semibold ${resolved ? 'bg-emerald-500/15 text-emerald-700 border-emerald-500/30' : 'bg-amber-500/15 text-amber-700 border-amber-500/30'}`}>
                      {resolved ? 'Resolved' : 'Open Claim'}
                    </span>
                  </div>
                  <p className="text-xs font-medium text-foreground">{inv.customerName} · {formatMoney(inv.total, currency)}</p>
                  <p className="whitespace-pre-line text-[11px] text-muted-foreground">{inv.notes}</p>
                </div>
                <div className="flex flex-wrap gap-2">
                  {!resolved && (
                    <button type="button" disabled={busy} onClick={() => resolveClaim(inv)} className="inline-flex items-center gap-1 rounded-lg border border-emerald-500/40 px-3 py-1.5 text-xs font-medium text-emerald-700 dark:text-emerald-300 cursor-pointer">
                      <CheckCircle2 className="size-3.5" /> Resolve
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => navigate(`/warehouse/cashout?type=return_refund&recipient=${encodeURIComponent(inv.customerName)}&ref=${encodeURIComponent(inv.invoiceNumber)}`)}
                    className="inline-flex items-center gap-1 rounded-lg bg-primary px-3 py-1.5 text-xs font-semibold text-primary-foreground cursor-pointer"
                  >
                    <Banknote className="size-3.5" /> Refund
                  </button>
                </div>
              </div>
            );
          })
        )}
      </div>

      {showAdd && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs">
          <form onSubmit={logClaim} className="w-full max-w-md rounded-2xl border border-border bg-card shadow-xl">
            <div className="flex items-center justify-between border-b border-border px-5 py-4">
              <h2 className="text-base font-bold text-foreground">Log Return / Breakage</h2>
              <button type="button" onClick={() => setShowAdd(false)} className="rounded p-1 hover:bg-muted cursor-pointer"><X className="size-4" /></button>
            </div>
            <div className="space-y-3 p-5 text-xs">
              <label className="block space-y-1">
                <span className="font-medium">Dispatch Invoice</span>
                <select required value={form.invoiceId} onChange={(e) => setForm({ ...form, invoiceId: e.target.value })} className="w-full rounded-lg border border-border bg-background px-3 py-2 text-foreground">
                  <option value="">Select order…</option>
                  {invoices.map((i) => <option key={i.id} value={i.id}>{i.invoiceNumber} — {i.customerName}</option>)}
                </select>
              </label>
              <label className="block space-y-1">
                <span className="font-medium">Reason</span>
                <select value={form.reason} onChange={(e) => setForm({ ...form, reason: e.target.value })} className="w-full rounded-lg border border-border bg-background px-3 py-2 text-foreground">
                  {WAREHOUSE_CLAIM_REASONS.map((r) => <option key={r} value={r}>{r}</option>)}
                </select>
              </label>
              <label className="block space-y-1">
                <span className="font-medium">Quantities / Site Inspection Notes</span>
                <textarea rows={3} value={form.detail} onChange={(e) => setForm({ ...form, detail: e.target.value })} className="w-full rounded-lg border border-border bg-background px-3 py-2 text-foreground" />
              </label>
            </div>
            <div className="flex justify-end gap-2 border-t border-border px-5 py-3.5">
              <button type="button" onClick={() => setShowAdd(false)} className="rounded-lg border border-border px-4 py-2 text-xs font-medium cursor-pointer">Cancel</button>
              <button type="submit" disabled={busy} className="rounded-lg bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground cursor-pointer">{busy ? 'Saving…' : 'Save Claim'}</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* 6. WAREHOUSE CASHOUT & PETTY CASH (/warehouse/cashout)                     */
/* -------------------------------------------------------------------------- */
export function WarehouseCashoutPage() {
  const { workspace, activeBusiness, user, refreshWorkspace, toast } = useApp();
  const bizId = activeBusiness?.id || '';
  const currency = activeBusiness?.currency || 'GHS';
  const params = useMemo(() => new URLSearchParams(window.location.search), []);

  const accounts = useMemo(
    () => (workspace?.moneyAccounts || []).filter((m) => m.businessId === bizId && m.status !== 'inactive'),
    [workspace?.moneyAccounts, bizId]
  );

  const initialType = WAREHOUSE_CASHOUT_TYPES.find((t) => t.key === params.get('type')) || WAREHOUSE_CASHOUT_TYPES[0];
  const [selectedTypeKey, setSelectedTypeKey] = useState(initialType.key);
  const [moneyAccountId, setMoneyAccountId] = useState(accounts.find((a) => a.kind === 'cash')?.id || accounts[0]?.id || '');
  const [amount, setAmount] = useState('');
  const [recipient, setRecipient] = useState(params.get('recipient') || '');
  const [reference, setReference] = useState(params.get('ref') || '');
  const [notes, setNotes] = useState('');
  const [date, setDate] = useState(todayIso());
  const [busy, setBusy] = useState(false);
  const [search, setSearch] = useState('');
  const [voucher, setVoucher] = useState<ExpenseRecord | null>(null);

  const activeType = WAREHOUSE_CASHOUT_TYPES.find((t) => t.key === selectedTypeKey) || WAREHOUSE_CASHOUT_TYPES[0];
  const selectedAccount = accounts.find((a) => a.id === moneyAccountId) || accounts[0];
  const numAmount = Math.max(0, Number(amount) || 0);
  const exceedsBalance = Boolean(selectedAccount && numAmount > selectedAccount.balance);

  const cashouts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (workspace?.expenses || [])
      .filter((e) => e.businessId === bizId && parseCashoutTag(e.description).isCashout)
      .filter((e) => !q || e.description.toLowerCase().includes(q) || (e.vendor || '').toLowerCase().includes(q))
      .sort((a, b) => (b.createdAt || b.date).localeCompare(a.createdAt || a.date));
  }, [workspace?.expenses, bizId, search]);

  const totalToday = cashouts.filter((e) => e.date === todayIso()).reduce((s, e) => s + e.amount, 0);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (numAmount <= 0) {
      toast('Enter a cashout amount greater than zero.', 'error');
      return;
    }
    if (!moneyAccountId) {
      toast('Select an account to pay from.', 'error');
      return;
    }
    setBusy(true);
    try {
      const desc = `[Cashout · ${activeType.label}] ${notes.trim() || activeType.desc}${reference.trim() ? ` (Ref: ${reference.trim()})` : ''}`;
      const created = await api.createExpense({
        businessId: bizId,
        date,
        category: activeType.defaultCategory,
        description: desc,
        amount: numAmount,
        vendor: recipient.trim() || activeType.label,
        moneyAccountId,
        accountCode: '6000',
      });
      toast(`Cashout of ${formatMoney(numAmount, currency)} recorded.`, 'success');
      setAmount('');
      setRecipient('');
      setReference('');
      setNotes('');
      setVoucher(created);
      await refreshWorkspace();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Cashout failed.', 'error');
    } finally {
      setBusy(false);
    }
  }

  async function deleteCashout(exp: ExpenseRecord) {
    setBusy(true);
    try {
      await api.deleteExpense(exp.id);
      toast('Cashout reversed and deleted.', 'success');
      await refreshWorkspace();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not delete cashout.', 'error');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-xs font-bold uppercase tracking-wider text-amber-600 dark:text-amber-400">
            Warehouse Treasury
          </p>
          <h1 className="text-2xl font-bold tracking-tight text-foreground">
            Cashout &amp; Petty Cash
          </h1>
          <p className="text-sm text-muted-foreground">
            Pay loader gangs, truck fuel, weighbridge tolls, forklift servicing, site return refunds, and owner withdrawals.
          </p>
        </div>
        <div className="rounded-xl border border-border bg-card px-4 py-2.5 text-right">
          <p className="text-[11px] text-muted-foreground">Cashouts Today</p>
          <p className="text-lg font-bold text-foreground">{formatMoney(totalToday, currency)}</p>
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {accounts.map((acc) => (
          <button
            key={acc.id}
            type="button"
            onClick={() => setMoneyAccountId(acc.id)}
            className={`rounded-xl border p-4 text-left cursor-pointer transition ${
              moneyAccountId === acc.id ? 'border-primary bg-primary/5 ring-1 ring-primary/30' : 'border-border bg-card hover:bg-muted/40'
            }`}
          >
            <div className="flex items-center justify-between text-xs text-muted-foreground">
              <span className="truncate font-medium">{acc.name}</span>
              <Wallet className="size-3.5 shrink-0" />
            </div>
            <p className="mt-1 text-lg font-bold text-foreground">{formatMoney(acc.balance, currency)}</p>
            <p className="text-[10px] capitalize text-muted-foreground">{acc.kind.replace(/_/g, ' ')}</p>
          </button>
        ))}
      </div>

      <div className="grid gap-5 lg:grid-cols-5">
        <form onSubmit={submit} className="lg:col-span-2 rounded-xl border border-border bg-card p-5 space-y-4">
          <h2 className="text-sm font-bold text-foreground">New Warehouse Cashout</h2>
          <div className="grid grid-cols-2 gap-1.5">
            {WAREHOUSE_CASHOUT_TYPES.map((t) => (
              <button
                key={t.key}
                type="button"
                onClick={() => setSelectedTypeKey(t.key)}
                className={`rounded-lg border px-2.5 py-2 text-left text-[11px] font-medium cursor-pointer transition ${
                  selectedTypeKey === t.key ? 'border-primary bg-primary/10 text-primary font-semibold' : 'border-border text-muted-foreground hover:bg-muted'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>
          <p className="text-[11px] text-muted-foreground">{activeType.desc}</p>

          <div className="grid grid-cols-2 gap-3 text-xs">
            <label className="space-y-1">
              <span className="font-medium">Amount ({currency})</span>
              <input type="number" step="0.01" min="0.01" required value={amount} onChange={(e) => setAmount(e.target.value)} className="w-full rounded-lg border border-border bg-background px-3 py-2 font-bold text-foreground" />
            </label>
            <label className="space-y-1">
              <span className="font-medium">Date</span>
              <input type="date" required value={date} onChange={(e) => setDate(e.target.value)} className="w-full rounded-lg border border-border bg-background px-3 py-2 text-foreground" />
            </label>
          </div>
          {exceedsBalance && (
            <div className="flex items-start gap-2 rounded-lg border border-amber-500/40 bg-amber-500/10 p-2.5 text-[11px] text-amber-800 dark:text-amber-300">
              <AlertTriangle className="size-4 shrink-0 mt-0.5" />
              <span>Amount exceeds current balance in {selectedAccount?.name}.</span>
            </div>
          )}
          <div className="grid grid-cols-2 gap-3 text-xs">
            <label className="space-y-1"><span className="font-medium">Paid To</span><input placeholder="Driver, loader lead…" value={recipient} onChange={(e) => setRecipient(e.target.value)} className="w-full rounded-lg border border-border bg-background px-3 py-2 text-foreground" /></label>
            <label className="space-y-1"><span className="font-medium">Ref / Gate Pass #</span><input placeholder="Optional" value={reference} onChange={(e) => setReference(e.target.value)} className="w-full rounded-lg border border-border bg-background px-3 py-2 text-foreground" /></label>
          </div>
          <label className="block space-y-1 text-xs">
            <span className="font-medium">Purpose / Details</span>
            <textarea rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="e.g. Offloading 600 cement bags" className="w-full rounded-lg border border-border bg-background px-3 py-2 text-foreground" />
          </label>
          <button type="submit" disabled={busy || accounts.length === 0} className="w-full rounded-lg bg-primary py-2.5 text-xs font-semibold text-primary-foreground hover:opacity-90 disabled:opacity-50 cursor-pointer">
            {busy ? 'Recording…' : 'Record Cashout & Print Voucher'}
          </button>
        </form>

        <div className="lg:col-span-3 rounded-xl border border-border bg-card overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-4 py-3">
            <h2 className="text-sm font-bold text-foreground">Cashout History ({cashouts.length})</h2>
            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-2 size-3.5 text-muted-foreground" />
              <input placeholder="Search cashouts…" value={search} onChange={(e) => setSearch(e.target.value)} className="rounded-lg border border-border bg-background py-1.5 pl-8 pr-3 text-xs text-foreground" />
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-muted/50 text-muted-foreground">
                <tr>
                  <th className="px-4 py-2.5 font-medium">Date</th>
                  <th className="px-4 py-2.5 font-medium">Type &amp; Purpose</th>
                  <th className="px-4 py-2.5 font-medium">Recipient</th>
                  <th className="px-4 py-2.5 font-medium text-right">Amount</th>
                  <th className="px-4 py-2.5 font-medium text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {cashouts.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-4 py-8 text-center text-muted-foreground">No cashouts recorded yet for this warehouse.</td>
                  </tr>
                ) : (
                  cashouts.map((exp) => {
                    const parsed = parseCashoutTag(exp.description);
                    return (
                      <tr key={exp.id} className="hover:bg-muted/25">
                        <td className="px-4 py-2.5 whitespace-nowrap">{formatDate(exp.date)}</td>
                        <td className="px-4 py-2.5">
                          <p className="font-semibold text-foreground">{parsed.typeLabel}</p>
                          <p className="text-[11px] text-muted-foreground">{parsed.cleanDesc}</p>
                        </td>
                        <td className="px-4 py-2.5 text-muted-foreground">{exp.vendor || '—'}</td>
                        <td className="px-4 py-2.5 text-right font-bold text-foreground">{formatMoney(exp.amount, currency)}</td>
                        <td className="px-4 py-2.5 text-right">
                          <div className="inline-flex items-center gap-1">
                            <button type="button" onClick={() => setVoucher(exp)} className="rounded border border-border p-1.5 hover:bg-muted cursor-pointer" title="Print voucher">
                              <Printer className="size-3.5" />
                            </button>
                            {user?.role === 'ceo' && (
                              <button type="button" disabled={busy} onClick={() => deleteCashout(exp)} className="rounded border border-destructive/30 p-1.5 text-destructive hover:bg-destructive/10 cursor-pointer" title="Reverse / Delete">
                                <Trash2 className="size-3.5" />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {voucher && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs">
          <div className="w-full max-w-md rounded-2xl border border-border bg-card shadow-xl overflow-hidden">
            <div className="p-6 space-y-4 text-xs">
              <div className="text-center border-b border-dashed border-border pb-3">
                <p className="text-[11px] font-bold uppercase tracking-wider text-amber-600">Warehouse Cashout Voucher</p>
                <h3 className="text-lg font-bold text-foreground mt-0.5">{activeBusiness?.name}</h3>
                <p className="text-muted-foreground">{formatDate(voucher.date)} · {voucher.id.slice(-8).toUpperCase()}</p>
              </div>
              <div className="space-y-2">
                <div className="flex justify-between"><span className="text-muted-foreground">Type</span><span className="font-semibold">{parseCashoutTag(voucher.description).typeLabel}</span></div>
                <div className="flex justify-between"><span className="text-muted-foreground">Paid To</span><span className="font-semibold">{voucher.vendor || '—'}</span></div>
                <div className="flex justify-between"><span className="text-muted-foreground">Category</span><span>{voucher.category}</span></div>
                <div className="rounded-lg bg-muted/40 p-2.5 text-foreground">{parseCashoutTag(voucher.description).cleanDesc}</div>
                <div className="flex justify-between border-t border-border pt-2 text-sm font-bold">
                  <span>Total Paid Out</span>
                  <span>{formatMoney(voucher.amount, currency)}</span>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-4 pt-6 text-center text-[10px] text-muted-foreground">
                <div className="border-t border-border pt-1">Authorized By</div>
                <div className="border-t border-border pt-1">Received By</div>
              </div>
            </div>
            <div className="flex justify-end gap-2 border-t border-border bg-muted/30 px-5 py-3">
              <button type="button" onClick={() => setVoucher(null)} className="rounded-lg border border-border px-4 py-1.5 text-xs font-medium cursor-pointer">Close</button>
              <button type="button" onClick={() => window.print()} className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-4 py-1.5 text-xs font-semibold text-primary-foreground cursor-pointer">
                <Printer className="size-3.5" /> Print Voucher
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
