import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Lock,
  Plus,
  Printer,
  RotateCcw,
  Save,
  Search,
  Truck,
  Users,
  X,
  XCircle,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { api } from '../lib/api';
import { formatDateTime, formatMoney } from '../lib/format';
import { WATER_DELIVERY_STATUSES, canSetWaterSellingPrice } from '../lib/sachetWaterConfig';
import { getInvoiceCollectibleBalance } from '../lib/writtenOffDebt';
import type {
  WaterDeliveryOrder,
  WaterDeliveryStatus,
  WaterDistributor,
  WaterReturnRecord,
} from '../types/ggap';

function deliveryStatusMeta(status: WaterDeliveryStatus) {
  return (
    WATER_DELIVERY_STATUSES.find((s) => s.key === status) || {
      key: status,
      label: status,
      tone: 'text-muted-foreground',
    }
  );
}

function canInspectReturns(role?: string) {
  return role === 'ceo' || role === 'business_manager' || role === 'supervisor';
}

export function WaterDeliveriesPage() {
  const { activeBusiness, workspace, refreshWorkspace, toast, navigate } = useApp();
  const businessId = activeBusiness?.id || '';

  const deliveries = useMemo(
    () =>
      (workspace?.waterDeliveries || [])
        .filter((d) => d.businessId === businessId)
        .sort((a, b) => (b.dispatchDate || b.createdAt).localeCompare(a.dispatchDate || a.createdAt)),
    [workspace?.waterDeliveries, businessId]
  );
  const customers = useMemo(
    () => (workspace?.customers || []).filter((c) => c.businessId === businessId),
    [workspace?.customers, businessId]
  );
  const invoices = useMemo(
    () =>
      (workspace?.invoices || []).filter(
        (i) => i.businessId === businessId && i.status !== 'draft' && i.status !== 'written_off'
      ),
    [workspace?.invoices, businessId]
  );
  const products = useMemo(
    () => (workspace?.waterProducts || []).filter((p) => p.businessId === businessId),
    [workspace?.waterProducts, businessId]
  );
  const employees = useMemo(
    () => (workspace?.employees || []).filter((e) => e.businessId === businessId),
    [workspace?.employees, businessId]
  );

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [createOpen, setCreateOpen] = useState(false);
  const [updating, setUpdating] = useState<WaterDeliveryOrder | null>(null);
  const [noteOrder, setNoteOrder] = useState<WaterDeliveryOrder | null>(null);
  const [saving, setSaving] = useState(false);

  const [form, setForm] = useState({
    invoiceId: '',
    customerId: '',
    customerName: '',
    deliveryLocation: '',
    productId: '',
    quantityDispatchedBags: '',
    vehicleLabel: '',
    driverName: '',
    dispatchDate: new Date().toISOString().slice(0, 10),
    expectedDeliveryDate: '',
    deliveryCharges: '0',
    status: 'pending' as WaterDeliveryStatus,
    notes: '',
  });

  const [updForm, setUpdForm] = useState({
    status: 'dispatched' as WaterDeliveryStatus,
    quantityDeliveredBags: '0',
    returnedBags: '0',
    vehicleLabel: '',
    driverName: '',
    actualDeliveryDate: '',
    deliveryCharges: '0',
    customerSignatureNote: '',
    notes: '',
  });

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return deliveries.filter((d) => {
      if (statusFilter !== 'all' && d.status !== statusFilter) return false;
      if (!q) return true;
      return `${d.deliveryNumber} ${d.customerName} ${d.invoiceNumber || ''} ${d.driverName || ''} ${d.deliveryLocation}`
        .toLowerCase()
        .includes(q);
    });
  }, [deliveries, search, statusFilter]);

  const driverStats = useMemo(() => {
    const map = new Map<string, { driver: string; trips: number; delivered: number; returned: number }>();
    for (const d of deliveries) {
      const name = d.driverName?.trim() || 'Unassigned';
      const entry = map.get(name) || { driver: name, trips: 0, delivered: 0, returned: 0 };
      entry.trips += 1;
      entry.delivered += Number(d.quantityDeliveredBags || 0);
      entry.returned += Number(d.returnedBags || 0);
      map.set(name, entry);
    }
    return Array.from(map.values()).sort((a, b) => b.delivered - a.delivered);
  }, [deliveries]);

  function openCreate() {
    const defProd = products.find((p) => p.isDefault) || products[0];
    setForm({
      invoiceId: '',
      customerId: '',
      customerName: '',
      deliveryLocation: '',
      productId: defProd?.id || '',
      quantityDispatchedBags: '',
      vehicleLabel: '',
      driverName: '',
      dispatchDate: new Date().toISOString().slice(0, 10),
      expectedDeliveryDate: '',
      deliveryCharges: '0',
      status: 'pending',
      notes: '',
    });
    setCreateOpen(true);
  }

  function openUpdate(d: WaterDeliveryOrder) {
    setUpdating(d);
    setUpdForm({
      status: d.status,
      quantityDeliveredBags: String(d.quantityDeliveredBags || 0),
      returnedBags: String(d.returnedBags || 0),
      vehicleLabel: d.vehicleLabel || '',
      driverName: d.driverName || '',
      actualDeliveryDate: d.actualDeliveryDate || new Date().toISOString().slice(0, 10),
      deliveryCharges: String(d.deliveryCharges || 0),
      customerSignatureNote: d.customerSignatureNote || '',
      notes: d.notes || '',
    });
  }

  async function submitCreate(e: React.FormEvent) {
    e.preventDefault();
    if (!businessId) return;
    setSaving(true);
    try {
      const created = await api.createWaterDelivery({
        businessId,
        invoiceId: form.invoiceId || undefined,
        customerId: form.customerId || undefined,
        customerName: form.customerName,
        deliveryLocation: form.deliveryLocation,
        productId: form.productId || undefined,
        quantityDispatchedBags: Number(form.quantityDispatchedBags || 0),
        vehicleLabel: form.vehicleLabel,
        driverName: form.driverName,
        dispatchDate: form.dispatchDate,
        expectedDeliveryDate: form.expectedDeliveryDate || undefined,
        deliveryCharges: Number(form.deliveryCharges || 0),
        status: form.status,
        notes: form.notes,
      });
      toast(`Delivery order ${created.deliveryNumber} created.`);
      setCreateOpen(false);
      await refreshWorkspace();
    } catch (err) {
      toast((err as Error).message || 'Could not create delivery order.', 'error');
    } finally {
      setSaving(false);
    }
  }

  async function submitUpdate(e: React.FormEvent) {
    e.preventDefault();
    if (!updating) return;
    setSaving(true);
    try {
      await api.updateWaterDelivery(updating.id, {
        status: updForm.status,
        quantityDeliveredBags: Number(updForm.quantityDeliveredBags || 0),
        returnedBags: Number(updForm.returnedBags || 0),
        vehicleLabel: updForm.vehicleLabel,
        driverName: updForm.driverName,
        actualDeliveryDate: updForm.actualDeliveryDate,
        deliveryCharges: Number(updForm.deliveryCharges || 0),
        customerSignatureNote: updForm.customerSignatureNote,
        notes: updForm.notes,
      });
      toast(`Delivery ${updating.deliveryNumber} updated.`);
      setUpdating(null);
      await refreshWorkspace();
    } catch (err) {
      toast((err as Error).message || 'Could not update delivery order.', 'error');
    } finally {
      setSaving(false);
    }
  }

  if (!activeBusiness) {
    return (
      <div className="rounded-xl border border-border bg-card p-6 text-sm text-muted-foreground">
        Select a Sachet Water business unit to manage deliveries.
      </div>
    );
  }

  const awaiting = deliveries.filter((d) => d.status === 'pending' || d.status === 'ready_for_dispatch').length;
  const inTransit = deliveries.filter((d) => d.status === 'dispatched' || d.status === 'in_transit').length;
  const delivered = deliveries.filter((d) => d.status === 'delivered' || d.status === 'partially_delivered').length;
  const returnedBags = deliveries.reduce((s, d) => s + Number(d.returnedBags || 0), 0);
  const deliveryCharges = deliveries.reduce((s, d) => s + Number(d.deliveryCharges || 0), 0);

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="flex items-center gap-2 text-xl font-bold text-foreground">
            <Truck className="h-5 w-5 text-sky-600 dark:text-sky-400" />
            Delivery & Distribution
          </h1>
          <p className="text-xs text-muted-foreground">
            Dispatch orders linked to invoices (without double stock deduction), driver tracking,
            delivery confirmations, and printable delivery notes.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => navigate('/water/returns')}
            className="rounded-lg border border-border bg-card px-3 py-2 text-xs font-medium hover:bg-muted cursor-pointer"
          >
            Returns & Damaged
          </button>
          <button
            type="button"
            onClick={openCreate}
            className="inline-flex items-center gap-1.5 rounded-lg bg-sky-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-sky-700 cursor-pointer"
          >
            <Plus className="h-3.5 w-3.5" />
            New Delivery Order
          </button>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
        <div className="rounded-lg border border-border bg-card p-3.5">
          <div className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">Awaiting Dispatch</div>
          <div className="mt-1 text-lg font-bold tabular-nums text-amber-600 dark:text-amber-400">{awaiting}</div>
        </div>
        <div className="rounded-lg border border-border bg-card p-3.5">
          <div className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">In Transit</div>
          <div className="mt-1 text-lg font-bold tabular-nums text-sky-700 dark:text-sky-300">{inTransit}</div>
        </div>
        <div className="rounded-lg border border-border bg-card p-3.5">
          <div className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">Delivered</div>
          <div className="mt-1 text-lg font-bold tabular-nums text-emerald-700 dark:text-emerald-400">{delivered}</div>
        </div>
        <div className="rounded-lg border border-border bg-card p-3.5">
          <div className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">Returned Bags</div>
          <div className="mt-1 text-lg font-bold tabular-nums text-rose-600 dark:text-rose-400">{returnedBags}</div>
        </div>
        <div className="rounded-lg border border-border bg-card p-3.5">
          <div className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">Delivery Expenses</div>
          <div className="mt-1 text-lg font-bold tabular-nums">{formatMoney(deliveryCharges)}</div>
        </div>
      </div>

      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative flex-1 max-w-sm">
          <Search className="pointer-events-none absolute left-3 top-2.5 h-3.5 w-3.5 text-muted-foreground" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search delivery #, customer, invoice, driver..."
            className="h-9 w-full rounded-lg border border-input bg-card pl-8 pr-3 text-xs"
          />
        </div>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="h-9 rounded-lg border border-input bg-card px-3 text-xs"
        >
          <option value="all">All Statuses</option>
          {WATER_DELIVERY_STATUSES.map((s) => (
            <option key={s.key} value={s.key}>
              {s.label}
            </option>
          ))}
        </select>
      </div>

      <div className="rounded-xl border border-border bg-card overflow-hidden">
        {filtered.length === 0 ? (
          <div className="p-8 text-center text-xs text-muted-foreground">
            {deliveries.length === 0
              ? 'No delivery orders yet. Create one directly or link it to a sales invoice.'
              : 'No delivery orders match your filter.'}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-border bg-muted/40 text-muted-foreground">
                  <th className="px-4 py-2.5 font-medium">Delivery # / Date</th>
                  <th className="px-3 py-2.5 font-medium">Customer / Location</th>
                  <th className="px-3 py-2.5 font-medium">Invoice</th>
                  <th className="px-3 py-2.5 text-right font-medium">Dispatched / Delivered</th>
                  <th className="px-3 py-2.5 font-medium">Driver / Vehicle</th>
                  <th className="px-3 py-2.5 font-medium">Status</th>
                  <th className="px-4 py-2.5 text-right font-medium">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/70">
                {filtered.map((d) => {
                  const sm = deliveryStatusMeta(d.status);
                  return (
                    <tr key={d.id} className="hover:bg-muted/20">
                      <td className="px-4 py-2.5">
                        <div className="font-semibold text-sky-700 dark:text-sky-300">{d.deliveryNumber}</div>
                        <div className="text-[11px] text-muted-foreground">{d.dispatchDate}</div>
                      </td>
                      <td className="px-3 py-2.5">
                        <div className="font-medium text-foreground">{d.customerName}</div>
                        <div className="text-[11px] text-muted-foreground">{d.deliveryLocation || '—'}</div>
                      </td>
                      <td className="px-3 py-2.5 text-muted-foreground">{d.invoiceNumber || '—'}</td>
                      <td className="px-3 py-2.5 text-right tabular-nums">
                        <span className="font-semibold">{d.quantityDispatchedBags}</span> /{' '}
                        <span className="text-emerald-700 dark:text-emerald-400">{d.quantityDeliveredBags}</span> bags
                        {d.returnedBags > 0 && (
                          <div className="text-[11px] text-rose-600 dark:text-rose-400">
                            {d.returnedBags} returned
                          </div>
                        )}
                      </td>
                      <td className="px-3 py-2.5 text-[11px]">
                        <div className="font-medium text-foreground">{d.driverName || 'Unassigned'}</div>
                        <div className="text-muted-foreground">{d.vehicleLabel || '—'}</div>
                      </td>
                      <td className="px-3 py-2.5">
                        <span className={`font-semibold ${sm.tone}`}>{sm.label}</span>
                      </td>
                      <td className="px-4 py-2.5 text-right whitespace-nowrap">
                        <div className="inline-flex gap-1.5">
                          <button
                            type="button"
                            onClick={() => openUpdate(d)}
                            className="rounded-md border border-border px-2 py-1 text-[11px] font-medium hover:bg-muted cursor-pointer"
                          >
                            Update
                          </button>
                          <button
                            type="button"
                            onClick={() => setNoteOrder(d)}
                            className="rounded-md border border-border px-2 py-1 text-[11px] font-medium hover:bg-muted cursor-pointer"
                          >
                            Note
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Driver Performance Summary */}
      {driverStats.length > 0 && (
        <div className="rounded-xl border border-border bg-card overflow-hidden">
          <div className="border-b border-border px-4 py-3 text-sm font-bold text-foreground">
            Driver Performance Summary
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-border bg-muted/40 text-muted-foreground">
                  <th className="px-4 py-2 font-medium">Driver</th>
                  <th className="px-3 py-2 text-right font-medium">Trips</th>
                  <th className="px-3 py-2 text-right font-medium">Delivered Bags</th>
                  <th className="px-4 py-2 text-right font-medium">Returned Bags</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/70">
                {driverStats.map((dr) => (
                  <tr key={dr.driver}>
                    <td className="px-4 py-2 font-medium">{dr.driver}</td>
                    <td className="px-3 py-2 text-right tabular-nums">{dr.trips}</td>
                    <td className="px-3 py-2 text-right tabular-nums text-emerald-700 dark:text-emerald-400">
                      {dr.delivered.toLocaleString()}
                    </td>
                    <td className="px-4 py-2 text-right tabular-nums text-rose-600 dark:text-rose-400">
                      {dr.returned.toLocaleString()}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Create Delivery Order Modal */}
      {createOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <form
            onSubmit={submitCreate}
            className="w-full max-w-lg rounded-xl border border-border bg-card p-5 shadow-lg space-y-4 max-h-[92vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between border-b border-border pb-3">
              <h3 className="text-sm font-bold text-foreground">New Delivery / Dispatch Order</h3>
              <button
                type="button"
                onClick={() => setCreateOpen(false)}
                className="rounded p-1 text-muted-foreground hover:bg-muted cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 text-xs">
              <label className="sm:col-span-2 space-y-1">
                <span className="font-medium">Link to Invoice (Optional — prevents double stock deduction)</span>
                <select
                  value={form.invoiceId}
                  onChange={(e) => {
                    const inv = invoices.find((i) => i.id === e.target.value);
                    const cust = inv ? customers.find((c) => c.id === inv.customerId) : undefined;
                    setForm((f) => ({
                      ...f,
                      invoiceId: e.target.value,
                      customerId: inv?.customerId || f.customerId,
                      customerName: inv?.customerName || f.customerName,
                      deliveryLocation: cust?.address || f.deliveryLocation,
                    }));
                  }}
                  className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm"
                >
                  <option value="">Standalone dispatch (not linked)</option>
                  {invoices.map((i) => (
                    <option key={i.id} value={i.id}>
                      {i.invoiceNumber} — {i.customerName} ({formatMoney(i.total)})
                    </option>
                  ))}
                </select>
              </label>
              <label className="space-y-1">
                <span className="font-medium">Customer</span>
                <select
                  value={form.customerId}
                  onChange={(e) => {
                    const c = customers.find((x) => x.id === e.target.value);
                    setForm((f) => ({
                      ...f,
                      customerId: e.target.value,
                      customerName: c?.name || f.customerName,
                      deliveryLocation: c?.address || f.deliveryLocation,
                    }));
                  }}
                  className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm"
                >
                  <option value="">Select or type below</option>
                  {customers.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </label>
              <label className="space-y-1">
                <span className="font-medium">Customer Name</span>
                <input
                  required
                  value={form.customerName}
                  onChange={(e) => setForm((f) => ({ ...f, customerName: e.target.value }))}
                  className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm"
                />
              </label>
              <label className="sm:col-span-2 space-y-1">
                <span className="font-medium">Delivery Location</span>
                <input
                  value={form.deliveryLocation}
                  onChange={(e) => setForm((f) => ({ ...f, deliveryLocation: e.target.value }))}
                  placeholder="Town, shop, or landmark"
                  className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm"
                />
              </label>
              <label className="space-y-1">
                <span className="font-medium">Product</span>
                <select
                  value={form.productId}
                  onChange={(e) => setForm((f) => ({ ...f, productId: e.target.value }))}
                  className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm"
                >
                  <option value="">Select product</option>
                  {products.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} ({p.sachetsPerBag}/bag)
                    </option>
                  ))}
                </select>
              </label>
              <label className="space-y-1">
                <span className="font-medium">Quantity Dispatched (Bags)</span>
                <input
                  type="number"
                  min={1}
                  required
                  value={form.quantityDispatchedBags}
                  onChange={(e) => setForm((f) => ({ ...f, quantityDispatchedBags: e.target.value }))}
                  className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm tabular-nums"
                />
              </label>
              <label className="space-y-1">
                <span className="font-medium">Driver</span>
                <input
                  list="water-drivers-list"
                  value={form.driverName}
                  onChange={(e) => setForm((f) => ({ ...f, driverName: e.target.value }))}
                  placeholder="Driver name"
                  className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm"
                />
                <datalist id="water-drivers-list">
                  {employees.map((e) => (
                    <option key={e.id} value={e.fullName} />
                  ))}
                </datalist>
              </label>
              <label className="space-y-1">
                <span className="font-medium">Vehicle / Tricycle</span>
                <input
                  value={form.vehicleLabel}
                  onChange={(e) => setForm((f) => ({ ...f, vehicleLabel: e.target.value }))}
                  placeholder="e.g., GT-4521-24"
                  className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm"
                />
              </label>
              <label className="space-y-1">
                <span className="font-medium">Dispatch Date</span>
                <input
                  type="date"
                  required
                  value={form.dispatchDate}
                  onChange={(e) => setForm((f) => ({ ...f, dispatchDate: e.target.value }))}
                  className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm"
                />
              </label>
              <label className="space-y-1">
                <span className="font-medium">Delivery Charge / Cost (GHS)</span>
                <input
                  type="number"
                  min={0}
                  step="0.01"
                  value={form.deliveryCharges}
                  onChange={(e) => setForm((f) => ({ ...f, deliveryCharges: e.target.value }))}
                  className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm tabular-nums"
                />
              </label>
              <label className="sm:col-span-2 space-y-1">
                <span className="font-medium">Status</span>
                <select
                  value={form.status}
                  onChange={(e) => setForm((f) => ({ ...f, status: e.target.value as WaterDeliveryStatus }))}
                  className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm"
                >
                  {WATER_DELIVERY_STATUSES.map((s) => (
                    <option key={s.key} value={s.key}>
                      {s.label}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <div className="flex justify-end gap-2 border-t border-border pt-3">
              <button
                type="button"
                onClick={() => setCreateOpen(false)}
                className="rounded-lg border border-border px-3.5 py-2 text-xs font-medium hover:bg-muted cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="inline-flex items-center gap-1.5 rounded-lg bg-sky-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-sky-700 disabled:opacity-60 cursor-pointer"
              >
                <Save className="h-3.5 w-3.5" />
                {saving ? 'Creating...' : 'Create Delivery Order'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Update Delivery Modal */}
      {updating && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <form
            onSubmit={submitUpdate}
            className="w-full max-w-md rounded-xl border border-border bg-card p-5 shadow-lg space-y-4"
          >
            <div className="flex items-center justify-between border-b border-border pb-3">
              <h3 className="text-sm font-bold text-foreground">Update {updating.deliveryNumber}</h3>
              <button
                type="button"
                onClick={() => setUpdating(null)}
                className="rounded p-1 text-muted-foreground hover:bg-muted cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-3 text-xs">
              <label className="col-span-2 space-y-1">
                <span className="font-medium">Status</span>
                <select
                  value={updForm.status}
                  onChange={(e) => setUpdForm((f) => ({ ...f, status: e.target.value as WaterDeliveryStatus }))}
                  className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm"
                >
                  {WATER_DELIVERY_STATUSES.map((s) => (
                    <option key={s.key} value={s.key}>
                      {s.label}
                    </option>
                  ))}
                </select>
              </label>
              <label className="space-y-1">
                <span className="font-medium">Delivered Bags</span>
                <input
                  type="number"
                  min={0}
                  max={updating.quantityDispatchedBags}
                  value={updForm.quantityDeliveredBags}
                  onChange={(e) => setUpdForm((f) => ({ ...f, quantityDeliveredBags: e.target.value }))}
                  className="h-9 w-full rounded-md border border-input bg-background px-2.5 text-sm tabular-nums"
                />
              </label>
              <label className="space-y-1">
                <span className="font-medium">Returned Bags</span>
                <input
                  type="number"
                  min={0}
                  max={updating.quantityDispatchedBags}
                  value={updForm.returnedBags}
                  onChange={(e) => setUpdForm((f) => ({ ...f, returnedBags: e.target.value }))}
                  className="h-9 w-full rounded-md border border-input bg-background px-2.5 text-sm tabular-nums"
                />
              </label>
              <label className="space-y-1">
                <span className="font-medium">Driver</span>
                <input
                  value={updForm.driverName}
                  onChange={(e) => setUpdForm((f) => ({ ...f, driverName: e.target.value }))}
                  className="h-9 w-full rounded-md border border-input bg-background px-2.5 text-sm"
                />
              </label>
              <label className="space-y-1">
                <span className="font-medium">Delivery Date</span>
                <input
                  type="date"
                  value={updForm.actualDeliveryDate}
                  onChange={(e) => setUpdForm((f) => ({ ...f, actualDeliveryDate: e.target.value }))}
                  className="h-9 w-full rounded-md border border-input bg-background px-2.5 text-sm"
                />
              </label>
              <label className="col-span-2 space-y-1">
                <span className="font-medium">Customer Signature / Receiver Note</span>
                <input
                  value={updForm.customerSignatureNote}
                  onChange={(e) => setUpdForm((f) => ({ ...f, customerSignatureNote: e.target.value }))}
                  placeholder="Received by..."
                  className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm"
                />
              </label>
            </div>
            <div className="flex justify-end gap-2 border-t border-border pt-3">
              <button
                type="button"
                onClick={() => setUpdating(null)}
                className="rounded-lg border border-border px-3.5 py-2 text-xs font-medium hover:bg-muted cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="inline-flex items-center gap-1.5 rounded-lg bg-sky-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-sky-700 disabled:opacity-60 cursor-pointer"
              >
                <Save className="h-3.5 w-3.5" />
                {saving ? 'Saving...' : 'Save Update'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Printable Delivery Note / Waybill */}
      {noteOrder && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-lg rounded-xl border border-border bg-card p-6 shadow-lg space-y-4">
            <div className="flex items-start justify-between border-b border-border pb-3">
              <div>
                <div className="text-[11px] font-semibold uppercase tracking-wider text-sky-700 dark:text-sky-300">
                  Delivery Note / Waybill
                </div>
                <h3 className="text-lg font-bold text-foreground">{noteOrder.deliveryNumber}</h3>
                <p className="text-xs text-muted-foreground">{activeBusiness.name}</p>
              </div>
              <div className="flex gap-2 print:hidden">
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="inline-flex items-center gap-1 rounded-md border border-border px-2.5 py-1.5 text-xs font-medium hover:bg-muted cursor-pointer"
                >
                  <Printer className="h-3.5 w-3.5" /> Print
                </button>
                <button
                  type="button"
                  onClick={() => setNoteOrder(null)}
                  className="rounded p-1 text-muted-foreground hover:bg-muted cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3 text-xs">
              <div>
                <div className="text-muted-foreground">Customer</div>
                <div className="font-semibold">{noteOrder.customerName}</div>
              </div>
              <div>
                <div className="text-muted-foreground">Location</div>
                <div className="font-semibold">{noteOrder.deliveryLocation || '—'}</div>
              </div>
              <div>
                <div className="text-muted-foreground">Dispatch Date</div>
                <div className="font-semibold">{noteOrder.dispatchDate}</div>
              </div>
              <div>
                <div className="text-muted-foreground">Invoice Ref</div>
                <div className="font-semibold">{noteOrder.invoiceNumber || 'Standalone'}</div>
              </div>
              <div>
                <div className="text-muted-foreground">Driver / Vehicle</div>
                <div className="font-semibold">
                  {noteOrder.driverName || '—'} / {noteOrder.vehicleLabel || '—'}
                </div>
              </div>
              <div>
                <div className="text-muted-foreground">Product & Quantity</div>
                <div className="font-semibold tabular-nums">
                  {noteOrder.quantityDispatchedBags} bags {noteOrder.productName || ''}
                </div>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-6 border-t border-border pt-6 text-[11px] text-muted-foreground">
              <div className="border-t border-dashed border-border pt-1">Dispatched By Signature</div>
              <div className="border-t border-dashed border-border pt-1">
                Received By ({noteOrder.customerSignatureNote || 'Name & Sign'})
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export function WaterDistributorsPage() {
  const { activeBusiness, workspace, refreshWorkspace, toast, user, navigate } = useApp();
  const businessId = activeBusiness?.id || '';
  const canSetTerms = canSetWaterSellingPrice(user?.role);

  const distributors = useMemo(
    () => (workspace?.waterDistributors || []).filter((d) => d.businessId === businessId),
    [workspace?.waterDistributors, businessId]
  );
  const customers = useMemo(
    () => (workspace?.customers || []).filter((c) => c.businessId === businessId),
    [workspace?.customers, businessId]
  );
  const invoices = useMemo(
    () =>
      (workspace?.invoices || []).filter(
        (i) => i.businessId === businessId && i.status !== 'draft' && i.status !== 'written_off'
      ),
    [workspace?.invoices, businessId]
  );

  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<WaterDistributor | null>(null);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({
    customerId: '',
    territory: '',
    community: '',
    district: '',
    creditLimit: '0',
    discountPercent: '0',
    commissionPercent: '0',
    status: 'active' as 'active' | 'inactive',
    notes: '',
  });

  function openAdd() {
    setEditing(null);
    setForm({
      customerId: '',
      territory: '',
      community: '',
      district: '',
      creditLimit: '0',
      discountPercent: '0',
      commissionPercent: '0',
      status: 'active',
      notes: '',
    });
    setOpen(true);
  }

  function openEdit(d: WaterDistributor) {
    setEditing(d);
    setForm({
      customerId: d.customerId,
      territory: d.territory,
      community: d.community || '',
      district: d.district || '',
      creditLimit: String(d.creditLimit || 0),
      discountPercent: String(d.discountPercent || 0),
      commissionPercent: String(d.commissionPercent || 0),
      status: d.status,
      notes: d.notes || '',
    });
    setOpen(true);
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!businessId) return;
    setSaving(true);
    try {
      const payload: Record<string, unknown> = {
        businessId,
        territory: form.territory,
        community: form.community,
        district: form.district,
        status: form.status,
        notes: form.notes,
      };
      if (canSetTerms) {
        payload.creditLimit = Number(form.creditLimit || 0);
        payload.discountPercent = Number(form.discountPercent || 0);
        payload.commissionPercent = Number(form.commissionPercent || 0);
      }
      if (editing) {
        await api.updateWaterDistributor(editing.id, payload);
        toast('Distributor updated.');
      } else {
        await api.createWaterDistributor({ ...payload, customerId: form.customerId });
        toast('Distributor registered.');
      }
      setOpen(false);
      await refreshWorkspace();
    } catch (err) {
      toast((err as Error).message || 'Could not save distributor.', 'error');
    } finally {
      setSaving(false);
    }
  }

  const balanceByCustomer = useMemo(() => {
    const map = new Map<string, { sales: number; owed: number }>();
    for (const inv of invoices) {
      const cur = map.get(inv.customerId) || { sales: 0, owed: 0 };
      cur.sales += Number(inv.total || 0);
      cur.owed += getInvoiceCollectibleBalance(inv);
      map.set(inv.customerId, cur);
    }
    return map;
  }, [invoices]);

  if (!activeBusiness) {
    return (
      <div className="rounded-xl border border-border bg-card p-6 text-sm text-muted-foreground">
        Select a Sachet Water business unit to manage distributors.
      </div>
    );
  }

  const totalOwed = distributors.reduce(
    (s, d) => s + (balanceByCustomer.get(d.customerId)?.owed || 0),
    0
  );

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="flex items-center gap-2 text-xl font-bold text-foreground">
            <Users className="h-5 w-5 text-sky-600 dark:text-sky-400" />
            Distributors & Territories
          </h1>
          <p className="text-xs text-muted-foreground">
            Assign sales territories, credit limits, discounts, and commissions linked to customer
            accounts.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => navigate('/sales/customers')}
            className="rounded-lg border border-border bg-card px-3 py-2 text-xs font-medium hover:bg-muted cursor-pointer"
          >
            All Customers
          </button>
          <button
            type="button"
            onClick={openAdd}
            disabled={customers.length === 0}
            className="inline-flex items-center gap-1.5 rounded-lg bg-sky-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-sky-700 disabled:opacity-50 cursor-pointer"
          >
            <Plus className="h-3.5 w-3.5" />
            Add Distributor
          </button>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rounded-lg border border-border bg-card p-3.5">
          <div className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">Distributors</div>
          <div className="mt-1 text-lg font-bold tabular-nums">{distributors.length}</div>
        </div>
        <div className="rounded-lg border border-border bg-card p-3.5">
          <div className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">Active</div>
          <div className="mt-1 text-lg font-bold tabular-nums text-emerald-700 dark:text-emerald-400">
            {distributors.filter((d) => d.status === 'active').length}
          </div>
        </div>
        <div className="rounded-lg border border-border bg-card p-3.5">
          <div className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">Territories</div>
          <div className="mt-1 text-lg font-bold tabular-nums">
            {new Set(distributors.map((d) => d.territory).filter(Boolean)).size}
          </div>
        </div>
        <div className="rounded-lg border border-border bg-card p-3.5">
          <div className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">Outstanding Balance</div>
          <div className="mt-1 text-lg font-bold tabular-nums text-rose-600 dark:text-rose-400">
            {formatMoney(totalOwed)}
          </div>
        </div>
      </div>

      <div className="rounded-xl border border-border bg-card overflow-hidden">
        {distributors.length === 0 ? (
          <div className="p-8 text-center text-xs text-muted-foreground">
            {customers.length === 0
              ? 'Add customers first under Customers & Buyers, then assign them as distributors.'
              : 'No distributors registered yet. Click Add Distributor to get started.'}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-border bg-muted/40 text-muted-foreground">
                  <th className="px-4 py-2.5 font-medium">Distributor</th>
                  <th className="px-3 py-2.5 font-medium">Territory / District</th>
                  <th className="px-3 py-2.5 text-right font-medium">Credit Limit</th>
                  <th className="px-3 py-2.5 text-right font-medium">Disc. / Comm.</th>
                  <th className="px-3 py-2.5 text-right font-medium">Sales / Owed</th>
                  <th className="px-3 py-2.5 font-medium">Status</th>
                  <th className="px-4 py-2.5 text-right font-medium">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/70">
                {distributors.map((d) => {
                  const stats = balanceByCustomer.get(d.customerId) || { sales: 0, owed: 0 };
                  const overLimit = d.creditLimit > 0 && stats.owed > d.creditLimit;
                  return (
                    <tr key={d.id} className="hover:bg-muted/20">
                      <td className="px-4 py-2.5 font-semibold text-foreground">{d.customerName}</td>
                      <td className="px-3 py-2.5">
                        <div>{d.territory || 'General'}</div>
                        {(d.community || d.district) && (
                          <div className="text-[11px] text-muted-foreground">
                            {[d.community, d.district].filter(Boolean).join(', ')}
                          </div>
                        )}
                      </td>
                      <td className="px-3 py-2.5 text-right tabular-nums">{formatMoney(d.creditLimit)}</td>
                      <td className="px-3 py-2.5 text-right tabular-nums text-muted-foreground">
                        {d.discountPercent}% / {d.commissionPercent}%
                      </td>
                      <td className="px-3 py-2.5 text-right tabular-nums">
                        <div>{formatMoney(stats.sales)}</div>
                        <div className={`text-[11px] ${overLimit ? 'font-semibold text-rose-600 dark:text-rose-400' : 'text-muted-foreground'}`}>
                          Owed: {formatMoney(stats.owed)}
                        </div>
                      </td>
                      <td className="px-3 py-2.5 capitalize">{d.status}</td>
                      <td className="px-4 py-2.5 text-right">
                        <button
                          type="button"
                          onClick={() => openEdit(d)}
                          className="rounded-md border border-border px-2.5 py-1 text-[11px] font-medium hover:bg-muted cursor-pointer"
                        >
                          Edit
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <form
            onSubmit={submit}
            className="w-full max-w-md rounded-xl border border-border bg-card p-5 shadow-lg space-y-4"
          >
            <div className="flex items-center justify-between border-b border-border pb-3">
              <h3 className="text-sm font-bold text-foreground">
                {editing ? `Edit ${editing.customerName}` : 'Register Distributor'}
              </h3>
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="rounded p-1 text-muted-foreground hover:bg-muted cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-3 text-xs">
              {!editing && (
                <label className="col-span-2 space-y-1">
                  <span className="font-medium">Customer Account</span>
                  <select
                    required
                    value={form.customerId}
                    onChange={(e) => setForm((f) => ({ ...f, customerId: e.target.value }))}
                    className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm"
                  >
                    <option value="">Select customer...</option>
                    {customers.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              <label className="col-span-2 space-y-1">
                <span className="font-medium">Territory / Route</span>
                <input
                  required
                  value={form.territory}
                  onChange={(e) => setForm((f) => ({ ...f, territory: e.target.value }))}
                  placeholder="e.g., Tema East Route"
                  className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm"
                />
              </label>
              <label className="space-y-1">
                <span className="font-medium">Community</span>
                <input
                  value={form.community}
                  onChange={(e) => setForm((f) => ({ ...f, community: e.target.value }))}
                  className="h-9 w-full rounded-md border border-input bg-background px-2.5 text-sm"
                />
              </label>
              <label className="space-y-1">
                <span className="font-medium">District</span>
                <input
                  value={form.district}
                  onChange={(e) => setForm((f) => ({ ...f, district: e.target.value }))}
                  className="h-9 w-full rounded-md border border-input bg-background px-2.5 text-sm"
                />
              </label>
              <div className="col-span-2 rounded-lg border border-sky-200/80 bg-sky-50/50 p-3 dark:border-sky-900/60 dark:bg-sky-950/20 space-y-2">
                <div className="flex items-center gap-1.5 text-[11px] font-semibold text-sky-900 dark:text-sky-200">
                  {!canSetTerms && <Lock className="h-3 w-3" />}
                  Commercial Terms (CEO & Manager Only)
                </div>
                <div className="grid grid-cols-3 gap-2">
                  <label className="space-y-1">
                    <span>Credit Limit</span>
                    <input
                      type="number"
                      min={0}
                      disabled={!canSetTerms}
                      value={form.creditLimit}
                      onChange={(e) => setForm((f) => ({ ...f, creditLimit: e.target.value }))}
                      className="h-8 w-full rounded border border-input bg-background px-2 text-xs tabular-nums disabled:opacity-60"
                    />
                  </label>
                  <label className="space-y-1">
                    <span>Discount %</span>
                    <input
                      type="number"
                      min={0}
                      max={100}
                      step="0.5"
                      disabled={!canSetTerms}
                      value={form.discountPercent}
                      onChange={(e) => setForm((f) => ({ ...f, discountPercent: e.target.value }))}
                      className="h-8 w-full rounded border border-input bg-background px-2 text-xs tabular-nums disabled:opacity-60"
                    />
                  </label>
                  <label className="space-y-1">
                    <span>Commission %</span>
                    <input
                      type="number"
                      min={0}
                      max={100}
                      step="0.5"
                      disabled={!canSetTerms}
                      value={form.commissionPercent}
                      onChange={(e) => setForm((f) => ({ ...f, commissionPercent: e.target.value }))}
                      className="h-8 w-full rounded border border-input bg-background px-2 text-xs tabular-nums disabled:opacity-60"
                    />
                  </label>
                </div>
              </div>
              <label className="col-span-2 space-y-1">
                <span className="font-medium">Status</span>
                <select
                  value={form.status}
                  onChange={(e) => setForm((f) => ({ ...f, status: e.target.value as 'active' | 'inactive' }))}
                  className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm"
                >
                  <option value="active">Active</option>
                  <option value="inactive">Inactive</option>
                </select>
              </label>
            </div>
            <div className="flex justify-end gap-2 border-t border-border pt-3">
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="rounded-lg border border-border px-3.5 py-2 text-xs font-medium hover:bg-muted cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="inline-flex items-center gap-1.5 rounded-lg bg-sky-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-sky-700 disabled:opacity-60 cursor-pointer"
              >
                <Save className="h-3.5 w-3.5" />
                {saving ? 'Saving...' : 'Save Distributor'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

export function WaterReturnsPage() {
  const { activeBusiness, workspace, refreshWorkspace, toast, user, navigate } = useApp();
  const businessId = activeBusiness?.id || '';
  const canInspect = canInspectReturns(user?.role);

  const returns = useMemo(
    () =>
      (workspace?.waterReturns || [])
        .filter((r) => r.businessId === businessId)
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    [workspace?.waterReturns, businessId]
  );
  const products = useMemo(
    () => (workspace?.waterProducts || []).filter((p) => p.businessId === businessId),
    [workspace?.waterProducts, businessId]
  );
  const deliveries = useMemo(
    () => (workspace?.waterDeliveries || []).filter((d) => d.businessId === businessId),
    [workspace?.waterDeliveries, businessId]
  );

  const [open, setOpen] = useState(false);
  const [inspecting, setInspecting] = useState<WaterReturnRecord | null>(null);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({
    deliveryId: '',
    customerName: '',
    productId: '',
    returnedBags: '',
    saleableBags: '0',
    damagedBags: '0',
    reason: '',
    notes: '',
  });
  const [insForm, setInsForm] = useState({
    saleableBags: '0',
    damagedBags: '0',
    status: 'approved_saleable' as 'approved_saleable' | 'damaged' | 'rejected',
    notes: '',
  });

  function openNew() {
    const defProd = products.find((p) => p.isDefault) || products[0];
    setForm({
      deliveryId: '',
      customerName: '',
      productId: defProd?.id || '',
      returnedBags: '',
      saleableBags: '0',
      damagedBags: '0',
      reason: '',
      notes: '',
    });
    setOpen(true);
  }

  function openInspect(r: WaterReturnRecord) {
    setInspecting(r);
    setInsForm({
      saleableBags: String(r.saleableBags || 0),
      damagedBags: String(r.damagedBags || 0),
      status: 'approved_saleable',
      notes: r.notes || '',
    });
  }

  async function submitNew(e: React.FormEvent) {
    e.preventDefault();
    if (!businessId) return;
    setSaving(true);
    try {
      await api.createWaterReturn({
        businessId,
        deliveryId: form.deliveryId || undefined,
        customerName: form.customerName,
        productId: form.productId,
        returnedBags: Number(form.returnedBags || 0),
        saleableBags: Number(form.saleableBags || 0),
        damagedBags: Number(form.damagedBags || 0),
        reason: form.reason,
        notes: form.notes,
      });
      toast('Return logged for inspection.');
      setOpen(false);
      await refreshWorkspace();
    } catch (err) {
      toast((err as Error).message || 'Could not log return.', 'error');
    } finally {
      setSaving(false);
    }
  }

  async function submitInspect(e: React.FormEvent) {
    e.preventDefault();
    if (!inspecting) return;
    setSaving(true);
    try {
      await api.updateWaterReturn(inspecting.id, {
        status: insForm.status,
        saleableBags: Number(insForm.saleableBags || 0),
        damagedBags: Number(insForm.damagedBags || 0),
        notes: insForm.notes,
      });
      toast('Return inspection saved.');
      setInspecting(null);
      await refreshWorkspace();
    } catch (err) {
      toast((err as Error).message || 'Could not update return.', 'error');
    } finally {
      setSaving(false);
    }
  }

  if (!activeBusiness) {
    return (
      <div className="rounded-xl border border-border bg-card p-6 text-sm text-muted-foreground">
        Select a Sachet Water business unit to view returns.
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="flex items-center gap-2 text-xl font-bold text-foreground">
            <RotateCcw className="h-5 w-5 text-sky-600 dark:text-sky-400" />
            Returns & Damaged Products
          </h1>
          <p className="text-xs text-muted-foreground">
            Separate saleable returns from damaged bags. Only approved saleable returns are
            restocked into finished goods inventory.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => navigate('/water/deliveries')}
            className="rounded-lg border border-border bg-card px-3 py-2 text-xs font-medium hover:bg-muted cursor-pointer"
          >
            Deliveries
          </button>
          <button
            type="button"
            onClick={openNew}
            disabled={products.length === 0}
            className="inline-flex items-center gap-1.5 rounded-lg bg-sky-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-sky-700 disabled:opacity-50 cursor-pointer"
          >
            <Plus className="h-3.5 w-3.5" />
            Log Return
          </button>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rounded-lg border border-border bg-card p-3.5">
          <div className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">Return Records</div>
          <div className="mt-1 text-lg font-bold tabular-nums">{returns.length}</div>
        </div>
        <div className="rounded-lg border border-border bg-card p-3.5">
          <div className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">Total Returned</div>
          <div className="mt-1 text-lg font-bold tabular-nums">
            {returns.reduce((s, r) => s + Number(r.returnedBags || 0), 0)} bags
          </div>
        </div>
        <div className="rounded-lg border border-border bg-card p-3.5">
          <div className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">Saleable Restocked</div>
          <div className="mt-1 text-lg font-bold tabular-nums text-emerald-700 dark:text-emerald-400">
            {returns.filter((r) => r.restockedToFinishedGoods).reduce((s, r) => s + Number(r.saleableBags || 0), 0)}
          </div>
        </div>
        <div className="rounded-lg border border-border bg-card p-3.5">
          <div className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">Damaged Bags</div>
          <div className="mt-1 text-lg font-bold tabular-nums text-rose-600 dark:text-rose-400">
            {returns.reduce((s, r) => s + Number(r.damagedBags || 0), 0)}
          </div>
        </div>
      </div>

      <div className="rounded-xl border border-border bg-card overflow-hidden">
        {returns.length === 0 ? (
          <div className="p-8 text-center text-xs text-muted-foreground">
            No returned water bags logged yet.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-border bg-muted/40 text-muted-foreground">
                  <th className="px-4 py-2.5 font-medium">Date / Customer</th>
                  <th className="px-3 py-2.5 font-medium">Product</th>
                  <th className="px-3 py-2.5 text-right font-medium">Returned</th>
                  <th className="px-3 py-2.5 text-right font-medium">Saleable / Damaged</th>
                  <th className="px-3 py-2.5 font-medium">Reason</th>
                  <th className="px-3 py-2.5 font-medium">Status</th>
                  <th className="px-4 py-2.5 text-right font-medium">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/70">
                {returns.map((r) => (
                  <tr key={r.id} className="hover:bg-muted/20">
                    <td className="px-4 py-2.5">
                      <div className="font-semibold text-foreground">{r.customerName}</div>
                      <div className="text-[11px] text-muted-foreground">{formatDateTime(r.createdAt)}</div>
                    </td>
                    <td className="px-3 py-2.5">{r.productName}</td>
                    <td className="px-3 py-2.5 text-right tabular-nums font-semibold">{r.returnedBags}</td>
                    <td className="px-3 py-2.5 text-right tabular-nums">
                      <span className="text-emerald-700 dark:text-emerald-400">{r.saleableBags}</span> /{' '}
                      <span className="text-rose-600 dark:text-rose-400">{r.damagedBags}</span>
                    </td>
                    <td className="px-3 py-2.5 text-muted-foreground">{r.reason}</td>
                    <td className="px-3 py-2.5 capitalize font-medium">{r.status.replace(/_/g, ' ')}</td>
                    <td className="px-4 py-2.5 text-right">
                      {canInspect && r.status === 'pending_inspection' ? (
                        <button
                          type="button"
                          onClick={() => openInspect(r)}
                          className="rounded-md bg-sky-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-sky-700 cursor-pointer"
                        >
                          Inspect
                        </button>
                      ) : (
                        <span className="text-[11px] text-muted-foreground">
                          {r.inspectedBy || 'Pending'}
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <form
            onSubmit={submitNew}
            className="w-full max-w-md rounded-xl border border-border bg-card p-5 shadow-lg space-y-4"
          >
            <div className="flex items-center justify-between border-b border-border pb-3">
              <h3 className="text-sm font-bold text-foreground">Log Returned Water Bags</h3>
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="rounded p-1 text-muted-foreground hover:bg-muted cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-3 text-xs">
              <label className="col-span-2 space-y-1">
                <span className="font-medium">Linked Delivery (Optional)</span>
                <select
                  value={form.deliveryId}
                  onChange={(e) => {
                    const dl = deliveries.find((d) => d.id === e.target.value);
                    setForm((f) => ({
                      ...f,
                      deliveryId: e.target.value,
                      customerName: dl?.customerName || f.customerName,
                      productId: dl?.productId || f.productId,
                    }));
                  }}
                  className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm"
                >
                  <option value="">Not linked</option>
                  {deliveries.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.deliveryNumber} — {d.customerName}
                    </option>
                  ))}
                </select>
              </label>
              <label className="col-span-2 space-y-1">
                <span className="font-medium">Customer Name</span>
                <input
                  required
                  value={form.customerName}
                  onChange={(e) => setForm((f) => ({ ...f, customerName: e.target.value }))}
                  className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm"
                />
              </label>
              <label className="col-span-2 space-y-1">
                <span className="font-medium">Product</span>
                <select
                  required
                  value={form.productId}
                  onChange={(e) => setForm((f) => ({ ...f, productId: e.target.value }))}
                  className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm"
                >
                  {products.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </label>
              <label className="col-span-2 space-y-1">
                <span className="font-medium">Total Returned Bags</span>
                <input
                  type="number"
                  min={1}
                  required
                  value={form.returnedBags}
                  onChange={(e) => setForm((f) => ({ ...f, returnedBags: e.target.value }))}
                  className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm tabular-nums"
                />
              </label>
              <label className="space-y-1">
                <span className="font-medium">Saleable (Est.)</span>
                <input
                  type="number"
                  min={0}
                  value={form.saleableBags}
                  onChange={(e) => setForm((f) => ({ ...f, saleableBags: e.target.value }))}
                  className="h-9 w-full rounded-md border border-input bg-background px-2.5 text-sm tabular-nums"
                />
              </label>
              <label className="space-y-1">
                <span className="font-medium">Damaged (Est.)</span>
                <input
                  type="number"
                  min={0}
                  value={form.damagedBags}
                  onChange={(e) => setForm((f) => ({ ...f, damagedBags: e.target.value }))}
                  className="h-9 w-full rounded-md border border-input bg-background px-2.5 text-sm tabular-nums"
                />
              </label>
              <label className="col-span-2 space-y-1">
                <span className="font-medium">Reason for Return</span>
                <input
                  required
                  value={form.reason}
                  onChange={(e) => setForm((f) => ({ ...f, reason: e.target.value }))}
                  placeholder="e.g., Burst bags, excess delivery"
                  className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm"
                />
              </label>
            </div>
            <div className="flex justify-end gap-2 border-t border-border pt-3">
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="rounded-lg border border-border px-3.5 py-2 text-xs font-medium hover:bg-muted cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="inline-flex items-center gap-1.5 rounded-lg bg-sky-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-sky-700 disabled:opacity-60 cursor-pointer"
              >
                <Save className="h-3.5 w-3.5" />
                {saving ? 'Logging...' : 'Log Return'}
              </button>
            </div>
          </form>
        </div>
      )}

      {inspecting && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <form
            onSubmit={submitInspect}
            className="w-full max-w-md rounded-xl border border-border bg-card p-5 shadow-lg space-y-4"
          >
            <div className="flex items-center justify-between border-b border-border pb-3">
              <h3 className="text-sm font-bold text-foreground">
                Inspect Return — {inspecting.customerName}
              </h3>
              <button
                type="button"
                onClick={() => setInspecting(null)}
                className="rounded p-1 text-muted-foreground hover:bg-muted cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <p className="text-xs text-muted-foreground">
              {inspecting.returnedBags} bags returned ({inspecting.productName}). Only approved
              saleable bags will be added back to finished goods stock.
            </p>
            <div className="grid grid-cols-2 gap-3 text-xs">
              <label className="space-y-1">
                <span className="font-medium">Saleable Bags</span>
                <input
                  type="number"
                  min={0}
                  max={inspecting.returnedBags}
                  value={insForm.saleableBags}
                  onChange={(e) => setInsForm((f) => ({ ...f, saleableBags: e.target.value }))}
                  className="h-9 w-full rounded-md border border-input bg-background px-2.5 text-sm tabular-nums"
                />
              </label>
              <label className="space-y-1">
                <span className="font-medium">Damaged Bags</span>
                <input
                  type="number"
                  min={0}
                  max={inspecting.returnedBags}
                  value={insForm.damagedBags}
                  onChange={(e) => setInsForm((f) => ({ ...f, damagedBags: e.target.value }))}
                  className="h-9 w-full rounded-md border border-input bg-background px-2.5 text-sm tabular-nums"
                />
              </label>
              <label className="col-span-2 space-y-1">
                <span className="font-medium">Decision</span>
                <select
                  value={insForm.status}
                  onChange={(e) =>
                    setInsForm((f) => ({
                      ...f,
                      status: e.target.value as 'approved_saleable' | 'damaged' | 'rejected',
                    }))
                  }
                  className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm"
                >
                  <option value="approved_saleable">Approve & Restock Saleable Bags</option>
                  <option value="damaged">Mark Damaged (Do Not Restock)</option>
                  <option value="rejected">Reject Return</option>
                </select>
              </label>
            </div>
            <div className="flex justify-end gap-2 border-t border-border pt-3">
              <button
                type="button"
                onClick={() => setInspecting(null)}
                className="rounded-lg border border-border px-3.5 py-2 text-xs font-medium hover:bg-muted cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-60 cursor-pointer"
              >
                {insForm.status === 'approved_saleable' ? (
                  <CheckCircle2 className="h-3.5 w-3.5" />
                ) : (
                  <XCircle className="h-3.5 w-3.5" />
                )}
                {saving ? 'Saving...' : 'Confirm Inspection'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
