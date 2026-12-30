import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  Building2,
  Droplets,
  Eye,
  Lock,
  Package,
  Pencil,
  Plus,
  Search,
  Send,
  ShieldCheck,
  Trash2,
  Truck,
  Users,
  X,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { api } from '../lib/api';
import { formatDate, formatMoney } from '../lib/format';
import {
  WATER_CUSTOMER_CATEGORIES,
  WATER_INVENTORY_CATEGORIES,
  canSetWaterSellingPrice,
} from '../lib/sachetWaterConfig';
import type { CatalogItem, Customer, PriceSampleItem, Supplier } from '../types/ggap';
import { ConfirmDialog } from './UiPrimitives';

const round2 = (n: number) => Math.round((Number(n) || 0) * 100) / 100;

/* ============================================================================
   1. SACHET WATER CUSTOMERS & BUYERS (/sales/customers)
   ============================================================================ */
export function WaterCustomersPage() {
  const { workspace, activeBusiness, navigate, refreshWorkspace, toast } = useApp();
  const bizId = activeBusiness?.id || '';
  const currency = activeBusiness?.currency || 'GHS';

  const customers = useMemo(
    () => (workspace?.customers || []).filter((c) => c.businessId === bizId),
    [workspace?.customers, bizId]
  );

  const distributors = useMemo(
    () => (workspace?.waterDistributors || []).filter((d) => d.businessId === bizId),
    [workspace?.waterDistributors, bizId]
  );
  const distributorByCustId = useMemo(
    () => new Map(distributors.map((d) => [d.customerId, d])),
    [distributors]
  );

  const [search, setSearch] = useState('');
  const [catFilter, setCatFilter] = useState('all');
  const [modalOpen, setModalOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<Customer | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [editing, setEditing] = useState<Customer | null>(null);
  const [busy, setBusy] = useState(false);

  const [form, setForm] = useState({
    name: '',
    customerType: 'Retailer',
    partyType: 'individual' as 'individual' | 'organization',
    contactPerson: '',
    phone: '',
    email: '',
    address: '',
    ghanaPostGps: '',
    debtLimit: '',
  });

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return customers.filter((c) => {
      if (catFilter !== 'all' && (c.customerType || 'Individual') !== catFilter) return false;
      if (!q) return true;
      return `${c.name} ${c.phone} ${c.email} ${c.address} ${c.customerType || ''}`
        .toLowerCase()
        .includes(q);
    });
  }, [customers, search, catFilter]);

  const stats = useMemo(() => {
    let totalDebt = 0;
    let totalCredit = 0;
    let bulkCount = 0;
    for (const c of customers) {
      totalDebt += Number(c.balance || 0);
      totalCredit += Number(c.creditBalance || 0);
      if (/distributor|wholesaler|school|church|corporate|restaurant/i.test(c.customerType || '')) {
        bulkCount += 1;
      }
    }
    return {
      total: customers.length,
      bulkCount,
      totalDebt: round2(totalDebt),
      totalCredit: round2(totalCredit),
    };
  }, [customers]);

  function openCreate() {
    setEditing(null);
    setForm({
      name: '',
      customerType: 'Retailer',
      partyType: 'individual',
      contactPerson: '',
      phone: '',
      email: '',
      address: '',
      ghanaPostGps: '',
      debtLimit: '',
    });
    setModalOpen(true);
  }

  function openEdit(c: Customer) {
    setEditing(c);
    setForm({
      name: c.name || '',
      customerType: c.customerType || 'Retailer',
      partyType: c.partyType || 'individual',
      contactPerson: c.contactPerson || '',
      phone: c.phone || '',
      email: c.email || '',
      address: c.address || '',
      ghanaPostGps: c.ghanaPostGps || '',
      debtLimit: c.debtLimit ? String(c.debtLimit) : '',
    });
    setModalOpen(true);
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    if (!bizId || !form.name.trim()) {
      toast('Customer name is required.', 'error');
      return;
    }
    setBusy(true);
    try {
      const payload = {
        businessId: bizId,
        name: form.name.trim(),
        customerType: form.customerType,
        partyType: form.partyType,
        contactPerson: form.contactPerson.trim(),
        phone: form.phone.trim(),
        email: form.email.trim(),
        address: form.address.trim(),
        ghanaPostGps: form.ghanaPostGps.trim(),
        debtLimit: form.debtLimit ? Number(form.debtLimit) : undefined,
      };
      if (editing) {
        await api.updateCustomer(editing.id, payload);
        toast('Customer updated.');
      } else {
        await api.createCustomer(payload);
        toast('Customer added to Sachet Water unit.');
      }
      setModalOpen(false);
      await refreshWorkspace();
    } catch (err) {
      toast((err as Error).message || 'Could not save customer.', 'error');
    } finally {
      setBusy(false);
    }
  }

  function handleDelete(c: Customer) {
    setDeleteTarget(c);
  }

  async function confirmDeleteCustomer() {
    if (!deleteTarget) return;
    setDeleteBusy(true);
    try {
      await api.deleteCustomer(deleteTarget.id);
      setDeleteTarget(null);
      toast('Customer deleted.');
      await refreshWorkspace();
    } catch (err) {
      toast((err as Error).message || 'Could not delete customer.', 'error');
    } finally {
      setDeleteBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex items-center gap-1.5 text-xs font-medium text-sky-700 dark:text-sky-400">
            <Droplets className="h-3.5 w-3.5" />
            Sachet Water Production &amp; Distribution
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-foreground">
            Customers &amp; Buyers
          </h1>
          <p className="text-sm text-muted-foreground">
            Manage retailers, wholesalers, distributors, schools, churches, restaurants, and direct water buyers.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => navigate('/water/distributors')}
            className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-card px-3 py-2 text-xs font-medium text-foreground hover:bg-muted cursor-pointer"
          >
            <Users className="h-3.5 w-3.5 text-sky-600 dark:text-sky-400" />
            Distributor Terms ({distributors.length})
          </button>
          <button
            type="button"
            onClick={openCreate}
            className="inline-flex items-center gap-1.5 rounded-lg bg-sky-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-sky-700 cursor-pointer"
          >
            <Plus className="h-3.5 w-3.5" />
            Add Customer
          </button>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rounded-xl border border-border bg-card p-4">
          <p className="text-xs text-muted-foreground">Total Customers</p>
          <p className="mt-1 text-2xl font-bold tabular-nums text-foreground">{stats.total}</p>
        </div>
        <div className="rounded-xl border border-border bg-card p-4">
          <p className="text-xs text-muted-foreground">Bulk / Distributor / Institutional</p>
          <p className="mt-1 text-2xl font-bold tabular-nums text-sky-700 dark:text-sky-400">
            {stats.bulkCount}
          </p>
        </div>
        <div className="rounded-xl border border-border bg-card p-4">
          <p className="text-xs text-muted-foreground">Total Credit Owed</p>
          <p className="mt-1 text-xl font-bold tabular-nums text-rose-700 dark:text-rose-400">
            {formatMoney(stats.totalDebt, currency)}
          </p>
        </div>
        <div className="rounded-xl border border-border bg-card p-4">
          <p className="text-xs text-muted-foreground">Customer Credit Balance</p>
          <p className="mt-1 text-xl font-bold tabular-nums text-emerald-700 dark:text-emerald-400">
            {formatMoney(stats.totalCredit, currency)}
          </p>
        </div>
      </div>

      <div className="rounded-xl border border-border bg-card overflow-hidden">
        <div className="flex flex-col gap-3 border-b border-border p-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="relative flex-1 max-w-sm">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search buyer name, phone, area..."
              className="w-full rounded-lg border border-border bg-background py-2 pl-9 pr-3 text-xs text-foreground focus:border-sky-500 focus:outline-none"
            />
          </div>
          <select
            value={catFilter}
            onChange={(e) => setCatFilter(e.target.value)}
            className="rounded-lg border border-border bg-background px-3 py-2 text-xs text-foreground focus:border-sky-500 focus:outline-none"
          >
            <option value="all">All Buyer Categories</option>
            {WATER_CUSTOMER_CATEGORIES.map((cat) => (
              <option key={cat} value={cat}>
                {cat}
              </option>
            ))}
          </select>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-border bg-muted/40 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
              <tr>
                <th className="px-4 py-3">Customer</th>
                <th className="px-4 py-3">Category</th>
                <th className="px-4 py-3">Phone / Contact</th>
                <th className="px-4 py-3">Delivery Area</th>
                <th className="px-4 py-3 text-right">Credit Limit</th>
                <th className="px-4 py-3 text-right">Balance Owed</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-10 text-center text-sm text-muted-foreground">
                    No customers yet. Add your first sachet water retailer, wholesaler, or distributor.
                  </td>
                </tr>
              ) : (
                filtered.map((c) => {
                  const dist = distributorByCustId.get(c.id);
                  return (
                    <tr key={c.id} className="hover:bg-muted/20">
                      <td className="px-4 py-3">
                        <div className="font-semibold text-foreground">{c.name}</div>
                        {dist && (
                          <div className="text-[11px] text-sky-700 dark:text-sky-400">
                            Distributor · {dist.territory || 'Active route'}
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3 text-muted-foreground">
                        {c.customerType || 'Individual'}
                      </td>
                      <td className="px-4 py-3">
                        <div className="tabular-nums text-foreground">{c.phone || '—'}</div>
                        {c.contactPerson && (
                          <div className="text-[11px] text-muted-foreground">{c.contactPerson}</div>
                        )}
                      </td>
                      <td className="px-4 py-3 text-muted-foreground">
                        {c.address || c.ghanaPostGps || '—'}
                      </td>
                      <td className="px-4 py-3 text-right tabular-nums text-muted-foreground">
                        {c.debtLimit ? formatMoney(c.debtLimit, currency) : '—'}
                      </td>
                      <td className="px-4 py-3 text-right tabular-nums font-semibold">
                        <span
                          className={
                            Number(c.balance || 0) > 0
                              ? 'text-rose-700 dark:text-rose-400'
                              : 'text-emerald-700 dark:text-emerald-400'
                          }
                        >
                          {formatMoney(c.balance || 0, currency)}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right whitespace-nowrap space-x-1.5">
                        <button
                          type="button"
                          onClick={() => navigate(`/sales/statements?customer=${encodeURIComponent(c.id)}`)}
                          className="rounded-md border border-border px-2 py-1 text-[11px] font-medium hover:bg-muted cursor-pointer"
                        >
                          Statement
                        </button>
                        <button
                          type="button"
                          onClick={() => openEdit(c)}
                          className="rounded-md border border-border p-1 text-muted-foreground hover:bg-muted hover:text-foreground cursor-pointer"
                          title="Edit"
                        >
                          <Pencil className="h-3.5 w-3.5 inline" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDelete(c)}
                          className="rounded-md border border-border p-1 text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/30 cursor-pointer"
                          title="Delete"
                        >
                          <Trash2 className="h-3.5 w-3.5 inline" />
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs">
          <form
            onSubmit={handleSave}
            className="w-full max-w-lg rounded-2xl border border-border bg-card shadow-xl overflow-hidden"
          >
            <div className="flex items-center justify-between border-b border-border px-5 py-4">
              <h2 className="text-base font-semibold text-foreground">
                {editing ? 'Edit Water Buyer' : 'Add Water Buyer / Customer'}
              </h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="rounded-lg p-1 text-muted-foreground hover:bg-muted cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="space-y-3 p-5 max-h-[75vh] overflow-y-auto text-xs">
              <label className="block space-y-1">
                <span className="font-medium">Customer / Shop / Institution Name *</span>
                <input
                  required
                  value={form.name}
                  onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))}
                  placeholder="e.g. Adenta Mini-Mart"
                  className="w-full rounded-lg border border-border bg-background px-3 py-2"
                />
              </label>
              <div className="grid grid-cols-2 gap-3">
                <label className="block space-y-1">
                  <span className="font-medium">Buyer Category</span>
                  <select
                    value={form.customerType}
                    onChange={(e) => setForm((p) => ({ ...p, customerType: e.target.value }))}
                    className="w-full rounded-lg border border-border bg-background px-3 py-2"
                  >
                    {WATER_CUSTOMER_CATEGORIES.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="block space-y-1">
                  <span className="font-medium">Account Type</span>
                  <select
                    value={form.partyType}
                    onChange={(e) =>
                      setForm((p) => ({
                        ...p,
                        partyType: e.target.value as 'individual' | 'organization',
                      }))
                    }
                    className="w-full rounded-lg border border-border bg-background px-3 py-2"
                  >
                    <option value="individual">Individual</option>
                    <option value="organization">Organization / Business</option>
                  </select>
                </label>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <label className="block space-y-1">
                  <span className="font-medium">Contact Person</span>
                  <input
                    value={form.contactPerson}
                    onChange={(e) => setForm((p) => ({ ...p, contactPerson: e.target.value }))}
                    className="w-full rounded-lg border border-border bg-background px-3 py-2"
                  />
                </label>
                <label className="block space-y-1">
                  <span className="font-medium">Phone Number</span>
                  <input
                    value={form.phone}
                    onChange={(e) => setForm((p) => ({ ...p, phone: e.target.value }))}
                    placeholder="024 XXX XXXX"
                    className="w-full rounded-lg border border-border bg-background px-3 py-2 tabular-nums"
                  />
                </label>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <label className="block space-y-1">
                  <span className="font-medium">Email (optional)</span>
                  <input
                    type="email"
                    value={form.email}
                    onChange={(e) => setForm((p) => ({ ...p, email: e.target.value }))}
                    className="w-full rounded-lg border border-border bg-background px-3 py-2"
                  />
                </label>
                <label className="block space-y-1">
                  <span className="font-medium">Credit Limit ({currency})</span>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={form.debtLimit}
                    onChange={(e) => setForm((p) => ({ ...p, debtLimit: e.target.value }))}
                    placeholder="Optional"
                    className="w-full rounded-lg border border-border bg-background px-3 py-2 tabular-nums"
                  />
                </label>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <label className="block space-y-1">
                  <span className="font-medium">Delivery Address / Route</span>
                  <input
                    value={form.address}
                    onChange={(e) => setForm((p) => ({ ...p, address: e.target.value }))}
                    placeholder="Town, landmark, or zone"
                    className="w-full rounded-lg border border-border bg-background px-3 py-2"
                  />
                </label>
                <label className="block space-y-1">
                  <span className="font-medium">GhanaPost GPS</span>
                  <input
                    value={form.ghanaPostGps}
                    onChange={(e) => setForm((p) => ({ ...p, ghanaPostGps: e.target.value }))}
                    placeholder="GD-000-0000"
                    className="w-full rounded-lg border border-border bg-background px-3 py-2"
                  />
                </label>
              </div>
            </div>
            <div className="flex justify-end gap-2 border-t border-border px-5 py-3">
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="rounded-lg border border-border px-3.5 py-2 text-xs font-medium hover:bg-muted cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={busy}
                className="rounded-lg bg-sky-600 px-4 py-2 text-xs font-semibold text-white hover:bg-sky-700 disabled:opacity-60 cursor-pointer"
              >
                {busy ? 'Saving...' : editing ? 'Save Changes' : 'Add Customer'}
              </button>
            </div>
          </form>
        </div>
      )}
      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete Customer"
        message={`Delete customer "${deleteTarget?.name || ''}"? This cannot be undone.`}
        confirmLabel="Delete"
        busy={deleteBusy}
        onConfirm={() => void confirmDeleteCustomer()}
        onCancel={() => !deleteBusy && setDeleteTarget(null)}
      />
    </div>
  );
}

/* ============================================================================
   2. SACHET WATER SUPPLIERS (/sales/suppliers)
   ============================================================================ */
export function WaterSuppliersPage() {
  const { workspace, activeBusiness, refreshWorkspace, toast } = useApp();
  const bizId = activeBusiness?.id || '';

  const suppliers = useMemo(
    () => (workspace?.suppliers || []).filter((s) => s.businessId === bizId),
    [workspace?.suppliers, bizId]
  );

  const [search, setSearch] = useState('');
  const [catFilter, setCatFilter] = useState('all');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Supplier | null>(null);
  const [busy, setBusy] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<Supplier | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [form, setForm] = useState({
    name: '',
    contactPerson: '',
    phone: '',
    momoNumber: '',
    momoNetwork: 'MTN',
    paymentAccountName: '',
    email: '',
    address: '',
    category: WATER_INVENTORY_CATEGORIES[0] as string,
  });

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return suppliers.filter((s) => {
      if (catFilter !== 'all' && s.category !== catFilter) return false;
      if (!q) return true;
      return `${s.name} ${s.contactPerson} ${s.phone} ${s.category}`.toLowerCase().includes(q);
    });
  }, [suppliers, search, catFilter]);

  function openCreate() {
    setEditing(null);
    setForm({
      name: '',
      contactPerson: '',
      phone: '',
      momoNumber: '',
      momoNetwork: 'MTN',
      paymentAccountName: '',
      email: '',
      address: '',
      category: WATER_INVENTORY_CATEGORIES[0] as string,
    });
    setModalOpen(true);
  }

  function openEdit(s: Supplier) {
    setEditing(s);
    setForm({
      name: s.name || '',
      contactPerson: s.contactPerson || '',
      phone: s.phone || '',
      momoNumber: s.momoNumber || '',
      momoNetwork: s.momoNetwork || 'MTN',
      paymentAccountName: s.paymentAccountName || '',
      email: s.email || '',
      address: s.address || '',
      category: s.category || WATER_INVENTORY_CATEGORIES[0],
    });
    setModalOpen(true);
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    if (!bizId || !form.name.trim()) return;
    setBusy(true);
    try {
      const payload = { ...form, businessId: bizId, name: form.name.trim() };
      if (editing) {
        await api.updateSupplier(editing.id, payload);
        toast('Supplier updated.');
      } else {
        await api.createSupplier(payload);
        toast('Supplier added.');
      }
      setModalOpen(false);
      await refreshWorkspace();
    } catch (err) {
      toast((err as Error).message || 'Could not save supplier.', 'error');
    } finally {
      setBusy(false);
    }
  }

  function handleDelete(s: Supplier) {
    setDeleteTarget(s);
  }

  async function confirmDeleteSupplier() {
    if (!deleteTarget) return;
    setDeleteBusy(true);
    try {
      await api.deleteSupplier(deleteTarget.id);
      setDeleteTarget(null);
      toast('Supplier deleted.');
      await refreshWorkspace();
    } catch (err) {
      toast((err as Error).message || 'Could not delete supplier.', 'error');
    } finally {
      setDeleteBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex items-center gap-1.5 text-xs font-medium text-sky-700 dark:text-sky-400">
            <Truck className="h-3.5 w-3.5" />
            Sachet Water Production &amp; Distribution
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-foreground">
            Plant &amp; Raw Material Suppliers
          </h1>
          <p className="text-sm text-muted-foreground">
            Suppliers for packaging film, outer bags, water treatment chemicals, filters, UV consumables, and spare parts.
          </p>
        </div>
        <button
          type="button"
          onClick={openCreate}
          className="inline-flex items-center gap-1.5 rounded-lg bg-sky-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-sky-700 cursor-pointer"
        >
          <Plus className="h-3.5 w-3.5" />
          Add Supplier
        </button>
      </div>

      <div className="rounded-xl border border-border bg-card overflow-hidden">
        <div className="flex flex-col gap-3 border-b border-border p-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="relative flex-1 max-w-sm">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search supplier, phone, material category..."
              className="w-full rounded-lg border border-border bg-background py-2 pl-9 pr-3 text-xs focus:border-sky-500 focus:outline-none"
            />
          </div>
          <select
            value={catFilter}
            onChange={(e) => setCatFilter(e.target.value)}
            className="rounded-lg border border-border bg-background px-3 py-2 text-xs focus:border-sky-500 focus:outline-none"
          >
            <option value="all">All Material Categories</option>
            {WATER_INVENTORY_CATEGORIES.map((cat) => (
              <option key={cat} value={cat}>
                {cat}
              </option>
            ))}
          </select>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-border bg-muted/40 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
              <tr>
                <th className="px-4 py-3">Supplier</th>
                <th className="px-4 py-3">Supply Category</th>
                <th className="px-4 py-3">Contact</th>
                <th className="px-4 py-3">MoMo Details</th>
                <th className="px-4 py-3">Address</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-10 text-center text-sm text-muted-foreground">
                    No raw material suppliers recorded yet.
                  </td>
                </tr>
              ) : (
                filtered.map((s) => (
                  <tr key={s.id} className="hover:bg-muted/20">
                    <td className="px-4 py-3 font-semibold text-foreground">{s.name}</td>
                    <td className="px-4 py-3 text-muted-foreground">{s.category || '—'}</td>
                    <td className="px-4 py-3">
                      <div className="text-foreground">{s.contactPerson || '—'}</div>
                      <div className="text-[11px] tabular-nums text-muted-foreground">
                        {s.phone || '—'}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-muted-foreground">
                      {s.momoNumber ? `${s.momoNetwork || ''} ${s.momoNumber}` : '—'}
                    </td>
                    <td className="px-4 py-3 text-muted-foreground">{s.address || '—'}</td>
                    <td className="px-4 py-3 text-right whitespace-nowrap space-x-1.5">
                      <button
                        type="button"
                        onClick={() => openEdit(s)}
                        className="rounded-md border border-border p-1 text-muted-foreground hover:bg-muted hover:text-foreground cursor-pointer"
                      >
                        <Pencil className="h-3.5 w-3.5 inline" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDelete(s)}
                        className="rounded-md border border-border p-1 text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/30 cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5 inline" />
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs">
          <form
            onSubmit={handleSave}
            className="w-full max-w-lg rounded-2xl border border-border bg-card shadow-xl overflow-hidden"
          >
            <div className="flex items-center justify-between border-b border-border px-5 py-4">
              <h2 className="text-base font-semibold text-foreground">
                {editing ? 'Edit Supplier' : 'Add Raw Material Supplier'}
              </h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="rounded-lg p-1 text-muted-foreground hover:bg-muted cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="space-y-3 p-5 text-xs">
              <label className="block space-y-1">
                <span className="font-medium">Supplier Name *</span>
                <input
                  required
                  value={form.name}
                  onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))}
                  className="w-full rounded-lg border border-border bg-background px-3 py-2"
                />
              </label>
              <label className="block space-y-1">
                <span className="font-medium">Supply Category</span>
                <select
                  value={form.category}
                  onChange={(e) => setForm((p) => ({ ...p, category: e.target.value }))}
                  className="w-full rounded-lg border border-border bg-background px-3 py-2"
                >
                  {WATER_INVENTORY_CATEGORIES.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
              </label>
              <div className="grid grid-cols-2 gap-3">
                <label className="block space-y-1">
                  <span className="font-medium">Contact Person</span>
                  <input
                    value={form.contactPerson}
                    onChange={(e) => setForm((p) => ({ ...p, contactPerson: e.target.value }))}
                    className="w-full rounded-lg border border-border bg-background px-3 py-2"
                  />
                </label>
                <label className="block space-y-1">
                  <span className="font-medium">Phone</span>
                  <input
                    value={form.phone}
                    onChange={(e) => setForm((p) => ({ ...p, phone: e.target.value }))}
                    className="w-full rounded-lg border border-border bg-background px-3 py-2 tabular-nums"
                  />
                </label>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <label className="block space-y-1">
                  <span className="font-medium">MoMo Network</span>
                  <select
                    value={form.momoNetwork}
                    onChange={(e) => setForm((p) => ({ ...p, momoNetwork: e.target.value }))}
                    className="w-full rounded-lg border border-border bg-background px-3 py-2"
                  >
                    <option value="MTN">MTN</option>
                    <option value="Telecel">Telecel</option>
                    <option value="AT">AT</option>
                  </select>
                </label>
                <label className="block space-y-1">
                  <span className="font-medium">MoMo Number</span>
                  <input
                    value={form.momoNumber}
                    onChange={(e) => setForm((p) => ({ ...p, momoNumber: e.target.value }))}
                    className="w-full rounded-lg border border-border bg-background px-3 py-2 tabular-nums"
                  />
                </label>
              </div>
              <label className="block space-y-1">
                <span className="font-medium">Address</span>
                <input
                  value={form.address}
                  onChange={(e) => setForm((p) => ({ ...p, address: e.target.value }))}
                  className="w-full rounded-lg border border-border bg-background px-3 py-2"
                />
              </label>
            </div>
            <div className="flex justify-end gap-2 border-t border-border px-5 py-3">
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="rounded-lg border border-border px-3.5 py-2 text-xs font-medium hover:bg-muted cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={busy}
                className="rounded-lg bg-sky-600 px-4 py-2 text-xs font-semibold text-white hover:bg-sky-700 disabled:opacity-60 cursor-pointer"
              >
                {busy ? 'Saving...' : 'Save Supplier'}
              </button>
            </div>
          </form>
        </div>
      )}
      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete Supplier"
        message={`Delete supplier "${deleteTarget?.name || ''}"? This cannot be undone.`}
        confirmLabel="Delete"
        busy={deleteBusy}
        onConfirm={() => void confirmDeleteSupplier()}
        onCancel={() => !deleteBusy && setDeleteTarget(null)}
      />
    </div>
  );
}

/* ============================================================================
   3. WATER PRODUCTS & PRICES (/sales/items)
   ============================================================================ */
export function WaterItemsPage() {
  const { workspace, activeBusiness, user, navigate, refreshWorkspace, toast } = useApp();
  const bizId = activeBusiness?.id || '';
  const currency = activeBusiness?.currency || 'GHS';
  const canPrice = canSetWaterSellingPrice(user?.role);

  const waterProducts = useMemo(
    () => (workspace?.waterProducts || []).filter((p) => p.businessId === bizId),
    [workspace?.waterProducts, bizId]
  );
  const finishedGoods = useMemo(
    () => (workspace?.waterFinishedGoods || []).filter((f) => f.businessId === bizId),
    [workspace?.waterFinishedGoods, bizId]
  );
  const fgByProductId = useMemo(
    () => new Map(finishedGoods.map((f) => [f.productId, f])),
    [finishedGoods]
  );

  const catalogItems = useMemo(
    () => (workspace?.items || []).filter((i) => i.businessId === bizId),
    [workspace?.items, bizId]
  );

  const [itemModalOpen, setItemModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<CatalogItem | null>(null);
  const [busy, setBusy] = useState(false);
  const [form, setForm] = useState({
    code: '',
    name: '',
    unit: 'bag',
    unitPrice: '',
    costPrice: '',
    kind: 'product' as 'product' | 'service',
    status: 'active' as 'active' | 'inactive',
  });

  function openAddItem() {
    setEditingItem(null);
    setForm({
      code: '',
      name: '',
      unit: 'bag',
      unitPrice: '',
      costPrice: '',
      kind: 'product',
      status: 'active',
    });
    setItemModalOpen(true);
  }

  function openEditItem(item: CatalogItem) {
    setEditingItem(item);
    setForm({
      code: item.code || '',
      name: item.name || '',
      unit: item.unit || 'bag',
      unitPrice: item.unitPrice ? String(item.unitPrice) : '',
      costPrice: item.costPrice ? String(item.costPrice) : '',
      kind: item.kind || 'product',
      status: item.status || 'active',
    });
    setItemModalOpen(true);
  }

  async function saveItem(e: React.FormEvent) {
    e.preventDefault();
    if (!bizId || !form.name.trim()) return;
    setBusy(true);
    try {
      const payload: Record<string, unknown> = {
        businessId: bizId,
        code: form.code.trim(),
        name: form.name.trim(),
        unit: form.unit.trim() || 'bag',
        costPrice: Number(form.costPrice || 0),
        kind: form.kind,
        status: form.status,
      };
      if (canPrice) {
        payload.unitPrice = Number(form.unitPrice || 0);
      }
      if (editingItem) {
        await api.updateItem(editingItem.id, payload);
        toast('Item updated.');
      } else {
        await api.createItem(payload);
        toast('Item added.');
      }
      setItemModalOpen(false);
      await refreshWorkspace();
    } catch (err) {
      toast((err as Error).message || 'Could not save item.', 'error');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex items-center gap-1.5 text-xs font-medium text-sky-700 dark:text-sky-400">
            <Package className="h-3.5 w-3.5" />
            Sachet Water Production &amp; Distribution
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-foreground">
            Water Products &amp; Pricing
          </h1>
          <p className="text-sm text-muted-foreground">
            Packaged water formats, sachets per bag, available stock, and standard / wholesale / distributor prices.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => navigate('/water/settings')}
            className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-card px-3 py-2 text-xs font-medium hover:bg-muted cursor-pointer"
          >
            {canPrice ? (
              <ShieldCheck className="h-3.5 w-3.5 text-sky-600 dark:text-sky-400" />
            ) : (
              <Lock className="h-3.5 w-3.5 text-amber-600 dark:text-amber-400" />
            )}
            Configure Water Formats &amp; Prices
          </button>
          <button
            type="button"
            onClick={openAddItem}
            className="inline-flex items-center gap-1.5 rounded-lg bg-sky-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-sky-700 cursor-pointer"
          >
            <Plus className="h-3.5 w-3.5" />
            Add Additional Item
          </button>
        </div>
      </div>

      {/* Pricing Authority Notice */}
      <div
        className={`flex items-center gap-2 rounded-xl border px-4 py-3 text-xs ${
          canPrice
            ? 'border-sky-200 bg-sky-50/70 text-sky-900 dark:border-sky-900/60 dark:bg-sky-950/30 dark:text-sky-200'
            : 'border-amber-200 bg-amber-50/70 text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/30 dark:text-amber-200'
        }`}
      >
        {canPrice ? <ShieldCheck className="h-4 w-4 shrink-0" /> : <Lock className="h-4 w-4 shrink-0" />}
        <span>
          {canPrice
            ? 'CEO / Business Manager access: you can set factory-gate, wholesale, and distributor prices.'
            : 'Read-only pricing: selling prices for sachet water products can only be set or changed by the CEO or Business Manager.'}
        </span>
      </div>

      {/* Primary Water Products */}
      <div className="rounded-xl border border-border bg-card overflow-hidden">
        <div className="border-b border-border px-4 py-3">
          <h2 className="text-sm font-semibold text-foreground">Configured Sachet Water Products</h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-border bg-muted/40 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
              <tr>
                <th className="px-4 py-3">Product</th>
                <th className="px-4 py-3">Size</th>
                <th className="px-4 py-3 text-right">Sachets / Bag</th>
                <th className="px-4 py-3 text-right">In Stock (Bags)</th>
                <th className="px-4 py-3 text-right">Factory-Gate Price</th>
                <th className="px-4 py-3 text-right">Wholesale Price</th>
                <th className="px-4 py-3 text-right">Distributor Price</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {waterProducts.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-8 text-center text-sm text-muted-foreground">
                    No water products configured yet. Open Water Settings to add your 500ml × 30 product and prices.
                  </td>
                </tr>
              ) : (
                waterProducts.map((p) => {
                  const fg = fgByProductId.get(p.id);
                  return (
                    <tr key={p.id} className="hover:bg-muted/20">
                      <td className="px-4 py-3 font-semibold text-foreground">{p.name}</td>
                      <td className="px-4 py-3 tabular-nums text-muted-foreground">{p.sachetSizeMl} ml</td>
                      <td className="px-4 py-3 text-right tabular-nums text-muted-foreground">
                        {p.sachetsPerBag}
                      </td>
                      <td className="px-4 py-3 text-right tabular-nums font-semibold text-emerald-700 dark:text-emerald-400">
                        {(fg?.closingBags ?? 0).toLocaleString()}
                      </td>
                      <td className="px-4 py-3 text-right tabular-nums font-semibold text-sky-700 dark:text-sky-400">
                        {p.sellingPrice > 0 ? formatMoney(p.sellingPrice, currency) : 'Not set'}
                      </td>
                      <td className="px-4 py-3 text-right tabular-nums text-foreground">
                        {p.wholesalePrice !== undefined ? formatMoney(p.wholesalePrice, currency) : '—'}
                      </td>
                      <td className="px-4 py-3 text-right tabular-nums text-foreground">
                        {p.distributorPrice !== undefined ? formatMoney(p.distributorPrice, currency) : '—'}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Additional Billable Items (Delivery fee, Ice, Dispenser bottles, etc.) */}
      <div className="rounded-xl border border-border bg-card overflow-hidden">
        <div className="border-b border-border px-4 py-3">
          <h2 className="text-sm font-semibold text-foreground">
            Additional Products &amp; Charges (Optional)
          </h2>
          <p className="text-xs text-muted-foreground">
            Add bottled water, ice bags, delivery fees, or reusable crates if sold on invoices.
          </p>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-border bg-muted/40 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
              <tr>
                <th className="px-4 py-3">Code</th>
                <th className="px-4 py-3">Item / Charge</th>
                <th className="px-4 py-3">Unit</th>
                <th className="px-4 py-3 text-right">Selling Price</th>
                <th className="px-4 py-3 text-right">Cost Price</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Edit</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {catalogItems.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-8 text-center text-sm text-muted-foreground">
                    No additional items added yet.
                  </td>
                </tr>
              ) : (
                catalogItems.map((item) => (
                  <tr key={item.id} className="hover:bg-muted/20">
                    <td className="px-4 py-3 tabular-nums text-muted-foreground">{item.code || '—'}</td>
                    <td className="px-4 py-3 font-medium text-foreground">{item.name}</td>
                    <td className="px-4 py-3 text-muted-foreground">{item.unit}</td>
                    <td className="px-4 py-3 text-right tabular-nums font-medium text-sky-700 dark:text-sky-400">
                      {formatMoney(item.unitPrice, currency)}
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums text-muted-foreground">
                      {formatMoney(item.costPrice, currency)}
                    </td>
                    <td className="px-4 py-3 capitalize text-muted-foreground">{item.status}</td>
                    <td className="px-4 py-3 text-right">
                      <button
                        type="button"
                        onClick={() => openEditItem(item)}
                        className="rounded-md border border-border p-1 hover:bg-muted cursor-pointer"
                      >
                        <Pencil className="h-3.5 w-3.5 inline" />
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {itemModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs">
          <form
            onSubmit={saveItem}
            className="w-full max-w-md rounded-2xl border border-border bg-card shadow-xl overflow-hidden"
          >
            <div className="flex items-center justify-between border-b border-border px-5 py-4">
              <h2 className="text-base font-semibold text-foreground">
                {editingItem ? 'Edit Item' : 'Add Product / Charge'}
              </h2>
              <button
                type="button"
                onClick={() => setItemModalOpen(false)}
                className="rounded-lg p-1 text-muted-foreground hover:bg-muted cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="space-y-3 p-5 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <label className="block space-y-1">
                  <span className="font-medium">Code</span>
                  <input
                    value={form.code}
                    onChange={(e) => setForm((p) => ({ ...p, code: e.target.value }))}
                    placeholder="e.g. DEL-01"
                    className="w-full rounded-lg border border-border bg-background px-3 py-2"
                  />
                </label>
                <label className="block space-y-1">
                  <span className="font-medium">Unit</span>
                  <input
                    value={form.unit}
                    onChange={(e) => setForm((p) => ({ ...p, unit: e.target.value }))}
                    placeholder="bag / trip / crate"
                    className="w-full rounded-lg border border-border bg-background px-3 py-2"
                  />
                </label>
              </div>
              <label className="block space-y-1">
                <span className="font-medium">Item / Charge Name *</span>
                <input
                  required
                  value={form.name}
                  onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))}
                  placeholder="e.g. Delivery Trip Charge"
                  className="w-full rounded-lg border border-border bg-background px-3 py-2"
                />
              </label>
              <div className="grid grid-cols-2 gap-3">
                <label className="block space-y-1">
                  <span className="font-medium">Selling Price ({currency})</span>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    disabled={!canPrice}
                    value={form.unitPrice}
                    onChange={(e) => setForm((p) => ({ ...p, unitPrice: e.target.value }))}
                    className="w-full rounded-lg border border-border bg-background px-3 py-2 tabular-nums disabled:opacity-60"
                  />
                </label>
                <label className="block space-y-1">
                  <span className="font-medium">Unit Cost ({currency})</span>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={form.costPrice}
                    onChange={(e) => setForm((p) => ({ ...p, costPrice: e.target.value }))}
                    className="w-full rounded-lg border border-border bg-background px-3 py-2 tabular-nums"
                  />
                </label>
              </div>
            </div>
            <div className="flex justify-end gap-2 border-t border-border px-5 py-3">
              <button
                type="button"
                onClick={() => setItemModalOpen(false)}
                className="rounded-lg border border-border px-3.5 py-2 text-xs font-medium hover:bg-muted cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={busy}
                className="rounded-lg bg-sky-600 px-4 py-2 text-xs font-semibold text-white hover:bg-sky-700 disabled:opacity-60 cursor-pointer"
              >
                {busy ? 'Saving...' : 'Save Item'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

/* ============================================================================
   4. WHOLESALE & DISTRIBUTOR PRICE SHEETS (/sales/sample-prices*)
   ============================================================================ */
export function WaterPriceSheetsListPage() {
  const { workspace, activeBusiness, navigate, refreshWorkspace, toast } = useApp();
  const bizId = activeBusiness?.id || '';
  const currency = activeBusiness?.currency || 'GHS';

  const lists = useMemo(
    () =>
      (workspace?.priceSamples || [])
        .filter((s) => s.businessId === bizId)
        .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || '')),
    [workspace?.priceSamples, bizId]
  );

  const [deleteId, setDeleteId] = useState<string | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);

  function handleDelete(id: string) {
    setDeleteId(id);
  }

  async function confirmDeletePriceSheet() {
    if (!deleteId) return;
    setDeleteBusy(true);
    try {
      await api.deletePriceSample(deleteId);
      setDeleteId(null);
      toast('Price sheet deleted.');
      await refreshWorkspace();
    } catch (err) {
      toast((err as Error).message || 'Could not delete price sheet.', 'error');
    } finally {
      setDeleteBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex items-center gap-1.5 text-xs font-medium text-sky-700 dark:text-sky-400">
            <Send className="h-3.5 w-3.5" />
            Sachet Water Production &amp; Distribution
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-foreground">
            Water Price Sheets
          </h1>
          <p className="text-sm text-muted-foreground">
            Create and share factory-gate, wholesale, and distributor bag rate sheets with buyers via SMS or WhatsApp.
          </p>
        </div>
        <button
          type="button"
          onClick={() => navigate('/sales/sample-prices/new')}
          className="inline-flex items-center gap-1.5 rounded-lg bg-sky-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-sky-700 cursor-pointer"
        >
          <Plus className="h-3.5 w-3.5" />
          New Price Sheet
        </button>
      </div>

      <div className="rounded-xl border border-border bg-card overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-border bg-muted/40 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
              <tr>
                <th className="px-4 py-3">Title / Reference</th>
                <th className="px-4 py-3">Recipient</th>
                <th className="px-4 py-3 text-right">Products Listed</th>
                <th className="px-4 py-3">Created</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {lists.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-4 py-10 text-center text-sm text-muted-foreground">
                    No water price sheets sent yet. Click &ldquo;New Price Sheet&rdquo; to share your rates.
                  </td>
                </tr>
              ) : (
                lists.map((l) => (
                  <tr key={l.id} className="hover:bg-muted/20">
                    <td className="px-4 py-3 font-semibold text-foreground">{l.title || l.sampleNumber || 'Rate Sheet'}</td>
                    <td className="px-4 py-3 text-muted-foreground">
                      {l.customerName || l.customerPhone || 'General'}
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums text-foreground">
                      {l.items?.length || 0}
                    </td>
                    <td className="px-4 py-3 tabular-nums text-muted-foreground">
                      {l.createdAt ? formatDate(l.createdAt) : '—'}
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap space-x-1.5">
                      <button
                        type="button"
                        onClick={() => navigate(`/sales/sample-prices/${l.id}`)}
                        className="rounded-md border border-border px-2.5 py-1 text-[11px] font-medium hover:bg-muted cursor-pointer"
                      >
                        <Eye className="h-3.5 w-3.5 inline mr-1" />
                        View
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDelete(l.id)}
                        className="rounded-md border border-border p-1 text-rose-600 hover:bg-rose-50 cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5 inline" />
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
      <p className="text-[11px] text-muted-foreground">
        All rates are displayed in {currency}. Standard selling prices are managed by CEO or Business Manager in Water Settings.
      </p>
      <ConfirmDialog
        open={Boolean(deleteId)}
        title="Delete Price Sheet"
        message="Delete this price sheet? This cannot be undone."
        confirmLabel="Delete"
        busy={deleteBusy}
        onConfirm={() => void confirmDeletePriceSheet()}
        onCancel={() => !deleteBusy && setDeleteId(null)}
      />
    </div>
  );
}

export function WaterNewPriceSheetPage() {
  const { workspace, activeBusiness, navigate, refreshWorkspace, toast } = useApp();
  const bizId = activeBusiness?.id || '';
  const currency = activeBusiness?.currency || 'GHS';

  const waterProducts = useMemo(
    () => (workspace?.waterProducts || []).filter((p) => p.businessId === bizId),
    [workspace?.waterProducts, bizId]
  );
  const customers = useMemo(
    () => (workspace?.customers || []).filter((c) => c.businessId === bizId),
    [workspace?.customers, bizId]
  );

  const [title, setTitle] = useState('Sachet Water Price Sheet');
  const [customerId, setCustomerId] = useState('');
  const [tier, setTier] = useState<'standard' | 'wholesale' | 'distributor'>('wholesale');
  const [phone, setPhone] = useState('');
  const [notes, setNotes] = useState('');
  const [busy, setBusy] = useState(false);

  const [selectedIds, setSelectedIds] = useState<string[]>(() => waterProducts.map((p) => p.id));

  function toggleProduct(id: string) {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!bizId) return;
    const picked = waterProducts.filter((p) => selectedIds.includes(p.id));
    if (picked.length === 0) {
      toast('Select at least one water product.', 'error');
      return;
    }
    setBusy(true);
    try {
      const cust = customers.find((c) => c.id === customerId);
      const items: PriceSampleItem[] = picked.map((p) => {
        const price =
          tier === 'distributor'
            ? p.distributorPrice ?? p.sellingPrice
            : tier === 'wholesale'
              ? p.wholesalePrice ?? p.sellingPrice
              : p.sellingPrice;
        return {
          itemId: p.id,
          name: `${p.name} (${p.sachetsPerBag} sachets/bag)`,
          unit: 'bag',
          unitPrice: Number(price || 0),
          minQty: 1,
        } as unknown as PriceSampleItem;
      });
      const created = await api.createPriceSample({
        businessId: bizId,
        title: title.trim() || 'Sachet Water Price Sheet',
        customerId: cust?.id || undefined,
        customerName: cust?.name || undefined,
        customerPhone: phone.trim() || cust?.phone || undefined,
        notes: `${tier.toUpperCase()} TIER${notes.trim() ? ` — ${notes.trim()}` : ''}`,
        items,
      });
      toast('Water price sheet created.');
      await refreshWorkspace();
      navigate(`/sales/sample-prices/${created.id}`);
    } catch (err) {
      toast((err as Error).message || 'Could not create price sheet.', 'error');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6 max-w-2xl">
      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={() => navigate('/sales/sample-prices')}
          className="rounded-lg border border-border p-2 hover:bg-muted cursor-pointer"
        >
          <ArrowLeft className="h-4 w-4" />
        </button>
        <div>
          <h1 className="text-xl font-bold text-foreground">New Water Price Sheet</h1>
          <p className="text-xs text-muted-foreground">
            Share current CEO/Manager approved prices per bag with distributors or buyers.
          </p>
        </div>
      </div>

      <form onSubmit={handleSubmit} className="rounded-xl border border-border bg-card p-5 space-y-4 text-xs">
        <label className="block space-y-1">
          <span className="font-medium">Sheet Title</span>
          <input
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            className="w-full rounded-lg border border-border bg-background px-3 py-2"
          />
        </label>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <label className="block space-y-1">
            <span className="font-medium">Buyer / Distributor (optional)</span>
            <select
              value={customerId}
              onChange={(e) => {
                setCustomerId(e.target.value);
                const c = customers.find((x) => x.id === e.target.value);
                if (c?.phone) setPhone(c.phone);
              }}
              className="w-full rounded-lg border border-border bg-background px-3 py-2"
            >
              <option value="">General Buyer</option>
              {customers.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </label>
          <label className="block space-y-1">
            <span className="font-medium">Price Tier</span>
            <select
              value={tier}
              onChange={(e) => setTier(e.target.value as 'standard' | 'wholesale' | 'distributor')}
              className="w-full rounded-lg border border-border bg-background px-3 py-2"
            >
              <option value="standard">Factory-Gate (Standard)</option>
              <option value="wholesale">Wholesale</option>
              <option value="distributor">Distributor</option>
            </select>
          </label>
          <label className="block space-y-1">
            <span className="font-medium">Recipient Phone</span>
            <input
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="024 XXX XXXX"
              className="w-full rounded-lg border border-border bg-background px-3 py-2 tabular-nums"
            />
          </label>
        </div>

        <div className="space-y-2">
          <span className="font-medium block">Select Water Products to Include</span>
          {waterProducts.length === 0 ? (
            <p className="text-muted-foreground">No water products configured yet.</p>
          ) : (
            <div className="space-y-1.5">
              {waterProducts.map((p) => {
                const price =
                  tier === 'distributor'
                    ? p.distributorPrice ?? p.sellingPrice
                    : tier === 'wholesale'
                      ? p.wholesalePrice ?? p.sellingPrice
                      : p.sellingPrice;
                return (
                  <label
                    key={p.id}
                    className="flex items-center justify-between rounded-lg border border-border px-3 py-2 cursor-pointer hover:bg-muted/30"
                  >
                    <span className="flex items-center gap-2">
                      <input
                        type="checkbox"
                        checked={selectedIds.includes(p.id)}
                        onChange={() => toggleProduct(p.id)}
                      />
                      <span className="font-medium text-foreground">{p.name}</span>
                      <span className="text-muted-foreground">({p.sachetsPerBag} sachets/bag)</span>
                    </span>
                    <span className="font-semibold tabular-nums text-sky-700 dark:text-sky-400">
                      {formatMoney(price || 0, currency)} / bag
                    </span>
                  </label>
                );
              })}
            </div>
          )}
        </div>

        <label className="block space-y-1">
          <span className="font-medium">Notes / Minimum Order Terms</span>
          <textarea
            rows={2}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="e.g. Free delivery within 10km for orders of 50+ bags"
            className="w-full rounded-lg border border-border bg-background px-3 py-2"
          />
        </label>

        <div className="flex justify-end gap-2 pt-2 border-t border-border">
          <button
            type="button"
            onClick={() => navigate('/sales/sample-prices')}
            className="rounded-lg border border-border px-3.5 py-2 hover:bg-muted cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={busy}
            className="rounded-lg bg-sky-600 px-4 py-2 font-semibold text-white hover:bg-sky-700 disabled:opacity-60 cursor-pointer"
          >
            {busy ? 'Creating...' : 'Create Price Sheet'}
          </button>
        </div>
      </form>
    </div>
  );
}

export function WaterPriceSheetDetailPage({ sampleId }: { sampleId: string }) {
  const { workspace, activeBusiness, navigate, toast } = useApp();
  const currency = activeBusiness?.currency || 'GHS';
  const sheet = (workspace?.priceSamples || []).find((s) => s.id === sampleId);
  const [sending, setSending] = useState(false);

  if (!sheet) {
    return (
      <div className="rounded-xl border border-border bg-card p-8 text-center text-sm text-muted-foreground">
        Price sheet not found.
      </div>
    );
  }

  async function handleSendSms() {
    if (!sheet) return;
    setSending(true);
    try {
      await api.sendPriceSampleSms(sheet.id, { phone: sheet.customerPhone });
      toast('Price sheet SMS sent.');
    } catch (err) {
      toast((err as Error).message || 'Could not send SMS.', 'error');
    } finally {
      setSending(false);
    }
  }

  return (
    <div className="space-y-6 max-w-2xl">
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => navigate('/sales/sample-prices')}
            className="rounded-lg border border-border p-2 hover:bg-muted cursor-pointer"
          >
            <ArrowLeft className="h-4 w-4" />
          </button>
          <div>
            <h1 className="text-xl font-bold text-foreground">{sheet.title || 'Water Price Sheet'}</h1>
            <p className="text-xs text-muted-foreground">
              {sheet.customerName || 'General'} · {sheet.createdAt ? formatDate(sheet.createdAt) : ''}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2 print:hidden">
          {sheet.customerPhone && (
            <button
              type="button"
              disabled={sending}
              onClick={handleSendSms}
              className="inline-flex items-center gap-1.5 rounded-lg bg-sky-600 px-3 py-2 text-xs font-semibold text-white hover:bg-sky-700 disabled:opacity-60 cursor-pointer"
            >
              <Send className="h-3.5 w-3.5" />
              {sending ? 'Sending...' : 'Send SMS'}
            </button>
          )}
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-border px-3 py-2 text-xs font-medium hover:bg-muted cursor-pointer"
          >
            <Building2 className="h-3.5 w-3.5" />
            Print
          </button>
        </div>
      </div>

      <div className="rounded-xl border border-border bg-card overflow-hidden">
        <table className="w-full text-left text-xs">
          <thead className="border-b border-border bg-muted/40 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
            <tr>
              <th className="px-4 py-3">Product</th>
              <th className="px-4 py-3">Unit</th>
              <th className="px-4 py-3 text-right">Rate</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {(sheet.items || []).map((item, idx) => (
              <tr key={`${item.name}-${idx}`}>
                <td className="px-4 py-3 font-medium text-foreground">{item.name}</td>
                <td className="px-4 py-3 text-muted-foreground">
                  {(item as unknown as { unit?: string }).unit || 'bag'}
                </td>
                <td className="px-4 py-3 text-right tabular-nums font-semibold text-sky-700 dark:text-sky-400">
                  {formatMoney(Number((item as unknown as { unitPrice?: number }).unitPrice || 0), currency)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {sheet.notes && (
          <div className="border-t border-border bg-muted/20 px-4 py-3 text-xs text-muted-foreground">
            {sheet.notes}
          </div>
        )}
      </div>
    </div>
  );
}
