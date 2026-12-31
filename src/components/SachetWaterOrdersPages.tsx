import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowRightLeft,
  CheckCircle2,
  Download,
  Droplets,
  FileSpreadsheet,
  FileText,
  HandCoins,
  Lock,
  MessageSquare,
  Pencil,
  Plus,
  Printer,
  Receipt,
  Search,
  Send,
  Trash2,
  Truck,
  Wallet,
  X,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { api } from '../lib/api';
import { buildBusinessDocPrefix, formatDate, formatMoney } from '../lib/format';
import {
  downloadBrandedInvoicePdf,
  downloadBrandedQuotationPdf,
} from '../lib/invoicePdf';
import { ConfirmDialog } from './UiPrimitives';
import { CollectDebtorPaymentModal } from './CollectDebtorPaymentModal';
import {
  WATER_SALES_CHANNELS,
  canSetWaterSellingPrice,
} from '../lib/sachetWaterConfig';
import type {
  Customer,
  Invoice,
  InvoiceLine,
  Quotation,
  WaterProductConfig,
} from '../types/ggap';

const round2 = (n: number) => Math.round((Number(n) || 0) * 100) / 100;

function todayIso() {
  return new Date().toISOString().slice(0, 10);
}

function addDaysIso(days: number) {
  return new Date(Date.now() + days * 86400000).toISOString().slice(0, 10);
}

function invoiceNetPayable(inv: Invoice): number {
  return Math.max(0, round2((inv.total || 0) - (inv.creditApplied || 0)));
}

function invoiceBalanceDue(inv: Invoice): number {
  if (inv.status === 'written_off') return 0;
  return Math.max(0, round2((inv.total || 0) - (inv.creditApplied || 0) - (inv.paidAmount || 0)));
}

function methodLabel(m?: string): string {
  if (m === 'mobile_money') return 'Mobile Money';
  if (m === 'bank_transfer') return 'Bank Transfer';
  if (m === 'card') return 'Card';
  return 'Cash';
}

function invoiceStatusTone(status?: string): string {
  switch (status) {
    case 'paid':
      return 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30';
    case 'partial':
      return 'bg-amber-500/15 text-amber-800 dark:text-amber-300 border-amber-500/30';
    case 'overdue':
      return 'bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-500/30';
    case 'written_off':
      return 'bg-slate-500/15 text-slate-700 dark:text-slate-300 border-slate-400/40';
    case 'draft':
      return 'bg-muted text-muted-foreground border-border';
    default:
      return 'bg-sky-500/15 text-sky-700 dark:text-sky-300 border-sky-500/30';
  }
}

function quoteStatusTone(status?: string): string {
  switch (status) {
    case 'accepted':
    case 'converted':
      return 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30';
    case 'declined':
      return 'bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-500/30';
    case 'draft':
      return 'bg-muted text-muted-foreground border-border';
    default:
      return 'bg-sky-500/15 text-sky-700 dark:text-sky-300 border-sky-500/30';
  }
}

function getTierPrice(
  product: WaterProductConfig,
  tier: 'standard' | 'wholesale' | 'distributor'
): number {
  if (tier === 'distributor' && product.distributorPrice !== undefined) {
    return Number(product.distributorPrice || 0);
  }
  if (tier === 'wholesale' && product.wholesalePrice !== undefined) {
    return Number(product.wholesalePrice || 0);
  }
  return Number(product.sellingPrice || 0);
}

interface WaterLineDraft {
  key: string;
  itemId: string;
  description: string;
  quantity: string;
  sachetsPerBag: number;
  unitPrice: string;
  discount: string;
  isWaterProduct: boolean;
}

function makeEmptyLine(defaultProduct?: WaterProductConfig, tier: 'standard' | 'wholesale' | 'distributor' = 'standard'): WaterLineDraft {
  return {
    key: `wl-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    itemId: defaultProduct?.id || '',
    description: defaultProduct?.name || '',
    quantity: '10',
    sachetsPerBag: defaultProduct?.sachetsPerBag || 0,
    unitPrice: defaultProduct ? String(getTierPrice(defaultProduct, tier)) : '',
    discount: '0',
    isWaterProduct: Boolean(defaultProduct),
  };
}

function parseMetaFromNotes(raw?: string): {
  channel: string;
  deliveryAddress: string;
  cleanNotes: string;
} {
  const txt = String(raw || '');
  const chMatch = txt.match(/\[Channel:\s*([^\]]+)\]/i);
  const addrMatch = txt.match(/\[Delivery:\s*([^\]]+)\]/i);
  const clean = txt
    .replace(/\[Channel:\s*[^\]]+\]\s*/gi, '')
    .replace(/\[Delivery:\s*[^\]]+\]\s*/gi, '')
    .trim();
  return {
    channel: chMatch ? chMatch[1].trim() : 'Factory-Gate Sales',
    deliveryAddress: addrMatch ? addrMatch[1].trim() : '',
    cleanNotes: clean,
  };
}

function packNotesWithMeta(channel: string, deliveryAddress: string, notes: string): string {
  const parts: string[] = [];
  if (channel) parts.push(`[Channel: ${channel}]`);
  if (deliveryAddress.trim()) parts.push(`[Delivery: ${deliveryAddress.trim()}]`);
  if (notes.trim()) parts.push(notes.trim());
  return parts.join(' ');
}

function totalBagsOnDoc(lines: InvoiceLine[] = []): number {
  return lines.reduce((s, l) => s + Number(l.quantity || 0), 0);
}

/* ============================================================================
   1. WATER SUPPLY QUOTATIONS LIST (/sales/quotations)
   ============================================================================ */
export function WaterQuotationsPage() {
  const { workspace, activeBusiness, navigate, refreshWorkspace, toast } = useApp();
  const bizId = activeBusiness?.id || '';
  const currency = activeBusiness?.currency || 'GHS';

  const quotes = useMemo(
    () =>
      (workspace?.quotations || [])
        .filter((q) => q.businessId === bizId)
        .sort((a, b) => (b.quoteDate || '').localeCompare(a.quoteDate || '')),
    [workspace?.quotations, bizId]
  );

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [deleteTarget, setDeleteTarget] = useState<Quotation | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);

  const bizInvoices = useMemo(
    () => (workspace?.invoices || []).filter((i) => i.businessId === bizId),
    [workspace?.invoices, bizId]
  );

  const hasLinkedInvoice = (qt: Quotation) =>
    bizInvoices.some(
      (i) =>
        i.id === qt.convertedInvoiceId ||
        i.convertedFromQuoteId === qt.id ||
        (qt.quoteNumber &&
          (i.notes || '').toLowerCase().includes(`converted from ${qt.quoteNumber.toLowerCase()}`))
    );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return quotes.filter((qt) => {
      if (qt.status === 'converted' && hasLinkedInvoice(qt)) return false;
      if (statusFilter !== 'all' && qt.status !== statusFilter) return false;
      if (!q) return true;
      return `${qt.quoteNumber} ${qt.customerName} ${qt.subject || ''} ${qt.notes || ''}`
        .toLowerCase()
        .includes(q);
    });
  }, [quotes, bizInvoices, search, statusFilter]);

  async function handleConvert(qt: Quotation) {
    try {
      const inv = await api.convertQuotation(qt.id);
      toast(`Converted to water invoice ${inv.invoiceNumber}.`);
      await refreshWorkspace();
      navigate(`/sales/invoices/${inv.id}`);
    } catch (err) {
      toast((err as Error).message || 'Could not convert quotation.', 'error');
    }
  }

  function handleDelete(qt: Quotation) {
    setDeleteTarget(qt);
  }

  async function confirmDeleteQuotation() {
    if (!deleteTarget) return;
    setDeleteBusy(true);
    try {
      await api.deleteQuotation(deleteTarget.id);
      setDeleteTarget(null);
      toast('Quotation deleted.');
      await refreshWorkspace();
    } catch (err) {
      toast((err as Error).message || 'Could not delete quotation.', 'error');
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
            Water Supply Quotations
          </h1>
          <p className="text-sm text-muted-foreground">
            Prepare bag supply quotes for distributors, wholesalers, events, schools, and corporate water orders.
          </p>
        </div>
        <button
          type="button"
          onClick={() => navigate('/sales/quotations/new')}
          className="inline-flex items-center gap-1.5 rounded-lg bg-sky-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-sky-700 cursor-pointer"
        >
          <Plus className="h-3.5 w-3.5" />
          New Supply Quote
        </button>
      </div>

      <div className="rounded-xl border border-border bg-card overflow-hidden">
        <div className="flex flex-col gap-3 border-b border-border p-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="relative flex-1 max-w-sm">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search quote #, buyer, route..."
              className="w-full rounded-lg border border-border bg-background py-2 pl-9 pr-3 text-xs focus:border-sky-500 focus:outline-none"
            />
          </div>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="rounded-lg border border-border bg-background px-3 py-2 text-xs focus:border-sky-500 focus:outline-none"
          >
            <option value="all">All Statuses</option>
            <option value="draft">Draft</option>
            <option value="sent">Sent</option>
            <option value="accepted">Accepted</option>
            <option value="declined">Declined</option>
          </select>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-border bg-muted/40 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
              <tr>
                <th className="px-4 py-3">Quote #</th>
                <th className="px-4 py-3">Buyer / Distributor</th>
                <th className="px-4 py-3">Sales Channel</th>
                <th className="px-4 py-3">Quote Date</th>
                <th className="px-4 py-3 text-right">Total Bags</th>
                <th className="px-4 py-3 text-right">Total Value</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-4 py-10 text-center text-sm text-muted-foreground">
                    No water supply quotations yet. Create one to quote wholesale or bulk bag deliveries.
                  </td>
                </tr>
              ) : (
                filtered.map((qt) => {
                  const meta = parseMetaFromNotes(qt.notes);
                  return (
                    <tr key={qt.id} className="hover:bg-muted/20">
                      <td className="px-4 py-3 font-semibold tabular-nums text-sky-700 dark:text-sky-400">
                        <button
                          type="button"
                          onClick={() => navigate(`/sales/quotations/${qt.id}`)}
                          className="hover:underline cursor-pointer"
                        >
                          {qt.quoteNumber}
                        </button>
                      </td>
                      <td className="px-4 py-3 font-medium text-foreground">{qt.customerName}</td>
                      <td className="px-4 py-3 text-muted-foreground">{meta.channel}</td>
                      <td className="px-4 py-3 tabular-nums text-muted-foreground">
                        {formatDate(qt.quoteDate)}
                      </td>
                      <td className="px-4 py-3 text-right tabular-nums text-foreground">
                        {totalBagsOnDoc(qt.lines).toLocaleString()}
                      </td>
                      <td className="px-4 py-3 text-right tabular-nums font-semibold text-foreground">
                        {formatMoney(qt.total, currency)}
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`inline-flex rounded-md border px-2 py-0.5 text-[11px] font-medium capitalize ${quoteStatusTone(qt.status)}`}
                        >
                          {qt.status}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right whitespace-nowrap space-x-1">
                        {qt.status !== 'converted' && (
                          <button
                            type="button"
                            onClick={() => handleConvert(qt)}
                            className="rounded-md bg-emerald-600 px-2 py-1 text-[11px] font-medium text-white hover:bg-emerald-700 cursor-pointer"
                            title="Convert to Water Invoice"
                          >
                            <ArrowRightLeft className="h-3 w-3 inline mr-1" />
                            Invoice
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => navigate(`/sales/quotations/${qt.id}`)}
                          className="rounded-md border border-border px-2 py-1 text-[11px] hover:bg-muted cursor-pointer"
                        >
                          View
                        </button>
                        <button
                          type="button"
                          onClick={() => navigate(`/sales/quotations/${qt.id}/edit`)}
                          className="rounded-md border border-border p-1 hover:bg-muted cursor-pointer"
                        >
                          <Pencil className="h-3 w-3 inline" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDelete(qt)}
                          className="rounded-md border border-border p-1 text-rose-600 hover:bg-rose-50 cursor-pointer"
                        >
                          <Trash2 className="h-3 w-3 inline" />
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
      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete Quotation"
        message={`Delete quotation ${deleteTarget?.quoteNumber || ''}? This cannot be undone.`}
        confirmLabel="Delete"
        busy={deleteBusy}
        onConfirm={() => void confirmDeleteQuotation()}
        onCancel={() => !deleteBusy && setDeleteTarget(null)}
      />
    </div>
  );
}

/* ============================================================================
   2. WATER SUPPLY QUOTATION FORM (/sales/quotations/new & /:id/edit)
   ============================================================================ */
export function WaterQuotationFormPage({ quoteId }: { quoteId?: string }) {
  const { workspace, activeBusiness, user, navigate, refreshWorkspace, toast } = useApp();
  const bizId = activeBusiness?.id || '';
  const currency = activeBusiness?.currency || 'GHS';
  const canPrice = canSetWaterSellingPrice(user?.role);

  const customers = useMemo(
    () => (workspace?.customers || []).filter((c) => c.businessId === bizId),
    [workspace?.customers, bizId]
  );
  const waterProducts = useMemo(
    () => (workspace?.waterProducts || []).filter((p) => p.businessId === bizId),
    [workspace?.waterProducts, bizId]
  );
  const catalogItems = useMemo(
    () => (workspace?.items || []).filter((i) => i.businessId === bizId),
    [workspace?.items, bizId]
  );

  const existing = quoteId
    ? (workspace?.quotations || []).find((q) => q.id === quoteId)
    : undefined;
  const existingMeta = parseMetaFromNotes(existing?.notes);

  const defaultProd = waterProducts.find((p) => p.isDefault) || waterProducts[0];

  const [customerId, setCustomerId] = useState(existing?.customerId || '');
  const [customerName, setCustomerName] = useState(existing?.customerName || '');
  const [customerPhone, setCustomerPhone] = useState('');
  const [channel, setChannel] = useState(existingMeta.channel || WATER_SALES_CHANNELS[1]);
  const [priceTier, setPriceTier] = useState<'standard' | 'wholesale' | 'distributor'>('wholesale');
  const [quoteDate, setQuoteDate] = useState(existing?.quoteDate || todayIso());
  const [expiryDate, setExpiryDate] = useState(existing?.expiryDate || addDaysIso(14));
  const [deliveryDate, setDeliveryDate] = useState(existing?.deliveryDate || '');
  const [deliveryAddress, setDeliveryAddress] = useState(existingMeta.deliveryAddress || '');
  const [deliveryCharge, setDeliveryCharge] = useState('0');
  const [notes, setNotes] = useState(existingMeta.cleanNotes || '');
  const [busy, setBusy] = useState(false);

  const [lines, setLines] = useState<WaterLineDraft[]>(() => {
    if (existing?.lines?.length) {
      return existing.lines.map((l, idx) => {
        const wp = waterProducts.find((p) => p.id === l.itemId || p.name === l.description);
        return {
          key: `ql-${idx}`,
          itemId: l.itemId || '',
          description: l.description || '',
          quantity: String(l.quantity || 1),
          sachetsPerBag: wp?.sachetsPerBag || 0,
          unitPrice: String(l.unitPrice || 0),
          discount: String(l.discount || 0),
          isWaterProduct: Boolean(wp),
        };
      });
    }
    return [makeEmptyLine(defaultProd, 'wholesale')];
  });

  function handleSelectLineProduct(key: string, val: string) {
    const wp = waterProducts.find((p) => p.id === val);
    const ci = catalogItems.find((i) => i.id === val);
    setLines((prev) =>
      prev.map((l) => {
        if (l.key !== key) return l;
        if (wp) {
          return {
            ...l,
            itemId: wp.id,
            description: wp.name,
            sachetsPerBag: wp.sachetsPerBag,
            unitPrice: String(getTierPrice(wp, priceTier)),
            isWaterProduct: true,
          };
        }
        if (ci) {
          return {
            ...l,
            itemId: ci.id,
            description: ci.name,
            sachetsPerBag: 0,
            unitPrice: String(ci.unitPrice || 0),
            isWaterProduct: false,
          };
        }
        return { ...l, itemId: '', sachetsPerBag: 0, isWaterProduct: false };
      })
    );
  }

  function handleTierChange(nextTier: 'standard' | 'wholesale' | 'distributor') {
    setPriceTier(nextTier);
    setLines((prev) =>
      prev.map((l) => {
        const wp = waterProducts.find((p) => p.id === l.itemId);
        if (!wp) return l;
        return { ...l, unitPrice: String(getTierPrice(wp, nextTier)) };
      })
    );
  }

  const subtotal = useMemo(
    () =>
      round2(
        lines.reduce((s, l) => s + Number(l.quantity || 0) * Number(l.unitPrice || 0), 0) +
          Number(deliveryCharge || 0)
      ),
    [lines, deliveryCharge]
  );
  const discountTotal = useMemo(
    () => round2(lines.reduce((s, l) => s + Number(l.discount || 0), 0)),
    [lines]
  );
  const totalBags = useMemo(
    () => lines.reduce((s, l) => s + Number(l.quantity || 0), 0),
    [lines]
  );
  const totalSachets = useMemo(
    () =>
      lines.reduce(
        (s, l) => s + Number(l.quantity || 0) * Number(l.sachetsPerBag || 0),
        0
      ),
    [lines]
  );
  const grandTotal = Math.max(0, round2(subtotal - discountTotal));

  async function handleSave(status: 'draft' | 'sent') {
    if (!bizId) return;
    const cust = customers.find((c) => c.id === customerId);
    const finalName = cust?.name || customerName.trim();
    if (!finalName) {
      toast('Select a customer or enter a buyer name.', 'error');
      return;
    }
    const cleanLines: InvoiceLine[] = lines
      .filter((l) => l.description.trim() && Number(l.quantity || 0) > 0)
      .map((l) => {
        const qty = Number(l.quantity || 0);
        const price = Number(l.unitPrice || 0);
        const disc = Number(l.discount || 0);
        return {
          itemId: l.itemId || null,
          mode: l.itemId ? 'catalog' : 'free_text',
          description: l.description.trim(),
          quantity: qty,
          unitPrice: price,
          discount: disc,
          total: round2(qty * price - disc),
        };
      });
    if (Number(deliveryCharge || 0) > 0) {
      cleanLines.push({
        itemId: null,
        mode: 'free_text',
        description: 'Delivery / Transport Charge',
        quantity: 1,
        unitPrice: round2(Number(deliveryCharge)),
        discount: 0,
        total: round2(Number(deliveryCharge)),
      });
    }
    if (cleanLines.length === 0) {
      toast('Add at least one water product line.', 'error');
      return;
    }
    setBusy(true);
    try {
      const payload = {
        businessId: bizId,
        customerId: cust?.id || (customerName.trim() ? 'new-inline' : ''),
        customerName: finalName,
        customerPhone: customerPhone.trim() || cust?.phone || undefined,
        subject: `${channel} — ${totalBags.toLocaleString()} bags`,
        quoteDate,
        expiryDate,
        deliveryDate: deliveryDate || undefined,
        status,
        lines: cleanLines,
        subtotal,
        discountTotal,
        total: grandTotal,
        notes: packNotesWithMeta(channel, deliveryAddress, notes),
        autoSaveToCatalog: false,
      };
      if (existing) {
        await api.updateQuotation(existing.id, payload);
        toast('Water supply quotation updated.');
        await refreshWorkspace();
        navigate(`/sales/quotations/${existing.id}`);
      } else {
        const created = await api.createQuotation(payload);
        toast(`Quotation ${created.quoteNumber} created.`);
        await refreshWorkspace();
        navigate(`/sales/quotations/${created.id}`);
      }
    } catch (err) {
      toast((err as Error).message || 'Could not save quotation.', 'error');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={() => navigate('/sales/quotations')}
          className="rounded-lg border border-border p-2 hover:bg-muted cursor-pointer"
        >
          <ArrowLeft className="h-4 w-4" />
        </button>
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-xl font-bold text-foreground">
              {existing ? `Edit Quotation ${existing.quoteNumber}` : 'New Water Supply Quotation'}
            </h1>
            {!existing && activeBusiness && (
              <span className="rounded-md border border-sky-200 bg-sky-50 px-2 py-0.5 text-[11px] font-semibold tabular-nums text-sky-700 dark:border-sky-800 dark:bg-sky-950/40 dark:text-sky-300">
                ID format: {buildBusinessDocPrefix('QT', bizId, workspace?.businesses || [])}0001
              </span>
            )}
          </div>
          <p className="text-xs text-muted-foreground">
            Quote sachet water supply by bags, sales channel, and delivery destination.
          </p>
        </div>
      </div>

      <div className="rounded-xl border border-border bg-card p-5 space-y-5 text-xs">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <label className="block space-y-1">
            <span className="font-medium">Buyer / Distributor</span>
            <select
              value={customerId}
              onChange={(e) => {
                setCustomerId(e.target.value);
                const c = customers.find((x) => x.id === e.target.value);
                if (c) {
                  setCustomerName(c.name);
                  setCustomerPhone(c.phone || '');
                  if (!deliveryAddress && c.address) setDeliveryAddress(c.address);
                  if (/distributor/i.test(c.customerType || '')) handleTierChange('distributor');
                  else if (/wholesale/i.test(c.customerType || '')) handleTierChange('wholesale');
                }
              }}
              className="w-full rounded-lg border border-border bg-background px-3 py-2"
            >
              <option value="">Walk-in / New Buyer</option>
              {customers.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} {c.customerType ? `(${c.customerType})` : ''}
                </option>
              ))}
            </select>
          </label>
          {!customerId && (
            <label className="block space-y-1">
              <span className="font-medium">Buyer Name *</span>
              <input
                value={customerName}
                onChange={(e) => setCustomerName(e.target.value)}
                placeholder="Shop or event buyer name"
                className="w-full rounded-lg border border-border bg-background px-3 py-2"
              />
            </label>
          )}
          <label className="block space-y-1">
            <span className="font-medium">Sales Channel <span className="font-normal text-muted-foreground">(How sold)</span></span>
            <select
              value={channel}
              onChange={(e) => setChannel(e.target.value)}
              className="w-full rounded-lg border border-border bg-background px-3 py-2"
            >
              {WATER_SALES_CHANNELS.map((ch) => (
                <option key={ch} value={ch}>
                  {ch}
                </option>
              ))}
            </select>
            <span className="block text-[11px] text-muted-foreground">
              Tracks where the order comes from (pickup, route, shop, institution). Does not change price.
            </span>
          </label>
          <label className="block space-y-1">
            <span className="font-medium">Price Tier <span className="font-normal text-muted-foreground">(Rate per bag)</span></span>
            <select
              value={priceTier}
              onChange={(e) => handleTierChange(e.target.value as 'standard' | 'wholesale' | 'distributor')}
              className="w-full rounded-lg border border-border bg-background px-3 py-2"
            >
              <option value="standard">Standard Rate (Retail / Factory-Gate)</option>
              <option value="wholesale">Wholesale Rate</option>
              <option value="distributor">Distributor Rate</option>
            </select>
            <span className="block text-[11px] text-muted-foreground">
              Sets the CEO/Manager-approved unit price charged per bag on each water line.
            </span>
          </label>
        </div>

        <div className="rounded-lg border border-sky-200/80 bg-sky-50/50 px-3.5 py-2.5 text-[11px] text-sky-900 dark:border-sky-900/60 dark:bg-sky-950/25 dark:text-sky-200">
          <span className="font-semibold">Sales Channel vs Price Tier:</span>{' '}
          These are independent. <strong>Sales Channel</strong> records <em>how/where</em> the water is supplied (for reporting), while <strong>Price Tier</strong> picks <em>which bag price</em> is billed. Example: a distributor collecting at the plant uses <em>Factory-Gate Sales</em> + <em>Distributor Rate</em>.
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-4">
          <label className="block space-y-1">
            <span className="font-medium">Quote Date</span>
            <input
              type="date"
              value={quoteDate}
              onChange={(e) => setQuoteDate(e.target.value)}
              className="w-full rounded-lg border border-border bg-background px-3 py-2 tabular-nums"
            />
          </label>
          <label className="block space-y-1">
            <span className="font-medium">Valid Until</span>
            <input
              type="date"
              value={expiryDate}
              onChange={(e) => setExpiryDate(e.target.value)}
              className="w-full rounded-lg border border-border bg-background px-3 py-2 tabular-nums"
            />
          </label>
          <label className="block space-y-1">
            <span className="font-medium">Expected Delivery Date</span>
            <input
              type="date"
              value={deliveryDate}
              onChange={(e) => setDeliveryDate(e.target.value)}
              className="w-full rounded-lg border border-border bg-background px-3 py-2 tabular-nums"
            />
          </label>
          <label className="block space-y-1">
            <span className="font-medium">Delivery Address / Zone</span>
            <input
              value={deliveryAddress}
              onChange={(e) => setDeliveryAddress(e.target.value)}
              placeholder="Location for drop-off"
              className="w-full rounded-lg border border-border bg-background px-3 py-2"
            />
          </label>
        </div>

        {/* Lines */}
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <span className="font-semibold text-foreground">Water Products Quoted</span>
            <button
              type="button"
              onClick={() => setLines((p) => [...p, makeEmptyLine(defaultProd, priceTier)])}
              className="inline-flex items-center gap-1 rounded-md border border-border px-2.5 py-1 text-[11px] font-medium hover:bg-muted cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5" />
              Add Product Row
            </button>
          </div>
          <div className="overflow-x-auto rounded-lg border border-border">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-border bg-muted/40 text-[11px] font-semibold uppercase text-muted-foreground">
                <tr>
                  <th className="px-3 py-2">Product</th>
                  <th className="px-3 py-2 w-24 text-right">Bags</th>
                  <th className="px-3 py-2 w-28 text-right">Total Sachets</th>
                  <th className="px-3 py-2 w-32 text-right">
                    Price / Bag {!canPrice && <Lock className="inline h-3 w-3 text-amber-600 ml-0.5" />}
                  </th>
                  <th className="px-3 py-2 w-24 text-right">Discount</th>
                  <th className="px-3 py-2 w-28 text-right">Line Total</th>
                  <th className="px-2 py-2 w-10"></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {lines.map((l) => {
                  const qty = Number(l.quantity || 0);
                  const price = Number(l.unitPrice || 0);
                  const disc = Number(l.discount || 0);
                  const lineTotal = round2(qty * price - disc);
                  return (
                    <tr key={l.key}>
                      <td className="p-2">
                        <select
                          value={l.itemId}
                          onChange={(e) => handleSelectLineProduct(l.key, e.target.value)}
                          className="w-full rounded border border-border bg-background px-2 py-1.5"
                        >
                          <option value="">Select water product...</option>
                          {waterProducts.map((wp) => (
                            <option key={wp.id} value={wp.id}>
                              {wp.name} ({wp.sachetsPerBag} sachets/bag)
                            </option>
                          ))}
                          {catalogItems.map((ci) => (
                            <option key={ci.id} value={ci.id}>
                              {ci.name} ({ci.unit})
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="p-2">
                        <input
                          type="number"
                          min="1"
                          value={l.quantity}
                          onChange={(e) =>
                            setLines((prev) =>
                              prev.map((x) => (x.key === l.key ? { ...x, quantity: e.target.value } : x))
                            )
                          }
                          className="w-full rounded border border-border bg-background px-2 py-1.5 text-right tabular-nums"
                        />
                      </td>
                      <td className="p-2 text-right tabular-nums text-muted-foreground">
                        {l.sachetsPerBag > 0 ? (qty * l.sachetsPerBag).toLocaleString() : '—'}
                      </td>
                      <td className="p-2">
                        <input
                          type="number"
                          min="0"
                          step="0.01"
                          disabled={l.isWaterProduct && !canPrice}
                          value={l.unitPrice}
                          onChange={(e) =>
                            setLines((prev) =>
                              prev.map((x) => (x.key === l.key ? { ...x, unitPrice: e.target.value } : x))
                            )
                          }
                          className="w-full rounded border border-border bg-background px-2 py-1.5 text-right tabular-nums disabled:opacity-60"
                        />
                      </td>
                      <td className="p-2">
                        <input
                          type="number"
                          min="0"
                          step="0.01"
                          value={l.discount}
                          onChange={(e) =>
                            setLines((prev) =>
                              prev.map((x) => (x.key === l.key ? { ...x, discount: e.target.value } : x))
                            )
                          }
                          className="w-full rounded border border-border bg-background px-2 py-1.5 text-right tabular-nums"
                        />
                      </td>
                      <td className="p-2 text-right font-semibold tabular-nums text-foreground">
                        {formatMoney(lineTotal, currency)}
                      </td>
                      <td className="p-2 text-center">
                        {lines.length > 1 && (
                          <button
                            type="button"
                            onClick={() => setLines((prev) => prev.filter((x) => x.key !== l.key))}
                            className="text-rose-600 hover:bg-rose-50 rounded p-1 cursor-pointer"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <label className="block space-y-1">
            <span className="font-medium">Supply Terms / Notes</span>
            <textarea
              rows={3}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="e.g. Empty bag handling, delivery window, payment terms..."
              className="w-full rounded-lg border border-border bg-background px-3 py-2"
            />
          </label>
          <div className="rounded-lg border border-border bg-muted/30 p-4 space-y-2">
            <div className="flex justify-between">
              <span className="text-muted-foreground">Total Bags / Sachets</span>
              <span className="tabular-nums font-medium">
                {totalBags.toLocaleString()} bags
                {totalSachets > 0 ? ` (${totalSachets.toLocaleString()} sachets)` : ''}
              </span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-muted-foreground">Delivery / Additional Charges</span>
              <input
                type="number"
                min="0"
                step="0.01"
                value={deliveryCharge}
                onChange={(e) => setDeliveryCharge(e.target.value)}
                className="w-28 rounded border border-border bg-background px-2 py-1 text-right tabular-nums"
              />
            </div>
            <div className="flex justify-between">
              <span className="text-muted-foreground">Discount</span>
              <span className="tabular-nums">-{formatMoney(discountTotal, currency)}</span>
            </div>
            <div className="flex justify-between border-t border-border pt-2 text-sm font-bold">
              <span>Quotation Total</span>
              <span className="tabular-nums text-sky-700 dark:text-sky-400">
                {formatMoney(grandTotal, currency)}
              </span>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap justify-end gap-2 border-t border-border pt-3">
          <button
            type="button"
            onClick={() => navigate('/sales/quotations')}
            className="rounded-lg border border-border px-3.5 py-2 hover:bg-muted cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => handleSave('draft')}
            className="rounded-lg border border-border bg-card px-4 py-2 font-medium hover:bg-muted disabled:opacity-60 cursor-pointer"
          >
            Save Draft
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => handleSave('sent')}
            className="rounded-lg bg-sky-600 px-4 py-2 font-semibold text-white hover:bg-sky-700 disabled:opacity-60 cursor-pointer"
          >
            {busy ? 'Saving...' : 'Issue Supply Quote'}
          </button>
        </div>
      </div>
    </div>
  );
}

/* ============================================================================
   3. WATER SUPPLY QUOTATION DETAIL (/sales/quotations/:id)
   ============================================================================ */
export function WaterQuotationDetailPage({ quoteId }: { quoteId: string }) {
  const { workspace, activeBusiness, user, navigate, refreshWorkspace, toast } = useApp();
  const currency = activeBusiness?.currency || 'GHS';
  const qt = (workspace?.quotations || []).find((q) => q.id === quoteId);
  const cust = qt ? (workspace?.customers || []).find((c) => c.id === qt.customerId) : undefined;
  const [busy, setBusy] = useState(false);

  if (!qt) {
    return (
      <div className="rounded-xl border border-border bg-card p-8 text-center text-sm text-muted-foreground">
        Supply quotation not found.
      </div>
    );
  }

  const meta = parseMetaFromNotes(qt.notes);

  async function handleConvert() {
    if (!qt) return;
    setBusy(true);
    try {
      const inv = await api.convertQuotation(qt.id);
      toast(`Converted to water invoice ${inv.invoiceNumber}.`);
      await refreshWorkspace();
      navigate(`/sales/invoices/${inv.id}`);
    } catch (err) {
      toast((err as Error).message || 'Could not convert quotation.', 'error');
    } finally {
      setBusy(false);
    }
  }

  async function handleSendSms() {
    if (!qt) return;
    setBusy(true);
    try {
      await api.sendQuotationSms(qt.id);
      toast('Quotation SMS sent to buyer.');
      await refreshWorkspace();
    } catch (err) {
      toast((err as Error).message || 'Could not send SMS.', 'error');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6 max-w-4xl">
      <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => navigate('/sales/quotations')}
            className="rounded-lg border border-border p-2 hover:bg-muted cursor-pointer"
          >
            <ArrowLeft className="h-4 w-4" />
          </button>
          <div>
            <h1 className="text-xl font-bold text-foreground">{qt.quoteNumber}</h1>
            <p className="text-xs text-muted-foreground">
              {qt.customerName} · {meta.channel}
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {qt.status !== 'converted' ? (
            <>
              <button
                type="button"
                disabled={busy}
                onClick={handleConvert}
                className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-60 cursor-pointer"
              >
                <ArrowRightLeft className="h-3.5 w-3.5" />
                Convert to Invoice
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={handleSendSms}
                className="inline-flex items-center gap-1.5 rounded-lg border border-border px-3 py-2 text-xs font-medium hover:bg-muted cursor-pointer"
              >
                <Send className="h-3.5 w-3.5" />
                Send SMS
              </button>
              <button
                type="button"
                onClick={() => navigate(`/sales/quotations/${qt.id}/edit`)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-border px-3 py-2 text-xs font-medium hover:bg-muted cursor-pointer"
              >
                <Pencil className="h-3.5 w-3.5" />
                Edit
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={() => {
                const matchInv = (workspace?.invoices || []).find(
                  (i) =>
                    i.businessId === qt.businessId &&
                    (i.id === qt.convertedInvoiceId ||
                      i.convertedFromQuoteId === qt.id ||
                      (i.notes || '').includes(`Converted from ${qt.quoteNumber}`))
                );
                navigate(matchInv ? `/sales/invoices/${matchInv.id}` : '/sales/invoices');
              }}
              className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-3.5 py-2 text-xs font-semibold text-primary-foreground hover:bg-primary/90 cursor-pointer"
            >
              Open invoice →
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              void downloadBrandedQuotationPdf({
                quotation: qt,
                business: activeBusiness,
                allBusinesses: workspace?.businesses,
                customer: cust,
                issuerName: user?.fullName,
                issuerRole: user?.role ? user.role.replace(/_/g, ' ').toUpperCase() : undefined,
              }).catch((err) =>
                toast((err as Error).message || 'Could not download quotation PDF.', 'error')
              );
            }}
            className="inline-flex items-center gap-1.5 rounded-lg bg-sky-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-sky-700 cursor-pointer"
          >
            <Download className="h-3.5 w-3.5" />
            Download PDF
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-border px-3 py-2 text-xs font-medium hover:bg-muted cursor-pointer"
          >
            <Printer className="h-3.5 w-3.5" />
            Print Quote
          </button>
        </div>
      </div>

      <div className="rounded-xl border border-border bg-card overflow-hidden">
        <div className="flex flex-col gap-4 border-b border-sky-200 bg-sky-50/70 p-6 dark:border-sky-900/60 dark:bg-sky-950/30 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <div className="flex items-center gap-2 text-sky-700 dark:text-sky-400 font-bold text-sm">
              <Droplets className="h-4 w-4" />
              {activeBusiness?.name}
            </div>
            <p className="mt-1 text-xs text-muted-foreground">
              Sachet Water Supply Quotation · {meta.channel}
            </p>
            {meta.deliveryAddress && (
              <p className="mt-0.5 text-xs text-foreground">Delivery to: {meta.deliveryAddress}</p>
            )}
          </div>
          <div className="text-left sm:text-right text-xs space-y-1">
            <div className="text-lg font-bold tabular-nums text-foreground">{qt.quoteNumber}</div>
            <div>Quote Date: {formatDate(qt.quoteDate)}</div>
            <div>Valid Until: {formatDate(qt.expiryDate)}</div>
            <span
              className={`inline-flex rounded-md border px-2 py-0.5 text-[11px] font-semibold capitalize ${quoteStatusTone(qt.status)}`}
            >
              {qt.status}
            </span>
          </div>
        </div>

        <div className="p-6 space-y-5">
          <div className="text-xs">
            <div className="font-semibold uppercase tracking-wide text-muted-foreground">Prepared For</div>
            <div className="mt-1 text-sm font-bold text-foreground">{qt.customerName}</div>
            {qt.deliveryDate && (
              <div className="text-muted-foreground">Expected Delivery: {formatDate(qt.deliveryDate)}</div>
            )}
          </div>

          <div className="overflow-x-auto rounded-lg border border-border">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-border bg-muted/40 text-[11px] font-semibold uppercase text-muted-foreground">
                <tr>
                  <th className="px-4 py-3">Product / Charge</th>
                  <th className="px-4 py-3 text-right">Qty (Bags)</th>
                  <th className="px-4 py-3 text-right">Unit Price</th>
                  <th className="px-4 py-3 text-right">Discount</th>
                  <th className="px-4 py-3 text-right">Amount</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {qt.lines.map((l, idx) => (
                  <tr key={idx}>
                    <td className="px-4 py-3 font-medium text-foreground">{l.description}</td>
                    <td className="px-4 py-3 text-right tabular-nums">{l.quantity}</td>
                    <td className="px-4 py-3 text-right tabular-nums">{formatMoney(l.unitPrice, currency)}</td>
                    <td className="px-4 py-3 text-right tabular-nums text-muted-foreground">
                      {l.discount ? formatMoney(l.discount, currency) : '—'}
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums font-semibold">
                      {formatMoney(l.total, currency)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
            <div className="text-xs text-muted-foreground max-w-md">
              {meta.cleanNotes ? (
                <>
                  <div className="font-semibold text-foreground mb-1">Terms &amp; Notes</div>
                  <p>{meta.cleanNotes}</p>
                </>
              ) : null}
            </div>
            <div className="w-full sm:w-64 space-y-1.5 text-xs">
              <div className="flex justify-between">
                <span className="text-muted-foreground">Total Bags</span>
                <span className="tabular-nums font-medium">{totalBagsOnDoc(qt.lines).toLocaleString()}</span>
              </div>
              <div className="flex justify-between border-t border-border pt-2 text-sm font-bold">
                <span>Total Quoted</span>
                <span className="tabular-nums text-sky-700 dark:text-sky-400">
                  {formatMoney(qt.total, currency)}
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

/* ============================================================================
   4. WATER SALES INVOICES LIST (/sales/invoices)
   ============================================================================ */
export function WaterInvoicesPage() {
  const { workspace, activeBusiness, navigate } = useApp();
  const bizId = activeBusiness?.id || '';
  const currency = activeBusiness?.currency || 'GHS';

  const invoices = useMemo(
    () =>
      (workspace?.invoices || [])
        .filter((i) => i.businessId === bizId)
        .sort((a, b) =>
          `${b.issueDate || ''} ${b.createdAt || ''}`.localeCompare(`${a.issueDate || ''} ${a.createdAt || ''}`)
        ),
    [workspace?.invoices, bizId]
  );

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [channelFilter, setChannelFilter] = useState('all');

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return invoices.filter((inv) => {
      if (statusFilter !== 'all' && inv.status !== statusFilter) return false;
      const meta = parseMetaFromNotes(inv.notes);
      if (channelFilter !== 'all' && meta.channel !== channelFilter) return false;
      if (!q) return true;
      return `${inv.invoiceNumber} ${inv.customerName} ${meta.channel} ${meta.deliveryAddress} ${inv.convertedFromQuoteNumber || ''} ${inv.notes || ''}`
        .toLowerCase()
        .includes(q);
    });
  }, [invoices, search, statusFilter, channelFilter]);

  const kpis = useMemo(() => {
    const active = invoices.filter((i) => i.status !== 'draft' && i.status !== 'written_off');
    return {
      totalSales: round2(active.reduce((s, i) => s + Number(i.total || 0), 0)),
      collected: round2(active.reduce((s, i) => s + Number(i.paidAmount || 0), 0)),
      outstanding: round2(active.reduce((s, i) => s + invoiceBalanceDue(i), 0)),
      paidCount: active.filter((i) => invoiceBalanceDue(i) <= 0.01).length,
      partialCount: active.filter((i) => i.paidAmount > 0 && invoiceBalanceDue(i) > 0.01).length,
      unpaidCount: active.filter((i) => i.paidAmount <= 0 && invoiceBalanceDue(i) > 0.01).length,
    };
  }, [invoices]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex items-center gap-1.5 text-xs font-medium text-sky-700 dark:text-sky-400">
            <FileSpreadsheet className="h-3.5 w-3.5" />
            Sachet Water Production &amp; Distribution
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-foreground">
            Water Sales &amp; Invoices
          </h1>
          <p className="text-sm text-muted-foreground">
            Factory-gate, wholesale, distributor, and institutional water sales. Issuing an invoice automatically deducts finished goods bags once.
          </p>
        </div>
        <button
          type="button"
          onClick={() => navigate('/sales/invoices/new')}
          className="inline-flex items-center gap-1.5 rounded-lg bg-sky-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-sky-700 cursor-pointer"
        >
          <Plus className="h-3.5 w-3.5" />
          New Water Invoice
        </button>
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rounded-xl border border-border bg-card p-4">
          <p className="text-xs text-muted-foreground">Total Invoiced Sales</p>
          <p className="mt-1 text-xl font-bold tabular-nums text-foreground">
            {formatMoney(kpis.totalSales, currency)}
          </p>
        </div>
        <div className="rounded-xl border border-border bg-card p-4">
          <p className="text-xs text-muted-foreground">Total Collected</p>
          <p className="mt-1 text-xl font-bold tabular-nums text-emerald-700 dark:text-emerald-400">
            {formatMoney(kpis.collected, currency)}
          </p>
        </div>
        <div className="rounded-xl border border-border bg-card p-4">
          <p className="text-xs text-muted-foreground">Outstanding Credit</p>
          <p className="mt-1 text-xl font-bold tabular-nums text-rose-700 dark:text-rose-400">
            {formatMoney(kpis.outstanding, currency)}
          </p>
        </div>
        <div className="rounded-xl border border-border bg-card p-4">
          <p className="text-xs text-muted-foreground">Paid / Partial / Unpaid</p>
          <p className="mt-1 text-xl font-bold tabular-nums text-sky-700 dark:text-sky-400">
            {kpis.paidCount} / {kpis.partialCount} / {kpis.unpaidCount}
          </p>
        </div>
      </div>

      <div className="rounded-xl border border-border bg-card overflow-hidden">
        <div className="flex flex-col gap-3 border-b border-border p-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="relative flex-1 max-w-sm">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search invoice #, buyer, route..."
              className="w-full rounded-lg border border-border bg-background py-2 pl-9 pr-3 text-xs focus:border-sky-500 focus:outline-none"
            />
          </div>
          <div className="flex flex-wrap gap-2">
            <select
              value={channelFilter}
              onChange={(e) => setChannelFilter(e.target.value)}
              className="rounded-lg border border-border bg-background px-3 py-2 text-xs focus:border-sky-500 focus:outline-none"
            >
              <option value="all">All Sales Channels</option>
              {WATER_SALES_CHANNELS.map((ch) => (
                <option key={ch} value={ch}>
                  {ch}
                </option>
              ))}
            </select>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="rounded-lg border border-border bg-background px-3 py-2 text-xs focus:border-sky-500 focus:outline-none"
            >
              <option value="all">All Statuses</option>
              <option value="draft">Draft</option>
              <option value="sent">Unpaid / Pending</option>
              <option value="partial">Partially Paid</option>
              <option value="paid">Paid</option>
              <option value="overdue">Overdue</option>
              <option value="written_off">Written Off</option>
            </select>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-border bg-muted/40 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
              <tr>
                <th className="px-4 py-3">Invoice #</th>
                <th className="px-4 py-3">Buyer</th>
                <th className="px-4 py-3">Channel</th>
                <th className="px-4 py-3">Date</th>
                <th className="px-4 py-3 text-right">Bags</th>
                <th className="px-4 py-3 text-right">Total</th>
                <th className="px-4 py-3 text-right">Paid</th>
                <th className="px-4 py-3 text-right">Balance</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={10} className="px-4 py-10 text-center text-sm text-muted-foreground">
                    No sachet water invoices recorded yet.
                  </td>
                </tr>
              ) : (
                filtered.map((inv) => {
                  const meta = parseMetaFromNotes(inv.notes);
                  const bal = invoiceBalanceDue(inv);
                  return (
                    <tr key={inv.id} className="hover:bg-muted/20">
                      <td className="px-4 py-3 font-semibold tabular-nums text-sky-700 dark:text-sky-400">
                        <button
                          type="button"
                          onClick={() => navigate(`/sales/invoices/${inv.id}`)}
                          className="hover:underline cursor-pointer"
                        >
                          {inv.invoiceNumber}
                        </button>
                        {(() => {
                          const fromQuote =
                            inv.convertedFromQuoteNumber ||
                            inv.notes?.match(/Converted from ([A-Z0-9-]+)/i)?.[1];
                          return fromQuote ? (
                            <div className="mt-0.5">
                              <span className="inline-flex items-center rounded border border-sky-500/25 bg-sky-500/10 px-1.5 py-0.5 text-[10px] font-medium text-sky-700 dark:text-sky-300">
                                From {fromQuote}
                              </span>
                            </div>
                          ) : null;
                        })()}
                      </td>
                      <td className="px-4 py-3 font-medium text-foreground">{inv.customerName}</td>
                      <td className="px-4 py-3 text-muted-foreground">{meta.channel}</td>
                      <td className="px-4 py-3 tabular-nums text-muted-foreground">
                        {formatDate(inv.issueDate)}
                      </td>
                      <td className="px-4 py-3 text-right tabular-nums text-foreground">
                        {totalBagsOnDoc(inv.lines).toLocaleString()}
                      </td>
                      <td className="px-4 py-3 text-right tabular-nums font-medium text-foreground">
                        {formatMoney(inv.total, currency)}
                      </td>
                      <td className="px-4 py-3 text-right tabular-nums text-emerald-700 dark:text-emerald-400">
                        {formatMoney(inv.paidAmount, currency)}
                      </td>
                      <td className="px-4 py-3 text-right tabular-nums font-semibold">
                        <span
                          className={
                            bal > 0.01
                              ? 'text-rose-700 dark:text-rose-400'
                              : 'text-emerald-700 dark:text-emerald-400'
                          }
                        >
                          {formatMoney(bal, currency)}
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`inline-flex rounded-md border px-2 py-0.5 text-[11px] font-medium capitalize ${invoiceStatusTone(inv.status)}`}
                        >
                          {inv.status.replace(/_/g, ' ')}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right whitespace-nowrap space-x-1">
                        <button
                          type="button"
                          onClick={() => navigate(`/sales/invoices/${inv.id}`)}
                          className="rounded-md border border-border px-2.5 py-1 text-[11px] font-medium hover:bg-muted cursor-pointer"
                        >
                          Open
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
    </div>
  );
}

/* ============================================================================
   5. WATER SALES INVOICE FORM (/sales/invoices/new & /:id/edit)
   ============================================================================ */
export function WaterInvoiceFormPage({ invoiceId }: { invoiceId?: string }) {
  const { workspace, activeBusiness, user, navigate, refreshWorkspace, toast } = useApp();
  const bizId = activeBusiness?.id || '';
  const currency = activeBusiness?.currency || 'GHS';
  const canPrice = canSetWaterSellingPrice(user?.role);

  const customers = useMemo(
    () => (workspace?.customers || []).filter((c) => c.businessId === bizId),
    [workspace?.customers, bizId]
  );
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
  const moneyAccounts = useMemo(
    () => (workspace?.moneyAccounts || []).filter((a) => a.businessId === bizId),
    [workspace?.moneyAccounts, bizId]
  );

  const existing = invoiceId
    ? (workspace?.invoices || []).find((i) => i.id === invoiceId)
    : undefined;
  const existingMeta = parseMetaFromNotes(existing?.notes);
  const defaultProd = waterProducts.find((p) => p.isDefault) || waterProducts[0];

  const [customerId, setCustomerId] = useState(existing?.customerId || '');
  const [customerName, setCustomerName] = useState(existing?.customerName || '');
  const [customerPhone, setCustomerPhone] = useState('');
  const [channel, setChannel] = useState(existingMeta.channel || WATER_SALES_CHANNELS[0]);
  const [priceTier, setPriceTier] = useState<'standard' | 'wholesale' | 'distributor'>('standard');
  const [issueDate, setIssueDate] = useState(existing?.issueDate || todayIso());
  const [dueDate, setDueDate] = useState(existing?.dueDate || addDaysIso(7));
  const [deliveryDate, setDeliveryDate] = useState(existing?.deliveryDate || '');
  const [deliveryAddress, setDeliveryAddress] = useState(existingMeta.deliveryAddress || '');
  const [deliveryCharge, setDeliveryCharge] = useState('0');
  const [notes, setNotes] = useState(existingMeta.cleanNotes || '');
  const [initAmount, setInitAmount] = useState('');
  const [initMethod, setInitMethod] = useState<'cash' | 'mobile_money' | 'bank_transfer' | 'card'>('cash');
  const [initAccountId, setInitAccountId] = useState(moneyAccounts[0]?.id || '');
  const [initRef, setInitRef] = useState('');
  const [busy, setBusy] = useState(false);

  const [lines, setLines] = useState<WaterLineDraft[]>(() => {
    if (existing?.lines?.length) {
      return existing.lines.map((l, idx) => {
        const wp = waterProducts.find((p) => p.id === l.itemId || p.name === l.description);
        return {
          key: `il-${idx}`,
          itemId: l.itemId || '',
          description: l.description || '',
          quantity: String(l.quantity || 1),
          sachetsPerBag: wp?.sachetsPerBag || 0,
          unitPrice: String(l.unitPrice || 0),
          discount: String(l.discount || 0),
          isWaterProduct: Boolean(wp),
        };
      });
    }
    return [makeEmptyLine(defaultProd, 'standard')];
  });

  function handleSelectLineProduct(key: string, val: string) {
    const wp = waterProducts.find((p) => p.id === val);
    const ci = catalogItems.find((i) => i.id === val);
    setLines((prev) =>
      prev.map((l) => {
        if (l.key !== key) return l;
        if (wp) {
          return {
            ...l,
            itemId: wp.id,
            description: wp.name,
            sachetsPerBag: wp.sachetsPerBag,
            unitPrice: String(getTierPrice(wp, priceTier)),
            isWaterProduct: true,
          };
        }
        if (ci) {
          return {
            ...l,
            itemId: ci.id,
            description: ci.name,
            sachetsPerBag: 0,
            unitPrice: String(ci.unitPrice || 0),
            isWaterProduct: false,
          };
        }
        return { ...l, itemId: '', sachetsPerBag: 0, isWaterProduct: false };
      })
    );
  }

  function handleTierChange(nextTier: 'standard' | 'wholesale' | 'distributor') {
    setPriceTier(nextTier);
    setLines((prev) =>
      prev.map((l) => {
        const wp = waterProducts.find((p) => p.id === l.itemId);
        if (!wp) return l;
        return { ...l, unitPrice: String(getTierPrice(wp, nextTier)) };
      })
    );
  }

  const subtotal = useMemo(
    () =>
      round2(
        lines.reduce((s, l) => s + Number(l.quantity || 0) * Number(l.unitPrice || 0), 0) +
          Number(deliveryCharge || 0)
      ),
    [lines, deliveryCharge]
  );
  const discountTotal = useMemo(
    () => round2(lines.reduce((s, l) => s + Number(l.discount || 0), 0)),
    [lines]
  );
  const totalBags = useMemo(
    () => lines.reduce((s, l) => s + Number(l.quantity || 0), 0),
    [lines]
  );
  const totalSachets = useMemo(
    () => lines.reduce((s, l) => s + Number(l.quantity || 0) * Number(l.sachetsPerBag || 0), 0),
    [lines]
  );
  const grandTotal = Math.max(0, round2(subtotal - discountTotal));
  const outstandingPreview = Math.max(0, round2(grandTotal - Number(initAmount || 0)));

  async function handleSave(isDraft: boolean) {
    if (!bizId) return;
    const cust = customers.find((c) => c.id === customerId);
    const finalName = cust?.name || customerName.trim();
    if (!finalName) {
      toast('Select a customer or enter a buyer name.', 'error');
      return;
    }
    const cleanLines: InvoiceLine[] = lines
      .filter((l) => l.description.trim() && Number(l.quantity || 0) > 0)
      .map((l) => {
        const qty = Number(l.quantity || 0);
        const price = Number(l.unitPrice || 0);
        const disc = Number(l.discount || 0);
        return {
          itemId: l.itemId || null,
          mode: l.itemId ? 'catalog' : 'free_text',
          description: l.description.trim(),
          quantity: qty,
          unitPrice: price,
          discount: disc,
          total: round2(qty * price - disc),
        };
      });
    if (Number(deliveryCharge || 0) > 0) {
      cleanLines.push({
        itemId: null,
        mode: 'free_text',
        description: 'Delivery / Transport Charge',
        quantity: 1,
        unitPrice: round2(Number(deliveryCharge)),
        discount: 0,
        total: round2(Number(deliveryCharge)),
      });
    }
    if (cleanLines.length === 0) {
      toast('Add at least one water product line.', 'error');
      return;
    }
    setBusy(true);
    try {
      const payload: Record<string, unknown> = {
        businessId: bizId,
        customerId: cust?.id || (customerName.trim() ? 'new-inline' : ''),
        customerName: finalName,
        customerPhone: customerPhone.trim() || cust?.phone || undefined,
        subject: `${channel} — ${totalBags.toLocaleString()} bags`,
        issueDate,
        dueDate,
        deliveryDate: deliveryDate || undefined,
        status: isDraft ? 'draft' : 'sent',
        lines: cleanLines,
        subtotal,
        discountTotal,
        total: grandTotal,
        notes: packNotesWithMeta(channel, deliveryAddress, notes),
        autoSaveToCatalog: false,
      };
      if (!existing && !isDraft && Number(initAmount || 0) > 0) {
        payload.initialPayment = {
          amount: Number(initAmount),
          method: initMethod,
          moneyAccountId: initAccountId || undefined,
          reference: initRef.trim() || undefined,
          paymentDate: issueDate,
        };
      }
      if (existing) {
        await api.updateInvoice(existing.id, payload);
        toast('Water invoice updated.');
        await refreshWorkspace();
        navigate(`/sales/invoices/${existing.id}`);
      } else {
        const created = await api.createInvoice(payload);
        toast(
          isDraft
            ? `Draft invoice ${created.invoiceNumber} saved.`
            : `Invoice ${created.invoiceNumber} issued and finished goods stock updated.`
        );
        await refreshWorkspace();
        navigate(`/sales/invoices/${created.id}`);
      }
    } catch (err) {
      toast((err as Error).message || 'Could not save invoice.', 'error');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={() => navigate('/sales/invoices')}
          className="rounded-lg border border-border p-2 hover:bg-muted cursor-pointer"
        >
          <ArrowLeft className="h-4 w-4" />
        </button>
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-xl font-bold text-foreground">
              {existing ? `Edit Water Invoice ${existing.invoiceNumber}` : 'New Sachet Water Invoice'}
            </h1>
            {!existing && activeBusiness && (
              <span className="rounded-md border border-sky-200 bg-sky-50 px-2 py-0.5 text-[11px] font-semibold tabular-nums text-sky-700 dark:border-sky-800 dark:bg-sky-950/40 dark:text-sky-300">
                ID format: {buildBusinessDocPrefix('INV', bizId, workspace?.businesses || [])}0001
              </span>
            )}
          </div>
          <p className="text-xs text-muted-foreground">
            Record bag sales across factory-gate, wholesale, distributor, retailer, or institutional channels. Split payments can be added right after issuing.
          </p>
        </div>
      </div>

      <div className="rounded-xl border border-border bg-card p-5 space-y-5 text-xs">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <label className="block space-y-1">
            <span className="font-medium">Customer / Distributor</span>
            <select
              value={customerId}
              onChange={(e) => {
                setCustomerId(e.target.value);
                const c = customers.find((x) => x.id === e.target.value);
                if (c) {
                  setCustomerName(c.name);
                  setCustomerPhone(c.phone || '');
                  if (!deliveryAddress && c.address) setDeliveryAddress(c.address);
                  if (/distributor/i.test(c.customerType || '')) handleTierChange('distributor');
                  else if (/wholesale/i.test(c.customerType || '')) handleTierChange('wholesale');
                }
              }}
              className="w-full rounded-lg border border-border bg-background px-3 py-2"
            >
              <option value="">Walk-in / Factory-Gate Buyer</option>
              {customers.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} {c.customerType ? `(${c.customerType})` : ''}
                </option>
              ))}
            </select>
          </label>
          {!customerId && (
            <label className="block space-y-1">
              <span className="font-medium">Buyer Name *</span>
              <input
                value={customerName}
                onChange={(e) => setCustomerName(e.target.value)}
                placeholder="Walk-in or buyer name"
                className="w-full rounded-lg border border-border bg-background px-3 py-2"
              />
            </label>
          )}
          <label className="block space-y-1">
            <span className="font-medium">Sales Channel <span className="font-normal text-muted-foreground">(How sold)</span></span>
            <select
              value={channel}
              onChange={(e) => setChannel(e.target.value)}
              className="w-full rounded-lg border border-border bg-background px-3 py-2"
            >
              {WATER_SALES_CHANNELS.map((ch) => (
                <option key={ch} value={ch}>
                  {ch}
                </option>
              ))}
            </select>
            <span className="block text-[11px] text-muted-foreground">
              Tracks where the order comes from (pickup, route, shop, institution). Does not change price.
            </span>
          </label>
          <label className="block space-y-1">
            <span className="font-medium">Price Tier <span className="font-normal text-muted-foreground">(Rate per bag)</span></span>
            <select
              value={priceTier}
              onChange={(e) => handleTierChange(e.target.value as 'standard' | 'wholesale' | 'distributor')}
              className="w-full rounded-lg border border-border bg-background px-3 py-2"
            >
              <option value="standard">Standard Rate (Retail / Factory-Gate)</option>
              <option value="wholesale">Wholesale Rate</option>
              <option value="distributor">Distributor Rate</option>
            </select>
            <span className="block text-[11px] text-muted-foreground">
              Sets the CEO/Manager-approved unit price charged per bag on each water line.
            </span>
          </label>
        </div>

        <div className="rounded-lg border border-sky-200/80 bg-sky-50/50 px-3.5 py-2.5 text-[11px] text-sky-900 dark:border-sky-900/60 dark:bg-sky-950/25 dark:text-sky-200">
          <span className="font-semibold">Sales Channel vs Price Tier:</span>{' '}
          These are independent. <strong>Sales Channel</strong> records <em>how/where</em> the water is sold (for channel &amp; delivery tracking), while <strong>Price Tier</strong> picks <em>which bag price</em> is billed. Example: a distributor collecting at the plant uses <em>Factory-Gate Sales</em> + <em>Distributor Rate</em>.
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-4">
          <label className="block space-y-1">
            <span className="font-medium">Invoice Date</span>
            <input
              type="date"
              value={issueDate}
              onChange={(e) => setIssueDate(e.target.value)}
              className="w-full rounded-lg border border-border bg-background px-3 py-2 tabular-nums"
            />
          </label>
          <label className="block space-y-1">
            <span className="font-medium">Due Date</span>
            <input
              type="date"
              value={dueDate}
              onChange={(e) => setDueDate(e.target.value)}
              className="w-full rounded-lg border border-border bg-background px-3 py-2 tabular-nums"
            />
          </label>
          <label className="block space-y-1">
            <span className="font-medium">Delivery Date (optional)</span>
            <input
              type="date"
              value={deliveryDate}
              onChange={(e) => setDeliveryDate(e.target.value)}
              className="w-full rounded-lg border border-border bg-background px-3 py-2 tabular-nums"
            />
          </label>
          <label className="block space-y-1">
            <span className="font-medium">Delivery Address</span>
            <input
              value={deliveryAddress}
              onChange={(e) => setDeliveryAddress(e.target.value)}
              placeholder="Pickup or drop-off location"
              className="w-full rounded-lg border border-border bg-background px-3 py-2"
            />
          </label>
        </div>

        {/* Lines */}
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <span className="font-semibold text-foreground">Water Products Sold</span>
            <button
              type="button"
              onClick={() => setLines((p) => [...p, makeEmptyLine(defaultProd, priceTier)])}
              className="inline-flex items-center gap-1 rounded-md border border-border px-2.5 py-1 text-[11px] font-medium hover:bg-muted cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5" />
              Add Product Row
            </button>
          </div>
          <div className="overflow-x-auto rounded-lg border border-border">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-border bg-muted/40 text-[11px] font-semibold uppercase text-muted-foreground">
                <tr>
                  <th className="px-3 py-2">Product (Live Stock)</th>
                  <th className="px-3 py-2 w-24 text-right">Bags</th>
                  <th className="px-3 py-2 w-28 text-right">Total Sachets</th>
                  <th className="px-3 py-2 w-32 text-right">
                    Price / Bag {!canPrice && <Lock className="inline h-3 w-3 text-amber-600 ml-0.5" />}
                  </th>
                  <th className="px-3 py-2 w-24 text-right">Discount</th>
                  <th className="px-3 py-2 w-28 text-right">Amount</th>
                  <th className="px-2 py-2 w-10"></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {lines.map((l) => {
                  const qty = Number(l.quantity || 0);
                  const price = Number(l.unitPrice || 0);
                  const disc = Number(l.discount || 0);
                  const lineTotal = round2(qty * price - disc);
                  return (
                    <tr key={l.key}>
                      <td className="p-2">
                        <select
                          value={l.itemId}
                          onChange={(e) => handleSelectLineProduct(l.key, e.target.value)}
                          className="w-full rounded border border-border bg-background px-2 py-1.5"
                        >
                          <option value="">Select water product...</option>
                          {waterProducts.map((wp) => {
                            const stock = fgByProductId.get(wp.id)?.closingBags ?? 0;
                            return (
                              <option key={wp.id} value={wp.id}>
                                {wp.name} ({wp.sachetsPerBag}/bag · Stock: {stock.toLocaleString()} bags)
                              </option>
                            );
                          })}
                          {catalogItems.map((ci) => (
                            <option key={ci.id} value={ci.id}>
                              {ci.name} ({ci.unit})
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="p-2">
                        <input
                          type="number"
                          min="1"
                          value={l.quantity}
                          onChange={(e) =>
                            setLines((prev) =>
                              prev.map((x) => (x.key === l.key ? { ...x, quantity: e.target.value } : x))
                            )
                          }
                          className="w-full rounded border border-border bg-background px-2 py-1.5 text-right tabular-nums"
                        />
                      </td>
                      <td className="p-2 text-right tabular-nums text-muted-foreground">
                        {l.sachetsPerBag > 0 ? (qty * l.sachetsPerBag).toLocaleString() : '—'}
                      </td>
                      <td className="p-2">
                        <input
                          type="number"
                          min="0"
                          step="0.01"
                          disabled={l.isWaterProduct && !canPrice}
                          value={l.unitPrice}
                          onChange={(e) =>
                            setLines((prev) =>
                              prev.map((x) => (x.key === l.key ? { ...x, unitPrice: e.target.value } : x))
                            )
                          }
                          className="w-full rounded border border-border bg-background px-2 py-1.5 text-right tabular-nums disabled:opacity-60"
                        />
                      </td>
                      <td className="p-2">
                        <input
                          type="number"
                          min="0"
                          step="0.01"
                          value={l.discount}
                          onChange={(e) =>
                            setLines((prev) =>
                              prev.map((x) => (x.key === l.key ? { ...x, discount: e.target.value } : x))
                            )
                          }
                          className="w-full rounded border border-border bg-background px-2 py-1.5 text-right tabular-nums"
                        />
                      </td>
                      <td className="p-2 text-right font-semibold tabular-nums">
                        {formatMoney(lineTotal, currency)}
                      </td>
                      <td className="p-2 text-center">
                        {lines.length > 1 && (
                          <button
                            type="button"
                            onClick={() => setLines((prev) => prev.filter((x) => x.key !== l.key))}
                            className="text-rose-600 hover:bg-rose-50 rounded p-1 cursor-pointer"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>

        <div className="grid gap-4 lg:grid-cols-2">
          <div className="space-y-4">
            {!existing && (
              <div className="rounded-lg border border-sky-200 bg-sky-50/60 p-4 dark:border-sky-900/60 dark:bg-sky-950/20 space-y-3">
                <div className="font-semibold text-foreground">
                  Immediate Payment Received (optional — add extra split payments on invoice screen)
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <label className="block space-y-1">
                    <span className="text-muted-foreground">Amount Paid ({currency})</span>
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      value={initAmount}
                      onChange={(e) => setInitAmount(e.target.value)}
                      placeholder="0.00"
                      className="w-full rounded border border-border bg-background px-2.5 py-1.5 tabular-nums"
                    />
                  </label>
                  <label className="block space-y-1">
                    <span className="text-muted-foreground">Method</span>
                    <select
                      value={initMethod}
                      onChange={(e) =>
                        setInitMethod(
                          e.target.value as 'cash' | 'mobile_money' | 'bank_transfer' | 'card'
                        )
                      }
                      className="w-full rounded border border-border bg-background px-2.5 py-1.5"
                    >
                      <option value="cash">Cash</option>
                      <option value="mobile_money">Mobile Money</option>
                      <option value="bank_transfer">Bank Transfer</option>
                      <option value="card">Card</option>
                    </select>
                  </label>
                  <label className="block space-y-1">
                    <span className="text-muted-foreground">Deposit Account</span>
                    <select
                      value={initAccountId}
                      onChange={(e) => setInitAccountId(e.target.value)}
                      className="w-full rounded border border-border bg-background px-2.5 py-1.5"
                    >
                      {moneyAccounts.map((a) => (
                        <option key={a.id} value={a.id}>
                          {a.name} ({a.kind.toUpperCase()})
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="block space-y-1">
                    <span className="text-muted-foreground">MoMo / Bank Ref</span>
                    <input
                      value={initRef}
                      onChange={(e) => setInitRef(e.target.value)}
                      placeholder="Optional"
                      className="w-full rounded border border-border bg-background px-2.5 py-1.5"
                    />
                  </label>
                </div>
              </div>
            )}
            <label className="block space-y-1">
              <span className="font-medium">Invoice Notes</span>
              <textarea
                rows={2}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Driver instructions, credit agreement, or batch reference..."
                className="w-full rounded-lg border border-border bg-background px-3 py-2"
              />
            </label>
          </div>

          <div className="rounded-lg border border-border bg-muted/30 p-4 space-y-2 h-fit">
            <div className="flex justify-between">
              <span className="text-muted-foreground">Total Bags / Sachets</span>
              <span className="tabular-nums font-medium">
                {totalBags.toLocaleString()} bags
                {totalSachets > 0 ? ` (${totalSachets.toLocaleString()} sachets)` : ''}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-muted-foreground">Delivery / Additional Charge</span>
              <input
                type="number"
                min="0"
                step="0.01"
                value={deliveryCharge}
                onChange={(e) => setDeliveryCharge(e.target.value)}
                className="w-28 rounded border border-border bg-background px-2 py-1 text-right tabular-nums"
              />
            </div>
            <div className="flex justify-between">
              <span className="text-muted-foreground">Discount</span>
              <span className="tabular-nums">-{formatMoney(discountTotal, currency)}</span>
            </div>
            <div className="flex justify-between border-t border-border pt-2 text-base font-bold">
              <span>Invoice Total</span>
              <span className="tabular-nums text-sky-700 dark:text-sky-400">
                {formatMoney(grandTotal, currency)}
              </span>
            </div>
            {!existing && Number(initAmount || 0) > 0 && (
              <>
                <div className="flex justify-between text-emerald-700 dark:text-emerald-400">
                  <span>Initial Payment ({methodLabel(initMethod)})</span>
                  <span className="tabular-nums">-{formatMoney(Number(initAmount), currency)}</span>
                </div>
                <div className="flex justify-between font-semibold text-rose-700 dark:text-rose-400">
                  <span>Balance (Credit)</span>
                  <span className="tabular-nums">{formatMoney(outstandingPreview, currency)}</span>
                </div>
              </>
            )}
          </div>
        </div>

        <div className="flex flex-wrap justify-end gap-2 border-t border-border pt-3">
          <button
            type="button"
            onClick={() => navigate('/sales/invoices')}
            className="rounded-lg border border-border px-3.5 py-2 hover:bg-muted cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => handleSave(true)}
            className="rounded-lg border border-border bg-card px-4 py-2 font-medium hover:bg-muted disabled:opacity-60 cursor-pointer"
          >
            Save Draft
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => handleSave(false)}
            className="rounded-lg bg-sky-600 px-4 py-2 font-semibold text-white hover:bg-sky-700 disabled:opacity-60 cursor-pointer"
          >
            {busy ? 'Saving...' : existing ? 'Save Invoice' : 'Issue Water Invoice'}
          </button>
        </div>
      </div>
    </div>
  );
}

/* ============================================================================
   6. WATER SALES INVOICE DETAIL (/sales/invoices/:id)
   ============================================================================ */
export function WaterInvoiceDetailPage({ invoiceId }: { invoiceId: string }) {
  const { workspace, activeBusiness, user, navigate, refreshWorkspace, toast } = useApp();
  const bizId = activeBusiness?.id || '';
  const currency = activeBusiness?.currency || 'GHS';
  const canPrice = canSetWaterSellingPrice(user?.role);

  const inv = (workspace?.invoices || []).find((i) => i.id === invoiceId);
  const cust = inv ? (workspace?.customers || []).find((c) => c.id === inv.customerId) : undefined;
  const payments = useMemo(
    () =>
      (workspace?.payments || [])
        .filter((p) => p.invoiceId === invoiceId)
        .sort((a, b) => (b.paymentDate || '').localeCompare(a.paymentDate || '')),
    [workspace?.payments, invoiceId]
  );
  const moneyAccounts = useMemo(
    () => (workspace?.moneyAccounts || []).filter((a) => a.businessId === bizId),
    [workspace?.moneyAccounts, bizId]
  );

  const [payModal, setPayModal] = useState(false);
  const [payAmount, setPayAmount] = useState('');
  const [payMethod, setPayMethod] = useState<'cash' | 'mobile_money' | 'bank_transfer' | 'card'>('cash');
  const [payAccountId, setPayAccountId] = useState(moneyAccounts[0]?.id || '');
  const [payDate, setPayDate] = useState(todayIso());
  const [payRef, setPayRef] = useState('');
  const [payNotes, setPayNotes] = useState('');
  const [busy, setBusy] = useState(false);
  const [voidOpen, setVoidOpen] = useState(false);

  if (!inv) {
    return (
      <div className="rounded-xl border border-border bg-card p-8 text-center text-sm text-muted-foreground">
        Water invoice not found.
      </div>
    );
  }

  const meta = parseMetaFromNotes(inv.notes);
  const balance = invoiceBalanceDue(inv);

  async function handleRecordPayment(e: React.FormEvent) {
    e.preventDefault();
    if (!inv || Number(payAmount || 0) <= 0) {
      toast('Enter a valid payment amount.', 'error');
      return;
    }
    setBusy(true);
    try {
      await api.recordPayment({
        businessId: inv.businessId,
        invoiceId: inv.id,
        amount: Number(payAmount),
        method: payMethod,
        moneyAccountId: payAccountId || undefined,
        paymentDate: payDate,
        reference: payRef.trim() || undefined,
        notes: payNotes.trim() || undefined,
      });
      toast(`Payment of ${formatMoney(Number(payAmount), currency)} recorded.`);
      setPayModal(false);
      setPayAmount('');
      setPayRef('');
      setPayNotes('');
      await refreshWorkspace();
    } catch (err) {
      toast((err as Error).message || 'Could not record payment.', 'error');
    } finally {
      setBusy(false);
    }
  }

  function handleVoid() {
    if (!inv) return;
    setVoidOpen(true);
  }

  async function confirmVoid() {
    if (!inv) return;
    setBusy(true);
    try {
      await api.voidInvoice(inv.id);
      setVoidOpen(false);
      toast('Invoice voided and stock restored.');
      await refreshWorkspace();
      navigate('/sales/invoices');
    } catch (err) {
      toast((err as Error).message || 'Could not void invoice.', 'error');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6 max-w-4xl">
      <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => navigate('/sales/invoices')}
            className="rounded-lg border border-border p-2 hover:bg-muted cursor-pointer"
          >
            <ArrowLeft className="h-4 w-4" />
          </button>
          <div>
            <h1 className="text-xl font-bold text-foreground">{inv.invoiceNumber}</h1>
            <p className="text-xs text-muted-foreground">
              {inv.customerName} · {meta.channel}
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {balance > 0.01 && inv.status !== 'draft' && inv.status !== 'written_off' && (
            <button
              type="button"
              onClick={() => {
                setPayAmount(String(balance));
                setPayModal(true);
              }}
              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-700 cursor-pointer"
            >
              <Wallet className="h-3.5 w-3.5" />
              Record Split Payment
            </button>
          )}
          <button
            type="button"
            onClick={() => navigate('/water/deliveries')}
            className="inline-flex items-center gap-1.5 rounded-lg border border-border px-3 py-2 text-xs font-medium hover:bg-muted cursor-pointer"
          >
            <Truck className="h-3.5 w-3.5 text-sky-600 dark:text-sky-400" />
            Dispatch Delivery
          </button>
          <button
            type="button"
            onClick={() => navigate(`/sales/invoices/${inv.id}/edit`)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-border px-3 py-2 text-xs font-medium hover:bg-muted cursor-pointer"
          >
            <Pencil className="h-3.5 w-3.5" />
            Edit
          </button>
          {canPrice && payments.length === 0 && (
            <button
              type="button"
              onClick={handleVoid}
              className="inline-flex items-center gap-1.5 rounded-lg border border-rose-200 px-3 py-2 text-xs font-medium text-rose-600 hover:bg-rose-50 cursor-pointer"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Void
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              void downloadBrandedInvoicePdf({
                invoice: inv,
                business: activeBusiness,
                allBusinesses: workspace?.businesses,
                customer: cust,
                payments,
                issuerName: user?.fullName,
                issuerRole: user?.role ? user.role.replace(/_/g, ' ').toUpperCase() : undefined,
              }).catch((err) =>
                toast((err as Error).message || 'Could not download invoice PDF.', 'error')
              );
            }}
            className="inline-flex items-center gap-1.5 rounded-lg bg-sky-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-sky-700 cursor-pointer"
          >
            <Download className="h-3.5 w-3.5" />
            Download PDF
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-border px-3 py-2 text-xs font-medium hover:bg-muted cursor-pointer"
          >
            <Printer className="h-3.5 w-3.5" />
            Print Invoice
          </button>
        </div>
      </div>

      {/* Printable Invoice Body */}
      <div className="rounded-xl border border-border bg-card overflow-hidden">
        <div className="flex flex-col gap-4 border-b border-sky-200 bg-sky-50/70 p-6 dark:border-sky-900/60 dark:bg-sky-950/30 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <div className="flex items-center gap-2 text-sky-700 dark:text-sky-400 font-bold text-base">
              <Droplets className="h-5 w-5" />
              {activeBusiness?.name}
            </div>
            <p className="mt-1 text-xs text-muted-foreground">
              Sachet Water Sales Invoice · {meta.channel}
            </p>
            {meta.deliveryAddress && (
              <p className="mt-0.5 text-xs text-foreground">Delivery Address: {meta.deliveryAddress}</p>
            )}
          </div>
          <div className="text-left sm:text-right text-xs space-y-1">
            <div className="text-lg font-bold tabular-nums text-foreground">{inv.invoiceNumber}</div>
            <div>Date: {formatDate(inv.issueDate)}</div>
            <div>Due: {formatDate(inv.dueDate)}</div>
            <span
              className={`inline-flex rounded-md border px-2 py-0.5 text-[11px] font-semibold capitalize ${invoiceStatusTone(inv.status)}`}
            >
              {inv.status.replace(/_/g, ' ')}
            </span>
          </div>
        </div>

        <div className="p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <div>
              <div className="font-semibold uppercase tracking-wide text-muted-foreground">Bill To</div>
              <div className="mt-1 text-sm font-bold text-foreground">{inv.customerName}</div>
            </div>
            {inv.deliveryDate && (
              <div className="text-muted-foreground">Delivery Date: {formatDate(inv.deliveryDate)}</div>
            )}
          </div>

          <div className="overflow-x-auto rounded-lg border border-border">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-border bg-muted/40 text-[11px] font-semibold uppercase text-muted-foreground">
                <tr>
                  <th className="px-4 py-3">Product / Charge</th>
                  <th className="px-4 py-3 text-right">Qty (Bags)</th>
                  <th className="px-4 py-3 text-right">Unit Price</th>
                  <th className="px-4 py-3 text-right">Discount</th>
                  <th className="px-4 py-3 text-right">Amount</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {inv.lines.map((l, idx) => (
                  <tr key={idx}>
                    <td className="px-4 py-3 font-medium text-foreground">{l.description}</td>
                    <td className="px-4 py-3 text-right tabular-nums">{l.quantity}</td>
                    <td className="px-4 py-3 text-right tabular-nums">{formatMoney(l.unitPrice, currency)}</td>
                    <td className="px-4 py-3 text-right tabular-nums text-muted-foreground">
                      {l.discount ? formatMoney(l.discount, currency) : '—'}
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums font-semibold">
                      {formatMoney(l.total, currency)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
            <div className="text-xs text-muted-foreground max-w-md">
              {meta.cleanNotes && (
                <>
                  <div className="font-semibold text-foreground mb-1">Notes</div>
                  <p>{meta.cleanNotes}</p>
                </>
              )}
            </div>
            <div className="w-full sm:w-64 space-y-1.5 text-xs">
              <div className="flex justify-between">
                <span className="text-muted-foreground">Total Bags</span>
                <span className="tabular-nums font-medium">{totalBagsOnDoc(inv.lines).toLocaleString()}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">Invoice Total</span>
                <span className="tabular-nums font-semibold">{formatMoney(inv.total, currency)}</span>
              </div>
              {Number(inv.creditApplied || 0) > 0 && (
                <div className="flex justify-between text-sky-700 dark:text-sky-400">
                  <span>Account Credit Applied</span>
                  <span className="tabular-nums">-{formatMoney(inv.creditApplied || 0, currency)}</span>
                </div>
              )}
              <div className="flex justify-between text-emerald-700 dark:text-emerald-400">
                <span>Total Received</span>
                <span className="tabular-nums font-semibold">{formatMoney(inv.paidAmount, currency)}</span>
              </div>
              <div className="flex justify-between border-t border-border pt-2 text-sm font-bold">
                <span>Outstanding Balance</span>
                <span className={`tabular-nums ${balance > 0.01 ? 'text-rose-700 dark:text-rose-400' : 'text-emerald-700 dark:text-emerald-400'}`}>
                  {formatMoney(balance, currency)}
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Multi-Payment History */}
      <div className="rounded-xl border border-border bg-card overflow-hidden">
        <div className="flex items-center justify-between border-b border-border px-4 py-3">
          <h2 className="text-sm font-semibold text-foreground">
            Payment Receipts ({payments.length})
          </h2>
          <span className="text-xs text-muted-foreground">
            Supports Cash, Mobile Money, Bank Transfer &amp; Card split payments
          </span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-border bg-muted/40 text-[11px] font-semibold uppercase text-muted-foreground">
              <tr>
                <th className="px-4 py-2.5">Receipt #</th>
                <th className="px-4 py-2.5">Date</th>
                <th className="px-4 py-2.5">Method</th>
                <th className="px-4 py-2.5">Reference</th>
                <th className="px-4 py-2.5 text-right">Amount</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {payments.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-4 py-6 text-center text-muted-foreground">
                    No payments recorded yet.
                  </td>
                </tr>
              ) : (
                payments.map((p) => (
                  <tr key={p.id}>
                    <td className="px-4 py-2.5 font-medium tabular-nums">{p.receiptNumber}</td>
                    <td className="px-4 py-2.5 tabular-nums text-muted-foreground">
                      {formatDate(p.paymentDate)}
                    </td>
                    <td className="px-4 py-2.5">{methodLabel(p.method)}</td>
                    <td className="px-4 py-2.5 text-muted-foreground">{p.reference || '—'}</td>
                    <td className="px-4 py-2.5 text-right tabular-nums font-semibold text-emerald-700 dark:text-emerald-400">
                      {formatMoney(p.amount, currency)}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Split Payment Modal */}
      {payModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs">
          <form
            onSubmit={handleRecordPayment}
            className="w-full max-w-md rounded-2xl border border-border bg-card shadow-xl overflow-hidden"
          >
            <div className="flex items-center justify-between border-b border-border px-5 py-4">
              <h2 className="text-base font-semibold text-foreground">Record Payment Receipt</h2>
              <button
                type="button"
                onClick={() => setPayModal(false)}
                className="rounded-lg p-1 text-muted-foreground hover:bg-muted cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="space-y-3 p-5 text-xs">
              <div className="rounded-lg bg-muted/40 px-3 py-2 flex justify-between">
                <span>Remaining Balance Due</span>
                <span className="font-bold tabular-nums">{formatMoney(balance, currency)}</span>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <label className="block space-y-1">
                  <span className="font-medium">Amount ({currency}) *</span>
                  <input
                    type="number"
                    required
                    min="0.01"
                    step="0.01"
                    value={payAmount}
                    onChange={(e) => setPayAmount(e.target.value)}
                    className="w-full rounded-lg border border-border bg-background px-3 py-2 tabular-nums"
                  />
                </label>
                <label className="block space-y-1">
                  <span className="font-medium">Payment Date</span>
                  <input
                    type="date"
                    value={payDate}
                    onChange={(e) => setPayDate(e.target.value)}
                    className="w-full rounded-lg border border-border bg-background px-3 py-2 tabular-nums"
                  />
                </label>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <label className="block space-y-1">
                  <span className="font-medium">Method</span>
                  <select
                    value={payMethod}
                    onChange={(e) =>
                      setPayMethod(e.target.value as 'cash' | 'mobile_money' | 'bank_transfer' | 'card')
                    }
                    className="w-full rounded-lg border border-border bg-background px-3 py-2"
                  >
                    <option value="cash">Cash</option>
                    <option value="mobile_money">Mobile Money</option>
                    <option value="bank_transfer">Bank Transfer</option>
                    <option value="card">Card</option>
                  </select>
                </label>
                <label className="block space-y-1">
                  <span className="font-medium">Account</span>
                  <select
                    value={payAccountId}
                    onChange={(e) => setPayAccountId(e.target.value)}
                    className="w-full rounded-lg border border-border bg-background px-3 py-2"
                  >
                    {moneyAccounts.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.name} ({a.kind.toUpperCase()})
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              <label className="block space-y-1">
                <span className="font-medium">Reference / MoMo ID</span>
                <input
                  value={payRef}
                  onChange={(e) => setPayRef(e.target.value)}
                  placeholder="Optional transaction ref"
                  className="w-full rounded-lg border border-border bg-background px-3 py-2"
                />
              </label>
              <label className="block space-y-1">
                <span className="font-medium">Notes</span>
                <input
                  value={payNotes}
                  onChange={(e) => setPayNotes(e.target.value)}
                  placeholder="Optional note"
                  className="w-full rounded-lg border border-border bg-background px-3 py-2"
                />
              </label>
            </div>
            <div className="flex justify-end gap-2 border-t border-border px-5 py-3">
              <button
                type="button"
                onClick={() => setPayModal(false)}
                className="rounded-lg border border-border px-3.5 py-2 hover:bg-muted cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={busy}
                className="rounded-lg bg-emerald-600 px-4 py-2 font-semibold text-white hover:bg-emerald-700 disabled:opacity-60 cursor-pointer"
              >
                {busy ? 'Recording...' : 'Save Payment'}
              </button>
            </div>
          </form>
        </div>
      )}
      <ConfirmDialog
        open={voidOpen}
        title="Void Invoice"
        message={`Void invoice ${inv?.invoiceNumber || ''}? Finished goods bags will be restored.`}
        confirmLabel="Void Invoice"
        busy={busy}
        onConfirm={() => void confirmVoid()}
        onCancel={() => !busy && setVoidOpen(false)}
      />
    </div>
  );
}

/* ============================================================================
   7. WATER PAYMENTS (/sales/payments)
   ============================================================================ */
export function WaterPaymentsPage() {
  const { workspace, activeBusiness, navigate } = useApp();
  const bizId = activeBusiness?.id || '';
  const currency = activeBusiness?.currency || 'GHS';

  const payments = useMemo(
    () =>
      (workspace?.payments || [])
        .filter((p) => p.businessId === bizId)
        .sort((a, b) => (b.paymentDate || '').localeCompare(a.paymentDate || '')),
    [workspace?.payments, bizId]
  );

  const [search, setSearch] = useState('');
  const [methodFilter, setMethodFilter] = useState('all');

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return payments.filter((p) => {
      if (methodFilter !== 'all' && p.method !== methodFilter) return false;
      if (!q) return true;
      return `${p.receiptNumber} ${p.invoiceNumber} ${p.customerName} ${p.reference || ''}`
        .toLowerCase()
        .includes(q);
    });
  }, [payments, search, methodFilter]);

  const totals = useMemo(() => {
    let cash = 0;
    let momo = 0;
    let bank = 0;
    for (const p of payments) {
      if (p.method === 'cash') cash += Number(p.amount || 0);
      else if (p.method === 'mobile_money') momo += Number(p.amount || 0);
      else bank += Number(p.amount || 0);
    }
    return { cash: round2(cash), momo: round2(momo), bank: round2(bank), all: round2(cash + momo + bank) };
  }, [payments]);

  return (
    <div className="space-y-6">
      <div>
        <div className="flex items-center gap-1.5 text-xs font-medium text-sky-700 dark:text-sky-400">
          <Receipt className="h-3.5 w-3.5" />
          Sachet Water Production &amp; Distribution
        </div>
        <h1 className="text-2xl font-bold tracking-tight text-foreground">Water Sales Payments</h1>
        <p className="text-sm text-muted-foreground">
          All cash, Mobile Money, and bank transfer receipts collected for sachet water sales.
        </p>
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rounded-xl border border-border bg-card p-4">
          <p className="text-xs text-muted-foreground">Total Received</p>
          <p className="mt-1 text-xl font-bold tabular-nums text-foreground">{formatMoney(totals.all, currency)}</p>
        </div>
        <div className="rounded-xl border border-border bg-card p-4">
          <p className="text-xs text-muted-foreground">Cash</p>
          <p className="mt-1 text-xl font-bold tabular-nums text-emerald-700 dark:text-emerald-400">{formatMoney(totals.cash, currency)}</p>
        </div>
        <div className="rounded-xl border border-border bg-card p-4">
          <p className="text-xs text-muted-foreground">Mobile Money</p>
          <p className="mt-1 text-xl font-bold tabular-nums text-amber-700 dark:text-amber-400">{formatMoney(totals.momo, currency)}</p>
        </div>
        <div className="rounded-xl border border-border bg-card p-4">
          <p className="text-xs text-muted-foreground">Bank / Card</p>
          <p className="mt-1 text-xl font-bold tabular-nums text-sky-700 dark:text-sky-400">{formatMoney(totals.bank, currency)}</p>
        </div>
      </div>

      <div className="rounded-xl border border-border bg-card overflow-hidden">
        <div className="flex flex-col gap-3 border-b border-border p-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="relative flex-1 max-w-sm">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search receipt #, invoice #, buyer..."
              className="w-full rounded-lg border border-border bg-background py-2 pl-9 pr-3 text-xs focus:border-sky-500 focus:outline-none"
            />
          </div>
          <select
            value={methodFilter}
            onChange={(e) => setMethodFilter(e.target.value)}
            className="rounded-lg border border-border bg-background px-3 py-2 text-xs"
          >
            <option value="all">All Payment Methods</option>
            <option value="cash">Cash</option>
            <option value="mobile_money">Mobile Money</option>
            <option value="bank_transfer">Bank Transfer</option>
            <option value="card">Card</option>
          </select>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-border bg-muted/40 text-[11px] font-semibold uppercase text-muted-foreground">
              <tr>
                <th className="px-4 py-3">Receipt #</th>
                <th className="px-4 py-3">Date</th>
                <th className="px-4 py-3">Invoice #</th>
                <th className="px-4 py-3">Buyer</th>
                <th className="px-4 py-3">Method</th>
                <th className="px-4 py-3">Reference</th>
                <th className="px-4 py-3 text-right">Amount</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-10 text-center text-sm text-muted-foreground">
                    No payments recorded yet.
                  </td>
                </tr>
              ) : (
                filtered.map((p) => (
                  <tr key={p.id} className="hover:bg-muted/20">
                    <td className="px-4 py-3 font-medium tabular-nums">{p.receiptNumber}</td>
                    <td className="px-4 py-3 tabular-nums text-muted-foreground">{formatDate(p.paymentDate)}</td>
                    <td className="px-4 py-3">
                      <button
                        type="button"
                        onClick={() => navigate(`/sales/invoices/${p.invoiceId}`)}
                        className="font-medium text-sky-700 hover:underline dark:text-sky-400 cursor-pointer"
                      >
                        {p.invoiceNumber}
                      </button>
                    </td>
                    <td className="px-4 py-3 text-foreground">{p.customerName}</td>
                    <td className="px-4 py-3">{methodLabel(p.method)}</td>
                    <td className="px-4 py-3 text-muted-foreground">{p.reference || '—'}</td>
                    <td className="px-4 py-3 text-right tabular-nums font-semibold text-emerald-700 dark:text-emerald-400">
                      {formatMoney(p.amount, currency)}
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
   8. WATER CREDIT & DEBTORS (/sales/debtors)
   ============================================================================ */
export function WaterDebtorsPage() {
  const { workspace, activeBusiness, navigate, refreshWorkspace, toast } = useApp();
  const bizId = activeBusiness?.id || '';
  const currency = activeBusiness?.currency || 'GHS';

  const customers = useMemo(
    () => (workspace?.customers || []).filter((c) => c.businessId === bizId),
    [workspace?.customers, bizId]
  );

  const moneyAccounts = useMemo(
    () => (workspace?.moneyAccounts || []).filter((m) => m.businessId === bizId),
    [workspace?.moneyAccounts, bizId]
  );

  const unpaidInvoices = useMemo(
    () =>
      (workspace?.invoices || [])
        .filter((i) => i.businessId === bizId && i.status !== 'draft' && i.status !== 'written_off' && invoiceBalanceDue(i) > 0.01)
        .sort((a, b) => (a.dueDate || '').localeCompare(b.dueDate || '')),
    [workspace?.invoices, bizId]
  );

  const [search, setSearch] = useState('');
  const [expandedKeys, setExpandedKeys] = useState<Record<string, boolean>>({});
  const [collectTarget, setCollectTarget] = useState<{
    customerName: string;
    customer?: Customer;
    invoices: Invoice[];
  } | null>(null);

  const groupedBuyers = useMemo(() => {
    const q = search.trim().toLowerCase();
    const map = new Map<
      string,
      {
        key: string;
        customerId: string;
        customerName: string;
        invoices: Invoice[];
        totalAmount: number;
        totalPaid: number;
        totalOwed: number;
        oldestDue: string;
      }
    >();
    for (const inv of unpaidInvoices) {
      const key = inv.customerId || `name:${inv.customerName.trim().toLowerCase()}`;
      const owed = invoiceBalanceDue(inv);
      const ex = map.get(key);
      if (!ex) {
        map.set(key, {
          key,
          customerId: inv.customerId,
          customerName: inv.customerName,
          invoices: [inv],
          totalAmount: round2(inv.total || 0),
          totalPaid: round2(inv.paidAmount || 0),
          totalOwed: owed,
          oldestDue: inv.dueDate || inv.issueDate || '',
        });
      } else {
        ex.invoices.push(inv);
        ex.totalAmount = round2(ex.totalAmount + Number(inv.total || 0));
        ex.totalPaid = round2(ex.totalPaid + Number(inv.paidAmount || 0));
        ex.totalOwed = round2(ex.totalOwed + owed);
        const d = inv.dueDate || inv.issueDate || '';
        if (d && (!ex.oldestDue || d < ex.oldestDue)) ex.oldestDue = d;
      }
    }
    return Array.from(map.values())
      .map((g) => ({
        ...g,
        invoices: [...g.invoices].sort((a, b) =>
          `${a.dueDate || a.issueDate || ''}|${a.invoiceNumber}`.localeCompare(
            `${b.dueDate || b.issueDate || ''}|${b.invoiceNumber}`
          )
        ),
      }))
      .filter((g) => {
        if (!q) return true;
        return `${g.customerName} ${g.invoices.map((i) => i.invoiceNumber).join(' ')}`
          .toLowerCase()
          .includes(q);
      })
      .sort((a, b) => a.oldestDue.localeCompare(b.oldestDue) || b.totalOwed - a.totalOwed);
  }, [unpaidInvoices, search]);

  const totalReceivables = useMemo(
    () => round2(unpaidInvoices.reduce((s, i) => s + invoiceBalanceDue(i), 0)),
    [unpaidInvoices]
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex items-center gap-1.5 text-xs font-medium text-sky-700 dark:text-sky-400">
            <HandCoins className="h-3.5 w-3.5" />
            Sachet Water Production &amp; Distribution
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-foreground">
            Credit Sales &amp; Debtors
          </h1>
          <p className="text-sm text-muted-foreground">
            Consolidated unpaid balances per buyer. Payments automatically clear multiple unpaid invoices (oldest first).
          </p>
        </div>
        <div className="flex items-center gap-3">
          <div className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search buyer or invoice #..."
              className="rounded-lg border border-border bg-card pl-8 pr-3 py-2 text-xs w-52 focus:border-sky-500 focus:outline-none"
            />
          </div>
          <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-2 text-right dark:border-rose-500/30 dark:bg-rose-950/30">
            <div className="text-[11px] font-medium text-rose-700 dark:text-rose-300">
              Total Outstanding ({groupedBuyers.length} buyer{groupedBuyers.length === 1 ? '' : 's'})
            </div>
            <div className="text-lg font-bold tabular-nums text-rose-700 dark:text-rose-300">
              {formatMoney(totalReceivables, currency)}
            </div>
          </div>
        </div>
      </div>

      <div className="rounded-xl border border-border bg-card overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-border bg-muted/40 text-[11px] font-semibold uppercase text-muted-foreground">
              <tr>
                <th className="px-4 py-3">Invoices</th>
                <th className="px-4 py-3">Buyer</th>
                <th className="px-4 py-3">Oldest Due</th>
                <th className="px-4 py-3 text-right">Total</th>
                <th className="px-4 py-3 text-right">Paid</th>
                <th className="px-4 py-3 text-right">Balance Owed</th>
                <th className="px-4 py-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {groupedBuyers.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-10 text-center text-sm text-emerald-700 dark:text-emerald-400">
                    <CheckCircle2 className="h-5 w-5 mx-auto mb-1" />
                    No outstanding water credit balances!
                  </td>
                </tr>
              ) : (
                groupedBuyers.map((g) => {
                  const cust = customers.find((c) => c.id === g.customerId);
                  const overdue = g.oldestDue && g.oldestDue < todayIso();
                  const isMulti = g.invoices.length > 1;
                  const isExpanded = Boolean(expandedKeys[g.key]);
                  return (
                    <React.Fragment key={g.key}>
                      <tr className="hover:bg-muted/20">
                        <td className="px-4 py-3 align-top">
                          {isMulti ? (
                            <div className="space-y-1">
                              <div className="flex items-center gap-2">
                                <span className="rounded bg-sky-500/10 px-2 py-0.5 text-[10px] font-semibold text-sky-700 dark:text-sky-300">
                                  {g.invoices.length} unpaid invoices
                                </span>
                                <button
                                  type="button"
                                  onClick={() =>
                                    setExpandedKeys((p) => ({ ...p, [g.key]: !p[g.key] }))
                                  }
                                  className="text-[11px] text-muted-foreground underline hover:text-foreground cursor-pointer"
                                >
                                  {isExpanded ? 'Hide' : 'Breakdown'}
                                </button>
                              </div>
                              <div className="font-mono text-[11px] text-sky-700 dark:text-sky-400">
                                {g.invoices.map((i) => i.invoiceNumber).join(', ')}
                              </div>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => navigate(`/sales/invoices/${g.invoices[0].id}`)}
                              className="font-semibold tabular-nums text-sky-700 dark:text-sky-400 hover:underline cursor-pointer"
                            >
                              {g.invoices[0].invoiceNumber}
                            </button>
                          )}
                        </td>
                        <td className="px-4 py-3 align-top">
                          <div className="font-medium text-foreground">{g.customerName}</div>
                          {cust?.phone && <div className="text-[11px] text-muted-foreground">{cust.phone}</div>}
                          {Number(cust?.creditBalance || 0) > 0.01 && (
                            <div className="mt-0.5 inline-flex rounded border border-emerald-500/30 bg-emerald-500/10 px-1.5 py-0.5 text-[10px] font-medium text-emerald-700 dark:text-emerald-300">
                              Credit: {formatMoney(Number(cust?.creditBalance || 0), currency)}
                            </div>
                          )}
                        </td>
                        <td className={`px-4 py-3 align-top tabular-nums ${overdue ? 'font-semibold text-rose-600 dark:text-rose-400' : 'text-muted-foreground'}`}>
                          {formatDate(g.oldestDue)} {overdue ? '(Overdue)' : ''}
                        </td>
                        <td className="px-4 py-3 align-top text-right tabular-nums">{formatMoney(g.totalAmount, currency)}</td>
                        <td className="px-4 py-3 align-top text-right tabular-nums text-emerald-700 dark:text-emerald-400">
                          {formatMoney(g.totalPaid, currency)}
                        </td>
                        <td className="px-4 py-3 align-top text-right tabular-nums font-bold text-rose-700 dark:text-rose-400">
                          {formatMoney(g.totalOwed, currency)}
                        </td>
                        <td className="px-4 py-3 align-top text-right">
                          <button
                            type="button"
                            onClick={() =>
                              setCollectTarget({
                                customerName: g.customerName,
                                customer: cust,
                                invoices: g.invoices,
                              })
                            }
                            className="rounded-md bg-emerald-600 px-2.5 py-1 text-[11px] font-medium text-white hover:bg-emerald-700 cursor-pointer"
                          >
                            Collect
                          </button>
                        </td>
                      </tr>
                      {isMulti && isExpanded && (
                        <tr className="bg-muted/20">
                          <td colSpan={7} className="px-6 py-2.5">
                            <div className="divide-y divide-border rounded-lg border border-border bg-card">
                              {g.invoices.map((inv) => {
                                const meta = parseMetaFromNotes(inv.notes);
                                return (
                                  <div key={inv.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-xs">
                                    <div>
                                      <button
                                        type="button"
                                        onClick={() => navigate(`/sales/invoices/${inv.id}`)}
                                        className="font-mono font-semibold text-sky-700 dark:text-sky-400 hover:underline cursor-pointer"
                                      >
                                        {inv.invoiceNumber}
                                      </button>
                                      <span className="ml-2 text-muted-foreground">{meta.channel}</span>
                                      <span className="ml-2 text-muted-foreground">Due {formatDate(inv.dueDate)}</span>
                                    </div>
                                    <div className="flex items-center gap-3 tabular-nums">
                                      <span className="text-muted-foreground">
                                        Total {formatMoney(inv.total, currency)} · Paid {formatMoney(inv.paidAmount, currency)}
                                      </span>
                                      <span className="font-semibold text-rose-700 dark:text-rose-400">
                                        {formatMoney(invoiceBalanceDue(inv), currency)}
                                      </span>
                                      <button
                                        type="button"
                                        onClick={() => navigate(`/sales/invoices/${inv.id}`)}
                                        className="rounded border border-border px-2 py-0.5 text-[11px] hover:bg-muted cursor-pointer"
                                      >
                                        Open
                                      </button>
                                    </div>
                                  </div>
                                );
                              })}
                            </div>
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      <CollectDebtorPaymentModal
        open={Boolean(collectTarget)}
        onClose={() => setCollectTarget(null)}
        customerName={collectTarget?.customerName || ''}
        customer={collectTarget?.customer}
        invoices={collectTarget?.invoices || []}
        moneyAccounts={moneyAccounts}
        currency={currency}
        toast={toast}
        onSuccess={async (summary) => {
          await refreshWorkspace();
          toast(summary, 'success');
        }}
      />
    </div>
  );
}

/* ============================================================================
   9. BUYER & DISTRIBUTOR STATEMENTS (/sales/statements)
   ============================================================================ */
export function WaterStatementsPage() {
  const { workspace, activeBusiness } = useApp();
  const bizId = activeBusiness?.id || '';
  const currency = activeBusiness?.currency || 'GHS';

  const customers = useMemo(
    () => (workspace?.customers || []).filter((c) => c.businessId === bizId),
    [workspace?.customers, bizId]
  );

  const [customerId, setCustomerId] = useState(customers[0]?.id || '');
  const [customerSearch, setCustomerSearch] = useState('');
  const filteredCustomers = useMemo(() => {
    const q = customerSearch.trim().toLowerCase();
    if (!q) return customers;
    return customers.filter((c) =>
      `${c.name} ${c.phone || ''} ${c.email || ''} ${c.customerType || ''} ${c.id || ''}`
        .toLowerCase()
        .includes(q)
    );
  }, [customers, customerSearch]);
  const selected =
    filteredCustomers.find((c) => c.id === customerId) ||
    customers.find((c) => c.id === customerId) ||
    filteredCustomers[0] ||
    customers[0];

  const rows = useMemo(() => {
    if (!selected) return [];
    const invRows = (workspace?.invoices || [])
      .filter((i) => i.businessId === bizId && i.customerId === selected.id && i.status !== 'draft' && i.status !== 'written_off')
      .map((i) => ({
        date: i.issueDate,
        ref: i.invoiceNumber,
        label: `Water Sale (${totalBagsOnDoc(i.lines)} bags)`,
        debit: Number(i.total || 0),
        credit: 0,
      }));
    const payRows = (workspace?.payments || [])
      .filter((p) => p.businessId === bizId && p.customerId === selected.id)
      .map((p) => ({
        date: p.paymentDate,
        ref: p.receiptNumber,
        label: `Payment (${methodLabel(p.method)})`,
        debit: 0,
        credit: Number(p.amount || 0),
      }));
    let running = 0;
    return [...invRows, ...payRows]
      .sort((a, b) => (a.date || '').localeCompare(b.date || ''))
      .map((r) => {
        running = round2(running + r.debit - r.credit);
        return { ...r, balance: running };
      });
  }, [workspace?.invoices, workspace?.payments, bizId, selected]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex items-center gap-1.5 text-xs font-medium text-sky-700 dark:text-sky-400">
            <FileText className="h-3.5 w-3.5" />
            Sachet Water Production &amp; Distribution
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-foreground">
            Customer &amp; Distributor Statements
          </h1>
        </div>
        <div className="flex flex-wrap items-center gap-2 print:hidden">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (filteredCustomers.length > 0) setCustomerId(filteredCustomers[0].id);
            }}
            className="flex items-center gap-1.5"
          >
            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
              <input
                type="text"
                value={customerSearch}
                onChange={(e) => {
                  const val = e.target.value;
                  setCustomerSearch(val);
                  const q = val.trim().toLowerCase();
                  if (q) {
                    const first = customers.find((c) =>
                      `${c.name} ${c.phone || ''} ${c.email || ''} ${c.customerType || ''} ${c.id || ''}`
                        .toLowerCase()
                        .includes(q)
                    );
                    if (first) setCustomerId(first.id);
                  }
                }}
                placeholder="Search buyer name or phone..."
                className="rounded-lg border border-border bg-card pl-8 pr-7 py-2 text-xs w-52 focus:border-sky-500 focus:outline-none"
              />
              {customerSearch && (
                <button
                  type="button"
                  onClick={() => setCustomerSearch('')}
                  aria-label="Clear buyer search"
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground cursor-pointer"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
            <button
              type="submit"
              className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-card px-3 py-2 text-xs font-medium hover:bg-muted cursor-pointer"
            >
              <Search className="h-3.5 w-3.5" />
              Search
            </button>
          </form>
          <select
            value={selected?.id || ''}
            onChange={(e) => setCustomerId(e.target.value)}
            className="rounded-lg border border-border bg-card px-3 py-2 text-xs"
          >
            {filteredCustomers.length === 0 ? (
              <option value="">No matching buyers</option>
            ) : (
              filteredCustomers.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} ({c.customerType || 'Buyer'})
                </option>
              ))
            )}
          </select>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 rounded-lg bg-sky-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-sky-700 cursor-pointer"
          >
            <Printer className="h-3.5 w-3.5" />
            Print Statement
          </button>
        </div>
      </div>

      <div className="rounded-xl border border-border bg-card overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-border bg-muted/40 text-[11px] font-semibold uppercase text-muted-foreground">
              <tr>
                <th className="px-4 py-3">Date</th>
                <th className="px-4 py-3">Reference</th>
                <th className="px-4 py-3">Description</th>
                <th className="px-4 py-3 text-right">Billed (Debit)</th>
                <th className="px-4 py-3 text-right">Paid (Credit)</th>
                <th className="px-4 py-3 text-right">Running Balance</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {rows.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-10 text-center text-sm text-muted-foreground">
                    No transactions yet for this buyer.
                  </td>
                </tr>
              ) : (
                rows.map((r, i) => (
                  <tr key={i} className="hover:bg-muted/20">
                    <td className="px-4 py-3 tabular-nums text-muted-foreground">{formatDate(r.date)}</td>
                    <td className="px-4 py-3 font-medium tabular-nums">{r.ref}</td>
                    <td className="px-4 py-3 text-foreground">{r.label}</td>
                    <td className="px-4 py-3 text-right tabular-nums">
                      {r.debit > 0 ? formatMoney(r.debit, currency) : '—'}
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums text-emerald-700 dark:text-emerald-400">
                      {r.credit > 0 ? formatMoney(r.credit, currency) : '—'}
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums font-semibold">
                      {formatMoney(r.balance, currency)}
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
   10. WATER CUSTOMER & DISTRIBUTOR MESSAGES (/sales/messages)
   ============================================================================ */
export function WaterMessagesPage() {
  const { workspace, activeBusiness, toast } = useApp();
  const bizId = activeBusiness?.id || '';
  const [audience, setAudience] = useState<'customers' | 'debtors' | 'suppliers' | 'employees'>('customers');
  const [message, setMessage] = useState(
    `Hello from ${activeBusiness?.name || 'our Water Plant'}. Fresh sachet water bags are ready for factory-gate pickup and scheduled delivery today. Call us to place your order.`
  );
  const [busy, setBusy] = useState(false);

  const customers = useMemo(
    () => (workspace?.customers || []).filter((c) => c.businessId === bizId),
    [workspace?.customers, bizId]
  );

  async function handleSend(e: React.FormEvent) {
    e.preventDefault();
    if (!bizId || !message.trim()) return;
    setBusy(true);
    try {
      const res = await api.sendBulkSms(bizId, {
        audiences: [audience],
        scope: 'active_business',
        message: message.trim(),
      });
      toast(res.detail || 'Water SMS broadcast sent.');
    } catch (err) {
      toast((err as Error).message || 'Could not send broadcast SMS.', 'error');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6 max-w-2xl">
      <div>
        <div className="flex items-center gap-1.5 text-xs font-medium text-sky-700 dark:text-sky-400">
          <MessageSquare className="h-3.5 w-3.5" />
          Sachet Water Production &amp; Distribution
        </div>
        <h1 className="text-2xl font-bold tracking-tight text-foreground">
          Buyer &amp; Distributor Alerts
        </h1>
        <p className="text-sm text-muted-foreground">
          Send stock availability, delivery schedules, price updates, or payment reminders to your water buyers ({customers.length} saved).
        </p>
      </div>

      <div className="flex flex-wrap gap-2">
        {[
          {
            label: 'Stock Ready',
            text: `Hello from ${activeBusiness?.name || 'our Water Plant'}. Freshly produced 500ml sachet water bags are now available for pickup or delivery. Contact us to book bags.`,
          },
          {
            label: 'Out for Delivery',
            text: `Your sachet water order from ${activeBusiness?.name || 'our Water Plant'} has been dispatched and is on the way. Thank you for buying from us!`,
          },
          {
            label: 'Credit Reminder',
            text: `Friendly reminder from ${activeBusiness?.name || 'our Water Plant'}: kindly settle your outstanding sachet water balance via Cash, MoMo, or Bank Transfer. Thank you.`,
          },
        ].map((tpl) => (
          <button
            key={tpl.label}
            type="button"
            onClick={() => setMessage(tpl.text)}
            className="rounded-lg border border-border bg-card px-3 py-1.5 text-xs font-medium hover:bg-muted cursor-pointer"
          >
            {tpl.label}
          </button>
        ))}
      </div>

      <form onSubmit={handleSend} className="rounded-xl border border-border bg-card p-5 space-y-4 text-xs">
        <label className="block space-y-1">
          <span className="font-medium">Recipients</span>
          <select
            value={audience}
            onChange={(e) =>
              setAudience(
                e.target.value as 'customers' | 'debtors' | 'suppliers' | 'employees'
              )
            }
            className="w-full rounded-lg border border-border bg-background px-3 py-2"
          >
            <option value="customers">All Water Buyers &amp; Distributors</option>
            <option value="debtors">Only Buyers with Unpaid Credit</option>
            <option value="suppliers">Raw Material Suppliers</option>
            <option value="employees">Plant Staff &amp; Drivers</option>
          </select>
        </label>
        <label className="block space-y-1">
          <span className="font-medium">SMS Message</span>
          <textarea
            rows={4}
            required
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            className="w-full rounded-lg border border-border bg-background px-3 py-2"
          />
        </label>
        <div className="flex justify-end">
          <button
            type="submit"
            disabled={busy}
            className="inline-flex items-center gap-1.5 rounded-lg bg-sky-600 px-4 py-2 font-semibold text-white hover:bg-sky-700 disabled:opacity-60 cursor-pointer"
          >
            <Send className="h-3.5 w-3.5" />
            {busy ? 'Sending...' : 'Send Broadcast SMS'}
          </button>
        </div>
      </form>
    </div>
  );
}
