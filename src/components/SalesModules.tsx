import React, { useEffect, useMemo, useState } from 'react';
import QRCode from 'qrcode';
import {
  Calculator,
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  FilePenLine,
  FileSpreadsheet,
  MessageSquare,
  Package,
  Pencil,
  Plus,
  Printer,
  QrCode,
  Receipt,
  RefreshCw,
  ShieldAlert,
  Star,
  Trash2,
  Truck,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { api } from '../lib/api';
import { downloadCounterQrPosterPdf, downloadOfficialReceiptPdf } from '../lib/receiptPdf';
import {
  INDUSTRY_LABELS,
  exportCsv,
  formatDate,
  formatDateTime,
  formatMoney,
  whatsappUrl,
} from '../lib/format';
import type {
  CatalogItem,
  Customer,
  IndustryKey,
  Invoice,
  InvoiceLine,
  Supplier,
} from '../types/ggap';
import { ConfirmDialog, EmptyState, FilterBar, StatusLabel } from './UiPrimitives';

export function CustomersPage() {
  const { workspace, activeBusiness, refreshWorkspace, toast } = useApp();
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState('all');
  const [sortBy, setSortBy] = useState('name');
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ name: '', partyType: 'individual', phone: '', email: '', address: '' });
  const [editing, setEditing] = useState<Customer | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Customer | null>(null);
  const [busy, setBusy] = useState(false);

  const bizId = activeBusiness?.id || '';
  const customers = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = (workspace?.customers || [])
      .filter((c) => c.businessId === bizId)
      .filter((c) => typeFilter === 'all' || c.partyType === typeFilter)
      .filter((c) => !q || `${c.name} ${c.phone} ${c.address} ${c.email}`.toLowerCase().includes(q));
    if (sortBy === 'balance_desc') {
      return [...list].sort((a, b) => b.balance - a.balance);
    }
    return [...list].sort((a, b) => a.name.localeCompare(b.name));
  }, [workspace?.customers, bizId, search, typeFilter, sortBy]);

  async function addCustomer(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      await api.createCustomer({ businessId: bizId, ...form });
      setForm({ name: '', partyType: 'individual', phone: '', email: '', address: '' });
      setOpen(false);
      await refreshWorkspace();
      toast('Customer added.');
    } catch (err) {
      toast((err as Error).message, 'error');
    } finally {
      setBusy(false);
    }
  }

  async function saveEdit(e: React.FormEvent) {
    e.preventDefault();
    if (!editing) return;
    setBusy(true);
    try {
      await api.updateCustomer(editing.id, {
        name: editing.name,
        partyType: editing.partyType,
        phone: editing.phone,
        email: editing.email,
        address: editing.address,
        debtLimit: editing.debtLimit,
      });
      setEditing(null);
      await refreshWorkspace();
      toast('Customer updated.');
    } catch (err) {
      toast((err as Error).message, 'error');
    } finally {
      setBusy(false);
    }
  }

  async function confirmDelete() {
    if (!deleteTarget) return;
    setBusy(true);
    try {
      await api.deleteCustomer(deleteTarget.id);
      setDeleteTarget(null);
      await refreshWorkspace();
      toast('Customer removed.');
    } catch (err) {
      toast((err as Error).message, 'error');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Customers</h1>
          <p className="text-sm text-muted-foreground">
            Client directory and debt limit monitoring ({formatMoney(activeBusiness?.debtLimit ?? 200, activeBusiness?.currency)} limit).
          </p>
        </div>
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          className="inline-flex min-h-[40px] items-center gap-1.5 rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground cursor-pointer whitespace-nowrap shrink-0"
        >
          <Plus className="size-4" />
          New customer
        </button>
      </div>

      {open && (
        <form onSubmit={addCustomer} className="rounded-xl border border-border bg-card p-4 grid gap-3 sm:grid-cols-6">
          <input
            required
            placeholder="Full / church / company name"
            value={form.name}
            onChange={(e) => setForm({ ...form, name: e.target.value })}
            className="h-10 rounded-md border border-input bg-background px-3 text-sm sm:col-span-2"
          />
          <select
            value={form.partyType}
            onChange={(e) => setForm({ ...form, partyType: e.target.value })}
            className="h-10 rounded-md border border-input bg-background px-3 text-sm"
          >
            <option value="individual">Individual</option>
            <option value="business">Business</option>
            <option value="church">Church</option>
            <option value="school">School</option>
            <option value="ngo">NGO</option>
            <option value="government">Government</option>
          </select>
          <input
            required
            placeholder="Phone (e.g. 024 000 0000)"
            value={form.phone}
            onChange={(e) => setForm({ ...form, phone: e.target.value })}
            className="h-10 rounded-md border border-input bg-background px-3 text-sm"
          />
          <input
            placeholder="Town / Address"
            value={form.address}
            onChange={(e) => setForm({ ...form, address: e.target.value })}
            className="h-10 rounded-md border border-input bg-background px-3 text-sm"
          />
          <button
            type="submit"
            disabled={busy}
            className="h-10 rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground cursor-pointer"
          >
            Save customer
          </button>
        </form>
      )}

      {editing && (
        <form onSubmit={saveEdit} className="rounded-xl border border-primary/30 bg-primary/5 p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold">Edit customer: {editing.name}</h2>
            <button
              type="button"
              onClick={() => setEditing(null)}
              className="text-xs text-muted-foreground underline cursor-pointer"
            >
              Cancel
            </button>
          </div>
          <div className="grid gap-3 sm:grid-cols-5">
            <input
              required
              value={editing.name}
              onChange={(e) => setEditing({ ...editing, name: e.target.value })}
              className="h-10 rounded-md border border-input bg-background px-3 text-sm sm:col-span-2"
            />
            <input
              value={editing.phone}
              onChange={(e) => setEditing({ ...editing, phone: e.target.value })}
              placeholder="Phone"
              className="h-10 rounded-md border border-input bg-background px-3 text-sm"
            />
            <input
              value={editing.address}
              onChange={(e) => setEditing({ ...editing, address: e.target.value })}
              placeholder="Location"
              className="h-10 rounded-md border border-input bg-background px-3 text-sm"
            />
            <button
              type="submit"
              disabled={busy}
              className="h-10 rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground cursor-pointer"
            >
              Update
            </button>
          </div>
        </form>
      )}

      <FilterBar
        search={search}
        onSearchChange={setSearch}
        searchPlaceholder="Search customer name or phone..."
        filterValue={typeFilter}
        onFilterChange={setTypeFilter}
        filterOptions={[
          { value: 'all', label: 'All client types' },
          { value: 'individual', label: 'Individual' },
          { value: 'business', label: 'Business' },
          { value: 'church', label: 'Church' },
          { value: 'school', label: 'School' },
          { value: 'ngo', label: 'NGO' },
          { value: 'government', label: 'Government' },
        ]}
        sortValue={sortBy}
        onSortChange={setSortBy}
        sortOptions={[
          { value: 'name', label: 'Sort: Name (A-Z)' },
          { value: 'balance_desc', label: 'Sort: Highest Balance' },
        ]}
      />

      {customers.length === 0 ? (
        <EmptyState
          icon={Users}
          title="No customers found"
          description="Add your first customer or adjust your search filter to manage client balances."
          actionLabel="New customer"
          onAction={() => setOpen(true)}
        />
      ) : (
        <div className="rounded-xl border border-border bg-card overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-muted/50 text-xs text-muted-foreground">
              <tr>
                <th className="px-4 py-3 text-left font-medium">Customer</th>
                <th className="px-4 py-3 text-left font-medium">Type</th>
                <th className="px-4 py-3 text-left font-medium">Phone</th>
                <th className="px-4 py-3 text-left font-medium">Location</th>
                <th className="px-4 py-3 text-right font-medium">Balance</th>
                <th className="px-4 py-3 text-right font-medium">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {customers.map((c) => {
                const wa = whatsappUrl(c.phone, `Hello ${c.name}, greetings from ${activeBusiness?.name}.`);
                return (
                  <tr key={c.id} className="hover:bg-muted/30">
                    <td className="px-4 py-3 font-medium">{c.name}</td>
                    <td className="px-4 py-3 capitalize text-muted-foreground">{c.partyType}</td>
                    <td className="px-4 py-3 font-mono text-xs">
                      {c.phone || '—'}
                      {wa && (
                        <a href={wa} target="_blank" rel="noreferrer" className="ml-2 text-primary underline">
                          WhatsApp
                        </a>
                      )}
                    </td>
                    <td className="px-4 py-3 text-muted-foreground">{c.address || '—'}</td>
                    <td className={`px-4 py-3 text-right font-semibold tabular-nums ${c.balance > 0 ? 'text-destructive' : ''}`}>
                      {formatMoney(c.balance, activeBusiness?.currency)}
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap space-x-2">
                      <button
                        type="button"
                        onClick={() => setEditing(c)}
                        aria-label={`Edit ${c.name}`}
                        className="inline-flex items-center gap-1 rounded border border-border px-2 py-1 text-xs hover:bg-secondary cursor-pointer"
                      >
                        <Pencil className="size-3" />
                        Edit
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeleteTarget(c)}
                        aria-label={`Delete ${c.name}`}
                        className="inline-flex items-center gap-1 rounded border border-destructive/30 px-2 py-1 text-xs text-destructive hover:bg-destructive/10 cursor-pointer"
                      >
                        <Trash2 className="size-3" />
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete customer?"
        message={`Remove "${deleteTarget?.name}" from the directory? Customers with unpaid invoices cannot be deleted.`}
        confirmLabel="Delete customer"
        busy={busy}
        onConfirm={() => void confirmDelete()}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}

export function SuppliersPage() {
  const { workspace, activeBusiness, refreshWorkspace, toast } = useApp();
  const [form, setForm] = useState({ name: '', contactPerson: '', phone: '', address: '', category: '' });
  const [editing, setEditing] = useState<Supplier | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Supplier | null>(null);
  const [busy, setBusy] = useState(false);
  const bizId = activeBusiness?.id || '';
  const suppliers = (workspace?.suppliers || []).filter((s) => s.businessId === bizId);

  async function add(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      await api.createSupplier({ businessId: bizId, ...form });
      setForm({ name: '', contactPerson: '', phone: '', address: '', category: '' });
      await refreshWorkspace();
      toast('Supplier saved.');
    } catch (err) {
      toast((err as Error).message, 'error');
    } finally {
      setBusy(false);
    }
  }

  async function saveEdit(e: React.FormEvent) {
    e.preventDefault();
    if (!editing) return;
    setBusy(true);
    try {
      await api.updateSupplier(editing.id, {
        name: editing.name,
        contactPerson: editing.contactPerson,
        phone: editing.phone,
        category: editing.category,
        address: editing.address,
      });
      setEditing(null);
      await refreshWorkspace();
      toast('Supplier updated.');
    } catch (err) {
      toast((err as Error).message, 'error');
    } finally {
      setBusy(false);
    }
  }

  async function confirmDelete() {
    if (!deleteTarget) return;
    setBusy(true);
    try {
      await api.deleteSupplier(deleteTarget.id);
      setDeleteTarget(null);
      await refreshWorkspace();
      toast('Supplier deleted.');
    } catch (err) {
      toast((err as Error).message, 'error');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Suppliers</h1>
        <p className="text-sm text-muted-foreground">Vendors for flexy rolls, inks, paper, and consumables.</p>
      </div>
      <form onSubmit={add} className="rounded-xl border border-border bg-card p-4 grid gap-3 sm:grid-cols-5">
        <input
          required
          placeholder="Supplier name"
          value={form.name}
          onChange={(e) => setForm({ ...form, name: e.target.value })}
          className="h-10 rounded-md border border-input bg-background px-3 text-sm"
        />
        <input
          placeholder="Contact person"
          value={form.contactPerson}
          onChange={(e) => setForm({ ...form, contactPerson: e.target.value })}
          className="h-10 rounded-md border border-input bg-background px-3 text-sm"
        />
        <input
          placeholder="Phone"
          value={form.phone}
          onChange={(e) => setForm({ ...form, phone: e.target.value })}
          className="h-10 rounded-md border border-input bg-background px-3 text-sm"
        />
        <input
          placeholder="Category"
          value={form.category}
          onChange={(e) => setForm({ ...form, category: e.target.value })}
          className="h-10 rounded-md border border-input bg-background px-3 text-sm"
        />
        <button type="submit" disabled={busy} className="h-10 rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground cursor-pointer">
          Add supplier
        </button>
      </form>

      {editing && (
        <form onSubmit={saveEdit} className="rounded-xl border border-primary/30 bg-primary/5 p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold">Edit supplier: {editing.name}</h2>
            <button type="button" onClick={() => setEditing(null)} className="text-xs text-muted-foreground underline cursor-pointer">
              Cancel
            </button>
          </div>
          <div className="grid gap-3 sm:grid-cols-5">
            <input
              required
              value={editing.name}
              onChange={(e) => setEditing({ ...editing, name: e.target.value })}
              className="h-10 rounded-md border border-input bg-background px-3 text-sm"
            />
            <input
              value={editing.contactPerson}
              onChange={(e) => setEditing({ ...editing, contactPerson: e.target.value })}
              placeholder="Contact"
              className="h-10 rounded-md border border-input bg-background px-3 text-sm"
            />
            <input
              value={editing.phone}
              onChange={(e) => setEditing({ ...editing, phone: e.target.value })}
              placeholder="Phone"
              className="h-10 rounded-md border border-input bg-background px-3 text-sm"
            />
            <input
              value={editing.category}
              onChange={(e) => setEditing({ ...editing, category: e.target.value })}
              placeholder="Category"
              className="h-10 rounded-md border border-input bg-background px-3 text-sm"
            />
            <button type="submit" disabled={busy} className="h-10 rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground cursor-pointer">
              Update
            </button>
          </div>
        </form>
      )}

      {suppliers.length === 0 ? (
        <EmptyState
          icon={Truck}
          title="No suppliers recorded"
          description="Add your vendors for flexy rolls, SAV stickers, inks, and consumables above."
        />
      ) : (
        <div className="grid gap-4 sm:grid-cols-2">
          {suppliers.map((s) => (
            <div key={s.id} className="rounded-xl border border-border bg-card p-5 space-y-2">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="text-xs font-medium text-primary">{s.category || 'Vendor'}</div>
                  <div className="text-base font-semibold">{s.name}</div>
                </div>
                <div className="flex gap-1.5">
                  <button
                    type="button"
                    onClick={() => setEditing(s)}
                    className="inline-flex items-center gap-1 rounded border border-border px-2 py-1 text-xs hover:bg-secondary cursor-pointer"
                  >
                    <Pencil className="size-3" />
                    Edit
                  </button>
                  <button
                    type="button"
                    onClick={() => setDeleteTarget(s)}
                    className="inline-flex items-center gap-1 rounded border border-destructive/30 px-2 py-1 text-xs text-destructive hover:bg-destructive/10 cursor-pointer"
                  >
                    <Trash2 className="size-3" />
                  </button>
                </div>
              </div>
              <div className="text-sm text-muted-foreground">
                {s.contactPerson || '—'} · {s.phone || '—'}
              </div>
              <div className="text-xs text-muted-foreground">{s.address || '—'}</div>
            </div>
          ))}
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Remove supplier?"
        message={`Delete vendor "${deleteTarget?.name}" from this business?`}
        confirmLabel="Remove supplier"
        busy={busy}
        onConfirm={() => void confirmDelete()}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}

export function ItemsPage() {
  const { workspace, activeBusiness, refreshWorkspace, toast } = useApp();
  const [search, setSearch] = useState('');
  const [sortBy, setSortBy] = useState('name');
  const [form, setForm] = useState({ name: '', code: '', unit: 'piece', unitPrice: '' });
  const [editing, setEditing] = useState<CatalogItem | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<CatalogItem | null>(null);
  const [busy, setBusy] = useState(false);
  const bizId = activeBusiness?.id || '';

  const items = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = (workspace?.items || [])
      .filter((i) => i.businessId === bizId)
      .filter((i) => !q || `${i.name} ${i.code}`.toLowerCase().includes(q));
    if (sortBy === 'price_desc') return [...list].sort((a, b) => b.unitPrice - a.unitPrice);
    return [...list].sort((a, b) => a.name.localeCompare(b.name));
  }, [workspace?.items, bizId, search, sortBy]);

  async function addItem(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      await api.createItem({
        businessId: bizId,
        name: form.name,
        code: form.code,
        unit: form.unit,
        unitPrice: Number(form.unitPrice || 0),
      });
      setForm({ name: '', code: '', unit: 'piece', unitPrice: '' });
      await refreshWorkspace();
      toast('Product/service added.');
    } catch (err) {
      toast((err as Error).message, 'error');
    } finally {
      setBusy(false);
    }
  }

  async function saveEdit(e: React.FormEvent) {
    e.preventDefault();
    if (!editing) return;
    setBusy(true);
    try {
      await api.updateItem(editing.id, {
        name: editing.name,
        code: editing.code,
        unit: editing.unit,
        unitPrice: Number(editing.unitPrice),
      });
      setEditing(null);
      await refreshWorkspace();
      toast('Catalogue item updated.');
    } catch (err) {
      toast((err as Error).message, 'error');
    } finally {
      setBusy(false);
    }
  }

  async function confirmDelete() {
    if (!deleteTarget) return;
    setBusy(true);
    try {
      await api.deleteItem(deleteTarget.id);
      setDeleteTarget(null);
      await refreshWorkspace();
      toast('Catalogue item removed.');
    } catch (err) {
      toast((err as Error).message, 'error');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Products &amp; Services</h1>
        <p className="text-sm text-muted-foreground">
          Standard catalogue pricing with {activeBusiness?.productionCostPercent ?? 74}% automatic production cost ratio.
        </p>
      </div>

      <form onSubmit={addItem} className="rounded-xl border border-border bg-card p-4 grid gap-3 sm:grid-cols-5">
        <input
          required
          placeholder="Item name (e.g. FLEXY - 5 X 3)"
          value={form.name}
          onChange={(e) => setForm({ ...form, name: e.target.value })}
          className="h-10 rounded-md border border-input bg-background px-3 text-sm sm:col-span-2"
        />
        <input
          placeholder="Code (auto if blank)"
          value={form.code}
          onChange={(e) => setForm({ ...form, code: e.target.value })}
          className="h-10 rounded-md border border-input bg-background px-3 text-sm font-mono"
        />
        <input
          required
          type="number"
          step="0.01"
          placeholder="Selling price (GHS)"
          value={form.unitPrice}
          onChange={(e) => setForm({ ...form, unitPrice: e.target.value })}
          className="h-10 rounded-md border border-input bg-background px-3 text-sm tabular-nums"
        />
        <button type="submit" disabled={busy} className="h-10 rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground cursor-pointer">
          Add item
        </button>
      </form>

      {editing && (
        <form onSubmit={saveEdit} className="rounded-xl border border-primary/30 bg-primary/5 p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold">Edit item: {editing.name}</h2>
            <button type="button" onClick={() => setEditing(null)} className="text-xs text-muted-foreground underline cursor-pointer">
              Cancel
            </button>
          </div>
          <div className="grid gap-3 sm:grid-cols-5">
            <input
              required
              value={editing.name}
              onChange={(e) => setEditing({ ...editing, name: e.target.value })}
              className="h-10 rounded-md border border-input bg-background px-3 text-sm sm:col-span-2"
            />
            <input
              value={editing.unit}
              onChange={(e) => setEditing({ ...editing, unit: e.target.value })}
              placeholder="Unit"
              className="h-10 rounded-md border border-input bg-background px-3 text-sm"
            />
            <input
              required
              type="number"
              step="0.01"
              value={editing.unitPrice}
              onChange={(e) => setEditing({ ...editing, unitPrice: Number(e.target.value) })}
              className="h-10 rounded-md border border-input bg-background px-3 text-sm tabular-nums"
            />
            <button type="submit" disabled={busy} className="h-10 rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground cursor-pointer">
              Save price
            </button>
          </div>
        </form>
      )}

      <FilterBar
        search={search}
        onSearchChange={setSearch}
        searchPlaceholder="Search code or service name..."
        sortValue={sortBy}
        onSortChange={setSortBy}
        sortOptions={[
          { value: 'name', label: 'Sort: Name (A-Z)' },
          { value: 'price_desc', label: 'Sort: Highest Price' },
        ]}
      />

      {items.length === 0 ? (
        <EmptyState
          icon={Package}
          title="No catalogue items found"
          description="Add a product or print service above to use in quotations, invoices, and your public price list."
        />
      ) : (
        <div className="rounded-xl border border-border bg-card overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-muted/50 text-xs text-muted-foreground">
              <tr>
                <th className="px-4 py-3 text-left font-medium">Code</th>
                <th className="px-4 py-3 text-left font-medium">Name</th>
                <th className="px-4 py-3 text-left font-medium">Unit</th>
                <th className="px-4 py-3 text-right font-medium">Cost Price</th>
                <th className="px-4 py-3 text-right font-medium">Unit Price</th>
                <th className="px-4 py-3 text-right font-medium">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {items.map((item) => (
                <tr key={item.id} className="hover:bg-muted/30">
                  <td className="px-4 py-2.5 font-mono text-xs text-muted-foreground">{item.code}</td>
                  <td className="px-4 py-2.5 font-medium">{item.name}</td>
                  <td className="px-4 py-2.5 text-muted-foreground">{item.unit}</td>
                  <td className="px-4 py-2.5 text-right tabular-nums text-muted-foreground">
                    {formatMoney(item.costPrice, activeBusiness?.currency)}
                  </td>
                  <td className="px-4 py-2.5 text-right font-semibold tabular-nums">
                    {formatMoney(item.unitPrice, activeBusiness?.currency)}
                  </td>
                  <td className="px-4 py-2.5 text-right whitespace-nowrap space-x-2">
                    <button
                      type="button"
                      onClick={() => setEditing(item)}
                      className="inline-flex items-center gap-1 rounded border border-border px-2 py-1 text-xs hover:bg-secondary cursor-pointer"
                    >
                      <Pencil className="size-3" />
                      Edit
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeleteTarget(item)}
                      className="inline-flex items-center gap-1 rounded border border-destructive/30 px-2 py-1 text-xs text-destructive hover:bg-destructive/10 cursor-pointer"
                    >
                      <Trash2 className="size-3" />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete catalogue item?"
        message={`Remove "${deleteTarget?.name}" from this business's price list?`}
        confirmLabel="Delete item"
        busy={busy}
        onConfirm={() => void confirmDelete()}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}

function getDocVocabulary(industry?: IndustryKey) {
  if (industry === 'printing_press') {
    return {
      industryTitle: 'Printing Press',
      docPrefix: 'Printing',
      customerLabel: 'Print customer',
      newCustomerLabel: 'New print customer',
      newItemLabel: 'New print product or service',
      qtyCol: 'COPIES / PIECES',
      priceCol: 'PRICE PER COPY / PIECE',
      workSectionTitle: 'Printing Press — work details',
      refLabel: 'Job / artwork reference',
      deliveryLabel: 'Required delivery date',
      statusLabel: 'Artwork status',
      subjectPlaceholder: 'e.g. Printing of 500 wedding programmes',
    };
  }
  const title = (industry && INDUSTRY_LABELS[industry]) || 'Business';
  return {
    industryTitle: title,
    docPrefix: title,
    customerLabel: 'Customer',
    newCustomerLabel: 'New customer',
    newItemLabel: 'New product or service',
    qtyCol: 'QTY / UNITS',
    priceCol: 'UNIT PRICE',
    workSectionTitle: `${title} — work details`,
    refLabel: 'Job / order reference',
    deliveryLabel: 'Required delivery date',
    statusLabel: 'Job status',
    subjectPlaceholder: 'e.g. Monthly service order or product supply',
  };
}

function addDaysIso(baseIso: string, days: number): string {
  const parsed = new Date(`${baseIso}T00:00:00`);
  if (Number.isNaN(parsed.getTime())) {
    return new Date(Date.now() + days * 86400000).toISOString().slice(0, 10);
  }
  parsed.setDate(parsed.getDate() + days);
  return parsed.toISOString().slice(0, 10);
}

function computeLineTotal(line: Pick<InvoiceLine, 'quantity' | 'unitPrice' | 'discount' | 'taxRate'>): number {
  const gross = Math.max(1, Number(line.quantity || 1)) * Math.max(0, Number(line.unitPrice || 0));
  const discount = Math.min(gross, Math.max(0, Number(line.discount || 0)));
  const net = Math.max(0, gross - discount);
  const tax = net * (Math.max(0, Number(line.taxRate || 0)) / 100);
  return Math.round((net + tax) * 100) / 100;
}

export function QuotationsPage() {
  const { workspace, activeBusiness, navigate, refreshWorkspace, toast } = useApp();
  const bizId = activeBusiness?.id || '';
  const currency = activeBusiness?.currency || 'GHS';
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [sortBy, setSortBy] = useState('newest');
  const [deleteId, setDeleteId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const allQuotes = useMemo(
    () => (workspace?.quotations || []).filter((q) => q.businessId === bizId),
    [workspace?.quotations, bizId]
  );

  const kpis = useMemo(() => {
    const totalQuoted = allQuotes.reduce((s, q) => s + Number(q.total || 0), 0);
    const activeValue = allQuotes
      .filter((q) => q.status !== 'converted')
      .reduce((s, q) => s + Number(q.total || 0), 0);
    const convertedValue = allQuotes
      .filter((q) => q.status === 'converted')
      .reduce((s, q) => s + Number(q.total || 0), 0);
    return { totalQuoted, activeValue, convertedValue };
  }, [allQuotes]);

  const quotations = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = allQuotes
      .filter((qt) => statusFilter === 'all' || qt.status === statusFilter)
      .filter(
        (qt) =>
          !q ||
          `${qt.quoteNumber} ${qt.customerName} ${qt.subject || ''}`.toLowerCase().includes(q)
      );
    if (sortBy === 'total_desc') return [...list].sort((a, b) => b.total - a.total);
    if (sortBy === 'expiry_asc') return [...list].sort((a, b) => a.expiryDate.localeCompare(b.expiryDate));
    return list;
  }, [allQuotes, search, statusFilter, sortBy]);

  async function convert(id: string) {
    try {
      const inv = await api.convertQuotation(id);
      await refreshWorkspace();
      toast(`Converted to invoice ${inv.invoiceNumber}`);
      navigate(`/sales/invoices/${inv.id}`);
    } catch (err) {
      toast((err as Error).message, 'error');
    }
  }

  async function confirmDeleteQuote() {
    if (!deleteId) return;
    setBusy(true);
    try {
      await api.deleteQuotation(deleteId);
      setDeleteId(null);
      await refreshWorkspace();
      toast('Quotation deleted.');
    } catch (err) {
      toast((err as Error).message, 'error');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Quotations</h1>
          <p className="text-sm text-muted-foreground">
            Create, price and convert estimates for the selected business in {currency}.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() =>
              exportCsv(
                'ggap-quotations.csv',
                ['Quote #', 'Customer', 'Subject', 'Date', 'Expires', 'Total', 'Status'],
                quotations.map((q) => [
                  q.quoteNumber,
                  q.customerName,
                  q.subject || '',
                  q.quoteDate,
                  q.expiryDate,
                  q.total,
                  q.status,
                ])
              )
            }
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-md border border-border bg-card px-3 text-xs font-medium hover:bg-secondary cursor-pointer whitespace-nowrap shrink-0"
          >
            <Download className="size-3.5" />
            Export CSV
          </button>
          <button
            type="button"
            onClick={() => navigate('/sales/quotations/new')}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground hover:bg-primary/90 cursor-pointer whitespace-nowrap shrink-0"
          >
            <Plus className="size-4" />
            New quotation
          </button>
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        <div className="rounded-xl border border-border bg-card p-4 space-y-1">
          <div className="text-xs font-medium tracking-wide text-muted-foreground">Total quoted</div>
          <div className="text-2xl font-semibold tabular-nums">{formatMoney(kpis.totalQuoted, currency)}</div>
        </div>
        <div className="rounded-xl border border-border bg-card p-4 space-y-1">
          <div className="text-xs font-medium tracking-wide text-muted-foreground">Open estimates</div>
          <div className="text-2xl font-semibold tabular-nums">{formatMoney(kpis.activeValue, currency)}</div>
        </div>
        <div className="rounded-xl border border-border bg-card p-4 space-y-1">
          <div className="text-xs font-medium tracking-wide text-muted-foreground">Converted to invoices</div>
          <div className="text-2xl font-semibold tabular-nums text-primary">
            {formatMoney(kpis.convertedValue, currency)}
          </div>
        </div>
      </div>

      <FilterBar
        search={search}
        onSearchChange={setSearch}
        searchPlaceholder="Search quote # or customer..."
        filterValue={statusFilter}
        onFilterChange={setStatusFilter}
        filterOptions={[
          { value: 'all', label: 'All statuses' },
          { value: 'draft', label: 'Draft' },
          { value: 'sent', label: 'Sent' },
          { value: 'accepted', label: 'Accepted' },
          { value: 'converted', label: 'Converted' },
        ]}
        sortValue={sortBy}
        onSortChange={setSortBy}
        sortOptions={[
          { value: 'newest', label: 'Sort: Newest first' },
          { value: 'total_desc', label: 'Sort: Highest total' },
          { value: 'expiry_asc', label: 'Sort: Expiring soon' },
        ]}
      />

      {quotations.length === 0 ? (
        <EmptyState
          icon={FilePenLine}
          title="No quotations found"
          description="Create a detailed price estimate with customer tier pricing, discounts, and work details."
          actionLabel="New quotation"
          onAction={() => navigate('/sales/quotations/new')}
        />
      ) : (
        <div className="rounded-xl border border-border bg-card overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-muted/50 text-xs text-muted-foreground">
              <tr>
                <th className="px-4 py-3 text-left font-medium">Number</th>
                <th className="px-4 py-3 text-left font-medium">Customer</th>
                <th className="px-4 py-3 text-left font-medium">Issued</th>
                <th className="px-4 py-3 text-left font-medium">Expires</th>
                <th className="px-4 py-3 text-right font-medium">Total</th>
                <th className="px-4 py-3 text-left font-medium">Status</th>
                <th className="px-4 py-3 text-right font-medium">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {quotations.map((q) => (
                <tr key={q.id} className="hover:bg-muted/30">
                  <td
                    onClick={() => navigate(`/sales/quotations/${q.id}`)}
                    className="px-4 py-3 font-mono font-semibold text-primary cursor-pointer hover:underline whitespace-nowrap"
                  >
                    {q.quoteNumber}
                  </td>
                  <td className="px-4 py-3">
                    <div className="font-medium">{q.customerName}</div>
                    {q.subject && <div className="text-xs text-muted-foreground truncate max-w-[240px]">{q.subject}</div>}
                  </td>
                  <td className="px-4 py-3 text-muted-foreground whitespace-nowrap">{q.quoteDate}</td>
                  <td className="px-4 py-3 text-muted-foreground whitespace-nowrap">{q.expiryDate}</td>
                  <td className="px-4 py-3 text-right font-semibold tabular-nums whitespace-nowrap">
                    {formatMoney(q.total, currency)}
                  </td>
                  <td className="px-4 py-3">
                    <StatusLabel status={q.status} />
                  </td>
                  <td className="px-4 py-3 text-right whitespace-nowrap space-x-2">
                    <button
                      type="button"
                      onClick={() => navigate(`/sales/quotations/${q.id}`)}
                      className="text-xs font-medium text-foreground hover:text-primary hover:underline cursor-pointer"
                    >
                      Open
                    </button>
                    {q.status !== 'converted' && (
                      <>
                        <button
                          type="button"
                          onClick={() => void convert(q.id)}
                          className="text-xs font-medium text-primary hover:underline cursor-pointer"
                        >
                          Convert →
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteId(q.id)}
                          aria-label={`Delete ${q.quoteNumber}`}
                          className="inline-flex items-center rounded border border-destructive/30 px-2 py-1 text-xs text-destructive hover:bg-destructive/10 cursor-pointer"
                        >
                          <Trash2 className="size-3" />
                        </button>
                      </>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deleteId)}
        title="Delete quotation?"
        message="This will permanently remove the selected quotation."
        confirmLabel="Delete quotation"
        busy={busy}
        onConfirm={() => void confirmDeleteQuote()}
        onCancel={() => setDeleteId(null)}
      />
    </div>
  );
}

export function QuotationDetailPage({ quoteId }: { quoteId: string }) {
  const { workspace, activeBusiness, navigate, refreshWorkspace, toast } = useApp();
  const qt = workspace?.quotations.find((q) => q.id === quoteId);
  const [busy, setBusy] = useState(false);

  if (!qt) {
    return (
      <div className="rounded-xl border border-border bg-card p-8 text-center text-sm text-muted-foreground">
        Quotation not found.
      </div>
    );
  }

  const currency = activeBusiness?.currency || 'GHS';
  const subtotal = qt.subtotal ?? qt.lines.reduce((s, l) => s + l.quantity * l.unitPrice, 0);
  const discountTotal = qt.discountTotal ?? qt.lines.reduce((s, l) => s + (l.discount || 0), 0);
  const taxAmount = qt.taxAmount ?? Math.max(0, qt.total - (subtotal - discountTotal));

  async function convert() {
    setBusy(true);
    try {
      const inv = await api.convertQuotation(qt!.id);
      await refreshWorkspace();
      toast(`Converted to invoice ${inv.invoiceNumber}`);
      navigate(`/sales/invoices/${inv.id}`);
    } catch (err) {
      toast((err as Error).message, 'error');
    } finally {
      setBusy(false);
    }
  }

  async function markStatus(status: 'sent' | 'accepted') {
    setBusy(true);
    try {
      await api.updateQuotation(qt!.id, { status });
      await refreshWorkspace();
      toast(`Quotation marked as ${status}.`);
    } catch (err) {
      toast((err as Error).message, 'error');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="max-w-4xl space-y-5">
      <div className="no-print flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={() => navigate('/sales/quotations')}
          className="text-sm text-muted-foreground hover:text-foreground cursor-pointer"
        >
          ← Back to quotations
        </button>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-md border border-border bg-card px-3 text-xs font-medium cursor-pointer"
          >
            <Printer className="size-3.5" />
            Print quote
          </button>
          {qt.status === 'draft' && (
            <button
              type="button"
              disabled={busy}
              onClick={() => void markStatus('sent')}
              className="min-h-[38px] rounded-md border border-border bg-card px-3 text-xs font-medium hover:bg-secondary cursor-pointer"
            >
              Mark as sent
            </button>
          )}
          {(qt.status === 'draft' || qt.status === 'sent') && (
            <button
              type="button"
              disabled={busy}
              onClick={() => void markStatus('accepted')}
              className="min-h-[38px] rounded-md border border-primary/30 bg-primary/10 px-3 text-xs font-medium text-primary hover:bg-primary/15 cursor-pointer"
            >
              Mark accepted
            </button>
          )}
          {qt.status !== 'converted' && (
            <button
              type="button"
              disabled={busy}
              onClick={() => void convert()}
              className="min-h-[38px] rounded-md bg-primary px-4 text-xs font-medium text-primary-foreground hover:bg-primary/90 cursor-pointer"
            >
              Convert to invoice →
            </button>
          )}
        </div>
      </div>

      <div className="rounded-xl border border-border bg-card p-6 space-y-5">
        <div className="flex flex-wrap justify-between gap-4 border-b border-border pb-4">
          <div className="space-y-1">
            <p className="text-xs font-semibold uppercase tracking-wider text-primary">{activeBusiness?.name}</p>
            <h1 className="text-2xl font-semibold font-mono">{qt.quoteNumber}</h1>
            <p className="text-sm text-muted-foreground">Prepared for {qt.customerName}</p>
            {qt.subject && <p className="text-sm font-medium text-foreground pt-1">{qt.subject}</p>}
          </div>
          <div className="text-right text-sm space-y-1">
            <div>Date: {qt.quoteDate}</div>
            <div>Expires: {qt.expiryDate}</div>
            {qt.branchName && <div className="text-xs text-muted-foreground">Branch: {qt.branchName}</div>}
            {qt.pricingTier && (
              <div className="text-xs text-muted-foreground">
                Pricing: {qt.pricingTier === 'designer' ? 'Designer prices' : 'Non-Designer prices'}
              </div>
            )}
            <div className="pt-1 flex justify-end">
              <StatusLabel status={qt.status} />
            </div>
          </div>
        </div>

        {(qt.jobReference || qt.deliveryDate || qt.artworkStatus) && (
          <div className="grid gap-3 sm:grid-cols-3 rounded-lg bg-muted/40 p-3.5 text-xs">
            <div>
              <span className="text-muted-foreground">Job / artwork reference: </span>
              <span className="font-medium">{qt.jobReference || '—'}</span>
            </div>
            <div>
              <span className="text-muted-foreground">Delivery date: </span>
              <span className="font-medium">{qt.deliveryDate || '—'}</span>
            </div>
            <div>
              <span className="text-muted-foreground">Artwork status: </span>
              <span className="font-medium">{qt.artworkStatus || 'Not specified'}</span>
            </div>
          </div>
        )}

        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="border-b border-border text-xs text-muted-foreground">
              <tr>
                <th className="py-2 text-left">Description</th>
                <th className="py-2 text-right">Qty</th>
                <th className="py-2 text-right">Unit price</th>
                <th className="py-2 text-right">Discount</th>
                <th className="py-2 text-right">Tax %</th>
                <th className="py-2 text-right">Amount</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/60">
              {qt.lines.map((l, idx) => (
                <tr key={idx}>
                  <td className="py-2.5">{l.description}</td>
                  <td className="py-2.5 text-right tabular-nums">{l.quantity}</td>
                  <td className="py-2.5 text-right tabular-nums">{formatMoney(l.unitPrice, currency)}</td>
                  <td className="py-2.5 text-right tabular-nums text-muted-foreground">
                    {formatMoney(l.discount || 0, currency)}
                  </td>
                  <td className="py-2.5 text-right tabular-nums text-muted-foreground">{l.taxRate || 0}%</td>
                  <td className="py-2.5 text-right font-medium tabular-nums">{formatMoney(l.total, currency)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="flex flex-wrap justify-between gap-4 border-t border-border pt-4">
          <div className="text-xs text-muted-foreground max-w-md">{qt.notes}</div>
          <div className="w-full sm:w-64 space-y-1.5 text-sm tabular-nums">
            <div className="flex justify-between">
              <span className="text-muted-foreground">Sub Total</span>
              <span>{formatMoney(subtotal, currency)}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-muted-foreground">Discount</span>
              <span>- {formatMoney(discountTotal, currency)}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-muted-foreground">Tax</span>
              <span>{formatMoney(taxAmount, currency)}</span>
            </div>
            <div className="flex justify-between border-t border-border pt-2 text-base font-semibold">
              <span>Total ({currency})</span>
              <span>{formatMoney(qt.total, currency)}</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

export function InvoicesPage() {
  const { workspace, activeBusiness, navigate, refreshWorkspace, toast } = useApp();
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [sortBy, setSortBy] = useState('newest');
  const [voidTarget, setVoidTarget] = useState<Invoice | null>(null);
  const [busy, setBusy] = useState(false);

  const bizId = activeBusiness?.id || '';
  const currency = activeBusiness?.currency || 'GHS';

  const allInvoices = useMemo(
    () => (workspace?.invoices || []).filter((i) => i.businessId === bizId),
    [workspace?.invoices, bizId]
  );

  const kpis = useMemo(() => {
    const active = allInvoices.filter((i) => i.status !== 'draft');
    const billed = active.reduce((s, i) => s + Number(i.total || 0), 0);
    const received = active.reduce((s, i) => s + Number(i.paidAmount || 0), 0);
    const outstanding = active.reduce((s, i) => s + Math.max(0, Number(i.total || 0) - Number(i.paidAmount || 0)), 0);
    return { billed, received, outstanding };
  }, [allInvoices]);

  const invoices = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = allInvoices
      .filter((i) => statusFilter === 'all' || i.status === statusFilter)
      .filter(
        (i) =>
          !q ||
          `${i.invoiceNumber} ${i.customerName} ${i.subject || ''}`.toLowerCase().includes(q)
      );
    if (sortBy === 'balance_desc') {
      return [...list].sort((a, b) => b.total - b.paidAmount - (a.total - a.paidAmount));
    }
    if (sortBy === 'due_asc') {
      return [...list].sort((a, b) => a.dueDate.localeCompare(b.dueDate));
    }
    return list;
  }, [allInvoices, search, statusFilter, sortBy]);

  const pendingRequests = (workspace?.invoiceRequests || []).filter(
    (r) => r.businessId === bizId && r.status === 'pending'
  );

  async function convertReq(id: string) {
    try {
      const inv = await api.convertInvoiceRequest(id);
      await refreshWorkspace();
      toast(`Converted request into ${inv.invoiceNumber}!`);
      navigate(`/sales/invoices/${inv.id}`);
    } catch (err) {
      toast((err as Error).message, 'error');
    }
  }

  async function confirmVoid() {
    if (!voidTarget) return;
    setBusy(true);
    try {
      await api.voidInvoice(voidTarget.id);
      setVoidTarget(null);
      await refreshWorkspace();
      toast(`Invoice ${voidTarget.invoiceNumber} voided.`);
    } catch (err) {
      toast((err as Error).message, 'error');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Invoices</h1>
          <p className="text-sm text-muted-foreground">
            Create, track and settle invoices for the selected business in {currency}.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() =>
              exportCsv(
                'ggap-invoices.csv',
                ['Number', 'Customer', 'Subject', 'Issued', 'Due', 'Total', 'Paid', 'Balance', 'Status'],
                invoices.map((i) => [
                  i.invoiceNumber,
                  i.customerName,
                  i.subject || '',
                  i.issueDate,
                  i.dueDate,
                  i.total,
                  i.paidAmount,
                  Math.max(0, i.total - i.paidAmount),
                  i.status,
                ])
              )
            }
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-md border border-border bg-card px-3 text-xs font-medium hover:bg-secondary cursor-pointer whitespace-nowrap shrink-0"
          >
            <Download className="size-3.5" />
            Export CSV
          </button>
          <button
            type="button"
            onClick={() => navigate('/sales/invoices/new')}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground hover:bg-primary/90 cursor-pointer whitespace-nowrap shrink-0"
          >
            <Plus className="size-4" />
            New invoice
          </button>
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        <div className="rounded-xl border border-border bg-card p-4 space-y-1">
          <div className="text-xs font-medium tracking-wide text-muted-foreground">Total billed</div>
          <div className="text-2xl font-semibold tabular-nums">{formatMoney(kpis.billed, currency)}</div>
        </div>
        <div className="rounded-xl border border-border bg-card p-4 space-y-1">
          <div className="text-xs font-medium tracking-wide text-muted-foreground">Total received</div>
          <div className="text-2xl font-semibold tabular-nums text-primary">{formatMoney(kpis.received, currency)}</div>
        </div>
        <div className="rounded-xl border border-border bg-card p-4 space-y-1">
          <div className="text-xs font-medium tracking-wide text-muted-foreground">Outstanding</div>
          <div className="text-2xl font-semibold tabular-nums">{formatMoney(kpis.outstanding, currency)}</div>
        </div>
      </div>

      {pendingRequests.length > 0 && (
        <div className="rounded-xl border border-primary/30 bg-primary/5 p-4 space-y-3">
          <div className="text-sm font-semibold text-primary">
            Incoming Customer Invoice Requests ({pendingRequests.length})
          </div>
          <div className="divide-y divide-border/70">
            {pendingRequests.map((req) => (
              <div key={req.id} className="flex flex-wrap items-center justify-between gap-3 py-2.5 text-sm">
                <div>
                  <span className="font-semibold">{req.customerName}</span> · {req.customerPhone}
                  <div className="text-xs text-muted-foreground">
                    {req.lines.length} item(s) · Total {formatMoney(req.total, currency)}
                    {req.notes ? ` · "${req.notes}"` : ''}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => void convertReq(req.id)}
                  className="min-h-[36px] rounded-md bg-primary px-3.5 text-xs font-medium text-primary-foreground cursor-pointer"
                >
                  Convert to Invoice →
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      <FilterBar
        search={search}
        onSearchChange={setSearch}
        searchPlaceholder="Search number or customer..."
        filterValue={statusFilter}
        onFilterChange={setStatusFilter}
        filterOptions={[
          { value: 'all', label: 'All statuses' },
          { value: 'draft', label: 'Draft' },
          { value: 'sent', label: 'Sent / Unpaid' },
          { value: 'partial', label: 'Partially Paid' },
          { value: 'paid', label: 'Paid' },
          { value: 'overdue', label: 'Overdue' },
        ]}
        sortValue={sortBy}
        onSortChange={setSortBy}
        sortOptions={[
          { value: 'newest', label: 'Sort: Newest first' },
          { value: 'balance_desc', label: 'Sort: Highest balance' },
          { value: 'due_asc', label: 'Sort: Earliest due date' },
        ]}
      />

      {invoices.length === 0 ? (
        <EmptyState
          icon={FileSpreadsheet}
          title="No invoices found"
          description="Create a new invoice or adjust your status filter."
          actionLabel="New invoice"
          onAction={() => navigate('/sales/invoices/new')}
        />
      ) : (
        <div className="rounded-xl border border-border bg-card overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-muted/50 text-xs text-muted-foreground">
              <tr>
                <th className="px-4 py-3 text-left font-medium">Number</th>
                <th className="px-4 py-3 text-left font-medium">Customer</th>
                <th className="px-4 py-3 text-left font-medium">Issued</th>
                <th className="px-4 py-3 text-left font-medium">Due</th>
                <th className="px-4 py-3 text-right font-medium">Total</th>
                <th className="px-4 py-3 text-right font-medium">Balance</th>
                <th className="px-4 py-3 text-left font-medium">Status</th>
                <th className="px-4 py-3 text-right font-medium">Open</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {invoices.map((inv) => {
                const bal = Math.max(0, inv.total - inv.paidAmount);
                return (
                  <tr
                    key={inv.id}
                    onClick={() => navigate(`/sales/invoices/${inv.id}`)}
                    className="hover:bg-muted/40 cursor-pointer"
                  >
                    <td className="px-4 py-3 font-mono font-semibold text-primary whitespace-nowrap">
                      {inv.invoiceNumber}
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-medium">{inv.customerName}</div>
                      {inv.subject && (
                        <div className="text-xs text-muted-foreground truncate max-w-[240px]">{inv.subject}</div>
                      )}
                    </td>
                    <td className="px-4 py-3 text-muted-foreground whitespace-nowrap">{inv.issueDate}</td>
                    <td className="px-4 py-3 text-muted-foreground whitespace-nowrap">{inv.dueDate}</td>
                    <td className="px-4 py-3 text-right tabular-nums whitespace-nowrap">
                      {formatMoney(inv.total, currency)}
                    </td>
                    <td
                      className={`px-4 py-3 text-right font-semibold tabular-nums whitespace-nowrap ${
                        bal > 0 && inv.status !== 'draft' ? 'text-destructive' : 'text-foreground'
                      }`}
                    >
                      {formatMoney(inv.status === 'draft' ? 0 : bal, currency)}
                    </td>
                    <td className="px-4 py-3">
                      <StatusLabel status={inv.status} />
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap space-x-2" onClick={(e) => e.stopPropagation()}>
                      <button
                        type="button"
                        onClick={() => navigate(`/sales/invoices/${inv.id}`)}
                        className="text-xs font-medium text-foreground hover:text-primary hover:underline cursor-pointer"
                      >
                        Open
                      </button>
                      {inv.paidAmount === 0 && (
                        <button
                          type="button"
                          onClick={() => setVoidTarget(inv)}
                          aria-label={`Void ${inv.invoiceNumber}`}
                          className="inline-flex items-center rounded border border-destructive/30 px-2 py-1 text-xs text-destructive hover:bg-destructive/10 cursor-pointer"
                        >
                          <Trash2 className="size-3" />
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(voidTarget)}
        title={`Void invoice ${voidTarget?.invoiceNumber}?`}
        message={`This will permanently remove unpaid invoice ${voidTarget?.invoiceNumber} and reverse any billed balance for ${voidTarget?.customerName}.`}
        confirmLabel="Void invoice"
        busy={busy}
        onConfirm={() => void confirmVoid()}
        onCancel={() => setVoidTarget(null)}
      />
    </div>
  );
}

interface BuilderLine extends InvoiceLine {
  calcOpen?: boolean;
}

function DocumentBuilderPage({ mode }: { mode: 'invoice' | 'quotation' }) {
  const { workspace, activeBusiness, navigate, refreshWorkspace, toast } = useApp();
  const bizId = activeBusiness?.id || '';
  const currency = activeBusiness?.currency || 'GHS';
  const vocab = getDocVocabulary(activeBusiness?.industry);
  const isInvoice = mode === 'invoice';
  const defaultTermDays = isInvoice ? 5 : 14;

  const customers = useMemo(
    () => (workspace?.customers || []).filter((c) => c.businessId === bizId),
    [workspace?.customers, bizId]
  );
  const items = useMemo(
    () => (workspace?.items || []).filter((i) => i.businessId === bizId && i.status === 'active'),
    [workspace?.items, bizId]
  );
  const branches = useMemo(
    () => (workspace?.branches || []).filter((b) => b.businessId === bizId && b.status === 'active'),
    [workspace?.branches, bizId]
  );
  const moneyAccounts = useMemo(
    () => (workspace?.moneyAccounts || []).filter((m) => m.businessId === bizId),
    [workspace?.moneyAccounts, bizId]
  );

  const todayIso = new Date().toISOString().slice(0, 10);
  const [customerId, setCustomerId] = useState<string>('walk-in');
  const [pricingTier, setPricingTier] = useState<'standard' | 'designer'>('standard');
  const [branchId, setBranchId] = useState<string>(branches[0]?.id || '');
  const [docDate, setDocDate] = useState<string>(todayIso);
  const [endDate, setEndDate] = useState<string>(addDaysIso(todayIso, defaultTermDays));
  const [endDateManual, setEndDateManual] = useState(false);
  const [subject, setSubject] = useState('');
  const [jobReference, setJobReference] = useState('');
  const [deliveryDate, setDeliveryDate] = useState('');
  const [artworkStatus, setArtworkStatus] = useState('Not specified');
  const [notes, setNotes] = useState(
    activeBusiness?.paymentSettings?.invoicePaymentInstructions || ''
  );
  const [overrideDebtLimit, setOverrideDebtLimit] = useState(false);

  // Deposit & Print Job options
  const [recordDeposit, setRecordDeposit] = useState(false);
  const [depositAmount, setDepositAmount] = useState('');
  const [depositMethod, setDepositMethod] = useState<'mobile_money' | 'cash' | 'bank_transfer' | 'card'>('mobile_money');
  const [depositAccountId, setDepositAccountId] = useState(moneyAccounts[0]?.id || '');
  const [depositReference, setDepositReference] = useState('');
  const [createPrintJobToo, setCreatePrintJobToo] = useState(false);

  const [lines, setLines] = useState<BuilderLine[]>([
    {
      itemId: null,
      mode: 'free_text',
      description: '',
      quantity: 1,
      unitPrice: 0,
      discount: 0,
      taxRate: 0,
      material: 'flexy',
      widthFt: 3,
      heightFt: 2,
      total: 0,
      calcOpen: false,
    },
  ]);

  // Quick-create modals
  const [custModalOpen, setCustModalOpen] = useState(false);
  const [custForm, setCustForm] = useState({ name: '', partyType: 'individual', phone: '', email: '', address: '' });
  const [custBusy, setCustBusy] = useState(false);

  const [itemModalIdx, setItemModalIdx] = useState<number | null>(null);
  const [itemForm, setItemForm] = useState({
    name: '',
    code: '',
    kind: 'service',
    unit: 'piece',
    unitPrice: '',
    taxRate: '0',
  });
  const [itemBusy, setItemBusy] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  function rateForMaterial(material: 'flexy' | 'sav' | 'paper' | 'other', tier: 'standard' | 'designer'): number {
    if (material === 'sav') {
      return tier === 'designer'
        ? activeBusiness?.savPricePerSqftDesigner ?? 14
        : activeBusiness?.savPricePerSqft ?? 18;
    }
    if (material === 'flexy') {
      return tier === 'designer'
        ? activeBusiness?.flexyPricePerSqftDesigner ?? 10
        : activeBusiness?.flexyPricePerSqft ?? 12;
    }
    return 10;
  }

  function handleDocDateChange(nextIso: string) {
    setDocDate(nextIso);
    if (!endDateManual && nextIso) {
      setEndDate(addDaysIso(nextIso, defaultTermDays));
    }
  }

  function handlePricingTierChange(nextTier: 'standard' | 'designer') {
    setPricingTier(nextTier);
    setLines((prev) =>
      prev.map((l) => {
        if (!l.calcOpen || !l.widthFt || !l.heightFt || !l.material) return l;
        const rate = rateForMaterial(l.material, nextTier);
        const area = Math.round(l.widthFt * l.heightFt * 100) / 100;
        const unitPrice = Math.round(area * rate * 100) / 100;
        const next: BuilderLine = {
          ...l,
          unitPrice,
          description: `${l.material.toUpperCase()} ${l.widthFt} x ${l.heightFt} ft (${area} sq.ft)`,
        };
        next.total = computeLineTotal(next);
        return next;
      })
    );
  }

  function updateLine(idx: number, patch: Partial<BuilderLine>) {
    setLines((prev) =>
      prev.map((l, i) => {
        if (i !== idx) return l;
        const next: BuilderLine = { ...l, ...patch };
        next.total = computeLineTotal(next);
        return next;
      })
    );
  }

  function applySqftCalc(
    idx: number,
    material: 'flexy' | 'sav' | 'paper' | 'other',
    widthFt: number,
    heightFt: number
  ) {
    const w = Math.max(0.5, Number(widthFt || 1));
    const h = Math.max(0.5, Number(heightFt || 1));
    const area = Math.round(w * h * 100) / 100;
    const rate = rateForMaterial(material, pricingTier);
    const unitPrice = Math.round(area * rate * 100) / 100;
    updateLine(idx, {
      material,
      widthFt: w,
      heightFt: h,
      unitPrice,
      description: `${material.toUpperCase()} ${w} x ${h} ft (${area} sq.ft)`,
    });
  }

  function selectCatalogItem(idx: number, selectedItemId: string) {
    if (!selectedItemId) {
      updateLine(idx, { itemId: null, mode: 'free_text' });
      return;
    }
    const itm = items.find((i) => i.id === selectedItemId);
    if (!itm) return;
    updateLine(idx, {
      itemId: itm.id,
      mode: 'catalog',
      description: itm.name,
      unitPrice: itm.unitPrice,
      taxRate: itm.taxRate || 0,
    });
  }

  function addLine() {
    setLines((prev) => [
      ...prev,
      {
        itemId: null,
        mode: 'free_text',
        description: '',
        quantity: 1,
        unitPrice: 0,
        discount: 0,
        taxRate: 0,
        material: 'flexy',
        widthFt: 3,
        heightFt: 2,
        total: 0,
        calcOpen: false,
      },
    ]);
  }

  function removeLine(idx: number) {
    if (lines.length <= 1) return;
    setLines((prev) => prev.filter((_, i) => i !== idx));
  }

  const totals = useMemo(() => {
    const subtotal = Math.round(
      lines.reduce((s, l) => s + Math.max(1, Number(l.quantity || 1)) * Math.max(0, Number(l.unitPrice || 0)), 0) * 100
    ) / 100;
    const discountTotal = Math.round(
      lines.reduce((s, l) => {
        const gross = Math.max(1, Number(l.quantity || 1)) * Math.max(0, Number(l.unitPrice || 0));
        return s + Math.min(gross, Math.max(0, Number(l.discount || 0)));
      }, 0) * 100
    ) / 100;
    const taxTotal = Math.round(
      lines.reduce((s, l) => {
        const gross = Math.max(1, Number(l.quantity || 1)) * Math.max(0, Number(l.unitPrice || 0));
        const disc = Math.min(gross, Math.max(0, Number(l.discount || 0)));
        const net = Math.max(0, gross - disc);
        return s + net * (Math.max(0, Number(l.taxRate || 0)) / 100);
      }, 0) * 100
    ) / 100;
    const grandTotal = Math.round(Math.max(0, subtotal - discountTotal + taxTotal) * 100) / 100;
    return { subtotal, discountTotal, taxTotal, grandTotal };
  }, [lines]);

  const selectedCustomer = customerId === 'walk-in' ? undefined : customers.find((c) => c.id === customerId);
  const custLimit = selectedCustomer?.debtLimit || activeBusiness?.debtLimit || 200;
  const depositNow = isInvoice && recordDeposit ? Math.min(totals.grandTotal, Math.max(0, Number(depositAmount || 0))) : 0;
  const exceedsDebtLimit = Boolean(
    isInvoice && selectedCustomer && selectedCustomer.balance + Math.max(0, totals.grandTotal - depositNow) > custLimit
  );

  async function saveQuickCustomer(e: React.FormEvent) {
    e.preventDefault();
    setCustBusy(true);
    try {
      const created = await api.createCustomer({ businessId: bizId, ...custForm });
      await refreshWorkspace();
      setCustomerId(created.id);
      setCustForm({ name: '', partyType: 'individual', phone: '', email: '', address: '' });
      setCustModalOpen(false);
      toast(`Customer "${created.name}" created and selected.`);
    } catch (err) {
      toast((err as Error).message, 'error');
    } finally {
      setCustBusy(false);
    }
  }

  async function saveQuickItem(e: React.FormEvent) {
    e.preventDefault();
    if (itemModalIdx === null) return;
    setItemBusy(true);
    try {
      const created = await api.createItem({
        businessId: bizId,
        name: itemForm.name,
        code: itemForm.code,
        kind: itemForm.kind,
        unit: itemForm.unit,
        unitPrice: Number(itemForm.unitPrice || 0),
        taxRate: Number(itemForm.taxRate || 0),
      });
      await refreshWorkspace();
      updateLine(itemModalIdx, {
        itemId: created.id,
        mode: 'catalog',
        description: created.name,
        unitPrice: created.unitPrice,
        taxRate: created.taxRate || 0,
      });
      setItemForm({ name: '', code: '', kind: 'service', unit: 'piece', unitPrice: '', taxRate: '0' });
      setItemModalIdx(null);
      toast(`Catalogue item "${created.name}" added.`);
    } catch (err) {
      toast((err as Error).message, 'error');
    } finally {
      setItemBusy(false);
    }
  }

  async function submitDocument(targetStatus: 'draft' | 'sent') {
    if (!subject.trim()) {
      toast('Please enter a subject for this document.', 'error');
      return;
    }
    const cleanLines = lines
      .map((l) => ({
        itemId: l.itemId,
        mode: l.mode || 'free_text',
        description: l.description.trim() || subject.trim(),
        quantity: Math.max(1, Number(l.quantity || 1)),
        unitPrice: Math.max(0, Number(l.unitPrice || 0)),
        discount: Math.max(0, Number(l.discount || 0)),
        taxRate: Math.max(0, Number(l.taxRate || 0)),
        material: l.calcOpen ? l.material : undefined,
        widthFt: l.calcOpen ? l.widthFt : undefined,
        heightFt: l.calcOpen ? l.heightFt : undefined,
        total: l.total,
      }))
      .filter((l) => l.description.length > 0);

    if (cleanLines.length === 0) {
      toast('Add at least one line item.', 'error');
      return;
    }

    const chosenBranch = branches.find((b) => b.id === branchId);
    setSubmitting(true);
    try {
      if (isInvoice) {
        const created = await api.createInvoice({
          businessId: bizId,
          customerId,
          customerName: selectedCustomer?.name || 'Walk-in customer',
          pricingTier,
          branchId: chosenBranch?.id,
          branchName: chosenBranch?.name || 'Head office',
          subject: subject.trim(),
          jobReference: jobReference.trim() || undefined,
          deliveryDate: deliveryDate || undefined,
          artworkStatus,
          issueDate: docDate,
          dueDate: endDate,
          status: targetStatus,
          notes,
          overrideDebtLimit,
          lines: cleanLines,
          ...(targetStatus !== 'draft' && recordDeposit && depositNow > 0
            ? {
                initialPayment: {
                  amount: depositNow,
                  method: depositMethod,
                  moneyAccountId: depositAccountId || moneyAccounts[0]?.id,
                  reference: depositReference.trim(),
                },
              }
            : {}),
        });

        if (targetStatus !== 'draft' && createPrintJobToo && activeBusiness?.industry === 'printing_press') {
          const firstCalc = lines.find((l) => l.calcOpen || l.widthFt);
          await api.createPrintJob({
            businessId: bizId,
            title: subject.trim(),
            customerId: customerId === 'walk-in' ? null : customerId,
            customerName: selectedCustomer?.name || 'Walk-in customer',
            material: firstCalc?.material || 'flexy',
            widthFt: firstCalc?.widthFt || 3,
            heightFt: firstCalc?.heightFt || 2,
            quantity: cleanLines[0]?.quantity || 1,
            isDesignerRate: pricingTier === 'designer',
            quotedAmount: created.total,
            dueDate: deliveryDate || endDate,
            notes: `Linked to ${created.invoiceNumber}${jobReference ? ` · Ref: ${jobReference}` : ''}`,
          });
        }

        await refreshWorkspace();
        toast(
          targetStatus === 'draft'
            ? `Draft invoice ${created.invoiceNumber} saved.`
            : `Invoice ${created.invoiceNumber} issued!`
        );
        navigate(`/sales/invoices/${created.id}`);
      } else {
        const created = await api.createQuotation({
          businessId: bizId,
          customerId,
          customerName: selectedCustomer?.name || 'Walk-in customer',
          pricingTier,
          branchId: chosenBranch?.id,
          branchName: chosenBranch?.name || 'Head office',
          subject: subject.trim(),
          jobReference: jobReference.trim() || undefined,
          deliveryDate: deliveryDate || undefined,
          artworkStatus,
          quoteDate: docDate,
          expiryDate: endDate,
          status: targetStatus,
          notes,
          lines: cleanLines,
        });
        await refreshWorkspace();
        toast(
          targetStatus === 'draft'
            ? `Draft quotation ${created.quoteNumber} saved.`
            : `Quotation ${created.quoteNumber} created!`
        );
        navigate(`/sales/quotations/${created.id}`);
      }
    } catch (err) {
      toast((err as Error).message, 'error');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="max-w-5xl space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={() => navigate(isInvoice ? '/sales/invoices' : '/sales/quotations')}
          className="text-sm text-muted-foreground hover:text-foreground cursor-pointer"
        >
          ← Back to {isInvoice ? 'invoices' : 'quotations'}
        </button>
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          void submitDocument('sent');
        }}
        className="rounded-xl border border-border bg-card overflow-hidden"
      >
        <div className="border-b border-border px-6 py-4">
          <h1 className="text-xl font-semibold tracking-tight">
            Add {vocab.docPrefix} {isInvoice ? 'invoice' : 'quotation'}
          </h1>
        </div>

        <div className="p-6 space-y-6">
          {exceedsDebtLimit && (
            <div className="rounded-lg border border-amber-500/40 bg-amber-500/10 p-3.5 text-xs space-y-2">
              <div className="flex items-center gap-2 font-semibold text-amber-700 dark:text-amber-400">
                <ShieldAlert className="size-4 shrink-0" />
                Customer debt limit ({formatMoney(custLimit, currency)}) would be exceeded (current balance:{' '}
                {formatMoney(selectedCustomer?.balance || 0, currency)}).
              </div>
              <label className="flex items-center gap-2 cursor-pointer font-medium">
                <input
                  type="checkbox"
                  checked={overrideDebtLimit}
                  onChange={(e) => setOverrideDebtLimit(e.target.checked)}
                  className="size-4 accent-primary"
                />
                Manager override: approve credit above limit
              </label>
            </div>
          )}

          {/* Customer & Pricing Tier */}
          <div className="grid gap-5 md:grid-cols-2">
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <label className="text-sm font-medium text-destructive">
                  {vocab.customerLabel}*
                </label>
                <button
                  type="button"
                  onClick={() => setCustModalOpen(true)}
                  className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline cursor-pointer whitespace-nowrap"
                >
                  <Plus className="size-3.5" />
                  {vocab.newCustomerLabel}
                </button>
              </div>
              <select
                value={customerId}
                onChange={(e) => setCustomerId(e.target.value)}
                className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
              >
                <option value="walk-in">Walk-in customer</option>
                {customers.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} {c.phone ? `(${c.phone})` : ''}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <label className="block text-sm font-medium">Customer type (pricing)</label>
              <select
                value={pricingTier}
                onChange={(e) => handlePricingTierChange(e.target.value as 'standard' | 'designer')}
                className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
              >
                <option value="standard">Non-Designer prices</option>
                <option value="designer">Designer prices</option>
              </select>
            </div>
          </div>

          {/* Document #, Branch, Dates */}
          <div className="grid gap-5 md:grid-cols-2 border-t border-border/60 pt-5">
            <div className="space-y-1.5">
              <label className="block text-sm font-medium text-destructive">
                {vocab.docPrefix} {isInvoice ? 'invoice' : 'quotation'}#*
              </label>
              <input
                readOnly
                value="Generated automatically on save"
                className="h-10 w-full rounded-md border border-input bg-muted/40 px-3 text-sm text-muted-foreground"
              />
            </div>

            <div className="space-y-1.5">
              <label className="block text-sm font-medium">Branch</label>
              <select
                value={branchId}
                onChange={(e) => setBranchId(e.target.value)}
                className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
              >
                {branches.length === 0 ? (
                  <option value="">Head office</option>
                ) : (
                  branches.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name}
                    </option>
                  ))
                )}
              </select>
            </div>

            <div className="space-y-1.5">
              <label className="block text-sm font-medium text-destructive">
                {vocab.docPrefix} {isInvoice ? 'invoice' : 'quotation'} Date*
              </label>
              <input
                type="date"
                required
                value={docDate}
                onChange={(e) => handleDocDateChange(e.target.value)}
                className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
              />
            </div>

            <div className="space-y-1.5">
              <label className="block text-sm font-medium">{isInvoice ? 'Due Date' : 'Expiry Date'}</label>
              <input
                type="date"
                value={endDate}
                onChange={(e) => {
                  setEndDateManual(true);
                  setEndDate(e.target.value);
                }}
                className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
              />
              <p className="text-xs text-muted-foreground">
                Set automatically to {defaultTermDays} days after the {isInvoice ? 'invoice' : 'quotation'} date.
              </p>
            </div>

            <div className="md:col-span-2 space-y-1.5">
              <label className="block text-sm font-medium text-destructive">Subject*</label>
              <input
                required
                placeholder={vocab.subjectPlaceholder}
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
              />
            </div>
          </div>

          {/* Work Details */}
          <div className="border-t border-border/60 pt-5 space-y-4">
            <h2 className="text-sm font-semibold">{vocab.workSectionTitle}</h2>
            <div className="grid gap-4 md:grid-cols-3">
              <div className="space-y-1.5">
                <label className="block text-sm font-medium">{vocab.refLabel}</label>
                <input
                  placeholder="Optional ref or artwork name"
                  value={jobReference}
                  onChange={(e) => setJobReference(e.target.value)}
                  className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
                />
              </div>
              <div className="space-y-1.5">
                <label className="block text-sm font-medium">{vocab.deliveryLabel}</label>
                <input
                  type="date"
                  value={deliveryDate}
                  onChange={(e) => setDeliveryDate(e.target.value)}
                  className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
                />
              </div>
              <div className="space-y-1.5">
                <label className="block text-sm font-medium">{vocab.statusLabel}</label>
                <select
                  value={artworkStatus}
                  onChange={(e) => setArtworkStatus(e.target.value)}
                  className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
                >
                  <option value="Not specified">Not specified</option>
                  <option value="Client supplied">Client supplied</option>
                  <option value="Needs design">Needs design</option>
                  <option value="Design in progress">Design in progress</option>
                  <option value="Approved for print">Approved for print</option>
                </select>
              </div>
            </div>
          </div>

          {/* Line Items Table (Desktop) */}
          <div className="space-y-3 border-t border-border/60 pt-5">
            <div className="hidden lg:block rounded-lg border border-border overflow-x-auto">
              <table className="w-full text-sm border-collapse">
                <thead className="bg-primary/5 text-[11px] font-semibold uppercase tracking-wide text-foreground">
                  <tr className="border-b border-border">
                    <th className="px-3 py-3 text-left min-w-[320px]">Item details</th>
                    <th className="px-3 py-3 text-left w-28">{vocab.qtyCol}</th>
                    <th className="px-3 py-3 text-left w-32">{vocab.priceCol}</th>
                    <th className="px-3 py-3 text-left w-24">Discount</th>
                    <th className="px-3 py-3 text-left w-20">Tax %</th>
                    <th className="px-3 py-3 text-right w-32">Amount</th>
                    <th className="px-2 py-3 w-10" />
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {lines.map((line, idx) => (
                    <tr key={idx} className="align-top">
                      <td className="p-3 space-y-2 border-r border-border/60">
                        <div className="flex flex-wrap items-center gap-2">
                          <select
                            value={line.mode || 'free_text'}
                            onChange={(e) => {
                              const nextMode = e.target.value as 'free_text' | 'catalog';
                              if (nextMode === 'free_text') {
                                updateLine(idx, { mode: 'free_text', itemId: null });
                              } else {
                                const first = items[0];
                                updateLine(idx, {
                                  mode: 'catalog',
                                  itemId: first?.id || null,
                                  description: first?.name || line.description,
                                  unitPrice: first?.unitPrice ?? line.unitPrice,
                                  taxRate: first?.taxRate ?? line.taxRate,
                                });
                              }
                            }}
                            className="h-9 rounded-md border border-input bg-background px-2.5 text-xs font-medium"
                          >
                            <option value="free_text">Free text</option>
                            <option value="catalog">Catalog item</option>
                          </select>
                          <button
                            type="button"
                            onClick={() => setItemModalIdx(idx)}
                            className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline cursor-pointer whitespace-nowrap"
                          >
                            <Plus className="size-3.5" />
                            {vocab.newItemLabel}
                          </button>
                          {activeBusiness?.industry === 'printing_press' && (
                            <button
                              type="button"
                              onClick={() => updateLine(idx, { calcOpen: !line.calcOpen })}
                              className={`inline-flex items-center gap-1 rounded px-2 py-1 text-xs cursor-pointer whitespace-nowrap ${
                                line.calcOpen
                                  ? 'bg-primary text-primary-foreground'
                                  : 'bg-muted text-muted-foreground hover:text-foreground'
                              }`}
                            >
                              <Calculator className="size-3" />
                              Sq.Ft
                            </button>
                          )}
                        </div>

                        {line.mode === 'catalog' && (
                          <select
                            value={line.itemId || ''}
                            onChange={(e) => selectCatalogItem(idx, e.target.value)}
                            className="h-9 w-full rounded-md border border-input bg-background px-2.5 text-xs"
                          >
                            <option value="">Select product or service...</option>
                            {items.map((it) => (
                              <option key={it.id} value={it.id}>
                                {it.name} ({formatMoney(it.unitPrice, currency)})
                              </option>
                            ))}
                          </select>
                        )}

                        <input
                          required
                          placeholder="Type or click to select an item."
                          value={line.description}
                          onChange={(e) => updateLine(idx, { description: e.target.value })}
                          className="h-9 w-full rounded-md border border-input bg-background px-2.5 text-sm"
                        />

                        {line.calcOpen && (
                          <div className="rounded-md bg-muted/50 p-2.5 grid grid-cols-3 gap-2 text-xs">
                            <select
                              value={line.material || 'flexy'}
                              onChange={(e) =>
                                applySqftCalc(
                                  idx,
                                  e.target.value as 'flexy' | 'sav' | 'paper' | 'other',
                                  line.widthFt || 3,
                                  line.heightFt || 2
                                )
                              }
                              className="h-8 rounded border border-input bg-background px-1.5"
                            >
                              <option value="flexy">Flexy</option>
                              <option value="sav">SAV Sticker</option>
                              <option value="other">Other</option>
                            </select>
                            <input
                              type="number"
                              step="0.5"
                              min="0.5"
                              placeholder="W (ft)"
                              value={line.widthFt ?? 3}
                              onChange={(e) =>
                                applySqftCalc(
                                  idx,
                                  line.material || 'flexy',
                                  Number(e.target.value),
                                  line.heightFt || 2
                                )
                              }
                              className="h-8 rounded border border-input bg-background px-2 tabular-nums"
                            />
                            <input
                              type="number"
                              step="0.5"
                              min="0.5"
                              placeholder="H (ft)"
                              value={line.heightFt ?? 2}
                              onChange={(e) =>
                                applySqftCalc(
                                  idx,
                                  line.material || 'flexy',
                                  line.widthFt || 3,
                                  Number(e.target.value)
                                )
                              }
                              className="h-8 rounded border border-input bg-background px-2 tabular-nums"
                            />
                          </div>
                        )}
                      </td>
                      <td className="p-3 border-r border-border/60">
                        <input
                          type="number"
                          min={1}
                          value={line.quantity}
                          onChange={(e) => updateLine(idx, { quantity: Number(e.target.value || 1) })}
                          className="h-9 w-full rounded-md border border-input bg-background px-2 text-center text-sm tabular-nums"
                        />
                      </td>
                      <td className="p-3 border-r border-border/60">
                        <input
                          type="number"
                          step="0.01"
                          min={0}
                          value={line.unitPrice}
                          onChange={(e) => updateLine(idx, { unitPrice: Number(e.target.value || 0) })}
                          className="h-9 w-full rounded-md border border-input bg-background px-2 text-right text-sm tabular-nums"
                        />
                      </td>
                      <td className="p-3 border-r border-border/60">
                        <input
                          type="number"
                          step="0.01"
                          min={0}
                          value={line.discount ?? 0}
                          onChange={(e) => updateLine(idx, { discount: Number(e.target.value || 0) })}
                          className="h-9 w-full rounded-md border border-input bg-background px-2 text-right text-sm tabular-nums"
                        />
                      </td>
                      <td className="p-3 border-r border-border/60">
                        <input
                          type="number"
                          step="0.1"
                          min={0}
                          value={line.taxRate ?? 0}
                          onChange={(e) => updateLine(idx, { taxRate: Number(e.target.value || 0) })}
                          className="h-9 w-full rounded-md border border-input bg-background px-2 text-right text-sm tabular-nums"
                        />
                      </td>
                      <td className="p-3 text-right font-semibold tabular-nums border-r border-border/60">
                        {formatMoney(line.total, currency)}
                      </td>
                      <td className="p-3 text-center">
                        <button
                          type="button"
                          disabled={lines.length <= 1}
                          onClick={() => removeLine(idx)}
                          aria-label="Remove line item"
                          className="rounded p-1.5 text-muted-foreground hover:bg-destructive/10 hover:text-destructive disabled:opacity-30 cursor-pointer"
                        >
                          <Trash2 className="size-4" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Mobile Line Item Cards */}
            <div className="lg:hidden space-y-3">
              {lines.map((line, idx) => (
                <div key={idx} className="rounded-lg border border-border p-4 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <select
                        value={line.mode || 'free_text'}
                        onChange={(e) =>
                          updateLine(idx, {
                            mode: e.target.value as 'free_text' | 'catalog',
                            itemId: e.target.value === 'free_text' ? null : items[0]?.id || null,
                          })
                        }
                        className="h-9 rounded-md border border-input bg-background px-2 text-xs"
                      >
                        <option value="free_text">Free text</option>
                        <option value="catalog">Catalog item</option>
                      </select>
                      <button
                        type="button"
                        onClick={() => setItemModalIdx(idx)}
                        className="text-xs font-medium text-primary underline cursor-pointer"
                      >
                        + {vocab.newItemLabel}
                      </button>
                    </div>
                    <button
                      type="button"
                      disabled={lines.length <= 1}
                      onClick={() => removeLine(idx)}
                      className="rounded p-1.5 text-destructive disabled:opacity-30 cursor-pointer"
                    >
                      <Trash2 className="size-4" />
                    </button>
                  </div>
                  {line.mode === 'catalog' && (
                    <select
                      value={line.itemId || ''}
                      onChange={(e) => selectCatalogItem(idx, e.target.value)}
                      className="h-10 w-full rounded-md border border-input bg-background px-2.5 text-sm"
                    >
                      <option value="">Select item...</option>
                      {items.map((it) => (
                        <option key={it.id} value={it.id}>
                          {it.name} ({formatMoney(it.unitPrice, currency)})
                        </option>
                      ))}
                    </select>
                  )}
                  <input
                    required
                    placeholder="Item description"
                    value={line.description}
                    onChange={(e) => updateLine(idx, { description: e.target.value })}
                    className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
                  />
                  <div className="grid grid-cols-2 gap-2">
                    <label className="text-xs space-y-1">
                      <span className="text-muted-foreground">{vocab.qtyCol}</span>
                      <input
                        type="number"
                        min={1}
                        value={line.quantity}
                        onChange={(e) => updateLine(idx, { quantity: Number(e.target.value || 1) })}
                        className="h-10 w-full rounded-md border border-input bg-background px-2.5 text-sm tabular-nums"
                      />
                    </label>
                    <label className="text-xs space-y-1">
                      <span className="text-muted-foreground">{vocab.priceCol}</span>
                      <input
                        type="number"
                        step="0.01"
                        min={0}
                        value={line.unitPrice}
                        onChange={(e) => updateLine(idx, { unitPrice: Number(e.target.value || 0) })}
                        className="h-10 w-full rounded-md border border-input bg-background px-2.5 text-sm tabular-nums"
                      />
                    </label>
                    <label className="text-xs space-y-1">
                      <span className="text-muted-foreground">DISCOUNT</span>
                      <input
                        type="number"
                        step="0.01"
                        min={0}
                        value={line.discount ?? 0}
                        onChange={(e) => updateLine(idx, { discount: Number(e.target.value || 0) })}
                        className="h-10 w-full rounded-md border border-input bg-background px-2.5 text-sm tabular-nums"
                      />
                    </label>
                    <label className="text-xs space-y-1">
                      <span className="text-muted-foreground">TAX %</span>
                      <input
                        type="number"
                        step="0.1"
                        min={0}
                        value={line.taxRate ?? 0}
                        onChange={(e) => updateLine(idx, { taxRate: Number(e.target.value || 0) })}
                        className="h-10 w-full rounded-md border border-input bg-background px-2.5 text-sm tabular-nums"
                      />
                    </label>
                  </div>
                  <div className="flex justify-between items-center pt-1 border-t border-border/60 text-sm">
                    <span className="text-muted-foreground">Line Amount</span>
                    <span className="font-semibold tabular-nums">{formatMoney(line.total, currency)}</span>
                  </div>
                </div>
              ))}
            </div>

            <button
              type="button"
              onClick={addLine}
              className="inline-flex min-h-[40px] items-center gap-2 rounded-full border border-primary/30 bg-background px-4 text-sm font-medium text-primary hover:bg-primary/5 cursor-pointer"
            >
              <Plus className="size-4" />
              Add New Line Item
            </button>
          </div>

          {/* Notes / Options & Totals */}
          <div className="grid gap-6 lg:grid-cols-12 border-t border-border/60 pt-5">
            <div className="lg:col-span-7 space-y-4">
              <div className="space-y-1.5">
                <label className="block text-sm font-medium">Notes / Payment instructions</label>
                <textarea
                  rows={3}
                  placeholder="Optional customer notes, MoMo merchant instructions, or delivery terms..."
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                />
              </div>

              {isInvoice && (
                <div className="space-y-3 rounded-lg border border-border p-4">
                  <label className="flex items-center gap-2 text-sm font-medium cursor-pointer">
                    <input
                      type="checkbox"
                      checked={recordDeposit}
                      onChange={(e) => {
                        setRecordDeposit(e.target.checked);
                        if (e.target.checked && !depositAmount) {
                          setDepositAmount(String(totals.grandTotal || ''));
                        }
                      }}
                      className="size-4 accent-primary"
                    />
                    <Wallet className="size-4 text-primary" />
                    Record immediate payment or deposit on save
                  </label>

                  {recordDeposit && (
                    <div className="grid gap-3 sm:grid-cols-2 pt-2 border-t border-border/60">
                      <div className="space-y-1">
                        <div className="flex justify-between text-xs">
                          <span className="text-muted-foreground">Amount paid now ({currency})</span>
                          <button
                            type="button"
                            onClick={() => setDepositAmount(String(totals.grandTotal))}
                            className="text-primary underline cursor-pointer"
                          >
                            Full total
                          </button>
                        </div>
                        <input
                          type="number"
                          step="0.01"
                          min={0}
                          max={totals.grandTotal}
                          value={depositAmount}
                          onChange={(e) => setDepositAmount(e.target.value)}
                          className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm tabular-nums"
                        />
                      </div>
                      <div className="space-y-1">
                        <span className="text-xs text-muted-foreground">Payment method</span>
                        <select
                          value={depositMethod}
                          onChange={(e) => setDepositMethod(e.target.value as typeof depositMethod)}
                          className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm"
                        >
                          <option value="mobile_money">Mobile Money (MoMo)</option>
                          <option value="cash">Cash</option>
                          <option value="bank_transfer">Bank Transfer</option>
                          <option value="card">Card</option>
                        </select>
                      </div>
                      <div className="space-y-1">
                        <span className="text-xs text-muted-foreground">Deposit account</span>
                        <select
                          value={depositAccountId}
                          onChange={(e) => setDepositAccountId(e.target.value)}
                          className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm"
                        >
                          {moneyAccounts.map((m) => (
                            <option key={m.id} value={m.id}>
                              {m.name}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div className="space-y-1">
                        <span className="text-xs text-muted-foreground">Reference / MoMo ID</span>
                        <input
                          placeholder="Optional ref"
                          value={depositReference}
                          onChange={(e) => setDepositReference(e.target.value)}
                          className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm font-mono"
                        />
                      </div>
                    </div>
                  )}

                  {activeBusiness?.industry === 'printing_press' && (
                    <label className="flex items-center gap-2 text-sm font-medium cursor-pointer pt-2 border-t border-border/60">
                      <input
                        type="checkbox"
                        checked={createPrintJobToo}
                        onChange={(e) => setCreatePrintJobToo(e.target.checked)}
                        className="size-4 accent-primary"
                      />
                      Also create linked Print Job in the production queue
                    </label>
                  )}
                </div>
              )}
            </div>

            <div className="lg:col-span-5 space-y-4">
              <div className="space-y-2.5 text-sm tabular-nums">
                <div className="flex items-center justify-between px-2">
                  <span className="font-medium">Sub Total</span>
                  <span className="font-semibold">{formatMoney(totals.subtotal, currency)}</span>
                </div>
                <div className="flex items-center justify-between px-2 text-muted-foreground">
                  <span>Discount</span>
                  <span>- {formatMoney(totals.discountTotal, currency)}</span>
                </div>
                <div className="flex items-center justify-between px-2 text-muted-foreground">
                  <span>Tax</span>
                  <span>{formatMoney(totals.taxTotal, currency)}</span>
                </div>
                <div className="flex items-center justify-between rounded-lg border border-primary/25 bg-primary/5 px-4 py-3 text-base font-bold">
                  <span>Total ( {currency} )</span>
                  <span>{formatMoney(totals.grandTotal, currency)}</span>
                </div>
              </div>

              <div className="flex flex-wrap justify-end gap-2 pt-2">
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => navigate(isInvoice ? '/sales/invoices' : '/sales/quotations')}
                  className="min-h-[42px] rounded-md border border-border px-4 text-sm font-medium hover:bg-secondary cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => void submitDocument('draft')}
                  className="min-h-[42px] rounded-md border border-border bg-card px-4 text-sm font-medium hover:bg-secondary cursor-pointer"
                >
                  Save Draft
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="min-h-[42px] rounded-md bg-primary px-5 text-sm font-medium text-primary-foreground hover:bg-primary/90 disabled:opacity-50 cursor-pointer"
                >
                  {submitting
                    ? 'Saving...'
                    : isInvoice
                    ? 'Save & Issue Invoice'
                    : 'Save Quotation'}
                </button>
              </div>
            </div>
          </div>
        </div>
      </form>

      {/* Quick Create Customer Modal */}
      {custModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
          onClick={() => !custBusy && setCustModalOpen(false)}
        >
          <form
            onSubmit={saveQuickCustomer}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-xl border border-border bg-card p-6 space-y-4 shadow-xl"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-semibold">{vocab.newCustomerLabel}</h2>
              <button
                type="button"
                onClick={() => setCustModalOpen(false)}
                className="rounded p-1 text-muted-foreground hover:bg-secondary cursor-pointer"
              >
                <X className="size-4" />
              </button>
            </div>
            <div className="space-y-3">
              <input
                required
                placeholder="Customer / Organization name*"
                value={custForm.name}
                onChange={(e) => setCustForm({ ...custForm, name: e.target.value })}
                className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
              />
              <div className="grid grid-cols-2 gap-3">
                <select
                  value={custForm.partyType}
                  onChange={(e) => setCustForm({ ...custForm, partyType: e.target.value })}
                  className="h-10 rounded-md border border-input bg-background px-3 text-sm"
                >
                  <option value="individual">Individual</option>
                  <option value="organization">Organization</option>
                </select>
                <input
                  required
                  placeholder="Phone*"
                  value={custForm.phone}
                  onChange={(e) => setCustForm({ ...custForm, phone: e.target.value })}
                  className="h-10 rounded-md border border-input bg-background px-3 text-sm"
                />
              </div>
              <input
                type="email"
                placeholder="Email (optional)"
                value={custForm.email}
                onChange={(e) => setCustForm({ ...custForm, email: e.target.value })}
                className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
              />
              <input
                placeholder="Town / Address"
                value={custForm.address}
                onChange={(e) => setCustForm({ ...custForm, address: e.target.value })}
                className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setCustModalOpen(false)}
                className="min-h-[38px] rounded-md border border-border px-4 text-sm cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={custBusy}
                className="min-h-[38px] rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground cursor-pointer"
              >
                {custBusy ? 'Saving...' : 'Create & Select'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Quick Create Catalog Item Modal */}
      {itemModalIdx !== null && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
          onClick={() => !itemBusy && setItemModalIdx(null)}
        >
          <form
            onSubmit={saveQuickItem}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-xl border border-border bg-card p-6 space-y-4 shadow-xl"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-semibold">{vocab.newItemLabel}</h2>
              <button
                type="button"
                onClick={() => setItemModalIdx(null)}
                className="rounded p-1 text-muted-foreground hover:bg-secondary cursor-pointer"
              >
                <X className="size-4" />
              </button>
            </div>
            <div className="space-y-3">
              <input
                required
                placeholder="Product or service name*"
                value={itemForm.name}
                onChange={(e) => setItemForm({ ...itemForm, name: e.target.value })}
                className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
              />
              <div className="grid grid-cols-2 gap-3">
                <select
                  value={itemForm.kind}
                  onChange={(e) => setItemForm({ ...itemForm, kind: e.target.value })}
                  className="h-10 rounded-md border border-input bg-background px-3 text-sm"
                >
                  <option value="service">Service</option>
                  <option value="product">Product</option>
                </select>
                <input
                  placeholder="Unit (piece, sq.ft)"
                  value={itemForm.unit}
                  onChange={(e) => setItemForm({ ...itemForm, unit: e.target.value })}
                  className="h-10 rounded-md border border-input bg-background px-3 text-sm"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <input
                  required
                  type="number"
                  step="0.01"
                  min="0"
                  placeholder={`Selling price (${currency})*`}
                  value={itemForm.unitPrice}
                  onChange={(e) => setItemForm({ ...itemForm, unitPrice: e.target.value })}
                  className="h-10 rounded-md border border-input bg-background px-3 text-sm tabular-nums"
                />
                <input
                  type="number"
                  step="0.1"
                  min="0"
                  placeholder="Default Tax %"
                  value={itemForm.taxRate}
                  onChange={(e) => setItemForm({ ...itemForm, taxRate: e.target.value })}
                  className="h-10 rounded-md border border-input bg-background px-3 text-sm tabular-nums"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setItemModalIdx(null)}
                className="min-h-[38px] rounded-md border border-border px-4 text-sm cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={itemBusy}
                className="min-h-[38px] rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground cursor-pointer"
              >
                {itemBusy ? 'Saving...' : 'Add & Attach'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

export function NewInvoicePage() {
  return <DocumentBuilderPage mode="invoice" />;
}

export function NewQuotationPage() {
  return <DocumentBuilderPage mode="quotation" />;
}

export function InvoiceDetailPage({ invoiceId }: { invoiceId: string }) {
  const { workspace, activeBusiness, navigate, refreshWorkspace, toast } = useApp();
  const inv: Invoice | undefined = workspace?.invoices.find((i) => i.id === invoiceId);
  const moneyAccounts = (workspace?.moneyAccounts || []).filter(
    (m) => m.businessId === inv?.businessId
  );

  const [payAmount, setPayAmount] = useState('');
  const [method, setMethod] = useState<'mobile_money' | 'cash' | 'bank_transfer'>('mobile_money');
  const [accountId, setAccountId] = useState(moneyAccounts[0]?.id || 'acc-momo');
  const [reference, setReference] = useState('');
  const [voidOpen, setVoidOpen] = useState(false);
  const [voiding, setVoiding] = useState(false);
  const [issuingDraft, setIssuingDraft] = useState(false);

  if (!inv) {
    return (
      <div className="rounded-xl border border-border bg-card p-8 text-center text-sm text-muted-foreground">
        Invoice not found.
      </div>
    );
  }

  const currency = activeBusiness?.currency || 'GHS';
  const balance = Math.max(0, inv.total - inv.paidAmount);
  const cust = workspace?.customers.find((c) => c.id === inv.customerId);
  const qrToken = inv.qrToken || inv.invoiceNumber;
  const reviewToken = inv.reviewToken || inv.invoiceNumber;
  const payOrigin =
    activeBusiness?.paymentSettings?.paymentLinkBaseUrl?.replace(/\/+$/, '') || window.location.origin;
  const payLink = `${payOrigin}/pay/${inv.id}`;
  const waReminder = whatsappUrl(
    cust?.phone,
    `Hello ${inv.customerName}, your invoice ${inv.invoiceNumber} for ${formatMoney(balance, currency)} is ready. Pay online: ${payLink}`
  );
  const discountTotal = inv.discountTotal ?? inv.lines.reduce((s, l) => s + (l.discount || 0), 0);

  async function recordPay(e: React.FormEvent) {
    e.preventDefault();
    try {
      const res = await api.recordPayment({
        invoiceId: inv!.id,
        amount: Number(payAmount || balance),
        method,
        moneyAccountId: accountId,
        reference,
      });
      setPayAmount('');
      setReference('');
      await refreshWorkspace();
      toast(`Receipt ${res.payment.receiptNumber} recorded!`);
    } catch (err) {
      toast((err as Error).message, 'error');
    }
  }

  async function issueDraft() {
    setIssuingDraft(true);
    try {
      await api.updateInvoice(inv!.id, { status: 'sent' });
      await refreshWorkspace();
      toast(`Invoice ${inv!.invoiceNumber} issued!`);
    } catch (err) {
      toast((err as Error).message, 'error');
    } finally {
      setIssuingDraft(false);
    }
  }

  async function voidCurrentInvoice() {
    if (!inv) return;
    setVoiding(true);
    try {
      await api.voidInvoice(inv.id);
      setVoidOpen(false);
      await refreshWorkspace();
      toast(`Invoice ${inv.invoiceNumber} voided.`);
      navigate('/sales/invoices');
    } catch (err) {
      toast((err as Error).message, 'error');
    } finally {
      setVoiding(false);
    }
  }

  return (
    <div className="max-w-4xl space-y-6">
      <div className="no-print flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={() => navigate('/sales/invoices')}
          className="text-sm text-muted-foreground hover:text-foreground cursor-pointer"
        >
          ← Back to invoices
        </button>
        <div className="flex flex-wrap gap-2">
          {inv.status === 'draft' && (
            <button
              type="button"
              disabled={issuingDraft}
              onClick={() => void issueDraft()}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-md bg-primary px-4 text-xs font-medium text-primary-foreground cursor-pointer"
            >
              {issuingDraft ? 'Issuing...' : 'Issue Draft Invoice'}
            </button>
          )}
          <button
            type="button"
            onClick={() => navigate(`/pay/${inv.id}`)}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-md border border-border bg-card px-3 text-xs font-medium cursor-pointer"
          >
            <ExternalLink className="size-3.5" />
            Customer pay link
          </button>
          <button
            type="button"
            onClick={() => navigate(`/qr-pay/${qrToken}`)}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-md border border-border bg-card px-3 text-xs font-medium cursor-pointer"
          >
            <QrCode className="size-3.5" />
            QR Pay Checkout
          </button>
          {inv.paidAmount > 0 && (
            <button
              type="button"
              onClick={() => navigate(`/pay/${inv.id}/receipt`)}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-md border border-border bg-card px-3 text-xs font-medium cursor-pointer"
            >
              <Receipt className="size-3.5" />
              Official Receipt
            </button>
          )}
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-md border border-border bg-card px-3 text-xs font-medium cursor-pointer"
          >
            <Printer className="size-3.5" />
            Print invoice
          </button>
          {inv.paidAmount === 0 && (
            <button
              type="button"
              onClick={() => setVoidOpen(true)}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-md border border-destructive/30 bg-card px-3 text-xs font-medium text-destructive hover:bg-destructive/10 cursor-pointer"
            >
              <Trash2 className="size-3.5" />
              Void invoice
            </button>
          )}
        </div>
      </div>

      {inv.status !== 'draft' && (
        <div className="no-print rounded-xl border border-border bg-card p-4 flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="space-y-1">
            <div className="font-semibold text-foreground">Shareable QR Payment &amp; Post-Payment Feedback Links</div>
            <div className="text-muted-foreground font-mono">/qr-pay/{qrToken} · /review/{reviewToken}</div>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => {
                navigator.clipboard?.writeText(payLink);
                toast('Customer payment link copied!');
              }}
              className="inline-flex min-h-[34px] items-center gap-1 rounded-md border border-border px-2.5 font-medium cursor-pointer"
            >
              <Copy className="size-3.5" />
              Copy Pay Link
            </button>
            <button
              type="button"
              onClick={() => navigate(`/review/${reviewToken}`)}
              className="inline-flex min-h-[34px] items-center gap-1 rounded-md border border-border px-2.5 font-medium cursor-pointer"
            >
              <Star className="size-3.5 text-accent" />
              Feedback Form
            </button>
            {cust?.phone && activeBusiness?.smsSettings?.enabled && (
              <button
                type="button"
                onClick={() => {
                  void api
                    .sendBusinessSms(activeBusiness.id, {
                      phone: cust.phone,
                      kind: 'invoice',
                      message: `Hello ${inv.customerName}, invoice ${inv.invoiceNumber} (${formatMoney(balance, currency)}) from ${activeBusiness.name}. Pay easily: ${payLink}`,
                    })
                    .then((res) => toast(res.detail))
                    .catch((err) => toast((err as Error).message, 'error'));
                }}
                className="inline-flex min-h-[34px] items-center gap-1 rounded-md bg-primary px-2.5 font-medium text-primary-foreground cursor-pointer"
              >
                <MessageSquare className="size-3.5" />
                Send SMS Link
              </button>
            )}
            {waReminder && (
              <a
                href={waReminder}
                target="_blank"
                rel="noreferrer"
                className="inline-flex min-h-[34px] items-center gap-1 rounded-md bg-primary/10 px-2.5 font-medium text-primary"
              >
                Send via WhatsApp
              </a>
            )}
          </div>
        </div>
      )}

      <div className="rounded-xl border border-border bg-card p-6 space-y-6">
        <div className="flex flex-wrap justify-between gap-4 border-b border-border pb-4">
          <div className="space-y-1">
            <p className="text-xs uppercase tracking-wider text-primary font-semibold">
              {activeBusiness?.name}
            </p>
            <h1 className="text-2xl font-semibold font-mono">{inv.invoiceNumber}</h1>
            <p className="text-sm text-muted-foreground">Billed to {inv.customerName}</p>
            {inv.subject && <p className="text-sm font-medium text-foreground pt-1">{inv.subject}</p>}
          </div>
          <div className="text-right text-sm space-y-1">
            <div>Issue date: {inv.issueDate}</div>
            <div>Due date: {inv.dueDate}</div>
            {inv.branchName && <div className="text-xs text-muted-foreground">Branch: {inv.branchName}</div>}
            {inv.pricingTier && (
              <div className="text-xs text-muted-foreground">
                Pricing: {inv.pricingTier === 'designer' ? 'Designer prices' : 'Non-Designer prices'}
              </div>
            )}
            <div className="pt-1 flex justify-end">
              <StatusLabel status={inv.status} />
            </div>
          </div>
        </div>

        {(inv.jobReference || inv.deliveryDate || inv.artworkStatus) && (
          <div className="grid gap-3 sm:grid-cols-3 rounded-lg bg-muted/40 p-3.5 text-xs">
            <div>
              <span className="text-muted-foreground">Job / artwork reference: </span>
              <span className="font-medium">{inv.jobReference || '—'}</span>
            </div>
            <div>
              <span className="text-muted-foreground">Delivery date: </span>
              <span className="font-medium">{inv.deliveryDate || '—'}</span>
            </div>
            <div>
              <span className="text-muted-foreground">Artwork status: </span>
              <span className="font-medium">{inv.artworkStatus || 'Not specified'}</span>
            </div>
          </div>
        )}

        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="border-b border-border text-xs text-muted-foreground">
              <tr>
                <th className="py-2 text-left">Description</th>
                <th className="py-2 text-right">Qty</th>
                <th className="py-2 text-right">Unit price</th>
                <th className="py-2 text-right">Discount</th>
                <th className="py-2 text-right">Tax %</th>
                <th className="py-2 text-right">Amount</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/60">
              {inv.lines.map((l, idx) => (
                <tr key={idx}>
                  <td className="py-2.5">{l.description}</td>
                  <td className="py-2.5 text-right tabular-nums">{l.quantity}</td>
                  <td className="py-2.5 text-right tabular-nums">{formatMoney(l.unitPrice, currency)}</td>
                  <td className="py-2.5 text-right tabular-nums text-muted-foreground">
                    {formatMoney(l.discount || 0, currency)}
                  </td>
                  <td className="py-2.5 text-right tabular-nums text-muted-foreground">{l.taxRate || 0}%</td>
                  <td className="py-2.5 text-right font-medium tabular-nums">
                    {formatMoney(l.total, currency)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="flex flex-wrap justify-between gap-4 border-t border-border pt-4">
          <div className="text-xs text-muted-foreground max-w-md">{inv.notes}</div>
          <div className="w-full sm:w-64 space-y-1.5 text-sm tabular-nums">
            <div className="flex justify-between">
              <span className="text-muted-foreground">Sub Total</span>
              <span>{formatMoney(inv.subtotal, currency)}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-muted-foreground">Discount</span>
              <span>- {formatMoney(discountTotal, currency)}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-muted-foreground">Tax</span>
              <span>{formatMoney(inv.taxAmount, currency)}</span>
            </div>
            <div className="flex justify-between font-medium border-t border-border/60 pt-1.5">
              <span>Total</span>
              <span>{formatMoney(inv.total, currency)}</span>
            </div>
            <div className="flex justify-between text-primary">
              <span>Paid</span>
              <span>{formatMoney(inv.paidAmount, currency)}</span>
            </div>
            <div className="flex justify-between border-t border-border pt-2 text-base font-semibold">
              <span>Balance due</span>
              <span>{formatMoney(inv.status === 'draft' ? 0 : balance, currency)}</span>
            </div>
          </div>
        </div>
      </div>

      {inv.status !== 'draft' && balance > 0 && (
        <form onSubmit={recordPay} className="no-print rounded-xl border border-border bg-card p-5 space-y-4">
          <h2 className="text-base font-semibold">Record payment</h2>
          <div className="grid gap-3 sm:grid-cols-4">
            <input
              type="number"
              step="0.01"
              max={balance}
              required
              placeholder={`Amount (max ${balance})`}
              value={payAmount}
              onChange={(e) => setPayAmount(e.target.value)}
              className="h-10 rounded-md border border-input bg-background px-3 text-sm tabular-nums"
            />
            <select
              value={method}
              onChange={(e) => setMethod(e.target.value as typeof method)}
              className="h-10 rounded-md border border-input bg-background px-3 text-sm"
            >
              <option value="mobile_money">Mobile Money (MoMo)</option>
              <option value="cash">Cash</option>
              <option value="bank_transfer">Bank Transfer</option>
            </select>
            <select
              value={accountId}
              onChange={(e) => setAccountId(e.target.value)}
              className="h-10 rounded-md border border-input bg-background px-3 text-sm"
            >
              {moneyAccounts.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
            </select>
            <input
              placeholder="MoMo / Ref ID"
              value={reference}
              onChange={(e) => setReference(e.target.value)}
              className="h-10 rounded-md border border-input bg-background px-3 text-sm font-mono"
            />
          </div>
          <button
            type="submit"
            className="min-h-[40px] rounded-md bg-primary px-5 text-sm font-medium text-primary-foreground cursor-pointer"
          >
            Record payment &amp; issue receipt
          </button>
        </form>
      )}

      <ConfirmDialog
        open={voidOpen}
        title={`Void invoice ${inv.invoiceNumber}?`}
        message={`This will remove unpaid invoice ${inv.invoiceNumber} and reverse any billed balance from ${inv.customerName} and ledger receivables.`}
        confirmLabel="Void invoice"
        busy={voiding}
        onConfirm={() => void voidCurrentInvoice()}
        onCancel={() => setVoidOpen(false)}
      />
    </div>
  );
}

export function PaymentsPage() {
  const { workspace, activeBusiness, isAdmin, canCreateBusiness, navigate, refreshWorkspace, toast } = useApp();
  const bizId = activeBusiness?.id || '';
  const currency = activeBusiness?.currency || 'GHS';
  const todayIso = new Date().toISOString().slice(0, 10);

  const [search, setSearch] = useState('');
  const [dateScope, setDateScope] = useState<'all' | 'today' | 'online'>('all');
  const [qrDataUrl, setQrDataUrl] = useState('');
  const [rotatingQr, setRotatingQr] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<(typeof allPayments)[number] | null>(null);
  const [deleting, setDeleting] = useState(false);

  const allPayments = useMemo(
    () => (workspace?.payments || []).filter((p) => p.businessId === bizId),
    [workspace?.payments, bizId]
  );

  const payOrigin =
    activeBusiness?.paymentSettings?.paymentLinkBaseUrl?.replace(/\/+$/, '') ||
    (typeof window !== 'undefined' ? window.location.origin : 'https://g-gap-buz.app');
  const counterToken = activeBusiness?.paymentSettings?.counterQrToken || bizId;
  const counterQrUrl = counterToken ? `${payOrigin}/qr-pay/${counterToken}` : '';

  useEffect(() => {
    if (!counterQrUrl) {
      setQrDataUrl('');
      return;
    }
    let alive = true;
    QRCode.toDataURL(counterQrUrl, { width: 240, margin: 1 })
      .then((url) => {
        if (alive) setQrDataUrl(url);
      })
      .catch(() => {
        if (alive) setQrDataUrl('');
      });
    return () => {
      alive = false;
    };
  }, [counterQrUrl]);

  const todayPayments = useMemo(
    () => allPayments.filter((p) => p.paymentDate === todayIso),
    [allPayments, todayIso]
  );
  const todayReceived = todayPayments.reduce((s, p) => s + Number(p.amount || 0), 0);
  const totalReceived = allPayments.reduce((s, p) => s + Number(p.amount || 0), 0);
  const onlinePayments = allPayments.filter((p) => p.method === 'mobile_money' || p.method === 'card');
  const onlineTotal = onlinePayments.reduce((s, p) => s + Number(p.amount || 0), 0);

  const payments = useMemo(() => {
    const q = search.trim().toLowerCase();
    return allPayments
      .filter((p) => {
        if (dateScope === 'today') return p.paymentDate === todayIso;
        if (dateScope === 'online') return p.method === 'mobile_money' || p.method === 'card';
        return true;
      })
      .filter(
        (p) =>
          !q ||
          `${p.receiptNumber} ${p.invoiceNumber} ${p.customerName} ${p.reference || ''} ${p.notes || ''}`
            .toLowerCase()
            .includes(q)
      );
  }, [allPayments, search, dateScope, todayIso]);

  async function rotateQr() {
    if (!activeBusiness) return;
    setRotatingQr(true);
    try {
      await api.rotateBusinessQr(activeBusiness.id);
      await refreshWorkspace({ silent: true });
      toast('Generated a new counter QR payment code.');
    } catch (err) {
      toast((err as Error).message, 'error');
    } finally {
      setRotatingQr(false);
    }
  }

  async function confirmDeleteReceipt() {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await api.deletePayment(deleteTarget.id);
      setDeleteTarget(null);
      await refreshWorkspace({ silent: true });
      toast(`Receipt ${deleteTarget.receiptNumber} reversed.`);
    } catch (err) {
      toast((err as Error).message, 'error');
    } finally {
      setDeleting(false);
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Payments &amp; Receipts</h1>
          <p className="text-sm text-muted-foreground">
            Online Paystack, QR Mobile Money, cash, and bank settlements update here live.
          </p>
        </div>
        <button
          type="button"
          onClick={() =>
            exportCsv(
              'ggap-payments.csv',
              ['Receipt', 'Date', 'Invoice', 'Customer', 'Method', 'Reference', 'Amount'],
              payments.map((p) => [
                p.receiptNumber,
                p.paymentDate,
                p.invoiceNumber,
                p.customerName,
                p.method,
                p.reference || '',
                p.amount,
              ])
            )
          }
          className="inline-flex min-h-[38px] items-center gap-1.5 rounded-md border border-border bg-card px-3 text-xs font-medium cursor-pointer"
        >
          <Download className="size-3.5" />
          Export CSV
        </button>
      </div>

      {/* Counter QR Payment Poster Card */}
      {activeBusiness && counterQrUrl && (
        <div className="rounded-xl border border-border bg-card p-5 flex flex-col sm:flex-row items-start sm:items-center gap-5">
          <div className="shrink-0 rounded-lg border border-border bg-white p-2.5">
            {qrDataUrl ? (
              <img src={qrDataUrl} alt="Counter QR Pay Code" className="size-36 object-contain" />
            ) : (
              <div className="size-36 flex items-center justify-center text-muted-foreground">
                <QrCode className="size-12" />
              </div>
            )}
          </div>
          <div className="min-w-0 flex-1 space-y-3">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-primary">
                Counter &amp; Online QR Checkout
              </p>
              <p className="mt-1 font-mono text-xs text-muted-foreground break-all">{counterQrUrl}</p>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() =>
                  void downloadCounterQrPosterPdf({ business: activeBusiness, qrUrl: counterQrUrl })
                }
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-md bg-primary px-4 text-xs font-semibold text-primary-foreground hover:bg-primary/90 cursor-pointer"
              >
                <Download className="size-3.5" />
                Download poster
              </button>
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard?.writeText(counterQrUrl);
                  toast('QR payment link copied!');
                }}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-md border border-border bg-background px-3.5 text-xs font-medium hover:bg-secondary cursor-pointer"
              >
                <Copy className="size-3.5" />
                Copy link
              </button>
              {canCreateBusiness && (
                <button
                  type="button"
                  disabled={rotatingQr}
                  onClick={() => void rotateQr()}
                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-md border border-border bg-background px-3.5 text-xs font-medium hover:bg-secondary disabled:opacity-50 cursor-pointer"
                >
                  <RefreshCw className={`size-3.5 ${rotatingQr ? 'animate-spin' : ''}`} />
                  New code
                </button>
              )}
              <button
                type="button"
                onClick={() => navigate(`/qr-pay/${counterToken}`)}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-md border border-border bg-background px-3.5 text-xs font-medium hover:bg-secondary cursor-pointer"
              >
                <ExternalLink className="size-3.5" />
                Open checkout
              </button>
            </div>
          </div>
        </div>
      )}

      {/* KPI Cards: Today's Receipts & Total Received */}
      <div className="grid gap-4 sm:grid-cols-3">
        <div className="rounded-xl border border-primary/25 bg-card p-5 space-y-1">
          <div className="text-xs font-medium uppercase tracking-wide text-primary">
            Today&apos;s Receipts ({todayIso})
          </div>
          <div className="text-2xl font-bold tabular-nums">{formatMoney(todayReceived, currency)}</div>
          <div className="text-xs text-muted-foreground tabular-nums">
            {todayPayments.length} receipt{todayPayments.length === 1 ? '' : 's'} collected today
          </div>
        </div>
        <div className="rounded-xl border border-border bg-card p-5 space-y-1">
          <div className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
            Total Received
          </div>
          <div className="text-2xl font-bold tabular-nums">{formatMoney(totalReceived, currency)}</div>
          <div className="text-xs text-muted-foreground tabular-nums">
            {allPayments.length} total receipt{allPayments.length === 1 ? '' : 's'}
          </div>
        </div>
        <div className="rounded-xl border border-border bg-card p-5 space-y-1">
          <div className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
            Mobile Money &amp; Card
          </div>
          <div className="text-2xl font-bold tabular-nums text-primary">
            {formatMoney(onlineTotal, currency)}
          </div>
          <div className="text-xs text-muted-foreground tabular-nums">
            {onlinePayments.length} digital settlement{onlinePayments.length === 1 ? '' : 's'}
          </div>
        </div>
      </div>

      {/* Search & Date Filter */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search receipt, invoice or reference..."
          className="h-10 w-full max-w-sm rounded-md border border-input bg-card px-3 text-sm"
        />
        <div className="flex flex-wrap gap-1.5">
          {[
            { id: 'all' as const, label: `All (${allPayments.length})` },
            { id: 'today' as const, label: `Today (${todayPayments.length})` },
            { id: 'online' as const, label: `Online / MoMo (${onlinePayments.length})` },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setDateScope(tab.id)}
              className={`min-h-[36px] rounded-md border px-3 text-xs font-medium cursor-pointer ${
                dateScope === tab.id
                  ? 'border-primary bg-primary text-primary-foreground'
                  : 'border-border bg-card text-muted-foreground hover:text-foreground'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      <div className="rounded-xl border border-border bg-card overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="bg-muted/50 text-xs text-muted-foreground">
            <tr>
              <th className="px-4 py-3 text-left font-medium">Receipt</th>
              <th className="px-4 py-3 text-left font-medium">Date</th>
              <th className="px-4 py-3 text-left font-medium">Invoice</th>
              <th className="px-4 py-3 text-left font-medium">Customer</th>
              <th className="px-4 py-3 text-left font-medium">Method</th>
              <th className="px-4 py-3 text-left font-medium">Reference</th>
              <th className="px-4 py-3 text-right font-medium">Amount</th>
              <th className="px-4 py-3 text-right font-medium">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {payments.length === 0 ? (
              <tr>
                <td colSpan={8} className="px-4 py-10 text-center text-sm text-muted-foreground">
                  No payment receipts match this filter.
                </td>
              </tr>
            ) : (
              payments.map((p) => {
                const inv = workspace?.invoices.find((i) => i.id === p.invoiceId);
                return (
                  <tr key={p.id} className="hover:bg-muted/30">
                    <td className="px-4 py-3 font-mono font-semibold text-foreground whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => navigate(`/receipt/${p.id}`)}
                        className="inline-flex items-center gap-1.5 hover:text-primary cursor-pointer"
                      >
                        <Receipt className="size-3.5 text-primary" />
                        {p.receiptNumber}
                      </button>
                    </td>
                    <td className="px-4 py-3 text-muted-foreground whitespace-nowrap">
                      <span>{p.paymentDate}</span>
                      {p.paymentDate === todayIso && (
                        <span className="ml-1.5 rounded bg-primary/10 px-1.5 py-0.5 text-[10px] font-semibold text-primary">
                          Today
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3 font-mono text-xs whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => navigate(`/sales/invoices/${p.invoiceId}`)}
                        className="font-semibold text-primary hover:underline cursor-pointer"
                      >
                        {p.invoiceNumber}
                      </button>
                    </td>
                    <td className="px-4 py-3 font-medium">{p.customerName}</td>
                    <td className="px-4 py-3 capitalize whitespace-nowrap">
                      {p.method.replace('_', ' ')}
                    </td>
                    <td className="px-4 py-3 font-mono text-xs text-muted-foreground max-w-[200px] truncate">
                      {p.reference || '—'}
                    </td>
                    <td className="px-4 py-3 text-right font-semibold tabular-nums whitespace-nowrap">
                      {formatMoney(p.amount, currency)}
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap space-x-1.5">
                      <button
                        type="button"
                        title="Open Official Receipt"
                        onClick={() => navigate(`/receipt/${p.id}`)}
                        className="inline-flex items-center rounded border border-border px-2 py-1 text-xs hover:bg-secondary cursor-pointer"
                      >
                        <Receipt className="size-3.5" />
                      </button>
                      <button
                        type="button"
                        title="Download PDF Receipt"
                        onClick={() =>
                          void downloadOfficialReceiptPdf({
                            payment: p,
                            invoice: inv,
                            business: activeBusiness || undefined,
                            origin: payOrigin,
                          })
                        }
                        className="inline-flex items-center rounded border border-border px-2 py-1 text-xs hover:bg-secondary cursor-pointer"
                      >
                        <Download className="size-3.5" />
                      </button>
                      {(isAdmin || canCreateBusiness) && (
                        <button
                          type="button"
                          title={`Reverse ${p.receiptNumber}`}
                          onClick={() => setDeleteTarget(p)}
                          className="inline-flex items-center rounded border border-destructive/30 px-2 py-1 text-xs text-destructive hover:bg-destructive/10 cursor-pointer"
                        >
                          <Trash2 className="size-3.5" />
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

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title={`Reverse receipt ${deleteTarget?.receiptNumber}?`}
        message={`This will remove ${deleteTarget?.receiptNumber} (${formatMoney(deleteTarget?.amount || 0, currency)}) and restore the unpaid balance on invoice ${deleteTarget?.invoiceNumber}.`}
        confirmLabel="Reverse receipt"
        busy={deleting}
        onConfirm={() => void confirmDeleteReceipt()}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}

export function DebtorsPage() {
  const { workspace, activeBusiness, navigate, toast } = useApp();
  const [sendingId, setSendingId] = useState<string | null>(null);
  const bizId = activeBusiness?.id || '';
  const payOrigin =
    activeBusiness?.paymentSettings?.paymentLinkBaseUrl?.replace(/\/+$/, '') || window.location.origin;
  const unpaid = (workspace?.invoices || []).filter(
    (i) => i.businessId === bizId && i.total - i.paidAmount > 0
  );
  const totalOwed = unpaid.reduce((s, i) => s + (i.total - i.paidAmount), 0);

  async function sendSmsReminder(inv: Invoice, phone: string, dueAmt: number) {
    if (!activeBusiness) return;
    setSendingId(inv.id);
    try {
      const msg = `Hello ${inv.customerName}, reminder from ${activeBusiness.name}: invoice ${inv.invoiceNumber} has a balance of ${formatMoney(dueAmt, activeBusiness.currency)}. Pay easily: ${payOrigin}/pay/${inv.id}`;
      const res = await api.sendBusinessSms(activeBusiness.id, {
        phone,
        message: msg,
        kind: 'debtor_reminder',
      });
      toast(res.detail);
    } catch (err) {
      toast((err as Error).message, 'error');
    } finally {
      setSendingId(null);
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Debtors</h1>
          <p className="text-sm text-muted-foreground">Outstanding customer balances awaiting collection.</p>
        </div>
        <div className="text-right">
          <div className="text-xs text-muted-foreground">Total receivables</div>
          <div className="text-xl font-semibold text-destructive tabular-nums">
            {formatMoney(totalOwed, activeBusiness?.currency)}
          </div>
        </div>
      </div>

      {unpaid.length === 0 ? (
        <EmptyState
          icon={CheckCircle2}
          title="No overdue or unpaid invoices"
          description="All invoices for this business have been settled."
        />
      ) : (
        <div className="rounded-xl border border-border bg-card overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-muted/50 text-xs text-muted-foreground">
              <tr>
                <th className="px-4 py-3 text-left font-medium">Invoice</th>
                <th className="px-4 py-3 text-left font-medium">Customer</th>
                <th className="px-4 py-3 text-left font-medium">Due date</th>
                <th className="px-4 py-3 text-right font-medium">Owed</th>
                <th className="px-4 py-3 text-right font-medium">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {unpaid.map((inv) => {
                const dueAmt = inv.total - inv.paidAmount;
                const cust = workspace?.customers.find((c) => c.id === inv.customerId);
                const payLink = `${payOrigin}/pay/${inv.id}`;
                const wa = whatsappUrl(
                  cust?.phone,
                  `Hello ${inv.customerName}, friendly reminder from ${activeBusiness?.name}: invoice ${inv.invoiceNumber} has an outstanding balance of ${formatMoney(dueAmt, activeBusiness?.currency)}. Pay easily at ${payLink}`
                );
                return (
                  <tr key={inv.id}>
                    <td className="px-4 py-3 font-mono font-medium text-primary">{inv.invoiceNumber}</td>
                    <td className="px-4 py-3 font-medium">{inv.customerName}</td>
                    <td className="px-4 py-3 text-muted-foreground">{inv.dueDate}</td>
                    <td className="px-4 py-3 text-right font-semibold text-destructive tabular-nums">
                      {formatMoney(dueAmt, activeBusiness?.currency)}
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap space-x-3">
                      {cust?.phone && activeBusiness?.smsSettings?.enabled && (
                        <button
                          type="button"
                          disabled={sendingId === inv.id}
                          onClick={() => void sendSmsReminder(inv, cust.phone, dueAmt)}
                          className="text-xs font-medium text-primary hover:underline cursor-pointer disabled:opacity-50"
                        >
                          {sendingId === inv.id ? 'Sending SMS...' : 'SMS reminder'}
                        </button>
                      )}
                      {wa && (
                        <a
                          href={wa}
                          target="_blank"
                          rel="noreferrer"
                          className="text-xs font-medium text-muted-foreground hover:text-primary underline"
                        >
                          WhatsApp reminder
                        </a>
                      )}
                      <button
                        type="button"
                        onClick={() => navigate(`/sales/invoices/${inv.id}`)}
                        className="text-xs font-medium text-primary hover:underline cursor-pointer"
                      >
                        Collect payment →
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
  );
}

export function StatementsPage() {
  const { workspace, activeBusiness } = useApp();
  const bizId = activeBusiness?.id || '';
  const customers = (workspace?.customers || []).filter((c) => c.businessId === bizId);
  const [selectedId, setSelectedId] = useState(customers[0]?.id || '');

  const cust = customers.find((c) => c.id === selectedId);
  const custInvoices = (workspace?.invoices || []).filter((i) => i.customerId === selectedId);
  const custPayments = (workspace?.payments || []).filter((p) => p.customerId === selectedId);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Customer Statements</h1>
          <p className="text-sm text-muted-foreground">Account ledger per customer across invoices and payments.</p>
        </div>
        <select
          value={selectedId}
          onChange={(e) => setSelectedId(e.target.value)}
          className="h-10 rounded-md border border-input bg-card px-3 text-sm"
        >
          {customers.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
      </div>

      {cust && (
        <div className="rounded-xl border border-border bg-card p-6 space-y-4">
          <div className="flex flex-wrap justify-between gap-3 border-b border-border pb-4">
            <div>
              <h2 className="text-lg font-semibold">{cust.name}</h2>
              <p className="text-xs text-muted-foreground">
                {cust.phone} · {cust.address || 'Ekumfi'}
              </p>
            </div>
            <div className="text-right">
              <div className="text-xs text-muted-foreground">Current balance</div>
              <div className="text-xl font-semibold tabular-nums text-primary">
                {formatMoney(cust.balance, activeBusiness?.currency)}
              </div>
            </div>
          </div>

          <div className="space-y-2 text-sm">
            {custInvoices.map((inv) => (
              <div key={inv.id} className="flex justify-between border-b border-border/60 py-2">
                <span>
                  <span className="font-mono">{inv.invoiceNumber}</span> · {formatDate(inv.issueDate)} (Invoice)
                </span>
                <span className="tabular-nums font-medium">+{formatMoney(inv.total, activeBusiness?.currency)}</span>
              </div>
            ))}
            {custPayments.map((pay) => (
              <div key={pay.id} className="flex justify-between border-b border-border/60 py-2 text-primary">
                <span>
                  <span className="font-mono">{pay.receiptNumber}</span> · {formatDate(pay.paymentDate)} (Payment)
                </span>
                <span className="tabular-nums font-medium">-{formatMoney(pay.amount, activeBusiness?.currency)}</span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

export function CustomerMessagesPage() {
  const { workspace, refreshWorkspace, toast } = useApp();
  const inquiries = workspace?.inquiries || [];

  async function markReplied(id: string) {
    try {
      await api.updateInquiry(id, 'replied');
      await refreshWorkspace();
      toast('Marked as replied.');
    } catch (err) {
      toast((err as Error).message, 'error');
    }
  }

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Customer Messages</h1>
        <p className="text-sm text-muted-foreground">
          Enquiries submitted from the public Contact page.
        </p>
      </div>
      {inquiries.length === 0 ? (
        <div className="rounded-xl border border-border bg-card p-10 text-center text-sm text-muted-foreground">
          <MessageSquare className="mx-auto mb-2 size-8 opacity-40" />
          No public enquiries yet. Submissions from the Contact page appear here immediately.
        </div>
      ) : (
        <div className="space-y-3">
          {inquiries.map((inq) => (
            <div key={inq.id} className="rounded-xl border border-border bg-card p-5 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <span className="font-semibold">{inq.name}</span>
                  <span className="text-xs text-muted-foreground">
                    {' '}
                    · {inq.phone} · {inq.email}
                  </span>
                </div>
                <span className="text-xs text-muted-foreground">{formatDateTime(inq.createdAt)}</span>
              </div>
              <div className="text-sm font-medium text-primary">{inq.subject}</div>
              <p className="text-sm text-muted-foreground">{inq.message}</p>
              {inq.status === 'new' ? (
                <button
                  type="button"
                  onClick={() => void markReplied(inq.id)}
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-primary hover:underline cursor-pointer"
                >
                  <CheckCircle2 className="size-3.5" />
                  Mark as replied
                </button>
              ) : (
                <span className="text-xs text-muted-foreground">Replied</span>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
