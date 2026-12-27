import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Banknote,
  Building2,
  CheckCircle2,
  CreditCard,
  MessageSquare,
  Package,
  Phone,
  Plus,
  Printer,
  RotateCcw,
  Search,
  ShieldAlert,
  Snowflake,
  Thermometer,
  Trash2,
  Truck,
  Users,
  Wallet,
  Wrench,
  X,
  Zap,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { api } from '../lib/api';
import { formatDate, formatMoney } from '../lib/format';
import {
  COLD_STORE_CASHOUT_TYPES,
  COLD_STORE_CLAIM_REASONS,
  COLD_STORE_CUSTOMER_TYPES,
  COLD_STORE_ORDER_STAGES,
  COLD_STORE_ROOM_TYPES,
  COLD_STORE_STARTER_STOCK,
  coldStoreStageTone,
} from '../lib/coldStoreConfig';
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

function parseTempFromText(text?: string): number | null {
  if (!text) return null;
  const m = text.match(/(-?\d+(?:\.\d+)?)\s*°?\s*C\b/i);
  if (!m) return null;
  const val = Number(m[1]);
  return Number.isFinite(val) ? val : null;
}

function tempStatusTone(temp: number | null, isChiller: boolean): { label: string; cls: string } {
  if (temp === null) return { label: 'No reading', cls: 'bg-muted text-muted-foreground border-border' };
  if (isChiller) {
    if (temp <= 4 && temp >= -2) return { label: 'Optimal', cls: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30' };
    if (temp <= 7) return { label: 'Warm Alert', cls: 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30' };
    return { label: 'Critical', cls: 'bg-destructive/15 text-destructive border-destructive/30' };
  }
  if (temp <= -15) return { label: 'Frozen OK', cls: 'bg-sky-500/15 text-sky-700 dark:text-sky-300 border-sky-500/30' };
  if (temp <= -10) return { label: 'Warm Alert', cls: 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30' };
  return { label: 'Thaw Risk', cls: 'bg-destructive/15 text-destructive border-destructive/30' };
}

/* Shared compact payment modal */
function ColdStoreQuickCollectModal({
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
  const [method, setMethod] = useState<'cash' | 'mobile_money' | 'bank_transfer' | 'card'>('cash');
  const [accountId, setAccountId] = useState(
    accounts.find((a) => a.kind === 'cash')?.id || accounts[0]?.id || ''
  );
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
            <h2 className="text-base font-bold text-foreground">Collect Cold Store Payment</h2>
            <p className="text-xs text-muted-foreground">
              {invoice.invoiceNumber} · {invoice.customerName}
            </p>
          </div>
          <button type="button" onClick={onClose} className="rounded p-1 hover:bg-muted cursor-pointer">
            <X className="size-4" />
          </button>
        </div>
        <div className="space-y-3 p-5 text-xs">
          <div className="flex justify-between rounded-lg border border-border bg-muted/40 px-3 py-2">
            <span className="text-muted-foreground">Balance due</span>
            <span className="font-bold text-foreground">{formatMoney(due, currency)}</span>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <label className="space-y-1">
              <span className="font-medium text-foreground">Amount ({currency})</span>
              <input
                type="number"
                step="0.01"
                min="0.01"
                required
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                className="w-full rounded-lg border border-border bg-background px-3 py-2 font-semibold text-foreground"
              />
            </label>
            <label className="space-y-1">
              <span className="font-medium text-foreground">Method</span>
              <select
                value={method}
                onChange={(e) => setMethod(e.target.value as typeof method)}
                className="w-full rounded-lg border border-border bg-background px-3 py-2 text-foreground"
              >
                <option value="cash">Cash</option>
                <option value="mobile_money">Mobile Money</option>
                <option value="bank_transfer">Bank Transfer</option>
                <option value="card">POS / Card</option>
              </select>
            </label>
          </div>
          <label className="block space-y-1">
            <span className="font-medium text-foreground">Deposit account</span>
            <select
              value={accountId}
              onChange={(e) => setAccountId(e.target.value)}
              className="w-full rounded-lg border border-border bg-background px-3 py-2 text-foreground"
            >
              <option value="">Default drawer / account</option>
              {accounts.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name} ({formatMoney(a.balance, currency)})
                </option>
              ))}
            </select>
          </label>
          <label className="block space-y-1">
            <span className="font-medium text-foreground">Reference (optional)</span>
            <input
              type="text"
              placeholder="MoMo ID, receipt #, etc."
              value={reference}
              onChange={(e) => setReference(e.target.value)}
              className="w-full rounded-lg border border-border bg-background px-3 py-2 text-foreground"
            />
          </label>
        </div>
        <div className="flex justify-end gap-2 border-t border-border px-5 py-3.5">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-border px-4 py-2 text-xs font-medium hover:bg-muted cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={busy}
            className="rounded-lg bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground hover:opacity-90 disabled:opacity-50 cursor-pointer"
          >
            {busy ? 'Saving…' : 'Record Payment'}
          </button>
        </div>
      </form>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* 1. COLD STORE DISPATCH & ORDER BOARD (/cold-store/dispatch)                */
/* -------------------------------------------------------------------------- */
export function ColdStoreBoardPage() {
  const { workspace, activeBusiness, navigate, refreshWorkspace, toast } = useApp();
  const bizId = activeBusiness?.id || '';
  const currency = activeBusiness?.currency || 'GHS';
  const [stageFilter, setStageFilter] = useState<string>('active');
  const [search, setSearch] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [collectInv, setCollectInv] = useState<Invoice | null>(null);

  const invoices = useMemo(
    () =>
      (workspace?.invoices || [])
        .filter((i) => i.businessId === bizId && i.status !== 'draft' && i.status !== 'written_off')
        .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || '')),
    [workspace?.invoices, bizId]
  );

  const stageCounts = useMemo(() => {
    const map: Record<string, number> = {};
    for (const s of COLD_STORE_ORDER_STAGES) map[s.key] = 0;
    for (const inv of invoices) {
      const current = inv.artworkStatus || 'Order Taken';
      const match = COLD_STORE_ORDER_STAGES.find((s) => s.key === current);
      map[match ? match.key : 'Order Taken'] += 1;
    }
    return map;
  }, [invoices]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return invoices.filter((inv) => {
      const stage = inv.artworkStatus || 'Order Taken';
      if (stageFilter === 'active' && stage === 'Delivered / Collected') return false;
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

  const customersById = useMemo(() => {
    const map = new Map<string, { phone?: string }>();
    for (const c of workspace?.customers || []) map.set(c.id, c);
    return map;
  }, [workspace?.customers]);

  async function moveStage(inv: Invoice, nextStage: string) {
    setBusyId(inv.id);
    try {
      await api.updateInvoice(inv.id, { artworkStatus: nextStage });
      toast(`${inv.invoiceNumber} moved to ${nextStage}.`, 'success');
      await refreshWorkspace();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Failed to update stage.', 'error');
    } finally {
      setBusyId(null);
    }
  }

  async function sendDispatchSms(inv: Invoice) {
    const phone = customersById.get(inv.customerId)?.phone;
    if (!phone) {
      toast('No phone number saved for this buyer.', 'error');
      return;
    }
    setBusyId(inv.id);
    try {
      await api.sendBusinessSms(bizId, {
        phone,
        invoiceId: inv.id,
        message: `Hello ${inv.customerName}, your cold store order ${inv.invoiceNumber} (${formatMoney(inv.total, currency)}) is ${inv.artworkStatus || 'ready for pickup'}. Balance due: ${formatMoney(balanceDue(inv), currency)}. Thank you! - ${activeBusiness?.name || ''}`,
      });
      toast(`SMS sent to ${inv.customerName}.`, 'success');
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
          <p className="text-xs font-bold uppercase tracking-wider text-sky-600 dark:text-sky-400">
            Cold Store Operations
          </p>
          <h1 className="text-2xl font-bold tracking-tight text-foreground">
            Order &amp; Dispatch Board
          </h1>
          <p className="text-sm text-muted-foreground">
            Track frozen carton orders from weighing and packing through chilled hold, loading, and buyer handover.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => navigate('/cold-store/rooms')}
            className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-card px-3.5 py-2 text-xs font-medium hover:bg-muted cursor-pointer"
          >
            <Thermometer className="size-3.5 text-sky-600" /> Cold Rooms
          </button>
          <button
            type="button"
            onClick={() => navigate('/sales/invoices/new')}
            className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-3.5 py-2 text-xs font-semibold text-primary-foreground hover:opacity-90 cursor-pointer"
          >
            <Plus className="size-3.5" /> New Wholesale Order
          </button>
        </div>
      </div>

      {/* Pipeline KPI strip */}
      <div className="grid gap-3 grid-cols-2 md:grid-cols-3 lg:grid-cols-6">
        {COLD_STORE_ORDER_STAGES.map((stage) => (
          <button
            key={stage.key}
            type="button"
            onClick={() => setStageFilter(stageFilter === stage.key ? 'active' : stage.key)}
            className={`rounded-xl border p-3.5 text-left transition cursor-pointer ${
              stageFilter === stage.key
                ? 'border-sky-500 bg-sky-500/10 ring-1 ring-sky-500/30'
                : 'border-border bg-card hover:bg-muted/40'
            }`}
          >
            <p className="text-[11px] font-medium text-muted-foreground truncate">{stage.label}</p>
            <p className="mt-1 text-2xl font-bold text-foreground">{stageCounts[stage.key] || 0}</p>
            <p className="mt-0.5 text-[10px] text-muted-foreground truncate">{stage.desc}</p>
          </button>
        ))}
        <div className="rounded-xl border border-border bg-card p-3.5">
          <p className="text-[11px] font-medium text-muted-foreground">Open Balance</p>
          <p className="mt-1 text-lg font-bold text-foreground truncate">{formatMoney(outstanding, currency)}</p>
          <p className="mt-0.5 text-[10px] text-muted-foreground">{invoices.filter((i) => balanceDue(i) > 0).length} unpaid orders</p>
        </div>
      </div>

      {/* Filter bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-card p-3">
        <div className="flex flex-wrap items-center gap-1.5">
          {[
            { id: 'active', label: 'Active Queue' },
            { id: 'all', label: `All (${invoices.length})` },
            { id: 'Delivered / Collected', label: 'Completed' },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setStageFilter(tab.id)}
              className={`rounded-md px-3 py-1.5 text-xs font-medium cursor-pointer ${
                stageFilter === tab.id
                  ? 'bg-primary text-primary-foreground'
                  : 'text-muted-foreground hover:bg-muted hover:text-foreground'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
        <div className="relative min-w-[220px] flex-1 max-w-sm">
          <Search className="pointer-events-none absolute left-2.5 top-2.5 size-3.5 text-muted-foreground" />
          <input
            type="text"
            placeholder="Search order #, buyer, waybill…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full rounded-lg border border-border bg-background py-1.5 pl-8 pr-3 text-xs text-foreground"
          />
        </div>
      </div>

      {/* Orders list */}
      <div className="space-y-2.5">
        {filtered.length === 0 ? (
          <div className="rounded-xl border border-dashed border-border bg-card p-10 text-center">
            <Snowflake className="mx-auto size-8 text-sky-500/60" />
            <p className="mt-2 text-sm font-semibold text-foreground">No cold store orders in this view</p>
            <p className="mt-1 text-xs text-muted-foreground">
              Create a wholesale or retail order invoice to track packing, cold hold, and dispatch here.
            </p>
          </div>
        ) : (
          filtered.map((inv) => {
            const stage = inv.artworkStatus || 'Order Taken';
            const idx = COLD_STORE_ORDER_STAGES.findIndex((s) => s.key === stage);
            const nextStage = idx >= 0 && idx < COLD_STORE_ORDER_STAGES.length - 1 ? COLD_STORE_ORDER_STAGES[idx + 1] : null;
            const due = balanceDue(inv);
            const cartonCount = (inv.lines || []).reduce((s, l) => s + (Number(l.quantity) || 0), 0);
            const phone = customersById.get(inv.customerId)?.phone;
            return (
              <div
                key={inv.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-card p-4 shadow-2xs"
              >
                <div className="min-w-[220px] flex-1 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => navigate(`/sales/invoices/${inv.id}`)}
                      className="text-sm font-bold text-primary hover:underline cursor-pointer"
                    >
                      {inv.invoiceNumber}
                    </button>
                    <span className={`inline-flex items-center rounded-md border px-2 py-0.5 text-[11px] font-semibold ${coldStoreStageTone(stage)}`}>
                      {stage}
                    </span>
                    {inv.jobReference && (
                      <span className="rounded bg-muted px-2 py-0.5 text-[11px] font-medium text-muted-foreground">
                        Waybill: {inv.jobReference}
                      </span>
                    )}
                  </div>
                  <p className="text-xs font-medium text-foreground">
                    {inv.customerName}
                    {phone ? <span className="text-muted-foreground"> · {phone}</span> : null}
                  </p>
                  <p className="text-[11px] text-muted-foreground">
                    {formatDate(inv.issueDate)} · {cartonCount} unit(s)/carton(s) · Total {formatMoney(inv.total, currency)}
                    {due > 0 ? (
                      <span className="font-semibold text-destructive"> · Due {formatMoney(due, currency)}</span>
                    ) : (
                      <span className="font-semibold text-emerald-600"> · Paid</span>
                    )}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <select
                    aria-label="Update dispatch stage"
                    disabled={busyId === inv.id}
                    value={COLD_STORE_ORDER_STAGES.some((s) => s.key === stage) ? stage : 'Order Taken'}
                    onChange={(e) => moveStage(inv, e.target.value)}
                    className="rounded-lg border border-border bg-background px-2.5 py-1.5 text-xs font-medium text-foreground"
                  >
                    {COLD_STORE_ORDER_STAGES.map((s) => (
                      <option key={s.key} value={s.key}>
                        {s.label}
                      </option>
                    ))}
                  </select>
                  {due > 0 && (
                    <button
                      type="button"
                      onClick={() => setCollectInv(inv)}
                      className="inline-flex items-center gap-1 rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-2.5 py-1.5 text-xs font-semibold text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/20 cursor-pointer"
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
                      className="inline-flex items-center gap-1 rounded-lg bg-primary px-3 py-1.5 text-xs font-semibold text-primary-foreground hover:opacity-90 cursor-pointer"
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

      {collectInv && (
        <ColdStoreQuickCollectModal
          invoice={collectInv}
          onClose={() => setCollectInv(null)}
          onDone={refreshWorkspace}
        />
      )}
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* 2. COLD ROOMS, FREEZERS & TEMPERATURE LOG (/cold-store/rooms)              */
/* -------------------------------------------------------------------------- */
export function ColdStoreRoomsPage() {
  const { workspace, activeBusiness, refreshWorkspace, toast } = useApp();
  const bizId = activeBusiness?.id || '';
  const currency = activeBusiness?.currency || 'GHS';

  const [showAdd, setShowAdd] = useState(false);
  const [logTarget, setLogTarget] = useState<FixedAsset | null>(null);
  const [busy, setBusy] = useState(false);

  const [roomForm, setRoomForm] = useState({
    name: '',
    roomType: COLD_STORE_ROOM_TYPES[1] as string,
    location: 'Main Facility',
    capacity: '',
    powerSource: 'ECG Grid + Backup Gen',
    purchaseCost: '0',
  });

  const [logForm, setLogForm] = useState({
    tempC: '-18',
    type: 'inspection' as 'inspection' | 'routine_service' | 'repair' | 'upgrade',
    powerStatus: 'ECG Grid OK',
    notes: '',
    cost: '0',
    vendor: '',
    moneyAccountId: '',
  });

  const accounts = useMemo(
    () => (workspace?.moneyAccounts || []).filter((m) => m.businessId === bizId && m.status !== 'inactive'),
    [workspace?.moneyAccounts, bizId]
  );

  const rooms = useMemo(
    () =>
      (workspace?.assets || []).filter(
        (a) =>
          a.businessId === bizId &&
          (a.category === 'machinery_equipment' ||
            a.category === 'buildings_land' ||
            /cold|freez|chill|blast|ice|gen/i.test(`${a.name} ${a.brandModel || ''}`))
      ),
    [workspace?.assets, bizId]
  );

  async function addRoom(e: React.FormEvent) {
    e.preventDefault();
    if (!roomForm.name.trim()) {
      toast('Enter a room or unit name.', 'error');
      return;
    }
    setBusy(true);
    try {
      await api.createAsset({
        businessId: bizId,
        name: roomForm.name.trim(),
        category: 'machinery_equipment',
        brandModel: roomForm.roomType,
        location: roomForm.location.trim() || 'Main Facility',
        description: `Capacity: ${roomForm.capacity || 'Standard'} | Power: ${roomForm.powerSource}`,
        purchaseCost: Math.max(0, Number(roomForm.purchaseCost) || 0),
        salvageValue: 0,
        usefulLifeYears: 10,
        depreciationMethod: 'straight_line',
        condition: 'good',
        status: 'active',
        purchaseDate: todayIso(),
      });
      toast('Cold room / unit registered.', 'success');
      setRoomForm({
        name: '',
        roomType: COLD_STORE_ROOM_TYPES[1],
        location: 'Main Facility',
        capacity: '',
        powerSource: 'ECG Grid + Backup Gen',
        purchaseCost: '0',
      });
      setShowAdd(false);
      await refreshWorkspace();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not add room.', 'error');
    } finally {
      setBusy(false);
    }
  }

  async function recordLog(e: React.FormEvent) {
    e.preventDefault();
    if (!logTarget) return;
    setBusy(true);
    try {
      const costNum = Math.max(0, Number(logForm.cost) || 0);
      const summary = [
        logForm.tempC.trim() !== '' ? `${logForm.tempC.trim()}°C` : null,
        logForm.powerStatus,
        logForm.notes.trim() || null,
      ]
        .filter(Boolean)
        .join(' · ');
      await api.addAssetMaintenance(logTarget.id, {
        date: todayIso(),
        type: logForm.type,
        summary,
        cost: costNum,
        vendor: logForm.vendor.trim() || undefined,
        moneyAccountId: costNum > 0 && logForm.moneyAccountId ? logForm.moneyAccountId : undefined,
        recordExpense: costNum > 0 && Boolean(logForm.moneyAccountId),
      });
      toast(`Reading logged for ${logTarget.name}.`, 'success');
      setLogTarget(null);
      setLogForm({
        tempC: '-18',
        type: 'inspection',
        powerStatus: 'ECG Grid OK',
        notes: '',
        cost: '0',
        vendor: '',
        moneyAccountId: '',
      });
      await refreshWorkspace();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not save reading.', 'error');
    } finally {
      setBusy(false);
    }
  }

  const allLogs = useMemo(
    () =>
      rooms
        .flatMap((r) => (r.maintenanceLogs || []).map((l) => ({ ...l, roomName: r.name, roomType: r.brandModel || '' })))
        .sort((a, b) => (b.createdAt || b.date).localeCompare(a.createdAt || a.date))
        .slice(0, 25),
    [rooms]
  );

  const alertCount = rooms.filter((r) => {
    const latest = [...(r.maintenanceLogs || [])].sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''))[0];
    const t = parseTempFromText(latest?.summary);
    const isChiller = /chiller/i.test(`${r.name} ${r.brandModel || ''}`);
    const tone = tempStatusTone(t, isChiller);
    return tone.label === 'Warm Alert' || tone.label === 'Critical' || tone.label === 'Thaw Risk';
  }).length;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-xs font-bold uppercase tracking-wider text-sky-600 dark:text-sky-400">
            Cold Chain Monitoring
          </p>
          <h1 className="text-2xl font-bold tracking-tight text-foreground">
            Cold Rooms, Freezers &amp; Temp Log
          </h1>
          <p className="text-sm text-muted-foreground">
            Monitor room temperatures, defrost cycles, backup generator handovers, and compressor repairs in one audit trail.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowAdd(true)}
          className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-3.5 py-2 text-xs font-semibold text-primary-foreground hover:opacity-90 cursor-pointer"
        >
          <Plus className="size-3.5" /> Add Cold Room / Unit
        </button>
      </div>

      {/* KPIs */}
      <div className="grid gap-3 sm:grid-cols-4">
        <div className="rounded-xl border border-border bg-card p-4">
          <p className="text-xs text-muted-foreground">Registered Units</p>
          <p className="mt-1 text-2xl font-bold text-foreground">{rooms.length}</p>
        </div>
        <div className="rounded-xl border border-border bg-card p-4">
          <p className="text-xs text-muted-foreground">Active Cooling</p>
          <p className="mt-1 text-2xl font-bold text-emerald-600">
            {rooms.filter((r) => r.status === 'active').length}
          </p>
        </div>
        <div className={`rounded-xl border p-4 ${alertCount > 0 ? 'border-destructive/40 bg-destructive/5' : 'border-border bg-card'}`}>
          <p className="text-xs text-muted-foreground">Thermal Alerts</p>
          <p className={`mt-1 text-2xl font-bold ${alertCount > 0 ? 'text-destructive' : 'text-foreground'}`}>
            {alertCount}
          </p>
        </div>
        <div className="rounded-xl border border-border bg-card p-4">
          <p className="text-xs text-muted-foreground">Logged Checks</p>
          <p className="mt-1 text-2xl font-bold text-foreground">
            {rooms.reduce((s, r) => s + (r.maintenanceLogs?.length || 0), 0)}
          </p>
        </div>
      </div>

      {/* Rooms grid */}
      {rooms.length === 0 ? (
        <div className="rounded-xl border border-dashed border-border bg-card p-10 text-center">
          <Thermometer className="mx-auto size-8 text-sky-500/70" />
          <p className="mt-2 text-sm font-semibold text-foreground">No cold rooms or freezers registered yet</p>
          <p className="mt-1 text-xs text-muted-foreground">
            Add your blast freezer, main cold rooms, display freezers, and standby generator to track temperatures and servicing.
          </p>
          <button
            type="button"
            onClick={() => setShowAdd(true)}
            className="mt-4 inline-flex items-center gap-1.5 rounded-lg bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground cursor-pointer"
          >
            <Plus className="size-3.5" /> Register First Cold Room
          </button>
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {rooms.map((room) => {
            const logs = [...(room.maintenanceLogs || [])].sort((a, b) =>
              (b.createdAt || b.date).localeCompare(a.createdAt || a.date)
            );
            const latest = logs[0];
            const temp = parseTempFromText(latest?.summary);
            const isChiller = /chiller/i.test(`${room.name} ${room.brandModel || ''}`);
            const isGen = /generator/i.test(`${room.name} ${room.brandModel || ''}`);
            const tone = isGen
              ? { label: room.status === 'active' ? 'Standby OK' : room.status, cls: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30' }
              : tempStatusTone(temp, isChiller);
            return (
              <div key={room.id} className="flex flex-col rounded-xl border border-border bg-card p-5 shadow-2xs space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      {isGen ? (
                        <Zap className="size-4 text-amber-500 shrink-0" />
                      ) : (
                        <Snowflake className="size-4 text-sky-500 shrink-0" />
                      )}
                      <h3 className="text-sm font-bold text-foreground truncate">{room.name}</h3>
                    </div>
                    <p className="mt-0.5 text-[11px] text-muted-foreground">{room.brandModel || 'Cold Unit'} · {room.location}</p>
                  </div>
                  <span className={`shrink-0 rounded-md border px-2 py-0.5 text-[11px] font-semibold ${tone.cls}`}>
                    {tone.label}
                  </span>
                </div>

                <div className="rounded-lg border border-border bg-muted/35 p-3">
                  {isGen ? (
                    <p className="text-xs font-medium text-foreground">
                      {latest ? latest.summary : 'No run / service check logged yet'}
                    </p>
                  ) : (
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="text-2xl font-bold text-foreground">
                        {temp !== null ? `${temp.toFixed(1)}°C` : '—'}
                      </span>
                      <span className="text-[11px] text-muted-foreground">
                        {latest ? formatDate(latest.date) : 'Awaiting first check'}
                      </span>
                    </div>
                  )}
                  {latest && !isGen && (
                    <p className="mt-1 text-[11px] text-muted-foreground line-clamp-2">{latest.summary}</p>
                  )}
                </div>

                {room.description && (
                  <p className="text-[11px] text-muted-foreground">{room.description}</p>
                )}

                <div className="mt-auto flex items-center justify-between gap-2 pt-1">
                  <span className="text-[11px] text-muted-foreground">{logs.length} check(s)</span>
                  <button
                    type="button"
                    onClick={() => {
                      setLogTarget(room);
                      setLogForm({
                        tempC: isGen ? '' : isChiller ? '2' : '-18',
                        type: 'inspection',
                        powerStatus: 'ECG Grid OK',
                        notes: '',
                        cost: '0',
                        vendor: '',
                        moneyAccountId: '',
                      });
                    }}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-3 py-1.5 text-xs font-semibold text-primary-foreground hover:opacity-90 cursor-pointer"
                  >
                    <Thermometer className="size-3.5" /> {isGen ? 'Log Check / Service' : 'Log Temp / Defrost'}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Recent reading history table */}
      {allLogs.length > 0 && (
        <div className="rounded-xl border border-border bg-card overflow-hidden">
          <div className="border-b border-border px-5 py-3.5">
            <h2 className="text-sm font-bold text-foreground">Recent Cold Chain Log</h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-muted/50 text-muted-foreground">
                <tr>
                  <th className="px-4 py-2.5 font-medium">Date</th>
                  <th className="px-4 py-2.5 font-medium">Unit</th>
                  <th className="px-4 py-2.5 font-medium">Type</th>
                  <th className="px-4 py-2.5 font-medium">Reading / Notes</th>
                  <th className="px-4 py-2.5 font-medium">Recorded By</th>
                  <th className="px-4 py-2.5 font-medium text-right">Cost</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {allLogs.map((l) => (
                  <tr key={l.id} className="hover:bg-muted/25">
                    <td className="px-4 py-2.5 whitespace-nowrap">{formatDate(l.date)}</td>
                    <td className="px-4 py-2.5 font-medium text-foreground">{l.roomName}</td>
                    <td className="px-4 py-2.5 capitalize text-muted-foreground">{l.type.replace(/_/g, ' ')}</td>
                    <td className="px-4 py-2.5 text-foreground">{l.summary}</td>
                    <td className="px-4 py-2.5 text-muted-foreground">{l.recordedBy}</td>
                    <td className="px-4 py-2.5 text-right font-medium">
                      {l.cost > 0 ? formatMoney(l.cost, currency) : '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Add room modal */}
      {showAdd && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs">
          <form onSubmit={addRoom} className="w-full max-w-md rounded-2xl border border-border bg-card shadow-xl">
            <div className="flex items-center justify-between border-b border-border px-5 py-4">
              <h2 className="text-base font-bold text-foreground">Register Cold Room / Unit</h2>
              <button type="button" onClick={() => setShowAdd(false)} className="rounded p-1 hover:bg-muted cursor-pointer">
                <X className="size-4" />
              </button>
            </div>
            <div className="space-y-3 p-5 text-xs">
              <label className="block space-y-1">
                <span className="font-medium">Unit Name</span>
                <input
                  required
                  placeholder="e.g. Cold Room A (Chicken)"
                  value={roomForm.name}
                  onChange={(e) => setRoomForm({ ...roomForm, name: e.target.value })}
                  className="w-full rounded-lg border border-border bg-background px-3 py-2 text-foreground"
                />
              </label>
              <label className="block space-y-1">
                <span className="font-medium">Room / Equipment Type</span>
                <select
                  value={roomForm.roomType}
                  onChange={(e) => setRoomForm({ ...roomForm, roomType: e.target.value })}
                  className="w-full rounded-lg border border-border bg-background px-3 py-2 text-foreground"
                >
                  {COLD_STORE_ROOM_TYPES.map((t) => (
                    <option key={t} value={t}>{t}</option>
                  ))}
                </select>
              </label>
              <div className="grid grid-cols-2 gap-3">
                <label className="space-y-1">
                  <span className="font-medium">Location</span>
                  <input
                    value={roomForm.location}
                    onChange={(e) => setRoomForm({ ...roomForm, location: e.target.value })}
                    className="w-full rounded-lg border border-border bg-background px-3 py-2 text-foreground"
                  />
                </label>
                <label className="space-y-1">
                  <span className="font-medium">Capacity (Cartons/Tons)</span>
                  <input
                    placeholder="e.g. 20 tons / 1,800 ctns"
                    value={roomForm.capacity}
                    onChange={(e) => setRoomForm({ ...roomForm, capacity: e.target.value })}
                    className="w-full rounded-lg border border-border bg-background px-3 py-2 text-foreground"
                  />
                </label>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <label className="space-y-1">
                  <span className="font-medium">Power Setup</span>
                  <input
                    value={roomForm.powerSource}
                    onChange={(e) => setRoomForm({ ...roomForm, powerSource: e.target.value })}
                    className="w-full rounded-lg border border-border bg-background px-3 py-2 text-foreground"
                  />
                </label>
                <label className="space-y-1">
                  <span className="font-medium">Asset Value ({currency})</span>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={roomForm.purchaseCost}
                    onChange={(e) => setRoomForm({ ...roomForm, purchaseCost: e.target.value })}
                    className="w-full rounded-lg border border-border bg-background px-3 py-2 text-foreground"
                  />
                </label>
              </div>
            </div>
            <div className="flex justify-end gap-2 border-t border-border px-5 py-3.5">
              <button type="button" onClick={() => setShowAdd(false)} className="rounded-lg border border-border px-4 py-2 text-xs font-medium hover:bg-muted cursor-pointer">
                Cancel
              </button>
              <button type="submit" disabled={busy} className="rounded-lg bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground hover:opacity-90 cursor-pointer">
                {busy ? 'Saving…' : 'Save Unit'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Log temp / service modal */}
      {logTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs">
          <form onSubmit={recordLog} className="w-full max-w-md rounded-2xl border border-border bg-card shadow-xl">
            <div className="flex items-center justify-between border-b border-border px-5 py-4">
              <div>
                <h2 className="text-base font-bold text-foreground">Log Reading / Service</h2>
                <p className="text-xs text-muted-foreground">{logTarget.name}</p>
              </div>
              <button type="button" onClick={() => setLogTarget(null)} className="rounded p-1 hover:bg-muted cursor-pointer">
                <X className="size-4" />
              </button>
            </div>
            <div className="space-y-3 p-5 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <label className="space-y-1">
                  <span className="font-medium">Temperature (°C)</span>
                  <input
                    type="number"
                    step="0.1"
                    placeholder="-18"
                    value={logForm.tempC}
                    onChange={(e) => setLogForm({ ...logForm, tempC: e.target.value })}
                    className="w-full rounded-lg border border-border bg-background px-3 py-2 font-semibold text-foreground"
                  />
                </label>
                <label className="space-y-1">
                  <span className="font-medium">Log Type</span>
                  <select
                    value={logForm.type}
                    onChange={(e) => setLogForm({ ...logForm, type: e.target.value as typeof logForm.type })}
                    className="w-full rounded-lg border border-border bg-background px-3 py-2 text-foreground"
                  >
                    <option value="inspection">Temp / Daily Inspection</option>
                    <option value="routine_service">Defrost / Routine Service</option>
                    <option value="repair">Compressor / Repair</option>
                    <option value="upgrade">Upgrade / Gas Refill</option>
                  </select>
                </label>
              </div>
              <label className="block space-y-1">
                <span className="font-medium">Power Source Status</span>
                <select
                  value={logForm.powerStatus}
                  onChange={(e) => setLogForm({ ...logForm, powerStatus: e.target.value })}
                  className="w-full rounded-lg border border-border bg-background px-3 py-2 text-foreground"
                >
                  <option value="ECG Grid OK">ECG Grid OK</option>
                  <option value="Running on Backup Generator">Running on Backup Generator</option>
                  <option value="Power Outage / Hold Mode">Power Outage / Hold Mode</option>
                  <option value="Low Voltage Alert">Low Voltage Alert</option>
                </select>
              </label>
              <label className="block space-y-1">
                <span className="font-medium">Notes (door seal, ice buildup, action taken)</span>
                <textarea
                  rows={2}
                  value={logForm.notes}
                  onChange={(e) => setLogForm({ ...logForm, notes: e.target.value })}
                  className="w-full rounded-lg border border-border bg-background px-3 py-2 text-foreground"
                />
              </label>
              <div className="grid grid-cols-2 gap-3">
                <label className="space-y-1">
                  <span className="font-medium">Repair Cost ({currency})</span>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={logForm.cost}
                    onChange={(e) => setLogForm({ ...logForm, cost: e.target.value })}
                    className="w-full rounded-lg border border-border bg-background px-3 py-2 text-foreground"
                  />
                </label>
                <label className="space-y-1">
                  <span className="font-medium">Technician / Vendor</span>
                  <input
                    value={logForm.vendor}
                    onChange={(e) => setLogForm({ ...logForm, vendor: e.target.value })}
                    className="w-full rounded-lg border border-border bg-background px-3 py-2 text-foreground"
                  />
                </label>
              </div>
              {Number(logForm.cost) > 0 && (
                <label className="block space-y-1">
                  <span className="font-medium">Pay From Account (optional, posts expense)</span>
                  <select
                    value={logForm.moneyAccountId}
                    onChange={(e) => setLogForm({ ...logForm, moneyAccountId: e.target.value })}
                    className="w-full rounded-lg border border-border bg-background px-3 py-2 text-foreground"
                  >
                    <option value="">Log cost only (no ledger deduction)</option>
                    {accounts.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.name} ({formatMoney(a.balance, currency)})
                      </option>
                    ))}
                  </select>
                </label>
              )}
            </div>
            <div className="flex justify-end gap-2 border-t border-border px-5 py-3.5">
              <button type="button" onClick={() => setLogTarget(null)} className="rounded-lg border border-border px-4 py-2 text-xs font-medium hover:bg-muted cursor-pointer">
                Cancel
              </button>
              <button type="submit" disabled={busy} className="rounded-lg bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground hover:opacity-90 cursor-pointer">
                {busy ? 'Saving…' : 'Save Log'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* 3. COLD STORE STOCK & CARTONS (/inventory/stock when isColdStore)          */
/* -------------------------------------------------------------------------- */
export function ColdStoreStockPage() {
  const { workspace, activeBusiness, refreshWorkspace, toast, navigate } = useApp();
  const bizId = activeBusiness?.id || '';
  const currency = activeBusiness?.currency || 'GHS';
  const [search, setSearch] = useState('');
  const [lowOnly, setLowOnly] = useState(false);
  const [showAdd, setShowAdd] = useState(false);
  const [busy, setBusy] = useState(false);
  const [form, setForm] = useState({ sku: '', name: '', unit: 'carton', quantityOnHand: '0', reorderLevel: '15', unitCost: '0' });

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
      await api.createStock({
        businessId: bizId,
        sku: form.sku.trim() || `CS-${Date.now().toString().slice(-4)}`,
        name: form.name.trim(),
        unit: form.unit.trim() || 'carton',
        quantityOnHand: Math.max(0, Number(form.quantityOnHand) || 0),
        reorderLevel: Math.max(0, Number(form.reorderLevel) || 0),
        unitCost: Math.max(0, Number(form.unitCost) || 0),
      });
      toast('Frozen stock item added.', 'success');
      setShowAdd(false);
      setForm({ sku: '', name: '', unit: 'carton', quantityOnHand: '0', reorderLevel: '15', unitCost: '0' });
      await refreshWorkspace();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Failed to add item.', 'error');
    } finally {
      setBusy(false);
    }
  }

  async function loadStarterCatalog() {
    setBusy(true);
    try {
      const existing = new Set(items.map((i) => i.sku.toUpperCase()));
      let added = 0;
      for (const preset of COLD_STORE_STARTER_STOCK) {
        if (existing.has(preset.sku.toUpperCase())) continue;
        await api.createStock({ businessId: bizId, ...preset, quantityOnHand: 0 });
        added += 1;
      }
      toast(added > 0 ? `Loaded ${added} frozen stock items.` : 'Starter cold store stock already loaded.', 'success');
      await refreshWorkspace();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Failed to load starter stock.', 'error');
    } finally {
      setBusy(false);
    }
  }

  async function adjust(id: string, nextQty: number) {
    try {
      await api.updateStockQty(id, Math.max(0, nextQty));
      await refreshWorkspace();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Failed to update stock.', 'error');
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-xs font-bold uppercase tracking-wider text-sky-600 dark:text-sky-400">
            Cold Store Inventory
          </p>
          <h1 className="text-2xl font-bold tracking-tight text-foreground">
            Frozen Stock &amp; Cartons
          </h1>
          <p className="text-sm text-muted-foreground">
            Track poultry, fish, beef, pork, and ice block carton balances across your cold rooms.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            disabled={busy}
            onClick={loadStarterCatalog}
            className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-card px-3.5 py-2 text-xs font-medium hover:bg-muted cursor-pointer"
          >
            <Package className="size-3.5" /> Load Starter Cold Stock
          </button>
          <button
            type="button"
            onClick={() => navigate('/inventory/purchases')}
            className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-card px-3.5 py-2 text-xs font-medium hover:bg-muted cursor-pointer"
          >
            <Truck className="size-3.5" /> Restock / Shipments
          </button>
          <button
            type="button"
            onClick={() => setShowAdd(true)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-3.5 py-2 text-xs font-semibold text-primary-foreground hover:opacity-90 cursor-pointer"
          >
            <Plus className="size-3.5" /> Add Product
          </button>
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-4">
        <div className="rounded-xl border border-border bg-card p-4">
          <p className="text-xs text-muted-foreground">Stock Lines (SKUs)</p>
          <p className="mt-1 text-2xl font-bold text-foreground">{items.length}</p>
        </div>
        <div className="rounded-xl border border-border bg-card p-4">
          <p className="text-xs text-muted-foreground">Total Units / Cartons</p>
          <p className="mt-1 text-2xl font-bold text-foreground">
            {items.reduce((s, i) => s + i.quantityOnHand, 0).toLocaleString()}
          </p>
        </div>
        <div className="rounded-xl border border-border bg-card p-4">
          <p className="text-xs text-muted-foreground">Stock Valuation</p>
          <p className="mt-1 text-xl font-bold text-foreground">{formatMoney(totalValue, currency)}</p>
        </div>
        <button
          type="button"
          onClick={() => setLowOnly((v) => !v)}
          className={`rounded-xl border p-4 text-left cursor-pointer ${
            lowCount > 0 ? 'border-amber-500/40 bg-amber-500/10' : 'border-border bg-card'
          }`}
        >
          <p className="text-xs text-muted-foreground">Low / Reorder Alert</p>
          <p className="mt-1 text-2xl font-bold text-amber-700 dark:text-amber-300">{lowCount}</p>
        </button>
      </div>

      <div className="flex flex-wrap items-center gap-3 rounded-xl border border-border bg-card p-3">
        <div className="relative flex-1 min-w-[220px] max-w-sm">
          <Search className="pointer-events-none absolute left-2.5 top-2.5 size-3.5 text-muted-foreground" />
          <input
            placeholder="Search SKU or frozen item…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full rounded-lg border border-border bg-background py-1.5 pl-8 pr-3 text-xs text-foreground"
          />
        </div>
        <button
          type="button"
          onClick={() => setLowOnly((v) => !v)}
          className={`rounded-md px-3 py-1.5 text-xs font-medium cursor-pointer ${
            lowOnly ? 'bg-amber-500 text-white' : 'border border-border text-muted-foreground hover:bg-muted'
          }`}
        >
          {lowOnly ? 'Showing Low Stock Only' : 'Filter Low Stock'}
        </button>
      </div>

      <div className="rounded-xl border border-border bg-card overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-muted/50 text-muted-foreground">
              <tr>
                <th className="px-4 py-2.5 font-medium">SKU</th>
                <th className="px-4 py-2.5 font-medium">Product</th>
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
                    No frozen stock items found. Click &ldquo;Load Starter Cold Stock&rdquo; or add a product.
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
                          <button
                            type="button"
                            onClick={() => adjust(item.id, item.quantityOnHand - 1)}
                            className="size-6 rounded border border-border bg-background text-xs font-bold hover:bg-muted cursor-pointer"
                          >
                            −
                          </button>
                          <span className="min-w-[36px] text-center font-bold text-foreground">
                            {item.quantityOnHand}
                          </span>
                          <button
                            type="button"
                            onClick={() => adjust(item.id, item.quantityOnHand + 1)}
                            className="size-6 rounded border border-border bg-background text-xs font-bold hover:bg-muted cursor-pointer"
                          >
                            +
                          </button>
                        </div>
                      </td>
                      <td className="px-4 py-2.5 text-right font-medium">
                        {formatMoney(item.quantityOnHand * item.unitCost, currency)}
                      </td>
                      <td className="px-4 py-2.5">
                        <span
                          className={`inline-flex rounded-md border px-2 py-0.5 text-[10px] font-semibold ${
                            item.quantityOnHand === 0
                              ? 'bg-destructive/15 text-destructive border-destructive/30'
                              : low
                              ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30'
                              : 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30'
                          }`}
                        >
                          {item.quantityOnHand === 0 ? 'Out of Stock' : low ? `Low (≤${item.reorderLevel})` : 'Healthy'}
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
              <h2 className="text-base font-bold text-foreground">Add Frozen Stock Item</h2>
              <button type="button" onClick={() => setShowAdd(false)} className="rounded p-1 hover:bg-muted cursor-pointer">
                <X className="size-4" />
              </button>
            </div>
            <div className="space-y-3 p-5 text-xs">
              <div className="grid grid-cols-3 gap-3">
                <label className="space-y-1">
                  <span className="font-medium">SKU</span>
                  <input value={form.sku} onChange={(e) => setForm({ ...form, sku: e.target.value })} placeholder="CS-CHK-01" className="w-full rounded-lg border border-border bg-background px-3 py-2 text-foreground" />
                </label>
                <label className="col-span-2 space-y-1">
                  <span className="font-medium">Product Name</span>
                  <input required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Frozen Chicken Drumsticks (10kg)" className="w-full rounded-lg border border-border bg-background px-3 py-2 text-foreground" />
                </label>
              </div>
              <div className="grid grid-cols-3 gap-3">
                <label className="space-y-1">
                  <span className="font-medium">Unit</span>
                  <input value={form.unit} onChange={(e) => setForm({ ...form, unit: e.target.value })} className="w-full rounded-lg border border-border bg-background px-3 py-2 text-foreground" />
                </label>
                <label className="space-y-1">
                  <span className="font-medium">Opening Qty</span>
                  <input type="number" min="0" value={form.quantityOnHand} onChange={(e) => setForm({ ...form, quantityOnHand: e.target.value })} className="w-full rounded-lg border border-border bg-background px-3 py-2 text-foreground" />
                </label>
                <label className="space-y-1">
                  <span className="font-medium">Reorder Level</span>
                  <input type="number" min="0" value={form.reorderLevel} onChange={(e) => setForm({ ...form, reorderLevel: e.target.value })} className="w-full rounded-lg border border-border bg-background px-3 py-2 text-foreground" />
                </label>
              </div>
              <label className="block space-y-1">
                <span className="font-medium">Unit Cost ({currency})</span>
                <input type="number" min="0" step="0.01" value={form.unitCost} onChange={(e) => setForm({ ...form, unitCost: e.target.value })} className="w-full rounded-lg border border-border bg-background px-3 py-2 text-foreground" />
              </label>
            </div>
            <div className="flex justify-end gap-2 border-t border-border px-5 py-3.5">
              <button type="button" onClick={() => setShowAdd(false)} className="rounded-lg border border-border px-4 py-2 text-xs font-medium hover:bg-muted cursor-pointer">Cancel</button>
              <button type="submit" disabled={busy} className="rounded-lg bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground cursor-pointer">{busy ? 'Saving…' : 'Add Item'}</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* 4. WHOLESALE & CREDIT ACCOUNTS (/cold-store/wholesale)                     */
/* -------------------------------------------------------------------------- */
export function ColdStoreAccountsPage() {
  const { workspace, activeBusiness, refreshWorkspace, toast, navigate } = useApp();
  const bizId = activeBusiness?.id || '';
  const currency = activeBusiness?.currency || 'GHS';
  const [search, setSearch] = useState('');
  const [showAdd, setShowAdd] = useState(false);
  const [busy, setBusy] = useState(false);
  const [form, setForm] = useState({ name: '', phone: '', email: '', address: '', type: COLD_STORE_CUSTOMER_TYPES[0] as string });

  const customers = useMemo(
    () => (workspace?.customers || []).filter((c) => c.businessId === bizId),
    [workspace?.customers, bizId]
  );

  const statsByCustomer = useMemo(() => {
    const map = new Map<string, { orders: number; billed: number; owed: number }>();
    for (const inv of workspace?.invoices || []) {
      if (inv.businessId !== bizId || inv.status === 'draft') continue;
      const cur = map.get(inv.customerId) || { orders: 0, billed: 0, owed: 0 };
      cur.orders += 1;
      cur.billed += inv.total || 0;
      cur.owed += balanceDue(inv);
      map.set(inv.customerId, cur);
    }
    return map;
  }, [workspace?.invoices, bizId]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return customers.filter(
      (c) => !q || c.name.toLowerCase().includes(q) || (c.phone || '').toLowerCase().includes(q)
    );
  }, [customers, search]);

  async function addAccount(e: React.FormEvent) {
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
      toast('Wholesale buyer added.', 'success');
      setShowAdd(false);
      setForm({ name: '', phone: '', email: '', address: '', type: COLD_STORE_CUSTOMER_TYPES[0] });
      await refreshWorkspace();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Failed to create buyer.', 'error');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-xs font-bold uppercase tracking-wider text-sky-600 dark:text-sky-400">
            Trade &amp; Distribution
          </p>
          <h1 className="text-2xl font-bold tracking-tight text-foreground">
            Wholesale &amp; Credit Buyers
          </h1>
          <p className="text-sm text-muted-foreground">
            Manage market traders, restaurants, supermarkets, and distributors with live credit balances.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowAdd(true)}
          className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-3.5 py-2 text-xs font-semibold text-primary-foreground cursor-pointer"
        >
          <Plus className="size-3.5" /> Add Wholesale Buyer
        </button>
      </div>

      <div className="relative max-w-sm">
        <Search className="pointer-events-none absolute left-2.5 top-2.5 size-3.5 text-muted-foreground" />
        <input
          placeholder="Search buyer name or phone…"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="w-full rounded-lg border border-border bg-card py-1.5 pl-8 pr-3 text-xs text-foreground"
        />
      </div>

      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
        {filtered.length === 0 ? (
          <div className="col-span-full rounded-xl border border-dashed border-border bg-card p-10 text-center">
            <Users className="mx-auto size-8 text-muted-foreground" />
            <p className="mt-2 text-sm font-semibold text-foreground">No wholesale buyers found</p>
          </div>
        ) : (
          filtered.map((c) => {
            const st = statsByCustomer.get(c.id) || { orders: 0, billed: 0, owed: 0 };
            return (
              <div key={c.id} className="rounded-xl border border-border bg-card p-4 space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-bold text-foreground">{c.name}</h3>
                    <p className="text-xs text-muted-foreground flex items-center gap-1 mt-0.5">
                      <Phone className="size-3" /> {c.phone || 'No phone'}
                    </p>
                  </div>
                  <Building2 className="size-4 text-sky-500 shrink-0" />
                </div>
                <div className="grid grid-cols-3 gap-2 rounded-lg bg-muted/40 p-2.5 text-center text-[11px]">
                  <div>
                    <p className="text-muted-foreground">Orders</p>
                    <p className="font-bold text-foreground">{st.orders}</p>
                  </div>
                  <div>
                    <p className="text-muted-foreground">Billed</p>
                    <p className="font-bold text-foreground truncate">{formatMoney(st.billed, currency)}</p>
                  </div>
                  <div>
                    <p className="text-muted-foreground">Owed</p>
                    <p className={`font-bold truncate ${st.owed > 0 ? 'text-destructive' : 'text-emerald-600'}`}>
                      {formatMoney(st.owed, currency)}
                    </p>
                  </div>
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => navigate('/sales/invoices/new')}
                    className="flex-1 rounded-lg bg-primary px-3 py-1.5 text-xs font-semibold text-primary-foreground cursor-pointer"
                  >
                    New Order
                  </button>
                  <button
                    type="button"
                    onClick={() => navigate('/sales/statements')}
                    className="rounded-lg border border-border px-3 py-1.5 text-xs font-medium hover:bg-muted cursor-pointer"
                  >
                    Statement
                  </button>
                </div>
              </div>
            );
          })
        )}
      </div>

      {showAdd && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs">
          <form onSubmit={addAccount} className="w-full max-w-md rounded-2xl border border-border bg-card shadow-xl">
            <div className="flex items-center justify-between border-b border-border px-5 py-4">
              <h2 className="text-base font-bold text-foreground">Add Wholesale Buyer</h2>
              <button type="button" onClick={() => setShowAdd(false)} className="rounded p-1 hover:bg-muted cursor-pointer"><X className="size-4" /></button>
            </div>
            <div className="space-y-3 p-5 text-xs">
              <label className="block space-y-1">
                <span className="font-medium">Business / Buyer Name</span>
                <input required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className="w-full rounded-lg border border-border bg-background px-3 py-2 text-foreground" />
              </label>
              <label className="block space-y-1">
                <span className="font-medium">Account Type</span>
                <select value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value })} className="w-full rounded-lg border border-border bg-background px-3 py-2 text-foreground">
                  {COLD_STORE_CUSTOMER_TYPES.map((t) => <option key={t} value={t}>{t}</option>)}
                </select>
              </label>
              <div className="grid grid-cols-2 gap-3">
                <label className="space-y-1">
                  <span className="font-medium">Phone</span>
                  <input value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} className="w-full rounded-lg border border-border bg-background px-3 py-2 text-foreground" />
                </label>
                <label className="space-y-1">
                  <span className="font-medium">Email (optional)</span>
                  <input type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} className="w-full rounded-lg border border-border bg-background px-3 py-2 text-foreground" />
                </label>
              </div>
              <label className="block space-y-1">
                <span className="font-medium">Market / Shop Location</span>
                <input value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} className="w-full rounded-lg border border-border bg-background px-3 py-2 text-foreground" />
              </label>
            </div>
            <div className="flex justify-end gap-2 border-t border-border px-5 py-3.5">
              <button type="button" onClick={() => setShowAdd(false)} className="rounded-lg border border-border px-4 py-2 text-xs font-medium cursor-pointer">Cancel</button>
              <button type="submit" disabled={busy} className="rounded-lg bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground cursor-pointer">{busy ? 'Saving…' : 'Save Buyer'}</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* 5. SPOILAGE, THAW & SHORT-WEIGHT CLAIMS (/cold-store/claims)               */
/* -------------------------------------------------------------------------- */
export function ColdStoreClaimsPage() {
  const { workspace, activeBusiness, refreshWorkspace, toast, navigate } = useApp();
  const bizId = activeBusiness?.id || '';
  const currency = activeBusiness?.currency || 'GHS';
  const [showAdd, setShowAdd] = useState(false);
  const [busy, setBusy] = useState(false);
  const [form, setForm] = useState({ invoiceId: '', reason: COLD_STORE_CLAIM_REASONS[0] as string, detail: '' });

  const invoices = useMemo(
    () => (workspace?.invoices || []).filter((i) => i.businessId === bizId),
    [workspace?.invoices, bizId]
  );

  const claimInvoices = useMemo(
    () =>
      invoices.filter((i) =>
        /\[SPOILAGE|\[CLAIM\]|thaw|spoil|short weight|expired|damaged carton/i.test(i.notes || '')
      ),
    [invoices]
  );

  async function logClaim(e: React.FormEvent) {
    e.preventDefault();
    const target = invoices.find((i) => i.id === form.invoiceId);
    if (!target) {
      toast('Select an order invoice.', 'error');
      return;
    }
    setBusy(true);
    try {
      const stamp = `[SPOILAGE CLAIM · ${todayIso()}] ${form.reason}${form.detail.trim() ? `: ${form.detail.trim()}` : ''}`;
      const nextNotes = [target.notes, stamp].filter(Boolean).join('\n');
      await api.updateInvoice(target.id, { notes: nextNotes });
      toast('Spoilage / buyer claim recorded.', 'success');
      setShowAdd(false);
      setForm({ invoiceId: '', reason: COLD_STORE_CLAIM_REASONS[0], detail: '' });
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
      await api.updateInvoice(inv.id, {
        notes: `${inv.notes || ''}\n[RESOLVED · ${todayIso()}]`,
      });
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
          <p className="text-xs font-bold uppercase tracking-wider text-sky-600 dark:text-sky-400">
            Quality &amp; Cold Chain
          </p>
          <h1 className="text-2xl font-bold tracking-tight text-foreground">
            Spoilage &amp; Buyer Claims
          </h1>
          <p className="text-sm text-muted-foreground">
            Record thawed cartons, short weights, expiry issues, and route approved buyer refunds straight to Cashout.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowAdd(true)}
          className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-3.5 py-2 text-xs font-semibold text-primary-foreground cursor-pointer"
        >
          <Plus className="size-3.5" /> Log Claim / Spoilage
        </button>
      </div>

      <div className="space-y-2.5">
        {claimInvoices.length === 0 ? (
          <div className="rounded-xl border border-dashed border-border bg-card p-10 text-center">
            <ShieldAlert className="mx-auto size-8 text-muted-foreground" />
            <p className="mt-2 text-sm font-semibold text-foreground">No spoilage or buyer claims logged</p>
          </div>
        ) : (
          claimInvoices.map((inv) => {
            const resolved = /\[RESOLVED/i.test(inv.notes || '');
            return (
              <div key={inv.id} className="flex flex-wrap items-start justify-between gap-3 rounded-xl border border-border bg-card p-4">
                <div className="space-y-1 flex-1 min-w-[220px]">
                  <div className="flex items-center gap-2">
                    <button type="button" onClick={() => navigate(`/sales/invoices/${inv.id}`)} className="text-sm font-bold text-primary hover:underline cursor-pointer">
                      {inv.invoiceNumber}
                    </button>
                    <span className={`rounded-md border px-2 py-0.5 text-[10px] font-semibold ${resolved ? 'bg-emerald-500/15 text-emerald-700 border-emerald-500/30' : 'bg-amber-500/15 text-amber-700 border-amber-500/30'}`}>
                      {resolved ? 'Resolved' : 'Open Claim'}
                    </span>
                  </div>
                  <p className="text-xs font-medium text-foreground">{inv.customerName} · {formatMoney(inv.total, currency)}</p>
                  <p className="whitespace-pre-line text-[11px] text-muted-foreground">{inv.notes}</p>
                </div>
                <div className="flex flex-wrap gap-2">
                  {!resolved && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => resolveClaim(inv)}
                      className="inline-flex items-center gap-1 rounded-lg border border-emerald-500/40 px-3 py-1.5 text-xs font-medium text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/10 cursor-pointer"
                    >
                      <CheckCircle2 className="size-3.5" /> Resolve
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() =>
                      navigate(
                        `/cold-store/cashout?type=spoilage_refund&recipient=${encodeURIComponent(inv.customerName)}&ref=${encodeURIComponent(inv.invoiceNumber)}`
                      )
                    }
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
              <h2 className="text-base font-bold text-foreground">Log Spoilage / Claim</h2>
              <button type="button" onClick={() => setShowAdd(false)} className="rounded p-1 hover:bg-muted cursor-pointer"><X className="size-4" /></button>
            </div>
            <div className="space-y-3 p-5 text-xs">
              <label className="block space-y-1">
                <span className="font-medium">Order Invoice</span>
                <select required value={form.invoiceId} onChange={(e) => setForm({ ...form, invoiceId: e.target.value })} className="w-full rounded-lg border border-border bg-background px-3 py-2 text-foreground">
                  <option value="">Select order…</option>
                  {invoices.map((i) => (
                    <option key={i.id} value={i.id}>{i.invoiceNumber} — {i.customerName}</option>
                  ))}
                </select>
              </label>
              <label className="block space-y-1">
                <span className="font-medium">Claim Reason</span>
                <select value={form.reason} onChange={(e) => setForm({ ...form, reason: e.target.value })} className="w-full rounded-lg border border-border bg-background px-3 py-2 text-foreground">
                  {COLD_STORE_CLAIM_REASONS.map((r) => <option key={r} value={r}>{r}</option>)}
                </select>
              </label>
              <label className="block space-y-1">
                <span className="font-medium">Cartons / Weight / Details</span>
                <textarea rows={3} value={form.detail} onChange={(e) => setForm({ ...form, detail: e.target.value })} placeholder="e.g. 2 cartons chicken thighs soft upon opening…" className="w-full rounded-lg border border-border bg-background px-3 py-2 text-foreground" />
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
/* 6. COLD STORE CASHOUT & PETTY CASH (/cold-store/cashout)                   */
/* -------------------------------------------------------------------------- */
export function ColdStoreCashoutPage() {
  const { workspace, activeBusiness, user, refreshWorkspace, toast } = useApp();
  const bizId = activeBusiness?.id || '';
  const currency = activeBusiness?.currency || 'GHS';
  const params = useMemo(() => new URLSearchParams(window.location.search), []);

  const accounts = useMemo(
    () => (workspace?.moneyAccounts || []).filter((m) => m.businessId === bizId && m.status !== 'inactive'),
    [workspace?.moneyAccounts, bizId]
  );

  const initialType = COLD_STORE_CASHOUT_TYPES.find((t) => t.key === params.get('type')) || COLD_STORE_CASHOUT_TYPES[0];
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

  const activeType = COLD_STORE_CASHOUT_TYPES.find((t) => t.key === selectedTypeKey) || COLD_STORE_CASHOUT_TYPES[0];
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
          <p className="text-xs font-bold uppercase tracking-wider text-sky-600 dark:text-sky-400">
            Cold Store Treasury
          </p>
          <h1 className="text-2xl font-bold tracking-tight text-foreground">
            Cashout &amp; Petty Cash
          </h1>
          <p className="text-sm text-muted-foreground">
            Record ECG top-ups, generator diesel, offloading wages, van fuel, repairs, and buyer refunds with printable vouchers.
          </p>
        </div>
        <div className="rounded-xl border border-border bg-card px-4 py-2.5 text-right">
          <p className="text-[11px] text-muted-foreground">Cashouts Today</p>
          <p className="text-lg font-bold text-foreground">{formatMoney(totalToday, currency)}</p>
        </div>
      </div>

      {/* Accounts strip */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {accounts.map((acc) => (
          <button
            key={acc.id}
            type="button"
            onClick={() => setMoneyAccountId(acc.id)}
            className={`rounded-xl border p-4 text-left cursor-pointer transition ${
              moneyAccountId === acc.id
                ? 'border-primary bg-primary/5 ring-1 ring-primary/30'
                : 'border-border bg-card hover:bg-muted/40'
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
          <h2 className="text-sm font-bold text-foreground">New Cold Store Cashout</h2>
          <div className="grid grid-cols-2 gap-1.5">
            {COLD_STORE_CASHOUT_TYPES.map((t) => (
              <button
                key={t.key}
                type="button"
                onClick={() => setSelectedTypeKey(t.key)}
                className={`rounded-lg border px-2.5 py-2 text-left text-[11px] font-medium cursor-pointer transition ${
                  selectedTypeKey === t.key
                    ? 'border-primary bg-primary/10 text-primary font-semibold'
                    : 'border-border text-muted-foreground hover:bg-muted'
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
              <input
                type="number"
                step="0.01"
                min="0.01"
                required
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                className="w-full rounded-lg border border-border bg-background px-3 py-2 font-bold text-foreground"
              />
            </label>
            <label className="space-y-1">
              <span className="font-medium">Date</span>
              <input
                type="date"
                required
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="w-full rounded-lg border border-border bg-background px-3 py-2 text-foreground"
              />
            </label>
          </div>
          {exceedsBalance && (
            <div className="flex items-start gap-2 rounded-lg border border-amber-500/40 bg-amber-500/10 p-2.5 text-[11px] text-amber-800 dark:text-amber-300">
              <AlertTriangle className="size-4 shrink-0 mt-0.5" />
              <span>Amount exceeds current balance in {selectedAccount?.name}. Recording will push the balance negative.</span>
            </div>
          )}
          <div className="grid grid-cols-2 gap-3 text-xs">
            <label className="space-y-1">
              <span className="font-medium">Paid To (Recipient)</span>
              <input
                placeholder="Crew lead, ECG, driver…"
                value={recipient}
                onChange={(e) => setRecipient(e.target.value)}
                className="w-full rounded-lg border border-border bg-background px-3 py-2 text-foreground"
              />
            </label>
            <label className="space-y-1">
              <span className="font-medium">Reference / Invoice #</span>
              <input
                placeholder="Optional ref"
                value={reference}
                onChange={(e) => setReference(e.target.value)}
                className="w-full rounded-lg border border-border bg-background px-3 py-2 text-foreground"
              />
            </label>
          </div>
          <label className="block space-y-1 text-xs">
            <span className="font-medium">Purpose / Details</span>
            <textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="e.g. 50L diesel for standby gen"
              className="w-full rounded-lg border border-border bg-background px-3 py-2 text-foreground"
            />
          </label>
          <button
            type="submit"
            disabled={busy || accounts.length === 0}
            className="w-full rounded-lg bg-primary py-2.5 text-xs font-semibold text-primary-foreground hover:opacity-90 disabled:opacity-50 cursor-pointer"
          >
            {busy ? 'Recording…' : 'Record Cashout & Print Voucher'}
          </button>
        </form>

        <div className="lg:col-span-3 rounded-xl border border-border bg-card overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-4 py-3">
            <h2 className="text-sm font-bold text-foreground">Cashout History ({cashouts.length})</h2>
            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-2 size-3.5 text-muted-foreground" />
              <input
                placeholder="Search cashouts…"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="rounded-lg border border-border bg-background py-1.5 pl-8 pr-3 text-xs text-foreground"
              />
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
                    <td colSpan={5} className="px-4 py-8 text-center text-muted-foreground">
                      No cashouts recorded yet for this Cold Store.
                    </td>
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
                            <button
                              type="button"
                              onClick={() => setVoucher(exp)}
                              className="rounded border border-border p-1.5 hover:bg-muted cursor-pointer"
                              title="Print voucher"
                            >
                              <Printer className="size-3.5" />
                            </button>
                            {user?.role === 'ceo' && (
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => deleteCashout(exp)}
                                className="rounded border border-destructive/30 p-1.5 text-destructive hover:bg-destructive/10 cursor-pointer"
                                title="Reverse / Delete"
                              >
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

      {/* Printable Voucher Modal */}
      {voucher && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs">
          <div className="w-full max-w-md rounded-2xl border border-border bg-card shadow-xl overflow-hidden">
            <div className="p-6 space-y-4 text-xs">
              <div className="text-center border-b border-dashed border-border pb-3">
                <p className="text-[11px] font-bold uppercase tracking-wider text-sky-600">Cold Store Cashout Voucher</p>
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
