import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  Building2,
  CreditCard,
  Eye,
  Plus,
  Search,
  Send,
  Shirt,
  Sparkles,
  Trash2,
  Truck,
  Users,
  X,
  Pencil,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { api } from '../lib/api';
import { formatDate, formatMoney } from '../lib/format';
import {
  LAUNDRY_CUSTOMER_TYPES,
  LAUNDRY_SERVICE_CATEGORIES,
  LAUNDRY_STARTER_CATALOG,
  LAUNDRY_SUPPLIER_CATEGORIES,
  LAUNDRY_UNITS,
} from '../lib/laundryConfig';
import type { CatalogItem, Customer, PriceSampleItem, Supplier } from '../types/ggap';

const round2 = (n: number) => Math.round(n * 100) / 100;

/* ============================================================================
   1. LAUNDRY CUSTOMERS PAGE (/sales/customers)
   ============================================================================ */
export function LaundryCustomersPage() {
  const { workspace, activeBusiness, navigate, refreshWorkspace, toast } = useApp();
  const bizId = activeBusiness?.id || '';
  const currency = activeBusiness?.currency || 'GHS';

  const customers = useMemo(
    () => (workspace?.customers || []).filter((c) => c.businessId === bizId),
    [workspace?.customers, bizId]
  );

  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState('all');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Customer | null>(null);
  const [busy, setBusy] = useState(false);

  const [form, setForm] = useState({
    name: '',
    customerType: LAUNDRY_CUSTOMER_TYPES[0] as string,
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
      if (typeFilter !== 'all' && (c.customerType || 'Walk-In') !== typeFilter) return false;
      if (!q) return true;
      return `${c.name} ${c.phone} ${c.email} ${c.address} ${c.customerType || ''}`.toLowerCase().includes(q);
    });
  }, [customers, search, typeFilter]);

  const stats = useMemo(() => {
    let totalDebt = 0;
    let totalCredit = 0;
    let corporate = 0;
    for (const c of customers) {
      totalDebt += Number(c.balance || 0);
      totalCredit += Number(c.creditBalance || 0);
      if (c.partyType === 'organization' || /hotel|corporate|school|hospital/i.test(c.customerType || '')) {
        corporate += 1;
      }
    }
    return {
      count: customers.length,
      corporate,
      totalDebt: round2(totalDebt),
      totalCredit: round2(totalCredit),
    };
  }, [customers]);

  function openCreate() {
    setEditing(null);
    setForm({
      name: '',
      customerType: 'Walk-In',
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
      customerType: c.customerType || 'Walk-In',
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

  async function saveCustomer(e: React.FormEvent) {
    e.preventDefault();
    if (!form.name.trim()) {
      toast('Enter customer name.', 'error');
      return;
    }
    setBusy(true);
    try {
      const payload = {
        businessId: bizId,
        name: form.name.trim(),
        customerType: form.customerType,
        partyType: /hotel|corporate|school|hospital/i.test(form.customerType) ? 'organization' : form.partyType,
        contactPerson: form.contactPerson.trim(),
        phone: form.phone.trim(),
        email: form.email.trim(),
        address: form.address.trim(),
        ghanaPostGps: form.ghanaPostGps.trim(),
        debtLimit: form.debtLimit ? Number(form.debtLimit) : undefined,
      };
      if (editing) {
        await api.updateCustomer(editing.id, payload);
        toast('Laundry client updated.');
      } else {
        await api.createCustomer(payload);
        toast('Laundry client added.');
      }
      setModalOpen(false);
      await refreshWorkspace();
    } catch (err) {
      toast((err as Error).message, 'error');
    } finally {
      setBusy(false);
    }
  }

  async function handleDelete(c: Customer) {
    if (!c.id) return;
    setBusy(true);
    try {
      await api.deleteCustomer(c.id);
      await refreshWorkspace();
      toast(`Removed ${c.name}.`);
    } catch (err) {
      toast((err as Error).message, 'error');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto max-w-6xl space-y-5 pb-10">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-foreground">Laundry Clients</h1>
          <p className="text-sm text-muted-foreground">
            Manage households, walk-in guests, hotels, offices, and pickup/delivery addresses.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => navigate('/sales/invoices/new')}
            className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-border bg-card px-3.5 text-xs font-semibold hover:bg-secondary cursor-pointer"
          >
            <Shirt className="size-3.5" />
            New Drop-Off Ticket
          </button>
          <button
            type="button"
            onClick={openCreate}
            className="inline-flex h-10 items-center gap-1.5 rounded-lg bg-primary px-4 text-xs font-semibold text-primary-foreground hover:opacity-95 cursor-pointer"
          >
            <Plus className="size-4" />
            Add Client
          </button>
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-4 text-xs tabular-nums">
        <div className="rounded-xl border border-border bg-card p-4">
          <div className="text-muted-foreground flex items-center justify-between">
            Total Clients <Users className="size-4 text-primary" />
          </div>
          <div className="mt-1 text-xl font-bold text-foreground">{stats.count}</div>
        </div>
        <div className="rounded-xl border border-border bg-card p-4">
          <div className="text-muted-foreground flex items-center justify-between">
            Corporate / Hotels <Building2 className="size-4 text-sky-600" />
          </div>
          <div className="mt-1 text-xl font-bold text-foreground">{stats.corporate}</div>
        </div>
        <div className="rounded-xl border border-border bg-card p-4">
          <div className="text-muted-foreground">Unpaid Balances</div>
          <div className="mt-1 text-xl font-bold text-rose-700 dark:text-rose-400">
            {formatMoney(stats.totalDebt, currency)}
          </div>
        </div>
        <div className="rounded-xl border border-border bg-card p-4">
          <div className="text-muted-foreground flex items-center justify-between">
            Client Credits <CreditCard className="size-4 text-emerald-600" />
          </div>
          <div className="mt-1 text-xl font-bold text-emerald-700 dark:text-emerald-400">
            {formatMoney(stats.totalCredit, currency)}
          </div>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2 rounded-xl border border-border bg-card p-3">
        <div className="relative flex-1 min-w-52">
          <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 size-4 text-muted-foreground" />
          <input
            type="text"
            placeholder="Search by client name, phone, pickup address..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="h-9 w-full rounded-md border border-input bg-background pl-9 pr-3 text-xs"
          />
        </div>
        <select
          value={typeFilter}
          onChange={(e) => setTypeFilter(e.target.value)}
          className="h-9 rounded-md border border-input bg-background px-3 text-xs"
        >
          <option value="all">All Client Types</option>
          {LAUNDRY_CUSTOMER_TYPES.map((t) => (
            <option key={t} value={t}>
              {t}
            </option>
          ))}
        </select>
      </div>

      <div className="overflow-x-auto rounded-xl border border-border bg-card">
        <table className="w-full text-xs">
          <thead className="bg-muted/50 text-muted-foreground border-b border-border">
            <tr>
              <th className="px-4 py-3 text-left font-medium">Client</th>
              <th className="px-4 py-3 text-left font-medium">Type</th>
              <th className="px-4 py-3 text-left font-medium">Phone &amp; Pickup Address</th>
              <th className="px-4 py-3 text-right font-medium">Balance Due</th>
              <th className="px-4 py-3 text-right font-medium">Credit</th>
              <th className="px-4 py-3 text-right font-medium">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border tabular-nums">
            {filtered.length === 0 ? (
              <tr>
                <td colSpan={6} className="px-4 py-8 text-center text-muted-foreground">
                  No laundry clients found. Add your first walk-in, household, or corporate client.
                </td>
              </tr>
            ) : (
              filtered.map((c) => (
                <tr key={c.id} className="hover:bg-muted/20">
                  <td className="px-4 py-3">
                    <div className="font-semibold text-foreground">{c.name}</div>
                    {c.contactPerson && (
                      <div className="text-[11px] text-muted-foreground">Attn: {c.contactPerson}</div>
                    )}
                  </td>
                  <td className="px-4 py-3">
                    <span className="inline-block rounded border border-border bg-muted/40 px-2 py-0.5 text-[10px] font-medium">
                      {c.customerType || 'Walk-In'}
                    </span>
                  </td>
                  <td className="px-4 py-3">
                    <div>{c.phone || '—'}</div>
                    <div className="text-[11px] text-muted-foreground truncate max-w-64">
                      {[c.address, c.ghanaPostGps].filter(Boolean).join(' · ') || 'No pickup address'}
                    </div>
                  </td>
                  <td className={`px-4 py-3 text-right font-semibold ${c.balance > 0 ? 'text-rose-700 dark:text-rose-400' : 'text-muted-foreground'}`}>
                    {formatMoney(c.balance || 0, currency)}
                  </td>
                  <td className={`px-4 py-3 text-right font-semibold ${(c.creditBalance || 0) > 0 ? 'text-emerald-700 dark:text-emerald-400' : 'text-muted-foreground'}`}>
                    {formatMoney(c.creditBalance || 0, currency)}
                  </td>
                  <td className="px-4 py-3 text-right whitespace-nowrap">
                    <div className="inline-flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => navigate(`/sales/statements?customer=${encodeURIComponent(c.id)}`)}
                        className="rounded border border-border px-2 py-1 text-[11px] font-medium hover:bg-secondary cursor-pointer"
                      >
                        Statement
                      </button>
                      <button
                        type="button"
                        onClick={() => openEdit(c)}
                        className="rounded border border-border p-1.5 hover:bg-secondary cursor-pointer"
                        title="Edit client"
                      >
                        <Pencil className="size-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => handleDelete(c)}
                        className="rounded border border-border p-1.5 text-muted-foreground hover:text-destructive hover:bg-destructive/10 cursor-pointer"
                        title="Delete client"
                      >
                        <Trash2 className="size-3.5" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" onClick={() => setModalOpen(false)}>
          <form
            onSubmit={saveCustomer}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg rounded-xl border border-border bg-card p-5 space-y-4 shadow-xl text-xs"
          >
            <div className="flex items-center justify-between border-b border-border pb-3">
              <h2 className="text-base font-bold">{editing ? 'Edit Laundry Client' : 'New Laundry Client'}</h2>
              <button type="button" onClick={() => setModalOpen(false)} className="p-1 rounded hover:bg-secondary cursor-pointer">
                <X className="size-4" />
              </button>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="space-y-1 sm:col-span-2">
                <span className="font-medium">Client / Company Name *</span>
                <input
                  required
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  placeholder="e.g. Ama Mensah or Golden Tulip Hotel"
                  className="h-9 w-full rounded-md border border-input bg-background px-3 text-xs"
                />
              </label>
              <label className="space-y-1">
                <span className="font-medium">Client Type</span>
                <select
                  value={form.customerType}
                  onChange={(e) => setForm({ ...form, customerType: e.target.value })}
                  className="h-9 w-full rounded-md border border-input bg-background px-2.5 text-xs"
                >
                  {LAUNDRY_CUSTOMER_TYPES.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>
              </label>
              <label className="space-y-1">
                <span className="font-medium">Phone Number (for SMS alerts)</span>
                <input
                  value={form.phone}
                  onChange={(e) => setForm({ ...form, phone: e.target.value })}
                  placeholder="024 XXX XXXX"
                  className="h-9 w-full rounded-md border border-input bg-background px-3 text-xs"
                />
              </label>
              <label className="space-y-1">
                <span className="font-medium">Contact Person (if corporate)</span>
                <input
                  value={form.contactPerson}
                  onChange={(e) => setForm({ ...form, contactPerson: e.target.value })}
                  className="h-9 w-full rounded-md border border-input bg-background px-3 text-xs"
                />
              </label>
              <label className="space-y-1">
                <span className="font-medium">Email</span>
                <input
                  type="email"
                  value={form.email}
                  onChange={(e) => setForm({ ...form, email: e.target.value })}
                  className="h-9 w-full rounded-md border border-input bg-background px-3 text-xs"
                />
              </label>
              <label className="space-y-1 sm:col-span-2">
                <span className="font-medium">Pickup / Delivery Address</span>
                <input
                  value={form.address}
                  onChange={(e) => setForm({ ...form, address: e.target.value })}
                  placeholder="Area, street, landmark"
                  className="h-9 w-full rounded-md border border-input bg-background px-3 text-xs"
                />
              </label>
              <label className="space-y-1">
                <span className="font-medium">GhanaPost GPS</span>
                <input
                  value={form.ghanaPostGps}
                  onChange={(e) => setForm({ ...form, ghanaPostGps: e.target.value })}
                  placeholder="GA-XXX-XXXX"
                  className="h-9 w-full rounded-md border border-input bg-background px-3 text-xs"
                />
              </label>
              <label className="space-y-1">
                <span className="font-medium">Credit Limit ({currency})</span>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  value={form.debtLimit}
                  onChange={(e) => setForm({ ...form, debtLimit: e.target.value })}
                  placeholder="Optional"
                  className="h-9 w-full rounded-md border border-input bg-background px-3 text-right tabular-nums text-xs"
                />
              </label>
            </div>
            <div className="flex justify-end gap-2 pt-2 border-t border-border">
              <button type="button" onClick={() => setModalOpen(false)} className="h-9 rounded-md border border-border px-4 font-medium hover:bg-secondary cursor-pointer">
                Cancel
              </button>
              <button type="submit" disabled={busy} className="h-9 rounded-md bg-primary px-5 font-semibold text-primary-foreground cursor-pointer disabled:opacity-50">
                {busy ? 'Saving...' : editing ? 'Save Changes' : 'Add Client'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

/* ============================================================================
   2. LAUNDRY SUPPLIERS PAGE (/sales/suppliers)
   ============================================================================ */
export function LaundrySuppliersPage() {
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

  const [form, setForm] = useState({
    name: '',
    contactPerson: '',
    phone: '',
    momoNumber: '',
    momoNetwork: 'MTN',
    paymentAccountName: '',
    email: '',
    address: '',
    category: LAUNDRY_SUPPLIER_CATEGORIES[0] as string,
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
      category: LAUNDRY_SUPPLIER_CATEGORIES[0],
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
      category: s.category || LAUNDRY_SUPPLIER_CATEGORIES[0],
    });
    setModalOpen(true);
  }

  async function saveSupplier(e: React.FormEvent) {
    e.preventDefault();
    if (!form.name.trim()) {
      toast('Enter supplier name.', 'error');
      return;
    }
    setBusy(true);
    try {
      const payload = { businessId: bizId, ...form, name: form.name.trim() };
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
      toast((err as Error).message, 'error');
    } finally {
      setBusy(false);
    }
  }

  async function handleDelete(s: Supplier) {
    setBusy(true);
    try {
      await api.deleteSupplier(s.id);
      await refreshWorkspace();
      toast(`Removed ${s.name}.`);
    } catch (err) {
      toast((err as Error).message, 'error');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto max-w-6xl space-y-5 pb-10">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-foreground">Laundry Suppliers</h1>
          <p className="text-sm text-muted-foreground">
            Detergent, bleach, starch, hanger, polybag, water, and machine maintenance vendors.
          </p>
        </div>
        <button
          type="button"
          onClick={openCreate}
          className="inline-flex h-10 items-center gap-1.5 rounded-lg bg-primary px-4 text-xs font-semibold text-primary-foreground hover:opacity-95 cursor-pointer"
        >
          <Plus className="size-4" />
          Add Supplier
        </button>
      </div>

      <div className="flex flex-wrap items-center gap-2 rounded-xl border border-border bg-card p-3">
        <div className="relative flex-1 min-w-52">
          <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 size-4 text-muted-foreground" />
          <input
            type="text"
            placeholder="Search detergent, packaging, water or parts suppliers..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="h-9 w-full rounded-md border border-input bg-background pl-9 pr-3 text-xs"
          />
        </div>
        <select
          value={catFilter}
          onChange={(e) => setCatFilter(e.target.value)}
          className="h-9 rounded-md border border-input bg-background px-3 text-xs"
        >
          <option value="all">All Supply Categories</option>
          {LAUNDRY_SUPPLIER_CATEGORIES.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>
      </div>

      <div className="overflow-x-auto rounded-xl border border-border bg-card">
        <table className="w-full text-xs">
          <thead className="bg-muted/50 text-muted-foreground border-b border-border">
            <tr>
              <th className="px-4 py-3 text-left font-medium">Supplier</th>
              <th className="px-4 py-3 text-left font-medium">Category</th>
              <th className="px-4 py-3 text-left font-medium">Phone &amp; MoMo</th>
              <th className="px-4 py-3 text-left font-medium">Address</th>
              <th className="px-4 py-3 text-right font-medium">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {filtered.length === 0 ? (
              <tr>
                <td colSpan={5} className="px-4 py-8 text-center text-muted-foreground">
                  <Truck className="mx-auto size-6 mb-2 opacity-50" />
                  No laundry suppliers added yet.
                </td>
              </tr>
            ) : (
              filtered.map((s) => (
                <tr key={s.id} className="hover:bg-muted/20">
                  <td className="px-4 py-3">
                    <div className="font-semibold text-foreground">{s.name}</div>
                    {s.contactPerson && <div className="text-[11px] text-muted-foreground">{s.contactPerson}</div>}
                  </td>
                  <td className="px-4 py-3">
                    <span className="inline-block rounded border border-border bg-muted/40 px-2 py-0.5 text-[10px] font-medium">
                      {s.category || 'Other'}
                    </span>
                  </td>
                  <td className="px-4 py-3">
                    <div>{s.phone || '—'}</div>
                    {s.momoNumber && (
                      <div className="text-[11px] text-muted-foreground">
                        MoMo ({s.momoNetwork || 'MTN'}): {s.momoNumber}
                      </div>
                    )}
                  </td>
                  <td className="px-4 py-3 text-muted-foreground">{s.address || '—'}</td>
                  <td className="px-4 py-3 text-right whitespace-nowrap">
                    <div className="inline-flex items-center gap-1.5">
                      <button type="button" onClick={() => openEdit(s)} className="rounded border border-border p-1.5 hover:bg-secondary cursor-pointer">
                        <Pencil className="size-3.5" />
                      </button>
                      <button type="button" disabled={busy} onClick={() => handleDelete(s)} className="rounded border border-border p-1.5 text-muted-foreground hover:text-destructive hover:bg-destructive/10 cursor-pointer">
                        <Trash2 className="size-3.5" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" onClick={() => setModalOpen(false)}>
          <form
            onSubmit={saveSupplier}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg rounded-xl border border-border bg-card p-5 space-y-4 shadow-xl text-xs"
          >
            <div className="flex items-center justify-between border-b border-border pb-3">
              <h2 className="text-base font-bold">{editing ? 'Edit Supplier' : 'New Laundry Supplier'}</h2>
              <button type="button" onClick={() => setModalOpen(false)} className="p-1 rounded hover:bg-secondary cursor-pointer">
                <X className="size-4" />
              </button>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="space-y-1 sm:col-span-2">
                <span className="font-medium">Supplier Name *</span>
                <input required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="e.g. CleanPro Detergents Ltd" className="h-9 w-full rounded-md border border-input bg-background px-3 text-xs" />
              </label>
              <label className="space-y-1">
                <span className="font-medium">Supply Category</span>
                <select value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })} className="h-9 w-full rounded-md border border-input bg-background px-2.5 text-xs">
                  {LAUNDRY_SUPPLIER_CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
                </select>
              </label>
              <label className="space-y-1">
                <span className="font-medium">Contact Person</span>
                <input value={form.contactPerson} onChange={(e) => setForm({ ...form, contactPerson: e.target.value })} className="h-9 w-full rounded-md border border-input bg-background px-3 text-xs" />
              </label>
              <label className="space-y-1">
                <span className="font-medium">Phone</span>
                <input value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} className="h-9 w-full rounded-md border border-input bg-background px-3 text-xs" />
              </label>
              <label className="space-y-1">
                <span className="font-medium">MoMo Number</span>
                <input value={form.momoNumber} onChange={(e) => setForm({ ...form, momoNumber: e.target.value })} className="h-9 w-full rounded-md border border-input bg-background px-3 text-xs" />
              </label>
              <label className="space-y-1">
                <span className="font-medium">MoMo Network</span>
                <select value={form.momoNetwork} onChange={(e) => setForm({ ...form, momoNetwork: e.target.value })} className="h-9 w-full rounded-md border border-input bg-background px-2.5 text-xs">
                  <option value="MTN">MTN</option>
                  <option value="Telecel">Telecel</option>
                  <option value="AirtelTigo">AirtelTigo</option>
                </select>
              </label>
              <label className="space-y-1">
                <span className="font-medium">Payment Account Name</span>
                <input value={form.paymentAccountName} onChange={(e) => setForm({ ...form, paymentAccountName: e.target.value })} className="h-9 w-full rounded-md border border-input bg-background px-3 text-xs" />
              </label>
              <label className="space-y-1 sm:col-span-2">
                <span className="font-medium">Address</span>
                <input value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} className="h-9 w-full rounded-md border border-input bg-background px-3 text-xs" />
              </label>
            </div>
            <div className="flex justify-end gap-2 pt-2 border-t border-border">
              <button type="button" onClick={() => setModalOpen(false)} className="h-9 rounded-md border border-border px-4 font-medium hover:bg-secondary cursor-pointer">Cancel</button>
              <button type="submit" disabled={busy} className="h-9 rounded-md bg-primary px-5 font-semibold text-primary-foreground cursor-pointer disabled:opacity-50">
                {busy ? 'Saving...' : editing ? 'Save Changes' : 'Add Supplier'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

/* ============================================================================
   3. LAUNDRY SERVICES & RATE CARD (/sales/items)
   ============================================================================ */
export function LaundryItemsPage() {
  const { workspace, activeBusiness, user, navigate, refreshWorkspace, toast } = useApp();
  const isCeo = user?.role === 'ceo';
  const bizId = activeBusiness?.id || '';
  const currency = activeBusiness?.currency || 'GHS';

  const items = useMemo(
    () => (workspace?.items || []).filter((i) => i.businessId === bizId),
    [workspace?.items, bizId]
  );

  const customCategories = useMemo(
    () => (workspace?.catalogCategories || []).filter((c) => c.businessId === bizId),
    [workspace?.catalogCategories, bizId]
  );

  const allCategoryNames = useMemo(
    () => Array.from(new Set<string>([...LAUNDRY_SERVICE_CATEGORIES, ...customCategories.map((c) => c.name)])),
    [customCategories]
  );

  const [search, setSearch] = useState('');
  const [catFilter, setCatFilter] = useState('all');
  const [modalOpen, setModalOpen] = useState(false);
  const [catModalOpen, setCatModalOpen] = useState(false);
  const [editing, setEditing] = useState<CatalogItem | null>(null);
  const [busy, setBusy] = useState(false);

  const [newCatName, setNewCatName] = useState('');
  const [newCatSubs, setNewCatSubs] = useState('');

  const [form, setForm] = useState({
    code: '',
    name: '',
    category: LAUNDRY_SERVICE_CATEGORIES[0] as string,
    customSubCategory: '',
    kind: 'service' as 'service' | 'product',
    unit: 'piece',
    unitPrice: '',
    costPrice: '',
    taxRate: '0',
    status: 'active' as 'active' | 'inactive',
  });

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items.filter((it) => {
      if (catFilter !== 'all' && (it.category || 'Others') !== catFilter) return false;
      if (!q) return true;
      return `${it.code} ${it.name} ${it.category || ''} ${it.customSubCategory || ''} ${it.unit}`.toLowerCase().includes(q);
    });
  }, [items, search, catFilter]);

  function openCreate() {
    setEditing(null);
    setForm({
      code: '',
      name: '',
      category: LAUNDRY_SERVICE_CATEGORIES[0],
      customSubCategory: '',
      kind: 'service',
      unit: 'piece',
      unitPrice: '',
      costPrice: '',
      taxRate: '0',
      status: 'active',
    });
    setModalOpen(true);
  }

  function openEdit(it: CatalogItem) {
    setEditing(it);
    setForm({
      code: it.code || '',
      name: it.name || '',
      category: it.category || LAUNDRY_SERVICE_CATEGORIES[0],
      customSubCategory: it.customSubCategory || '',
      kind: it.kind || 'service',
      unit: it.unit || 'piece',
      unitPrice: String(it.unitPrice ?? ''),
      costPrice: String(it.costPrice ?? ''),
      taxRate: String(it.taxRate ?? 0),
      status: it.status || 'active',
    });
    setModalOpen(true);
  }

  async function saveItem(e: React.FormEvent) {
    e.preventDefault();
    if (!form.name.trim()) {
      toast('Enter service or product name.', 'error');
      return;
    }
    setBusy(true);
    try {
      const payload = {
        businessId: bizId,
        code: form.code.trim() || `LN-${Date.now().toString().slice(-4)}`,
        name: form.name.trim(),
        category: form.category,
        customSubCategory: form.customSubCategory.trim() || undefined,
        kind: form.kind,
        unit: form.unit,
        unitPrice: round2(Number(form.unitPrice || 0)),
        costPrice: round2(Number(form.costPrice || 0)),
        taxRate: Number(form.taxRate || 0),
        status: form.status,
      };
      if (editing) {
        await api.updateItem(editing.id, payload);
        toast('Laundry service updated.');
      } else {
        await api.createItem(payload);
        toast('Laundry service added.');
      }
      setModalOpen(false);
      await refreshWorkspace();
    } catch (err) {
      toast((err as Error).message, 'error');
    } finally {
      setBusy(false);
    }
  }

  async function loadStarterRateCard() {
    setBusy(true);
    try {
      const res = await api.bulkImportItems({
        businessId: bizId,
        mode: 'skip',
        items: LAUNDRY_STARTER_CATALOG.map((item) => ({
          code: item.code,
          name: item.name,
          category: item.category,
          kind: item.kind,
          unit: item.unit,
          unitPrice: item.unitPrice,
          costPrice: item.costPrice,
          taxRate: 0,
          status: 'active',
        })),
      });
      await refreshWorkspace();
      toast(`Added ${res.created} starter laundry services (${res.skipped} already existed).`);
    } catch (err) {
      toast((err as Error).message, 'error');
    } finally {
      setBusy(false);
    }
  }

  async function handleAddCategory(e: React.FormEvent) {
    e.preventDefault();
    if (!newCatName.trim()) {
      toast('Enter category name.', 'error');
      return;
    }
    setBusy(true);
    try {
      const subs = newCatSubs.split(',').map((s) => s.trim()).filter(Boolean);
      await api.createCatalogCategory({ businessId: bizId, name: newCatName.trim(), subCategories: subs });
      setNewCatName('');
      setNewCatSubs('');
      await refreshWorkspace();
      toast('Category saved.');
    } catch (err) {
      toast((err as Error).message, 'error');
    } finally {
      setBusy(false);
    }
  }

  async function handleDeleteItem(it: CatalogItem) {
    setBusy(true);
    try {
      await api.deleteItem(it.id);
      await refreshWorkspace();
      toast(`Removed ${it.name}.`);
    } catch (err) {
      toast((err as Error).message, 'error');
    } finally {
      setBusy(false);
    }
  }

  const selectedCatObj = customCategories.find((c) => c.name === form.category);

  return (
    <div className="mx-auto max-w-6xl space-y-5 pb-10">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-foreground">Laundry Services &amp; Rate Card</h1>
          <p className="text-sm text-muted-foreground">
            Garment pricing by piece, kg, load, suit, or set — covering wash, iron, dry clean, bedding &amp; express.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            disabled={busy}
            onClick={loadStarterRateCard}
            className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-primary/40 bg-primary/5 px-3.5 text-xs font-semibold text-primary hover:bg-primary/10 cursor-pointer disabled:opacity-50"
          >
            <Sparkles className="size-3.5" />
            Load Standard Laundry Rates
          </button>
          {isCeo && (
            <button
              type="button"
              onClick={() => setCatModalOpen(true)}
              className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-border bg-card px-3.5 text-xs font-semibold hover:bg-secondary cursor-pointer"
            >
              Manage Categories
            </button>
          )}
          <button
            type="button"
            onClick={() => navigate('/sales/sample-prices/new')}
            className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-border bg-card px-3.5 text-xs font-semibold hover:bg-secondary cursor-pointer"
          >
            <Send className="size-3.5" />
            Send Price List
          </button>
          <button
            type="button"
            onClick={openCreate}
            className="inline-flex h-10 items-center gap-1.5 rounded-lg bg-primary px-4 text-xs font-semibold text-primary-foreground hover:opacity-95 cursor-pointer"
          >
            <Plus className="size-4" />
            Add Service
          </button>
        </div>
      </div>

      {/* Category filter pills */}
      <div className="flex flex-wrap gap-1.5">
        <button
          type="button"
          onClick={() => setCatFilter('all')}
          className={`rounded-lg px-3 py-1.5 text-xs font-medium cursor-pointer ${catFilter === 'all' ? 'bg-primary text-primary-foreground' : 'border border-border bg-card hover:bg-secondary'}`}
        >
          All ({items.length})
        </button>
        {allCategoryNames.map((cat) => {
          const cnt = items.filter((i) => i.category === cat).length;
          if (cnt === 0 && catFilter !== cat) return null;
          return (
            <button
              key={cat}
              type="button"
              onClick={() => setCatFilter(cat)}
              className={`rounded-lg px-3 py-1.5 text-xs font-medium cursor-pointer ${catFilter === cat ? 'bg-primary text-primary-foreground' : 'border border-border bg-card hover:bg-secondary'}`}
            >
              {cat} ({cnt})
            </button>
          );
        })}
      </div>

      <div className="relative max-w-md">
        <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 size-4 text-muted-foreground" />
        <input
          type="text"
          placeholder="Search shirts, suits, duvets, wash & fold..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="h-9 w-full rounded-md border border-input bg-card pl-9 pr-3 text-xs"
        />
      </div>

      <div className="overflow-x-auto rounded-xl border border-border bg-card">
        <table className="w-full text-xs">
          <thead className="bg-muted/50 text-muted-foreground border-b border-border">
            <tr>
              <th className="px-4 py-3 text-left font-medium">Code</th>
              <th className="px-4 py-3 text-left font-medium">Service / Garment Item</th>
              <th className="px-4 py-3 text-left font-medium">Category</th>
              <th className="px-4 py-3 text-left font-medium">Unit</th>
              <th className="px-4 py-3 text-right font-medium">Rate</th>
              {isCeo && <th className="px-4 py-3 text-right font-medium">Cost / Margin</th>}
              <th className="px-4 py-3 text-right font-medium">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border tabular-nums">
            {filtered.length === 0 ? (
              <tr>
                <td colSpan={isCeo ? 7 : 6} className="px-4 py-8 text-center text-muted-foreground">
                  No laundry services yet. Click <strong>Load Standard Laundry Rates</strong> to populate 23 ready-to-use Ghanaian laundry rates instantly.
                </td>
              </tr>
            ) : (
              filtered.map((it) => {
                const margin = round2(Number(it.unitPrice || 0) - Number(it.costPrice || 0));
                return (
                  <tr key={it.id} className="hover:bg-muted/20">
                    <td className="px-4 py-3 font-mono text-[11px] text-muted-foreground">{it.code}</td>
                    <td className="px-4 py-3">
                      <div className="font-semibold text-foreground">{it.name}</div>
                      {it.customSubCategory && <div className="text-[10px] text-muted-foreground">{it.customSubCategory}</div>}
                    </td>
                    <td className="px-4 py-3">
                      <span className="inline-block rounded border border-border bg-muted/40 px-2 py-0.5 text-[10px] font-medium">
                        {it.category || 'Others'}
                      </span>
                    </td>
                    <td className="px-4 py-3 capitalize text-muted-foreground">per {it.unit}</td>
                    <td className="px-4 py-3 text-right font-bold text-foreground">
                      {formatMoney(it.unitPrice, currency)}
                    </td>
                    {isCeo && (
                      <td className="px-4 py-3 text-right">
                        <div className="text-muted-foreground">{formatMoney(it.costPrice || 0, currency)}</div>
                        <div className={`text-[10px] font-semibold ${margin >= 0 ? 'text-emerald-700' : 'text-destructive'}`}>
                          +{formatMoney(margin, currency)}
                        </div>
                      </td>
                    )}
                    <td className="px-4 py-3 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        <button type="button" onClick={() => openEdit(it)} className="rounded border border-border p-1.5 hover:bg-secondary cursor-pointer">
                          <Pencil className="size-3.5" />
                        </button>
                        <button type="button" disabled={busy} onClick={() => handleDeleteItem(it)} className="rounded border border-border p-1.5 text-muted-foreground hover:text-destructive hover:bg-destructive/10 cursor-pointer">
                          <Trash2 className="size-3.5" />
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

      {/* Add/Edit Service Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" onClick={() => setModalOpen(false)}>
          <form onSubmit={saveItem} onClick={(e) => e.stopPropagation()} className="w-full max-w-lg rounded-xl border border-border bg-card p-5 space-y-4 shadow-xl text-xs">
            <div className="flex items-center justify-between border-b border-border pb-3">
              <h2 className="text-base font-bold">{editing ? 'Edit Laundry Service' : 'New Laundry Service'}</h2>
              <button type="button" onClick={() => setModalOpen(false)} className="p-1 rounded hover:bg-secondary cursor-pointer"><X className="size-4" /></button>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="space-y-1 sm:col-span-2">
                <span className="font-medium">Service / Garment Name *</span>
                <input required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="e.g. 2-Piece Suit — Dry Clean" className="h-9 w-full rounded-md border border-input bg-background px-3 text-xs" />
              </label>
              <label className="space-y-1">
                <span className="font-medium">Code</span>
                <input value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value })} placeholder="e.g. DC-SU2" className="h-9 w-full rounded-md border border-input bg-background px-3 text-xs" />
              </label>
              <label className="space-y-1">
                <span className="font-medium">Type</span>
                <select value={form.kind} onChange={(e) => setForm({ ...form, kind: e.target.value as 'service' | 'product' })} className="h-9 w-full rounded-md border border-input bg-background px-2.5 text-xs">
                  <option value="service">Laundry Service</option>
                  <option value="product">Retail Product (Detergent / Bag)</option>
                </select>
              </label>
              <label className="space-y-1">
                <span className="font-medium">Category</span>
                <select value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })} className="h-9 w-full rounded-md border border-input bg-background px-2.5 text-xs">
                  {allCategoryNames.map((c) => <option key={c} value={c}>{c}</option>)}
                </select>
              </label>
              <label className="space-y-1">
                <span className="font-medium">Sub-category (optional)</span>
                {selectedCatObj?.subCategories?.length ? (
                  <select value={form.customSubCategory} onChange={(e) => setForm({ ...form, customSubCategory: e.target.value })} className="h-9 w-full rounded-md border border-input bg-background px-2.5 text-xs">
                    <option value="">None</option>
                    {selectedCatObj.subCategories.map((sc) => <option key={sc} value={sc}>{sc}</option>)}
                  </select>
                ) : (
                  <input value={form.customSubCategory} onChange={(e) => setForm({ ...form, customSubCategory: e.target.value })} placeholder="e.g. Menswear, Bridal" className="h-9 w-full rounded-md border border-input bg-background px-3 text-xs" />
                )}
              </label>
              <label className="space-y-1">
                <span className="font-medium">Billing Unit</span>
                <select value={form.unit} onChange={(e) => setForm({ ...form, unit: e.target.value })} className="h-9 w-full rounded-md border border-input bg-background px-2.5 text-xs">
                  {LAUNDRY_UNITS.map((u) => <option key={u} value={u}>per {u}</option>)}
                </select>
              </label>
              <label className="space-y-1">
                <span className="font-medium">Selling Rate ({currency}) *</span>
                <input required type="number" step="0.01" min="0" value={form.unitPrice} onChange={(e) => setForm({ ...form, unitPrice: e.target.value })} className="h-9 w-full rounded-md border border-input bg-background px-3 text-right tabular-nums text-xs" />
              </label>
              <label className="space-y-1">
                <span className="font-medium">Direct Cost ({currency})</span>
                <input type="number" step="0.01" min="0" value={form.costPrice} onChange={(e) => setForm({ ...form, costPrice: e.target.value })} className="h-9 w-full rounded-md border border-input bg-background px-3 text-right tabular-nums text-xs" />
              </label>
              <label className="space-y-1">
                <span className="font-medium">Status</span>
                <select value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value as 'active' | 'inactive' })} className="h-9 w-full rounded-md border border-input bg-background px-2.5 text-xs">
                  <option value="active">Active</option>
                  <option value="inactive">Inactive</option>
                </select>
              </label>
            </div>
            <div className="flex justify-end gap-2 pt-2 border-t border-border">
              <button type="button" onClick={() => setModalOpen(false)} className="h-9 rounded-md border border-border px-4 font-medium hover:bg-secondary cursor-pointer">Cancel</button>
              <button type="submit" disabled={busy} className="h-9 rounded-md bg-primary px-5 font-semibold text-primary-foreground cursor-pointer disabled:opacity-50">
                {busy ? 'Saving...' : editing ? 'Save Changes' : 'Add Service'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* CEO Category Manager Modal */}
      {isCeo && catModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" onClick={() => setCatModalOpen(false)}>
          <div onClick={(e) => e.stopPropagation()} className="w-full max-w-md rounded-xl border border-border bg-card p-5 space-y-4 shadow-xl text-xs">
            <div className="flex items-center justify-between border-b border-border pb-3">
              <h2 className="text-base font-bold">Manage Laundry Categories</h2>
              <button type="button" onClick={() => setCatModalOpen(false)} className="p-1 rounded hover:bg-secondary cursor-pointer"><X className="size-4" /></button>
            </div>
            <form onSubmit={handleAddCategory} className="space-y-2.5">
              <input required value={newCatName} onChange={(e) => setNewCatName(e.target.value)} placeholder="New category (e.g. Carpet & Sofa Cleaning)" className="h-9 w-full rounded-md border border-input bg-background px-3 text-xs" />
              <input value={newCatSubs} onChange={(e) => setNewCatSubs(e.target.value)} placeholder="Sub-categories, comma-separated (optional)" className="h-9 w-full rounded-md border border-input bg-background px-3 text-xs" />
              <button type="submit" disabled={busy} className="h-9 w-full rounded-md bg-primary font-semibold text-primary-foreground cursor-pointer">Add Category</button>
            </form>
            {customCategories.length > 0 && (
              <div className="divide-y divide-border rounded-lg border border-border max-h-48 overflow-y-auto">
                {customCategories.map((cat) => (
                  <div key={cat.id} className="flex items-center justify-between px-3 py-2">
                    <div>
                      <div className="font-semibold">{cat.name}</div>
                      {cat.subCategories.length > 0 && <div className="text-[10px] text-muted-foreground">{cat.subCategories.join(', ')}</div>}
                    </div>
                    <button
                      type="button"
                      onClick={async () => {
                        await api.deleteCatalogCategory(cat.id);
                        await refreshWorkspace();
                        toast('Category deleted.');
                      }}
                      className="text-muted-foreground hover:text-destructive p-1 cursor-pointer"
                    >
                      <Trash2 className="size-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

/* ============================================================================
   4. LAUNDRY SAMPLE PRICE LISTS (/sales/sample-prices)
   ============================================================================ */
export function LaundrySamplePricesListPage() {
  const { workspace, activeBusiness, navigate, refreshWorkspace, toast } = useApp();
  const bizId = activeBusiness?.id || '';
  const lists = useMemo(
    () => (workspace?.priceSamples || []).filter((p) => p.businessId === bizId),
    [workspace?.priceSamples, bizId]
  );

  return (
    <div className="mx-auto max-w-5xl space-y-5 pb-10">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-foreground">Send Laundry Rate Card</h1>
          <p className="text-sm text-muted-foreground">Share clean Wash, Iron, Dry Clean &amp; Express price lists with clients via SMS.</p>
        </div>
        <button
          type="button"
          onClick={() => navigate('/sales/sample-prices/new')}
          className="inline-flex h-10 items-center gap-1.5 rounded-lg bg-primary px-4 text-xs font-semibold text-primary-foreground cursor-pointer"
        >
          <Plus className="size-4" />
          New Price List
        </button>
      </div>

      <div className="overflow-x-auto rounded-xl border border-border bg-card">
        <table className="w-full text-xs">
          <thead className="bg-muted/50 text-muted-foreground border-b border-border">
            <tr>
              <th className="px-4 py-3 text-left font-medium">#</th>
              <th className="px-4 py-3 text-left font-medium">Title / Client</th>
              <th className="px-4 py-3 text-center font-medium">Services</th>
              <th className="px-4 py-3 text-left font-medium">Date</th>
              <th className="px-4 py-3 text-left font-medium">Status</th>
              <th className="px-4 py-3 text-right font-medium">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {lists.length === 0 ? (
              <tr>
                <td colSpan={6} className="px-4 py-8 text-center text-muted-foreground">
                  No laundry rate cards sent yet.
                </td>
              </tr>
            ) : (
              lists.map((ps) => (
                <tr key={ps.id} className="hover:bg-muted/20">
                  <td className="px-4 py-3 font-mono text-[11px]">{ps.sampleNumber}</td>
                  <td className="px-4 py-3">
                    <div className="font-semibold text-foreground">{ps.title}</div>
                    <div className="text-[11px] text-muted-foreground">{ps.customerName}</div>
                  </td>
                  <td className="px-4 py-3 text-center">{ps.items.length}</td>
                  <td className="px-4 py-3 text-muted-foreground">{formatDate(ps.createdAt)}</td>
                  <td className="px-4 py-3">
                    <span className={`inline-block rounded px-2 py-0.5 text-[10px] font-semibold uppercase ${ps.status === 'sent' ? 'bg-emerald-500/15 text-emerald-700' : 'bg-muted text-muted-foreground'}`}>
                      {ps.status}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-right whitespace-nowrap">
                    <div className="inline-flex gap-1.5">
                      <button type="button" onClick={() => navigate(`/sales/sample-prices/${ps.id}`)} className="rounded border border-border px-2.5 py-1 text-[11px] font-medium hover:bg-secondary cursor-pointer inline-flex items-center gap-1">
                        <Eye className="size-3" /> View
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          await api.deletePriceSample(ps.id);
                          await refreshWorkspace();
                          toast('Rate card deleted.');
                        }}
                        className="rounded border border-border p-1 text-muted-foreground hover:text-destructive cursor-pointer"
                      >
                        <Trash2 className="size-3.5" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function LaundryNewSamplePriceListPage() {
  const { workspace, activeBusiness, navigate, refreshWorkspace, toast } = useApp();
  const bizId = activeBusiness?.id || '';
  const currency = activeBusiness?.currency || 'GHS';
  const customers = useMemo(() => (workspace?.customers || []).filter((c) => c.businessId === bizId), [workspace?.customers, bizId]);
  const catalog = useMemo(() => (workspace?.items || []).filter((i) => i.businessId === bizId && i.status !== 'inactive'), [workspace?.items, bizId]);

  const [title, setTitle] = useState('Laundry & Dry Cleaning Rate Card');
  const [customerId, setCustomerId] = useState('');
  const [notes, setNotes] = useState('Turnaround: Standard 24–48 hrs · Express Same-Day available. Free pickup for bulk hotel/office orders.');
  const [selectedIds, setSelectedIds] = useState<string[]>(() => catalog.map((c) => c.id));
  const [busy, setBusy] = useState(false);

  const selectedCustomer = customers.find((c) => c.id === customerId);

  async function handleSave(sendNow: boolean) {
    if (!customerId) {
      toast('Select a client first.', 'error');
      return;
    }
    const chosen: PriceSampleItem[] = catalog
      .filter((c) => selectedIds.includes(c.id))
      .map((c) => ({
        itemId: c.id,
        code: c.code,
        name: c.name,
        category: c.category,
        unit: c.unit,
        unitPrice: c.unitPrice,
      }));
    if (chosen.length === 0) {
      toast('Select at least one laundry service.', 'error');
      return;
    }
    setBusy(true);
    try {
      const created = await api.createPriceSample({
        businessId: bizId,
        title: title.trim() || 'Laundry Rate Card',
        customerId,
        customerName: selectedCustomer?.name || 'Client',
        customerPhone: selectedCustomer?.phone || '',
        pricingTier: 'standard',
        items: chosen,
        notes: notes.trim(),
      });
      if (sendNow && selectedCustomer?.phone) {
        try {
          await api.sendPriceSampleSms(created.id, { phone: selectedCustomer.phone });
          toast('Laundry rate card saved and sent via SMS.');
        } catch (err) {
          toast(`Saved, but SMS failed: ${(err as Error).message}`, 'error');
        }
      } else {
        toast('Laundry rate card saved.');
      }
      await refreshWorkspace();
      navigate(`/sales/sample-prices/${created.id}`);
    } catch (err) {
      toast((err as Error).message, 'error');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto max-w-4xl space-y-5 pb-10 text-xs">
      <button type="button" onClick={() => navigate('/sales/sample-prices')} className="inline-flex items-center gap-1 text-muted-foreground hover:text-foreground cursor-pointer">
        <ArrowLeft className="size-3.5" /> Back to Rate Cards
      </button>
      <div className="rounded-xl border border-border bg-card p-5 space-y-4">
        <h1 className="text-xl font-bold text-foreground">New Laundry Rate Card</h1>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="space-y-1">
            <span className="font-medium">Title</span>
            <input value={title} onChange={(e) => setTitle(e.target.value)} className="h-9 w-full rounded-md border border-input bg-background px-3 text-xs" />
          </label>
          <label className="space-y-1">
            <span className="font-medium">Client *</span>
            <select value={customerId} onChange={(e) => setCustomerId(e.target.value)} className="h-9 w-full rounded-md border border-input bg-background px-2.5 text-xs">
              <option value="">Choose client...</option>
              {customers.map((c) => <option key={c.id} value={c.id}>{c.name} {c.phone ? `(${c.phone})` : ''}</option>)}
            </select>
          </label>
        </div>

        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <span className="font-semibold">Include Laundry Services ({selectedIds.length}/{catalog.length})</span>
            <button type="button" onClick={() => setSelectedIds(selectedIds.length === catalog.length ? [] : catalog.map((c) => c.id))} className="text-primary font-medium hover:underline cursor-pointer">
              {selectedIds.length === catalog.length ? 'Clear all' : 'Select all'}
            </button>
          </div>
          {catalog.length === 0 ? (
            <p className="rounded border border-dashed border-border p-4 text-muted-foreground">No services in your catalog yet. Load standard laundry rates from Laundry Services first.</p>
          ) : (
            <div className="grid gap-1.5 sm:grid-cols-2 max-h-80 overflow-y-auto rounded-lg border border-border p-2.5">
              {catalog.map((c) => {
                const checked = selectedIds.includes(c.id);
                return (
                  <label key={c.id} className={`flex items-center justify-between gap-2 rounded border p-2 cursor-pointer ${checked ? 'border-primary/40 bg-primary/5' : 'border-border'}`}>
                    <span className="flex items-center gap-2 truncate">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => setSelectedIds((prev) => checked ? prev.filter((id) => id !== c.id) : [...prev, c.id])}
                        className="accent-primary"
                      />
                      <span className="truncate font-medium">{c.name}</span>
                    </span>
                    <span className="font-semibold tabular-nums shrink-0">{formatMoney(c.unitPrice, currency)}/{c.unit}</span>
                  </label>
                );
              })}
            </div>
          )}
        </div>

        <label className="block space-y-1">
          <span className="font-medium">Terms / Turnaround Notes</span>
          <textarea rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} className="w-full rounded-md border border-input bg-background p-2.5 text-xs" />
        </label>

        <div className="flex justify-end gap-2 pt-2 border-t border-border">
          <button type="button" disabled={busy} onClick={() => handleSave(false)} className="h-9 rounded-md border border-border px-4 font-semibold hover:bg-secondary cursor-pointer">Save Draft</button>
          <button type="button" disabled={busy} onClick={() => handleSave(true)} className="inline-flex h-9 items-center gap-1.5 rounded-md bg-primary px-5 font-semibold text-primary-foreground cursor-pointer disabled:opacity-50">
            <Send className="size-3.5" /> {busy ? 'Sending...' : 'Save & Send SMS'}
          </button>
        </div>
      </div>
    </div>
  );
}

export function LaundrySamplePriceDetailPage({ sampleId }: { sampleId: string }) {
  const { workspace, activeBusiness, navigate, refreshWorkspace, toast } = useApp();
  const currency = activeBusiness?.currency || 'GHS';
  const sample = (workspace?.priceSamples || []).find((p) => p.id === sampleId);
  const [busy, setBusy] = useState(false);

  if (!sample) {
    return (
      <div className="mx-auto max-w-3xl p-6 text-sm text-muted-foreground">
        Rate card not found.{' '}
        <button type="button" onClick={() => navigate('/sales/sample-prices')} className="text-primary underline cursor-pointer">Back</button>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-3xl space-y-4 pb-10 text-xs">
      <div className="flex items-center justify-between">
        <button type="button" onClick={() => navigate('/sales/sample-prices')} className="inline-flex items-center gap-1 text-muted-foreground hover:text-foreground cursor-pointer">
          <ArrowLeft className="size-3.5" /> Back
        </button>
        <button
          type="button"
          disabled={busy || !sample.customerPhone}
          onClick={async () => {
            setBusy(true);
            try {
              await api.sendPriceSampleSms(sample.id, { phone: sample.customerPhone });
              await refreshWorkspace();
              toast('Rate card sent via SMS.');
            } catch (err) {
              toast((err as Error).message, 'error');
            } finally {
              setBusy(false);
            }
          }}
          className="inline-flex h-9 items-center gap-1.5 rounded-md bg-primary px-4 font-semibold text-primary-foreground cursor-pointer disabled:opacity-50"
        >
          <Send className="size-3.5" /> {busy ? 'Sending...' : 'Send via SMS'}
        </button>
      </div>

      <div className="rounded-xl border border-border bg-card p-6 space-y-4">
        <div className="flex justify-between border-b border-border pb-3">
          <div>
            <h1 className="text-xl font-bold">{sample.title}</h1>
            <p className="text-muted-foreground">{sample.customerName} {sample.customerPhone ? `· ${sample.customerPhone}` : ''}</p>
          </div>
          <div className="text-right">
            <div className="font-mono font-semibold">{sample.sampleNumber}</div>
            <div className="text-muted-foreground">{formatDate(sample.createdAt)}</div>
          </div>
        </div>
        <table className="w-full tabular-nums">
          <thead className="bg-muted/40 text-muted-foreground">
            <tr>
              <th className="px-3 py-2 text-left">Service</th>
              <th className="px-3 py-2 text-left">Category</th>
              <th className="px-3 py-2 text-left">Unit</th>
              <th className="px-3 py-2 text-right">Rate</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {sample.items.map((it, i) => (
              <tr key={i}>
                <td className="px-3 py-2 font-medium">{it.name}</td>
                <td className="px-3 py-2 text-muted-foreground">{it.category || '—'}</td>
                <td className="px-3 py-2 capitalize text-muted-foreground">per {it.unit}</td>
                <td className="px-3 py-2 text-right font-semibold">{formatMoney(it.unitPrice, currency)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {sample.notes && <div className="rounded-lg bg-muted/30 p-3 text-muted-foreground">{sample.notes}</div>}
      </div>
    </div>
  );
}
