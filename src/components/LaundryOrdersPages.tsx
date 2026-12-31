import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRightLeft,
  CheckCircle2,
  CreditCard,
  Download,
  FileSpreadsheet,
  FileText,
  HandCoins,
  MessageSquare,
  Pencil,
  Plus,
  Printer,
  Receipt,
  RefreshCw,
  Search,
  Send,
  Shirt,
  Tag,
  Trash2,
  Wallet,
  X,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { api } from '../lib/api';
import { formatDate, formatMoney } from '../lib/format';
import { CollectDebtorPaymentModal } from './CollectDebtorPaymentModal';
import {
  downloadBrandedInvoicePdf,
  downloadBrandedQuotationPdf,
} from '../lib/invoicePdf';
import {
  LAUNDRY_CARE_TAGS,
  LAUNDRY_ORDER_STATUSES,
  LAUNDRY_SERVICE_CATEGORIES,
  LAUNDRY_SMS_TEMPLATES,
  statusBadgeTone,
} from '../lib/laundryConfig';
import type {
  BulkSmsAudienceGroup,
  CatalogItem,
  Customer,
  Invoice,
  InvoiceLine,
  Quotation,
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

function writtenOffRemaining(inv: Invoice): number {
  if (inv.status !== 'written_off') return 0;
  const orig = Number(inv.writtenOffAmount || 0);
  const rec = Number(inv.recoveredAmount || 0);
  return Math.max(0, round2(orig - rec));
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

function computeGraEstimate(
  netBase: number,
  taxSettings?: {
    leviesEnabled?: boolean;
    nhilRate?: number;
    getfundRate?: number;
    covidRate?: number;
    vatEnabled?: boolean;
    vatRate?: number;
  }
) {
  const leviesOn = Boolean(taxSettings?.leviesEnabled);
  const vatOn = Boolean(taxSettings?.vatEnabled);
  const nhil = leviesOn ? round2(netBase * ((taxSettings?.nhilRate ?? 2.5) / 100)) : 0;
  const getfund = leviesOn ? round2(netBase * ((taxSettings?.getfundRate ?? 2.5) / 100)) : 0;
  const covid = leviesOn ? round2(netBase * ((taxSettings?.covidRate ?? 1.0) / 100)) : 0;
  const vatBase = round2(netBase + nhil + getfund + covid);
  const vat = vatOn ? round2(vatBase * ((taxSettings?.vatRate ?? 15) / 100)) : 0;
  const totalTax = round2(nhil + getfund + covid + vat);
  return { leviesOn, vatOn, nhil, getfund, covid, vat, totalTax };
}

interface DraftLine {
  key: string;
  itemId: string | null;
  mode: 'catalog' | 'free_text';
  description: string;
  quantity: string;
  unitPrice: string;
  discount: string;
  unit?: string;
}

function makeEmptyLine(): DraftLine {
  return {
    key: `ln-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    itemId: null,
    mode: 'free_text',
    description: '',
    quantity: '1',
    unitPrice: '',
    discount: '0',
  };
}

function lineNet(ln: DraftLine): { gross: number; disc: number; total: number } {
  const qty = Math.max(0, Number(ln.quantity) || 0);
  const price = Math.max(0, Number(ln.unitPrice) || 0);
  const gross = round2(qty * price);
  const disc = Math.min(gross, Math.max(0, Number(ln.discount) || 0));
  return { gross, disc, total: round2(gross - disc) };
}

function linesToPayload(lines: DraftLine[]) {
  return lines
    .filter((ln) => ln.description.trim() && Number(ln.quantity) > 0 && Number(ln.unitPrice) >= 0)
    .map((ln) => {
      const { disc, total } = lineNet(ln);
      return {
        itemId: ln.itemId,
        mode: ln.mode,
        description: ln.description.trim(),
        quantity: Number(ln.quantity),
        unitPrice: Number(ln.unitPrice),
        discount: disc,
        taxRate: 0,
        total,
      };
    });
}

function linesFromExisting(existing: InvoiceLine[]): DraftLine[] {
  if (!existing || existing.length === 0) return [makeEmptyLine()];
  return existing.map((ln, idx) => ({
    key: `ln-${idx}-${Math.random().toString(36).slice(2, 6)}`,
    itemId: ln.itemId || null,
    mode: ln.itemId ? 'catalog' : 'free_text',
    description: ln.description || '',
    quantity: String(ln.quantity ?? 1),
    unitPrice: String(ln.unitPrice ?? 0),
    discount: String(ln.discount ?? 0),
  }));
}

function toggleCareTag(notes: string, tag: string): string {
  const parts = notes
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  const idx = parts.findIndex((p) => p.toLowerCase() === tag.toLowerCase());
  if (idx >= 0) {
    parts.splice(idx, 1);
  } else {
    parts.push(tag);
  }
  return parts.join(', ');
}

function hasCareTag(notes: string, tag: string): boolean {
  return notes
    .split(',')
    .map((s) => s.trim().toLowerCase())
    .includes(tag.toLowerCase());
}

/* Shared inline line-item picker for both Quotes & Order Tickets */
function LaundryLineItemsEditor({
  lines,
  setLines,
  items,
  currency,
}: {
  lines: DraftLine[];
  setLines: React.Dispatch<React.SetStateAction<DraftLine[]>>;
  items: CatalogItem[];
  currency: string;
}) {
  const [catFilter, setCatFilter] = useState('all');
  const [pickerSearch, setPickerSearch] = useState('');

  const availableCategories = useMemo(() => {
    const s = new Set<string>(LAUNDRY_SERVICE_CATEGORIES as unknown as string[]);
    for (const it of items) {
      if (it.category) s.add(it.category);
    }
    return Array.from(s);
  }, [items]);

  const pickerItems = useMemo(() => {
    const q = pickerSearch.trim().toLowerCase();
    return items.filter((it) => {
      if (it.status === 'inactive') return false;
      if (catFilter !== 'all' && (it.category || '') !== catFilter) return false;
      if (!q) return true;
      return `${it.name} ${it.code} ${it.category || ''} ${it.unit}`.toLowerCase().includes(q);
    });
  }, [items, catFilter, pickerSearch]);

  function addCatalogItem(it: CatalogItem) {
    setLines((prev) => {
      const existingIdx = prev.findIndex((l) => l.itemId === it.id);
      if (existingIdx >= 0) {
        return prev.map((l, i) =>
          i === existingIdx ? { ...l, quantity: String((Number(l.quantity) || 0) + 1) } : l
        );
      }
      const nextLine: DraftLine = {
        key: `ln-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        itemId: it.id,
        mode: 'catalog',
        description: `${it.name} (${it.unit})`,
        quantity: '1',
        unitPrice: String(it.unitPrice ?? 0),
        discount: '0',
        unit: it.unit,
      };
      const cleaned = prev.length === 1 && !prev[0].description.trim() && !prev[0].unitPrice ? [] : prev;
      return [...cleaned, nextLine];
    });
  }

  function updateLine(key: string, patch: Partial<DraftLine>) {
    setLines((prev) => prev.map((l) => (l.key === key ? { ...l, ...patch } : l)));
  }

  function removeLine(key: string) {
    setLines((prev) => {
      const next = prev.filter((l) => l.key !== key);
      return next.length > 0 ? next : [makeEmptyLine()];
    });
  }

  return (
    <div className="space-y-4">
      {/* Quick catalog picker */}
      <div className="rounded-xl border border-border bg-muted/30 p-3.5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs font-semibold text-foreground">
            <Shirt className="size-4 text-primary" />
            Quick-add Laundry Service or Garment Rate
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={catFilter}
              onChange={(e) => setCatFilter(e.target.value)}
              className="rounded-lg border border-border bg-background px-2.5 py-1.5 text-xs text-foreground"
            >
              <option value="all">All Categories</option>
              {availableCategories.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
              <input
                type="text"
                value={pickerSearch}
                onChange={(e) => setPickerSearch(e.target.value)}
                placeholder="Search service..."
                className="w-44 rounded-lg border border-border bg-background pl-8 pr-2.5 py-1.5 text-xs text-foreground"
              />
            </div>
          </div>
        </div>

        {pickerItems.length === 0 ? (
          <p className="text-xs text-muted-foreground py-2">
            No matching services found. Use &ldquo;Add Custom Line&rdquo; below or load standard laundry rates under Laundry Services &amp; Rates.
          </p>
        ) : (
          <div className="grid max-h-44 grid-cols-1 gap-2 overflow-y-auto pr-1 sm:grid-cols-2 lg:grid-cols-3">
            {pickerItems.slice(0, 30).map((it) => (
              <button
                key={it.id}
                type="button"
                onClick={() => addCatalogItem(it)}
                className="flex items-center justify-between gap-2 rounded-lg border border-border bg-card px-3 py-2 text-left text-xs transition hover:border-primary/50 hover:bg-primary/5 cursor-pointer"
              >
                <div className="min-w-0">
                  <div className="truncate font-medium text-foreground">{it.name}</div>
                  <div className="text-[11px] text-muted-foreground">
                    {it.category || 'Laundry'} · per {it.unit}
                  </div>
                </div>
                <span className="shrink-0 font-semibold text-primary">
                  {formatMoney(it.unitPrice, currency)}
                </span>
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Editable lines table */}
      <div className="overflow-x-auto rounded-xl border border-border bg-card">
        <table className="w-full text-left text-xs">
          <thead className="border-b border-border bg-muted/40 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
            <tr>
              <th className="px-3 py-2.5 min-w-[210px]">Garment / Service Description</th>
              <th className="px-2 py-2.5 w-24 text-right">Qty / Kg</th>
              <th className="px-2 py-2.5 w-28 text-right">Rate ({currency})</th>
              <th className="px-2 py-2.5 w-24 text-right">Discount</th>
              <th className="px-3 py-2.5 w-28 text-right">Line Total</th>
              <th className="px-2 py-2.5 w-10" />
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {lines.map((ln) => {
              const { total } = lineNet(ln);
              return (
                <tr key={ln.key} className="hover:bg-muted/20">
                  <td className="px-3 py-2">
                    <input
                      type="text"
                      value={ln.description}
                      onChange={(e) => updateLine(ln.key, { description: e.target.value })}
                      placeholder="e.g., 2-Piece Suit — Dry Clean or Wash & Fold (kg)"
                      className="w-full rounded-md border border-border bg-background px-2.5 py-1.5 text-xs text-foreground focus:border-primary focus:outline-none"
                    />
                  </td>
                  <td className="px-2 py-2">
                    <input
                      type="number"
                      min="0"
                      step="0.1"
                      value={ln.quantity}
                      onChange={(e) => updateLine(ln.key, { quantity: e.target.value })}
                      className="w-full rounded-md border border-border bg-background px-2 py-1.5 text-right text-xs text-foreground focus:border-primary focus:outline-none"
                    />
                  </td>
                  <td className="px-2 py-2">
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      value={ln.unitPrice}
                      onChange={(e) => updateLine(ln.key, { unitPrice: e.target.value })}
                      placeholder="0.00"
                      className="w-full rounded-md border border-border bg-background px-2 py-1.5 text-right text-xs text-foreground focus:border-primary focus:outline-none"
                    />
                  </td>
                  <td className="px-2 py-2">
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      value={ln.discount}
                      onChange={(e) => updateLine(ln.key, { discount: e.target.value })}
                      className="w-full rounded-md border border-border bg-background px-2 py-1.5 text-right text-xs text-foreground focus:border-primary focus:outline-none"
                    />
                  </td>
                  <td className="px-3 py-2 text-right font-semibold text-foreground whitespace-nowrap">
                    {formatMoney(total, currency)}
                  </td>
                  <td className="px-2 py-2 text-center">
                    <button
                      type="button"
                      onClick={() => removeLine(ln.key)}
                      title="Remove line"
                      className="rounded-md p-1 text-muted-foreground hover:bg-destructive/10 hover:text-destructive cursor-pointer"
                    >
                      <Trash2 className="size-3.5" />
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        <div className="border-t border-border bg-muted/20 px-3 py-2 flex items-center justify-between">
          <button
            type="button"
            onClick={() => setLines((prev) => [...prev, makeEmptyLine()])}
            className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-card px-2.5 py-1.5 text-xs font-medium text-foreground hover:bg-muted cursor-pointer"
          >
            <Plus className="size-3.5" />
            Add Custom Line
          </button>
          <span className="text-[11px] text-muted-foreground">
            Supports fractional kg weights (e.g. 3.5 kg) and per-piece counts
          </span>
        </div>
      </div>
    </div>
  );
}

/* Shared Care-Tag selector */
function CareTagsPicker({ notes, onChange }: { notes: string; onChange: (next: string) => void }) {
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-1.5">
        {LAUNDRY_CARE_TAGS.map((tag) => {
          const active = hasCareTag(notes, tag);
          return (
            <button
              key={tag}
              type="button"
              onClick={() => onChange(toggleCareTag(notes, tag))}
              className={`rounded-full border px-2.5 py-1 text-[11px] font-medium transition cursor-pointer ${
                active
                  ? 'border-primary bg-primary text-primary-foreground'
                  : 'border-border bg-background text-muted-foreground hover:border-primary/40 hover:text-foreground'
              }`}
            >
              {active ? '✓ ' : '+ '}
              {tag}
            </button>
          );
        })}
      </div>
      <textarea
        rows={2}
        value={notes}
        onChange={(e) => onChange(e.target.value)}
        placeholder="Care tags, stain locations, hanger instructions, pickup/delivery landmark..."
        className="w-full rounded-lg border border-border bg-background px-3 py-2 text-xs text-foreground focus:border-primary focus:outline-none"
      />
    </div>
  );
}

/* Shared Record Payment Modal (supports regular payments & written-off recovery) */
function LaundryPaymentModal({
  invoice,
  mode,
  onClose,
  onDone,
}: {
  invoice: Invoice;
  mode: 'payment' | 'recovery';
  onClose: () => void;
  onDone: () => Promise<void>;
}) {
  const { workspace, activeBusiness, toast } = useApp();
  const bizId = activeBusiness?.id || invoice.businessId;
  const currency = activeBusiness?.currency || 'GHS';
  const moneyAccounts = useMemo(
    () => (workspace?.moneyAccounts || []).filter((m) => m.businessId === bizId && m.status !== 'inactive'),
    [workspace?.moneyAccounts, bizId]
  );

  const balanceDue = mode === 'recovery' ? writtenOffRemaining(invoice) : invoiceBalanceDue(invoice);
  const [amount, setAmount] = useState(balanceDue > 0 ? balanceDue.toFixed(2) : '');
  const [method, setMethod] = useState<'cash' | 'mobile_money' | 'bank_transfer' | 'card'>('cash');
  const [moneyAccountId, setMoneyAccountId] = useState<string>(() => {
    const cashAcc = moneyAccounts.find((m) => m.kind === 'cash');
    return cashAcc?.id || moneyAccounts[0]?.id || '';
  });
  const [paymentDate, setPaymentDate] = useState(todayIso());
  const [reference, setReference] = useState('');
  const [notes, setNotes] = useState('');
  const [busy, setBusy] = useState(false);

  const numericAmount = Math.max(0, Number(amount) || 0);
  const overpayment = round2(Math.max(0, numericAmount - balanceDue));

  function handleMethodChange(nextMethod: 'cash' | 'mobile_money' | 'bank_transfer' | 'card') {
    setMethod(nextMethod);
    const kind = nextMethod === 'cash' ? 'cash' : nextMethod === 'mobile_money' ? 'momo' : 'bank';
    const match = moneyAccounts.find((m) => m.kind === kind);
    if (match) setMoneyAccountId(match.id);
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (numericAmount <= 0) {
      toast('Enter a payment amount greater than zero.', 'error');
      return;
    }
    setBusy(true);
    try {
      if (mode === 'recovery') {
        const res = await api.recordWrittenOffRecovery(invoice.id, {
          amount: numericAmount,
          method,
          moneyAccountId: moneyAccountId || undefined,
          reference: reference.trim() || undefined,
          paymentDate,
          notes: notes.trim() || undefined,
        });
        toast(
          res.creditedAmount > 0.01
            ? `Recovery recorded! Excess ${formatMoney(res.creditedAmount, currency)} credited to ${invoice.customerName}.`
            : `Written-off debt recovery of ${formatMoney(res.appliedAmount, currency)} recorded.`,
          'success'
        );
      } else {
        const res = await api.recordPayment({
          invoiceId: invoice.id,
          amount: numericAmount,
          method,
          moneyAccountId: moneyAccountId || undefined,
          reference: reference.trim() || undefined,
          paymentDate,
          notes: notes.trim() || undefined,
        });
        toast(
          res.creditedAmount && res.creditedAmount > 0.01
            ? `Payment recorded! Excess ${formatMoney(res.creditedAmount, currency)} credited to ${invoice.customerName}'s account.`
            : `Payment of ${formatMoney(numericAmount, currency)} recorded for ${invoice.invoiceNumber}.`,
          'success'
        );
      }
      await onDone();
      onClose();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Failed to record payment.', 'error');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs">
      <div className="w-full max-w-md rounded-2xl border border-border bg-card shadow-xl">
        <div className="flex items-center justify-between border-b border-border px-5 py-4">
          <div>
            <h2 className="text-base font-bold text-foreground">
              {mode === 'recovery' ? 'Recover Written-Off Debt' : 'Record Laundry Payment'}
            </h2>
            <p className="text-xs text-muted-foreground">
              {invoice.invoiceNumber}
              {invoice.jobReference ? ` · Tag ${invoice.jobReference}` : ''} · {invoice.customerName}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-muted-foreground hover:bg-muted cursor-pointer"
          >
            <X className="size-4" />
          </button>
        </div>

        <form onSubmit={submit} className="space-y-4 p-5">
          <div className="rounded-xl border border-border bg-muted/40 p-3 flex items-center justify-between text-xs">
            <span className="text-muted-foreground">
              {mode === 'recovery' ? 'Written-off balance remaining' : 'Balance due on order'}
            </span>
            <span className="text-sm font-bold text-foreground">{formatMoney(balanceDue, currency)}</span>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-xs font-medium text-foreground">Amount ({currency})</label>
              <input
                type="number"
                step="0.01"
                min="0.01"
                required
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm font-semibold text-foreground focus:border-primary focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-foreground">Payment Date</label>
              <input
                type="date"
                required
                value={paymentDate}
                onChange={(e) => setPaymentDate(e.target.value)}
                className="w-full rounded-lg border border-border bg-background px-3 py-2 text-xs text-foreground focus:border-primary focus:outline-none"
              />
            </div>
          </div>

          {overpayment > 0.01 && (
            <div className="flex items-start gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3 text-xs text-emerald-800 dark:text-emerald-200">
              <CheckCircle2 className="mt-0.5 size-4 shrink-0" />
              <div>
                <strong>Overpayment detected:</strong> {formatMoney(overpayment, currency)} above the bill will automatically be credited to{' '}
                <strong>{invoice.customerName}</strong>&rsquo;s account and deducted on their next laundry order.
              </div>
            </div>
          )}

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-xs font-medium text-foreground">Method</label>
              <select
                value={method}
                onChange={(e) =>
                  handleMethodChange(e.target.value as 'cash' | 'mobile_money' | 'bank_transfer' | 'card')
                }
                className="w-full rounded-lg border border-border bg-background px-3 py-2 text-xs text-foreground"
              >
                <option value="cash">Cash</option>
                <option value="mobile_money">Mobile Money</option>
                <option value="bank_transfer">Bank Transfer</option>
                <option value="card">Card</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-foreground">Receiving Account</label>
              <select
                value={moneyAccountId}
                onChange={(e) => setMoneyAccountId(e.target.value)}
                className="w-full rounded-lg border border-border bg-background px-3 py-2 text-xs text-foreground"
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

          <div>
            <label className="mb-1 block text-xs font-medium text-foreground">Reference / MoMo ID (optional)</label>
            <input
              type="text"
              value={reference}
              onChange={(e) => setReference(e.target.value)}
              placeholder="e.g., MoMo transaction ID or receipt ref"
              className="w-full rounded-lg border border-border bg-background px-3 py-2 text-xs text-foreground"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-foreground">Notes (optional)</label>
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Paid on pickup / partial deposit"
              className="w-full rounded-lg border border-border bg-background px-3 py-2 text-xs text-foreground"
            />
          </div>

          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-border px-4 py-2 text-xs font-medium text-foreground hover:bg-muted cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={busy}
              className="rounded-lg bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground hover:opacity-90 disabled:opacity-50 cursor-pointer"
            >
              {busy ? 'Saving...' : mode === 'recovery' ? 'Record Recovery' : 'Save Payment'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

/* ============================================================================
   1. LAUNDRY QUOTATIONS (/sales/quotations)
   ============================================================================ */
export function LaundryQuotationsPage() {
  const { workspace, activeBusiness, navigate, refreshWorkspace, toast } = useApp();
  const bizId = activeBusiness?.id || '';
  const currency = activeBusiness?.currency || 'GHS';

  const quotes = useMemo(
    () => (workspace?.quotations || []).filter((q) => q.businessId === bizId),
    [workspace?.quotations, bizId]
  );

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [busyId, setBusyId] = useState('');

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
      return `${qt.quoteNumber} ${qt.customerName} ${qt.subject || ''} ${qt.jobReference || ''}`
        .toLowerCase()
        .includes(q);
    });
  }, [quotes, bizInvoices, search, statusFilter]);

  const stats = useMemo(() => {
    let pendingVal = 0;
    let converted = 0;
    for (const q of quotes) {
      if (q.status === 'converted' && hasLinkedInvoice(q)) converted += 1;
      if (q.status === 'sent' || q.status === 'draft' || q.status === 'accepted') {
        pendingVal += Number(q.total || 0);
      }
    }
    return { total: quotes.length, converted, pendingVal: round2(pendingVal) };
  }, [quotes, bizInvoices]);

  async function handleConvert(qt: Quotation) {
    setBusyId(qt.id);
    try {
      const inv = await api.convertQuotation(qt.id);
      toast(`Converted ${qt.quoteNumber} into Laundry Order Ticket ${inv.invoiceNumber}.`, 'success');
      await refreshWorkspace();
      navigate(`/sales/invoices/${inv.id}`);
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Failed to convert quotation.', 'error');
    } finally {
      setBusyId('');
    }
  }

  async function handleSms(qt: Quotation) {
    setBusyId(qt.id);
    try {
      const res = await api.sendQuotationSms(qt.id);
      toast(`Quotation link sent via SMS to ${res.recipient}.`, 'success');
      await refreshWorkspace();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not send quotation SMS.', 'error');
    } finally {
      setBusyId('');
    }
  }

  async function handleDelete(qt: Quotation) {
    setBusyId(qt.id);
    try {
      await api.deleteQuotation(qt.id);
      toast(`Deleted ${qt.quoteNumber}.`, 'success');
      await refreshWorkspace();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not delete quotation.', 'error');
    } finally {
      setBusyId('');
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-foreground">Laundry Quotations</h1>
          <p className="text-sm text-muted-foreground">
            Send bulk laundry, hotel linen, corporate uniform, or household estimates and convert approved quotes to drop-off tickets.
          </p>
        </div>
        <button
          type="button"
          onClick={() => navigate('/sales/quotations/new')}
          className="inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground hover:opacity-90 cursor-pointer"
        >
          <Plus className="size-4" />
          New Laundry Quote
        </button>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div className="rounded-xl border border-border bg-card p-4">
          <div className="text-xs font-medium text-muted-foreground">Open Quotes</div>
          <div className="mt-1 text-2xl font-bold text-foreground">{stats.total - stats.converted}</div>
        </div>
        <div className="rounded-xl border border-border bg-card p-4">
          <div className="text-xs font-medium text-muted-foreground">Open Pipeline Value</div>
          <div className="mt-1 text-2xl font-bold text-primary">{formatMoney(stats.pendingVal, currency)}</div>
        </div>
        <button
          type="button"
          onClick={() => navigate('/sales/invoices')}
          className="text-left rounded-xl border border-border bg-card p-4 hover:border-primary/40 hover:bg-muted/20 transition-colors cursor-pointer"
        >
          <div className="text-xs font-medium text-muted-foreground">Moved to Invoices (View →)</div>
          <div className="mt-1 text-2xl font-bold text-emerald-600 dark:text-emerald-400">{stats.converted}</div>
        </button>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search quote #, client, bag tag, or linen summary..."
            className="w-full rounded-lg border border-border bg-card pl-9 pr-3 py-2 text-xs text-foreground"
          />
        </div>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="rounded-lg border border-border bg-card px-3 py-2 text-xs text-foreground"
        >
          <option value="all">All Statuses</option>
          <option value="draft">Draft</option>
          <option value="sent">Sent</option>
          <option value="accepted">Accepted</option>
          <option value="declined">Declined</option>
        </select>
      </div>

      <div className="overflow-x-auto rounded-xl border border-border bg-card">
        <table className="w-full text-left text-xs">
          <thead className="border-b border-border bg-muted/40 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
            <tr>
              <th className="px-4 py-3">Quote #</th>
              <th className="px-4 py-3">Client</th>
              <th className="px-4 py-3">Summary / Ref</th>
              <th className="px-4 py-3">Date</th>
              <th className="px-4 py-3 text-right">Estimate Total</th>
              <th className="px-4 py-3">Status</th>
              <th className="px-4 py-3 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {filtered.length === 0 ? (
              <tr>
                <td colSpan={7} className="px-4 py-10 text-center text-muted-foreground">
                  No laundry quotations yet. Click &ldquo;New Laundry Quote&rdquo; to create your first estimate.
                </td>
              </tr>
            ) : (
              filtered.map((qt) => (
                <tr key={qt.id} className="hover:bg-muted/20">
                  <td className="px-4 py-3 font-semibold text-primary">
                    <button
                      type="button"
                      onClick={() => navigate(`/sales/quotations/${qt.id}`)}
                      className="hover:underline cursor-pointer"
                    >
                      {qt.quoteNumber}
                    </button>
                  </td>
                  <td className="px-4 py-3 font-medium text-foreground">{qt.customerName}</td>
                  <td className="px-4 py-3 text-muted-foreground">
                    {qt.subject || `${qt.lines?.length || 0} service item(s)`}
                    {qt.jobReference ? <span className="ml-1 text-[11px]">({qt.jobReference})</span> : null}
                  </td>
                  <td className="px-4 py-3 text-muted-foreground whitespace-nowrap">{formatDate(qt.quoteDate)}</td>
                  <td className="px-4 py-3 text-right font-semibold text-foreground whitespace-nowrap">
                    {formatMoney(qt.total, currency)}
                  </td>
                  <td className="px-4 py-3">
                    <span className={`inline-flex rounded-full border px-2 py-0.5 text-[11px] font-medium capitalize ${quoteStatusTone(qt.status)}`}>
                      {qt.status}
                    </span>
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex items-center justify-end gap-1.5">
                      <button
                        type="button"
                        onClick={() => navigate(`/sales/quotations/${qt.id}`)}
                        className="rounded-md border border-border px-2 py-1 text-[11px] font-medium text-foreground hover:bg-muted cursor-pointer"
                      >
                        View
                      </button>
                      {qt.status !== 'converted' && (
                        <>
                          <button
                            type="button"
                            disabled={busyId === qt.id}
                            onClick={() => handleConvert(qt)}
                            title="Convert to Laundry Order Ticket"
                            className="inline-flex items-center gap-1 rounded-md bg-emerald-600 px-2 py-1 text-[11px] font-medium text-white hover:bg-emerald-700 disabled:opacity-50 cursor-pointer"
                          >
                            <ArrowRightLeft className="size-3" />
                            To Ticket
                          </button>
                          <button
                            type="button"
                            disabled={busyId === qt.id}
                            onClick={() => handleSms(qt)}
                            title="Send Quote SMS"
                            className="rounded-md border border-border p-1 text-muted-foreground hover:text-primary disabled:opacity-50 cursor-pointer"
                          >
                            <Send className="size-3.5" />
                          </button>
                          <button
                            type="button"
                            disabled={busyId === qt.id}
                            onClick={() => handleDelete(qt)}
                            title="Delete Quote"
                            className="rounded-md border border-border p-1 text-muted-foreground hover:text-destructive disabled:opacity-50 cursor-pointer"
                          >
                            <Trash2 className="size-3.5" />
                          </button>
                        </>
                      )}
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

/* ============================================================================
   2. LAUNDRY QUOTATION FORM (/sales/quotations/new & /:id/edit)
   ============================================================================ */
export function LaundryQuotationFormPage({ quoteId }: { quoteId?: string }) {
  const { workspace, activeBusiness, navigate, refreshWorkspace, toast } = useApp();
  const bizId = activeBusiness?.id || '';
  const currency = activeBusiness?.currency || 'GHS';

  const existing = useMemo(
    () => (quoteId ? (workspace?.quotations || []).find((q) => q.id === quoteId) : undefined),
    [workspace?.quotations, quoteId]
  );

  const customers = useMemo(
    () => (workspace?.customers || []).filter((c) => c.businessId === bizId),
    [workspace?.customers, bizId]
  );
  const items = useMemo(
    () => (workspace?.items || []).filter((i) => i.businessId === bizId),
    [workspace?.items, bizId]
  );

  const [customerMode, setCustomerMode] = useState<'existing' | 'new'>(existing || customers.length > 0 ? 'existing' : 'new');
  const [customerId, setCustomerId] = useState(existing?.customerId || customers[0]?.id || '');
  const [newCustomer, setNewCustomer] = useState({ name: '', phone: '', address: '' });
  const [subject, setSubject] = useState(existing?.subject || '');
  const [jobReference, setJobReference] = useState(existing?.jobReference || '');
  const [deliveryDate, setDeliveryDate] = useState(existing?.deliveryDate || addDaysIso(2));
  const [quoteDate, setQuoteDate] = useState(existing?.quoteDate || todayIso());
  const [expiryDate, setExpiryDate] = useState(existing?.expiryDate || addDaysIso(14));
  const [status, setStatus] = useState<'draft' | 'sent' | 'accepted'>(
    existing?.status === 'draft' || existing?.status === 'accepted' ? existing.status : 'sent'
  );
  const [notes, setNotes] = useState(existing?.notes || '');
  const [lines, setLines] = useState<DraftLine[]>(() =>
    existing ? linesFromExisting(existing.lines) : [makeEmptyLine()]
  );
  const [busy, setBusy] = useState(false);

  const totals = useMemo(() => {
    let subtotal = 0;
    let discountTotal = 0;
    for (const ln of lines) {
      const { gross, disc } = lineNet(ln);
      subtotal += gross;
      discountTotal += disc;
    }
    subtotal = round2(subtotal);
    discountTotal = round2(discountTotal);
    const netBase = Math.max(0, round2(subtotal - discountTotal));
    const gra = computeGraEstimate(netBase, activeBusiness?.taxSettings);
    const total = round2(netBase + gra.totalTax);
    return { subtotal, discountTotal, netBase, gra, total };
  }, [lines, activeBusiness?.taxSettings]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const payloadLines = linesToPayload(lines);
    if (payloadLines.length === 0) {
      toast('Add at least one laundry service or garment line.', 'error');
      return;
    }
    if (customerMode === 'new' && !newCustomer.name.trim()) {
      toast('Enter a client name.', 'error');
      return;
    }
    if (customerMode === 'existing' && !customerId) {
      toast('Select a client or switch to New Client.', 'error');
      return;
    }

    setBusy(true);
    try {
      const payload: Record<string, unknown> = {
        businessId: bizId,
        subject: subject.trim(),
        jobReference: jobReference.trim(),
        deliveryDate,
        quoteDate,
        expiryDate,
        status,
        notes: notes.trim(),
        lines: payloadLines,
        pricingTier: 'standard',
      };
      if (customerMode === 'new') {
        payload.customerId = 'new-inline';
        payload.customerName = newCustomer.name.trim();
        payload.customerPhone = newCustomer.phone.trim();
        payload.newCustomer = {
          name: newCustomer.name.trim(),
          phone: newCustomer.phone.trim(),
          address: newCustomer.address.trim(),
        };
      } else {
        const cust = customers.find((c) => c.id === customerId);
        payload.customerId = customerId;
        payload.customerName = cust?.name || '';
      }

      if (existing) {
        const updated = await api.updateQuotation(existing.id, payload);
        toast(`Updated quotation ${updated.quoteNumber}.`, 'success');
        await refreshWorkspace();
        navigate(`/sales/quotations/${updated.id}`);
      } else {
        const created = await api.createQuotation(payload);
        toast(`Created laundry quotation ${created.quoteNumber}.`, 'success');
        await refreshWorkspace();
        navigate(`/sales/quotations/${created.id}`);
      }
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Failed to save quotation.', 'error');
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => navigate('/sales/quotations')}
            className="rounded-lg border border-border p-2 text-muted-foreground hover:bg-muted cursor-pointer"
          >
            <ArrowLeft className="size-4" />
          </button>
          <div>
            <h1 className="text-xl font-bold text-foreground">
              {existing ? `Edit ${existing.quoteNumber}` : 'New Laundry Quotation'}
            </h1>
            <p className="text-xs text-muted-foreground">
              Estimate bulk laundry, hotel linen, corporate uniforms, or special garment care.
            </p>
          </div>
        </div>
        <button
          type="submit"
          disabled={busy}
          className="rounded-lg bg-primary px-5 py-2 text-xs font-semibold text-primary-foreground hover:opacity-90 disabled:opacity-50 cursor-pointer"
        >
          {busy ? 'Saving...' : existing ? 'Save Changes' : 'Create Quotation'}
        </button>
      </div>

      <div className="grid grid-cols-1 gap-4 rounded-xl border border-border bg-card p-5 lg:grid-cols-2">
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <label className="text-xs font-semibold text-foreground">Client</label>
            <div className="flex rounded-lg border border-border p-0.5 text-[11px]">
              <button
                type="button"
                onClick={() => setCustomerMode('existing')}
                className={`rounded-md px-2.5 py-1 cursor-pointer ${
                  customerMode === 'existing' ? 'bg-primary text-primary-foreground font-medium' : 'text-muted-foreground'
                }`}
              >
                Existing Client
              </button>
              <button
                type="button"
                onClick={() => setCustomerMode('new')}
                className={`rounded-md px-2.5 py-1 cursor-pointer ${
                  customerMode === 'new' ? 'bg-primary text-primary-foreground font-medium' : 'text-muted-foreground'
                }`}
              >
                New Client
              </button>
            </div>
          </div>

          {customerMode === 'existing' ? (
            <select
              value={customerId}
              onChange={(e) => setCustomerId(e.target.value)}
              className="w-full rounded-lg border border-border bg-background px-3 py-2 text-xs text-foreground"
            >
              <option value="">Select client...</option>
              {customers.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} {c.phone ? `(${c.phone})` : ''} {c.customerType ? `· ${c.customerType}` : ''}
                </option>
              ))}
            </select>
          ) : (
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <input
                type="text"
                placeholder="Client or hotel name"
                value={newCustomer.name}
                onChange={(e) => setNewCustomer((p) => ({ ...p, name: e.target.value }))}
                className="rounded-lg border border-border bg-background px-3 py-2 text-xs text-foreground"
              />
              <input
                type="text"
                placeholder="Phone (e.g. 024...)"
                value={newCustomer.phone}
                onChange={(e) => setNewCustomer((p) => ({ ...p, phone: e.target.value }))}
                className="rounded-lg border border-border bg-background px-3 py-2 text-xs text-foreground"
              />
              <input
                type="text"
                placeholder="Pickup / Delivery address"
                value={newCustomer.address}
                onChange={(e) => setNewCustomer((p) => ({ ...p, address: e.target.value }))}
                className="sm:col-span-2 rounded-lg border border-border bg-background px-3 py-2 text-xs text-foreground"
              />
            </div>
          )}

          <div>
            <label className="mb-1 block text-xs font-medium text-foreground">Order Summary</label>
            <input
              type="text"
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              placeholder="e.g., Weekly hotel linen wash — 40kg"
              className="w-full rounded-lg border border-border bg-background px-3 py-2 text-xs text-foreground"
            />
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="mb-1 block text-xs font-medium text-foreground">Bag / Ref #</label>
            <input
              type="text"
              value={jobReference}
              onChange={(e) => setJobReference(e.target.value)}
              placeholder="e.g., HTL-LINEN-04"
              className="w-full rounded-lg border border-border bg-background px-3 py-2 text-xs text-foreground"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-foreground">Expected Turnaround</label>
            <input
              type="date"
              value={deliveryDate}
              onChange={(e) => setDeliveryDate(e.target.value)}
              className="w-full rounded-lg border border-border bg-background px-3 py-2 text-xs text-foreground"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-foreground">Quote Date</label>
            <input
              type="date"
              value={quoteDate}
              onChange={(e) => setQuoteDate(e.target.value)}
              className="w-full rounded-lg border border-border bg-background px-3 py-2 text-xs text-foreground"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-foreground">Valid Until</label>
            <input
              type="date"
              value={expiryDate}
              onChange={(e) => setExpiryDate(e.target.value)}
              className="w-full rounded-lg border border-border bg-background px-3 py-2 text-xs text-foreground"
            />
          </div>
          <div className="col-span-2">
            <label className="mb-1 block text-xs font-medium text-foreground">Status</label>
            <select
              value={status}
              onChange={(e) => setStatus(e.target.value as 'draft' | 'sent' | 'accepted')}
              className="w-full rounded-lg border border-border bg-background px-3 py-2 text-xs text-foreground"
            >
              <option value="draft">Draft</option>
              <option value="sent">Sent to Client</option>
              <option value="accepted">Accepted</option>
            </select>
          </div>
        </div>
      </div>

      <LaundryLineItemsEditor lines={lines} setLines={setLines} items={items} currency={currency} />

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <div className="lg:col-span-2 rounded-xl border border-border bg-card p-5 space-y-2">
          <label className="text-xs font-semibold text-foreground">Care &amp; Special Instructions</label>
          <CareTagsPicker notes={notes} onChange={setNotes} />
        </div>
        <div className="rounded-xl border border-border bg-card p-5 space-y-2 text-xs">
          <div className="flex justify-between text-muted-foreground">
            <span>Subtotal</span>
            <span>{formatMoney(totals.subtotal, currency)}</span>
          </div>
          {totals.discountTotal > 0 && (
            <div className="flex justify-between text-emerald-600 dark:text-emerald-400">
              <span>Discounts</span>
              <span>-{formatMoney(totals.discountTotal, currency)}</span>
            </div>
          )}
          {totals.gra.totalTax > 0 && (
            <div className="flex justify-between text-muted-foreground">
              <span>GRA Levies &amp; VAT</span>
              <span>{formatMoney(totals.gra.totalTax, currency)}</span>
            </div>
          )}
          <div className="border-t border-border pt-2 flex justify-between text-sm font-bold text-foreground">
            <span>Estimated Total</span>
            <span className="text-primary">{formatMoney(totals.total, currency)}</span>
          </div>
        </div>
      </div>
    </form>
  );
}

/* ============================================================================
   3. LAUNDRY QUOTATION DETAIL (/sales/quotations/:id)
   ============================================================================ */
export function LaundryQuotationDetailPage({ quoteId }: { quoteId: string }) {
  const { workspace, activeBusiness, user, navigate, refreshWorkspace, toast } = useApp();
  const currency = activeBusiness?.currency || 'GHS';
  const qt = (workspace?.quotations || []).find((q) => q.id === quoteId);
  const cust = qt ? (workspace?.customers || []).find((c) => c.id === qt.customerId) : undefined;
  const [busy, setBusy] = useState(false);

  if (!qt) {
    return (
      <div className="rounded-xl border border-border bg-card p-8 text-center space-y-3">
        <p className="text-sm text-muted-foreground">Laundry quotation not found.</p>
        <button
          type="button"
          onClick={() => navigate('/sales/quotations')}
          className="rounded-lg border border-border px-4 py-2 text-xs font-medium hover:bg-muted cursor-pointer"
        >
          Back to Quotations
        </button>
      </div>
    );
  }

  async function convert() {
    if (!qt) return;
    setBusy(true);
    try {
      const inv = await api.convertQuotation(qt.id);
      toast(`Converted to Laundry Order Ticket ${inv.invoiceNumber}.`, 'success');
      await refreshWorkspace();
      navigate(`/sales/invoices/${inv.id}`);
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Conversion failed.', 'error');
    } finally {
      setBusy(false);
    }
  }

  async function sendSms() {
    if (!qt) return;
    setBusy(true);
    try {
      const res = await api.sendQuotationSms(qt.id);
      toast(`Quote sent via SMS to ${res.recipient}.`, 'success');
      await refreshWorkspace();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'SMS failed.', 'error');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
        <button
          type="button"
          onClick={() => navigate('/sales/quotations')}
          className="inline-flex items-center gap-1.5 rounded-lg border border-border px-3 py-1.5 text-xs font-medium text-foreground hover:bg-muted cursor-pointer"
        >
          <ArrowLeft className="size-3.5" />
          Back
        </button>
        <div className="flex flex-wrap items-center gap-2">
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
            className="inline-flex items-center gap-1.5 rounded-lg bg-teal-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-teal-700 cursor-pointer"
          >
            <Download className="size-3.5" />
            Download PDF
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-border px-3 py-1.5 text-xs font-medium text-foreground hover:bg-muted cursor-pointer"
          >
            <Printer className="size-3.5" />
            Print
          </button>
          {qt.status !== 'converted' ? (
            <>
              <button
                type="button"
                onClick={() => navigate(`/sales/quotations/${qt.id}/edit`)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-border px-3 py-1.5 text-xs font-medium text-foreground hover:bg-muted cursor-pointer"
              >
                <Pencil className="size-3.5" />
                Edit
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={sendSms}
                className="inline-flex items-center gap-1.5 rounded-lg border border-border px-3 py-1.5 text-xs font-medium text-foreground hover:bg-muted disabled:opacity-50 cursor-pointer"
              >
                <Send className="size-3.5" />
                Send SMS
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={convert}
                className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50 cursor-pointer"
              >
                <ArrowRightLeft className="size-3.5" />
                Convert to Order Ticket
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
              className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-3 py-1.5 text-xs font-semibold text-primary-foreground hover:bg-primary/90 cursor-pointer"
            >
              Open invoice →
            </button>
          )}
        </div>
      </div>

      <div className="rounded-2xl border border-border bg-card p-6 space-y-6">
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-border pb-4">
          <div>
            <div className="text-xs font-semibold uppercase tracking-wider text-primary">
              {activeBusiness?.name || 'Laundry Service'} · Quotation
            </div>
            <h1 className="mt-1 text-2xl font-bold text-foreground">{qt.quoteNumber}</h1>
            <p className="text-xs text-muted-foreground">{qt.subject || 'Laundry Service Estimate'}</p>
          </div>
          <div className="text-right text-xs space-y-1">
            <span className={`inline-flex rounded-full border px-2.5 py-0.5 text-[11px] font-semibold capitalize ${quoteStatusTone(qt.status)}`}>
              {qt.status}
            </span>
            <div className="text-muted-foreground">Issued: {formatDate(qt.quoteDate)}</div>
            <div className="text-muted-foreground">Valid until: {formatDate(qt.expiryDate)}</div>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3 text-xs">
          <div>
            <div className="font-semibold text-muted-foreground">Client</div>
            <div className="mt-0.5 font-semibold text-foreground">{qt.customerName}</div>
          </div>
          <div>
            <div className="font-semibold text-muted-foreground">Bag / Ref #</div>
            <div className="mt-0.5 text-foreground">{qt.jobReference || '—'}</div>
          </div>
          <div>
            <div className="font-semibold text-muted-foreground">Expected Turnaround</div>
            <div className="mt-0.5 text-foreground">{qt.deliveryDate ? formatDate(qt.deliveryDate) : '—'}</div>
          </div>
        </div>

        <div className="overflow-x-auto rounded-xl border border-border">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-border bg-muted/40 text-[11px] font-semibold uppercase text-muted-foreground">
              <tr>
                <th className="px-4 py-2.5">Service / Garment</th>
                <th className="px-4 py-2.5 text-right">Qty / Kg</th>
                <th className="px-4 py-2.5 text-right">Rate</th>
                <th className="px-4 py-2.5 text-right">Total</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {(qt.lines || []).map((ln, idx) => (
                <tr key={idx}>
                  <td className="px-4 py-2.5 text-foreground">{ln.description}</td>
                  <td className="px-4 py-2.5 text-right text-muted-foreground">{ln.quantity}</td>
                  <td className="px-4 py-2.5 text-right text-muted-foreground">{formatMoney(ln.unitPrice, currency)}</td>
                  <td className="px-4 py-2.5 text-right font-semibold text-foreground">{formatMoney(ln.total, currency)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="max-w-lg text-xs text-muted-foreground">
            <div className="font-semibold text-foreground mb-1">Care &amp; Special Instructions</div>
            <p>{qt.notes || 'Standard laundry care applies.'}</p>
          </div>
          <div className="w-full max-w-xs space-y-1.5 text-xs">
            <div className="flex justify-between text-muted-foreground">
              <span>Subtotal</span>
              <span>{formatMoney(qt.subtotal ?? qt.total, currency)}</span>
            </div>
            {(qt.discountTotal || 0) > 0 && (
              <div className="flex justify-between text-emerald-600">
                <span>Discounts</span>
                <span>-{formatMoney(qt.discountTotal || 0, currency)}</span>
              </div>
            )}
            {(qt.taxAmount || 0) > 0 && (
              <div className="flex justify-between text-muted-foreground">
                <span>GRA Levies &amp; VAT</span>
                <span>{formatMoney(qt.taxAmount || 0, currency)}</span>
              </div>
            )}
            <div className="border-t border-border pt-2 flex justify-between text-sm font-bold text-foreground">
              <span>Total Estimate</span>
              <span className="text-primary">{formatMoney(qt.total, currency)}</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

/* ============================================================================
   4. LAUNDRY ORDER TICKETS & INVOICES (/sales/invoices)
   ============================================================================ */
export function LaundryInvoicesPage() {
  const { workspace, activeBusiness, navigate, refreshWorkspace, toast } = useApp();
  const bizId = activeBusiness?.id || '';
  const currency = activeBusiness?.currency || 'GHS';

  const invoices = useMemo(
    () => (workspace?.invoices || []).filter((i) => i.businessId === bizId),
    [workspace?.invoices, bizId]
  );

  const [tab, setTab] = useState<'all' | 'received' | 'processing' | 'ready' | 'collected' | 'unpaid'>('all');
  const [search, setSearch] = useState('');
  const [busyId, setBusyId] = useState('');
  const [payTarget, setPayTarget] = useState<Invoice | null>(null);

  const stats = useMemo(() => {
    let inProgress = 0;
    let ready = 0;
    let unpaidTotal = 0;
    for (const inv of invoices) {
      if (inv.status === 'written_off') continue;
      const st = (inv.artworkStatus || 'Received / Tagged').toLowerCase();
      if (st.includes('ready')) ready += 1;
      else if (!st.includes('collected') && !st.includes('delivered')) inProgress += 1;
      unpaidTotal += invoiceBalanceDue(inv);
    }
    return { total: invoices.length, inProgress, ready, unpaidTotal: round2(unpaidTotal) };
  }, [invoices]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return invoices
      .filter((inv) => {
        const st = (inv.artworkStatus || 'Received / Tagged').toLowerCase();
        if (tab === 'received' && !st.includes('received') && !st.includes('sorting')) return false;
        if (tab === 'processing' && !st.includes('washing') && !st.includes('drying') && !st.includes('ironing') && !st.includes('quality')) return false;
        if (tab === 'ready' && !st.includes('ready') && !st.includes('out for delivery')) return false;
        if (tab === 'collected' && !st.includes('collected') && !st.includes('delivered')) return false;
        if (tab === 'unpaid' && (inv.status === 'written_off' || invoiceBalanceDue(inv) <= 0.01)) return false;
        if (!q) return true;
        return `${inv.invoiceNumber} ${inv.jobReference || ''} ${inv.customerName} ${inv.subject || ''} ${inv.artworkStatus || ''} ${inv.convertedFromQuoteNumber || ''} ${inv.notes || ''}`
          .toLowerCase()
          .includes(q);
      })
      .sort((a, b) => `${b.createdAt || b.issueDate || ''}`.localeCompare(`${a.createdAt || a.issueDate || ''}`));
  }, [invoices, tab, search]);

  async function updateStatus(inv: Invoice, nextStatus: string) {
    setBusyId(inv.id);
    try {
      await api.updateInvoice(inv.id, { artworkStatus: nextStatus });
      toast(`${inv.invoiceNumber} marked as "${nextStatus}".`, 'success');
      await refreshWorkspace();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not update laundry status.', 'error');
    } finally {
      setBusyId('');
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-foreground">Order Tickets &amp; Invoices</h1>
          <p className="text-sm text-muted-foreground">
            Track drop-off bags by tag number, move orders from washing to ready for pickup, and collect payment.
          </p>
        </div>
        <button
          type="button"
          onClick={() => navigate('/sales/invoices/new')}
          className="inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground hover:opacity-90 cursor-pointer"
        >
          <Plus className="size-4" />
          New Drop-Off Ticket
        </button>
      </div>

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <div className="rounded-xl border border-border bg-card p-4">
          <div className="text-xs font-medium text-muted-foreground">Total Order Tickets</div>
          <div className="mt-1 text-2xl font-bold text-foreground">{stats.total}</div>
        </div>
        <div className="rounded-xl border border-border bg-card p-4">
          <div className="text-xs font-medium text-muted-foreground">In Laundry Pipeline</div>
          <div className="mt-1 text-2xl font-bold text-sky-600 dark:text-sky-400">{stats.inProgress}</div>
        </div>
        <div className="rounded-xl border border-border bg-card p-4">
          <div className="text-xs font-medium text-muted-foreground">Ready for Pickup</div>
          <div className="mt-1 text-2xl font-bold text-emerald-600 dark:text-emerald-400">{stats.ready}</div>
        </div>
        <div className="rounded-xl border border-border bg-card p-4">
          <div className="text-xs font-medium text-muted-foreground">Unpaid Balances</div>
          <div className="mt-1 text-2xl font-bold text-amber-600 dark:text-amber-400">{formatMoney(stats.unpaidTotal, currency)}</div>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-1.5">
          {[
            ['all', 'All Orders'],
            ['received', 'Received / Tagged'],
            ['processing', 'Washing / Ironing'],
            ['ready', 'Ready / Out'],
            ['collected', 'Collected'],
            ['unpaid', 'Unpaid Balance'],
          ].map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setTab(key as typeof tab)}
              className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition cursor-pointer ${
                tab === key
                  ? 'border-primary bg-primary text-primary-foreground'
                  : 'border-border bg-card text-muted-foreground hover:text-foreground'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
        <div className="relative min-w-[230px]">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search tag #, ticket #, client..."
            className="w-full rounded-lg border border-border bg-card pl-9 pr-3 py-1.5 text-xs text-foreground"
          />
        </div>
      </div>

      <div className="overflow-x-auto rounded-xl border border-border bg-card">
        <table className="w-full text-left text-xs">
          <thead className="border-b border-border bg-muted/40 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
            <tr>
              <th className="px-4 py-3">Ticket / Tag #</th>
              <th className="px-4 py-3">Client</th>
              <th className="px-4 py-3">Ready Date</th>
              <th className="px-4 py-3">Laundry Status</th>
              <th className="px-4 py-3 text-right">Bill Payable</th>
              <th className="px-4 py-3 text-right">Balance Due</th>
              <th className="px-4 py-3 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {filtered.length === 0 ? (
              <tr>
                <td colSpan={7} className="px-4 py-10 text-center text-muted-foreground">
                  No laundry order tickets match this filter.
                </td>
              </tr>
            ) : (
              filtered.map((inv) => {
                const bal = invoiceBalanceDue(inv);
                const statusVal = inv.artworkStatus || 'Received / Tagged';
                return (
                  <tr key={inv.id} className="hover:bg-muted/20">
                    <td className="px-4 py-3 whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => navigate(`/sales/invoices/${inv.id}`)}
                        className="font-semibold text-primary hover:underline cursor-pointer"
                      >
                        {inv.invoiceNumber}
                      </button>
                      {inv.jobReference && (
                        <div className="inline-flex items-center gap-1 ml-2 rounded border border-border bg-muted/50 px-1.5 py-0.5 text-[10px] font-semibold text-foreground">
                          <Tag className="size-2.5" />
                          {inv.jobReference}
                        </div>
                      )}
                      {(() => {
                        const fromQuote =
                          inv.convertedFromQuoteNumber ||
                          inv.notes?.match(/Converted from ([A-Z0-9-]+)/i)?.[1];
                        return fromQuote ? (
                          <div className="mt-1">
                            <span className="inline-flex items-center rounded border border-primary/25 bg-primary/10 px-1.5 py-0.5 text-[10px] font-medium text-primary">
                              From {fromQuote}
                            </span>
                          </div>
                        ) : null;
                      })()}
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-medium text-foreground">{inv.customerName}</div>
                      {inv.subject && <div className="text-[11px] text-muted-foreground truncate max-w-[200px]">{inv.subject}</div>}
                    </td>
                    <td className="px-4 py-3 text-muted-foreground whitespace-nowrap">
                      {inv.deliveryDate ? formatDate(inv.deliveryDate) : formatDate(inv.dueDate)}
                    </td>
                    <td className="px-4 py-3">
                      <select
                        value={statusVal}
                        disabled={busyId === inv.id || inv.status === 'written_off'}
                        onChange={(e) => updateStatus(inv, e.target.value)}
                        className={`rounded-full border px-2.5 py-1 text-[11px] font-medium focus:outline-none cursor-pointer ${statusBadgeTone(statusVal)}`}
                      >
                        {LAUNDRY_ORDER_STATUSES.map((st) => (
                          <option key={st} value={st} className="bg-card text-foreground">
                            {st}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="px-4 py-3 text-right font-medium text-foreground whitespace-nowrap">
                      {formatMoney(invoiceNetPayable(inv), currency)}
                      {(inv.creditApplied || 0) > 0 && (
                        <div className="text-[10px] text-emerald-600 dark:text-emerald-400">
                          Credit -{formatMoney(inv.creditApplied || 0, currency)}
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap">
                      {inv.status === 'written_off' ? (
                        <span className="inline-flex rounded-full border border-slate-400/40 bg-slate-500/15 px-2 py-0.5 text-[10px] font-medium text-slate-600 dark:text-slate-300">
                          Written Off
                        </span>
                      ) : bal > 0.01 ? (
                        <span className="font-semibold text-amber-600 dark:text-amber-400">
                          {formatMoney(bal, currency)}
                        </span>
                      ) : (
                        <span className="inline-flex rounded-full border border-emerald-500/30 bg-emerald-500/15 px-2 py-0.5 text-[10px] font-semibold text-emerald-700 dark:text-emerald-300">
                          Paid
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => navigate(`/sales/invoices/${inv.id}`)}
                          className="rounded-md border border-border px-2 py-1 text-[11px] font-medium text-foreground hover:bg-muted cursor-pointer"
                        >
                          Ticket
                        </button>
                        {inv.status !== 'written_off' && bal > 0.01 && (
                          <button
                            type="button"
                            onClick={() => setPayTarget(inv)}
                            className="rounded-md bg-emerald-600 px-2 py-1 text-[11px] font-medium text-white hover:bg-emerald-700 cursor-pointer"
                          >
                            Pay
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

      {payTarget && (
        <LaundryPaymentModal
          invoice={payTarget}
          mode="payment"
          onClose={() => setPayTarget(null)}
          onDone={refreshWorkspace}
        />
      )}
    </div>
  );
}

/* ============================================================================
   5. LAUNDRY DROP-OFF TICKET FORM (/sales/invoices/new & /:id/edit)
   ============================================================================ */
export function LaundryInvoiceFormPage({ invoiceId }: { invoiceId?: string }) {
  const { workspace, activeBusiness, navigate, refreshWorkspace, toast, user } = useApp();
  const bizId = activeBusiness?.id || '';
  const currency = activeBusiness?.currency || 'GHS';

  const existing = useMemo(
    () => (invoiceId ? (workspace?.invoices || []).find((i) => i.id === invoiceId) : undefined),
    [workspace?.invoices, invoiceId]
  );
  const customers = useMemo(
    () => (workspace?.customers || []).filter((c) => c.businessId === bizId),
    [workspace?.customers, bizId]
  );
  const items = useMemo(
    () => (workspace?.items || []).filter((i) => i.businessId === bizId),
    [workspace?.items, bizId]
  );
  const moneyAccounts = useMemo(
    () => (workspace?.moneyAccounts || []).filter((m) => m.businessId === bizId && m.status !== 'inactive'),
    [workspace?.moneyAccounts, bizId]
  );

  const [customerMode, setCustomerMode] = useState<'existing' | 'new'>(existing || customers.length > 0 ? 'existing' : 'new');
  const [customerId, setCustomerId] = useState(existing?.customerId || customers[0]?.id || '');
  const [newCustomer, setNewCustomer] = useState({ name: '', phone: '', address: '' });
  const [subject, setSubject] = useState(existing?.subject || '');
  const [jobReference, setJobReference] = useState(existing?.jobReference || '');
  const [issueDate, setIssueDate] = useState(existing?.issueDate || todayIso());
  const [deliveryDate, setDeliveryDate] = useState(existing?.deliveryDate || addDaysIso(2));
  const [dueDate, setDueDate] = useState(existing?.dueDate || addDaysIso(3));
  const [laundryStatus, setLaundryStatus] = useState(existing?.artworkStatus || LAUNDRY_ORDER_STATUSES[0]);
  const [notes, setNotes] = useState(existing?.notes || '');
  const [lines, setLines] = useState<DraftLine[]>(() =>
    existing ? linesFromExisting(existing.lines) : [makeEmptyLine()]
  );
  const [applyCredit, setApplyCredit] = useState(true);
  const [overrideDebtLimit, setOverrideDebtLimit] = useState(false);

  // Drop-off deposit (only for new tickets)
  const [depositAmount, setDepositAmount] = useState('');
  const [depositMethod, setDepositMethod] = useState<'cash' | 'mobile_money' | 'bank_transfer' | 'card'>('cash');
  const [depositAccountId, setDepositAccountId] = useState(
    () => moneyAccounts.find((m) => m.kind === 'cash')?.id || moneyAccounts[0]?.id || ''
  );
  const [busy, setBusy] = useState(false);

  const selectedCustomer: Customer | undefined = useMemo(
    () => (customerMode === 'existing' ? customers.find((c) => c.id === customerId) : undefined),
    [customerMode, customers, customerId]
  );

  const availableCredit = !existing && selectedCustomer ? Math.max(0, round2(selectedCustomer.creditBalance || 0)) : 0;

  const totals = useMemo(() => {
    let subtotal = 0;
    let discountTotal = 0;
    for (const ln of lines) {
      const { gross, disc } = lineNet(ln);
      subtotal += gross;
      discountTotal += disc;
    }
    subtotal = round2(subtotal);
    discountTotal = round2(discountTotal);
    const netBase = Math.max(0, round2(subtotal - discountTotal));
    const gra = computeGraEstimate(netBase, activeBusiness?.taxSettings);
    const total = round2(netBase + gra.totalTax);
    const creditUsed = applyCredit ? Math.min(total, availableCredit) : 0;
    const netPayable = Math.max(0, round2(total - creditUsed));
    const dep = Math.max(0, Number(depositAmount) || 0);
    const balanceAfterDeposit = Math.max(0, round2(netPayable - dep));
    const overpayment = Math.max(0, round2(dep - netPayable));
    return { subtotal, discountTotal, gra, total, creditUsed, netPayable, dep, balanceAfterDeposit, overpayment };
  }, [lines, activeBusiness?.taxSettings, applyCredit, availableCredit, depositAmount]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const payloadLines = linesToPayload(lines);
    if (payloadLines.length === 0) {
      toast('Add at least one laundry item or service line.', 'error');
      return;
    }
    if (customerMode === 'new' && !newCustomer.name.trim()) {
      toast('Enter a client name.', 'error');
      return;
    }
    if (customerMode === 'existing' && !customerId) {
      toast('Select a client or switch to New Client.', 'error');
      return;
    }

    setBusy(true);
    try {
      const payload: Record<string, unknown> = {
        businessId: bizId,
        subject: subject.trim(),
        jobReference: jobReference.trim(),
        issueDate,
        deliveryDate,
        dueDate,
        artworkStatus: laundryStatus,
        notes: notes.trim(),
        lines: payloadLines,
        pricingTier: 'standard',
      };

      if (customerMode === 'new') {
        payload.customerId = 'new-inline';
        payload.customerName = newCustomer.name.trim();
        payload.customerPhone = newCustomer.phone.trim();
        payload.newCustomer = {
          name: newCustomer.name.trim(),
          phone: newCustomer.phone.trim(),
          address: newCustomer.address.trim(),
        };
      } else {
        payload.customerId = customerId;
        payload.customerName = selectedCustomer?.name || '';
      }

      if (existing) {
        const updated = await api.updateInvoice(existing.id, payload);
        toast(`Updated ticket ${updated.invoiceNumber}.`, 'success');
        await refreshWorkspace();
        navigate(`/sales/invoices/${updated.id}`);
      } else {
        payload.applyCustomerCredit = applyCredit;
        payload.overrideDebtLimit = overrideDebtLimit;
        if (totals.dep > 0) {
          payload.initialPayment = {
            amount: totals.dep,
            method: depositMethod,
            moneyAccountId: depositAccountId || undefined,
            paymentDate: issueDate,
            reference: jobReference.trim() ? `Drop-off ${jobReference.trim()}` : 'Drop-off deposit',
          };
        }
        const created = await api.createInvoice(payload);
        toast(
          totals.creditUsed > 0
            ? `Ticket ${created.invoiceNumber} created (${formatMoney(totals.creditUsed, currency)} credit deducted).`
            : `Laundry drop-off ticket ${created.invoiceNumber} created.`,
          'success'
        );
        await refreshWorkspace();
        navigate(`/sales/invoices/${created.id}`);
      }
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not save order ticket.', 'error');
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => navigate('/sales/invoices')}
            className="rounded-lg border border-border p-2 text-muted-foreground hover:bg-muted cursor-pointer"
          >
            <ArrowLeft className="size-4" />
          </button>
          <div>
            <h1 className="text-xl font-bold text-foreground">
              {existing ? `Edit Ticket ${existing.invoiceNumber}` : 'New Laundry Drop-Off Ticket'}
            </h1>
            <p className="text-xs text-muted-foreground">
              Tag garments, set pickup date &amp; care instructions, auto-deduct available client credit, and record deposit.
            </p>
          </div>
        </div>
        <button
          type="submit"
          disabled={busy}
          className="rounded-lg bg-primary px-5 py-2 text-xs font-semibold text-primary-foreground hover:opacity-90 disabled:opacity-50 cursor-pointer"
        >
          {busy ? 'Saving...' : existing ? 'Save Ticket' : 'Create Order Ticket'}
        </button>
      </div>

      {existing && user?.role !== 'ceo' && (
        <div className="flex items-center gap-2 rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-800 dark:text-amber-200">
          <AlertCircle className="size-4 shrink-0" />
          Only the CEO can modify line items, amounts, or dates on an issued ticket. Staff can freely update Laundry Status and Notes on the ticket detail page.
        </div>
      )}

      <div className="grid grid-cols-1 gap-4 rounded-xl border border-border bg-card p-5 lg:grid-cols-2">
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <label className="text-xs font-semibold text-foreground">Client</label>
            <div className="flex rounded-lg border border-border p-0.5 text-[11px]">
              <button
                type="button"
                onClick={() => setCustomerMode('existing')}
                className={`rounded-md px-2.5 py-1 cursor-pointer ${
                  customerMode === 'existing' ? 'bg-primary text-primary-foreground font-medium' : 'text-muted-foreground'
                }`}
              >
                Existing Client
              </button>
              <button
                type="button"
                onClick={() => setCustomerMode('new')}
                className={`rounded-md px-2.5 py-1 cursor-pointer ${
                  customerMode === 'new' ? 'bg-primary text-primary-foreground font-medium' : 'text-muted-foreground'
                }`}
              >
                Walk-In / New
              </button>
            </div>
          </div>

          {customerMode === 'existing' ? (
            <select
              value={customerId}
              onChange={(e) => setCustomerId(e.target.value)}
              className="w-full rounded-lg border border-border bg-background px-3 py-2 text-xs text-foreground"
            >
              <option value="">Select client...</option>
              {customers.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} {c.phone ? `(${c.phone})` : ''}
                  {(c.creditBalance || 0) > 0 ? ` · Credit ${formatMoney(c.creditBalance || 0, currency)}` : ''}
                </option>
              ))}
            </select>
          ) : (
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <input
                type="text"
                placeholder="Client full name"
                value={newCustomer.name}
                onChange={(e) => setNewCustomer((p) => ({ ...p, name: e.target.value }))}
                className="rounded-lg border border-border bg-background px-3 py-2 text-xs text-foreground"
              />
              <input
                type="text"
                placeholder="Phone (for Ready SMS)"
                value={newCustomer.phone}
                onChange={(e) => setNewCustomer((p) => ({ ...p, phone: e.target.value }))}
                className="rounded-lg border border-border bg-background px-3 py-2 text-xs text-foreground"
              />
              <input
                type="text"
                placeholder="Pickup / Delivery address (optional)"
                value={newCustomer.address}
                onChange={(e) => setNewCustomer((p) => ({ ...p, address: e.target.value }))}
                className="sm:col-span-2 rounded-lg border border-border bg-background px-3 py-2 text-xs text-foreground"
              />
            </div>
          )}

          {availableCredit > 0 && !existing && (
            <div className="flex items-center justify-between gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-800 dark:text-emerald-200">
              <span>
                Available Credit Balance: <strong>{formatMoney(availableCredit, currency)}</strong>
              </span>
              <label className="inline-flex items-center gap-1.5 font-medium cursor-pointer">
                <input
                  type="checkbox"
                  checked={applyCredit}
                  onChange={(e) => setApplyCredit(e.target.checked)}
                />
                Deduct from bill
              </label>
            </div>
          )}

          <div>
            <label className="mb-1 block text-xs font-medium text-foreground">Order Summary</label>
            <input
              type="text"
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              placeholder="e.g., 5 shirts, 2 suits, 1 duvet — express"
              className="w-full rounded-lg border border-border bg-background px-3 py-2 text-xs text-foreground"
            />
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="mb-1 block text-xs font-medium text-foreground">Bag / Tag #</label>
            <input
              type="text"
              value={jobReference}
              onChange={(e) => setJobReference(e.target.value)}
              placeholder="e.g., TAG-042"
              className="w-full rounded-lg border border-border bg-background px-3 py-2 text-xs font-semibold text-foreground"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-foreground">Laundry Status</label>
            <select
              value={laundryStatus}
              onChange={(e) => setLaundryStatus(e.target.value)}
              className="w-full rounded-lg border border-border bg-background px-3 py-2 text-xs text-foreground"
            >
              {LAUNDRY_ORDER_STATUSES.map((st) => (
                <option key={st} value={st}>
                  {st}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-foreground">Drop-Off Date</label>
            <input
              type="date"
              value={issueDate}
              onChange={(e) => setIssueDate(e.target.value)}
              className="w-full rounded-lg border border-border bg-background px-3 py-2 text-xs text-foreground"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-foreground">Pickup / Ready Date</label>
            <input
              type="date"
              value={deliveryDate}
              onChange={(e) => setDeliveryDate(e.target.value)}
              className="w-full rounded-lg border border-border bg-background px-3 py-2 text-xs text-foreground"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-foreground">Payment Due Date</label>
            <input
              type="date"
              value={dueDate}
              onChange={(e) => setDueDate(e.target.value)}
              className="w-full rounded-lg border border-border bg-background px-3 py-2 text-xs text-foreground"
            />
          </div>
          {!existing && (
            <div className="flex items-end pb-1.5">
              <label className="inline-flex items-center gap-2 text-xs text-muted-foreground cursor-pointer">
                <input
                  type="checkbox"
                  checked={overrideDebtLimit}
                  onChange={(e) => setOverrideDebtLimit(e.target.checked)}
                />
                Override debt limit
              </label>
            </div>
          )}
        </div>
      </div>

      <LaundryLineItemsEditor lines={lines} setLines={setLines} items={items} currency={currency} />

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <div className="lg:col-span-2 rounded-xl border border-border bg-card p-5 space-y-2">
          <label className="text-xs font-semibold text-foreground">Care &amp; Special Instructions (Quick Tags)</label>
          <CareTagsPicker notes={notes} onChange={setNotes} />
        </div>

        <div className="rounded-xl border border-border bg-card p-5 space-y-3 text-xs">
          <div className="space-y-1.5">
            <div className="flex justify-between text-muted-foreground">
              <span>Subtotal</span>
              <span>{formatMoney(totals.subtotal, currency)}</span>
            </div>
            {totals.discountTotal > 0 && (
              <div className="flex justify-between text-emerald-600 dark:text-emerald-400">
                <span>Discounts</span>
                <span>-{formatMoney(totals.discountTotal, currency)}</span>
              </div>
            )}
            {totals.gra.totalTax > 0 && (
              <div className="flex justify-between text-muted-foreground">
                <span>GRA Levies &amp; VAT</span>
                <span>{formatMoney(totals.gra.totalTax, currency)}</span>
              </div>
            )}
            <div className="flex justify-between font-medium text-foreground">
              <span>Invoice Total</span>
              <span>{formatMoney(totals.total, currency)}</span>
            </div>
            {totals.creditUsed > 0 && (
              <div className="flex justify-between font-semibold text-emerald-600 dark:text-emerald-400">
                <span>Credit Deducted</span>
                <span>-{formatMoney(totals.creditUsed, currency)}</span>
              </div>
            )}
            <div className="border-t border-border pt-2 flex justify-between text-sm font-bold text-foreground">
              <span>Bill Payable</span>
              <span className="text-primary">{formatMoney(totals.netPayable, currency)}</span>
            </div>
          </div>

          {!existing && (
            <div className="border-t border-border pt-3 space-y-2">
              <div className="font-semibold text-foreground">Deposit at Drop-Off (optional)</div>
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  placeholder="0.00"
                  value={depositAmount}
                  onChange={(e) => setDepositAmount(e.target.value)}
                  className="rounded-lg border border-border bg-background px-2.5 py-1.5 text-xs text-foreground"
                />
                <select
                  value={depositMethod}
                  onChange={(e) => {
                    const m = e.target.value as typeof depositMethod;
                    setDepositMethod(m);
                    const kind = m === 'cash' ? 'cash' : m === 'mobile_money' ? 'momo' : 'bank';
                    const acc = moneyAccounts.find((a) => a.kind === kind);
                    if (acc) setDepositAccountId(acc.id);
                  }}
                  className="rounded-lg border border-border bg-background px-2 py-1.5 text-xs text-foreground"
                >
                  <option value="cash">Cash</option>
                  <option value="mobile_money">Mobile Money</option>
                  <option value="bank_transfer">Bank</option>
                  <option value="card">Card</option>
                </select>
              </div>
              {moneyAccounts.length > 0 && (
                <select
                  value={depositAccountId}
                  onChange={(e) => setDepositAccountId(e.target.value)}
                  className="w-full rounded-lg border border-border bg-background px-2.5 py-1.5 text-xs text-foreground"
                >
                  {moneyAccounts.map((acc) => (
                    <option key={acc.id} value={acc.id}>
                      {acc.name}
                    </option>
                  ))}
                </select>
              )}
              {totals.dep > 0 && (
                <div className="flex justify-between text-[11px] font-medium text-muted-foreground">
                  <span>Balance after deposit</span>
                  <span className="text-foreground">{formatMoney(totals.balanceAfterDeposit, currency)}</span>
                </div>
              )}
              {totals.overpayment > 0.01 && (
                <div className="text-[11px] text-emerald-600 dark:text-emerald-400">
                  Excess {formatMoney(totals.overpayment, currency)} will be credited to client account.
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </form>
  );
}

/* ============================================================================
   6. LAUNDRY CLAIM TICKET / INVOICE DETAIL (/sales/invoices/:id)
   ============================================================================ */
export function LaundryInvoiceDetailPage({ invoiceId }: { invoiceId: string }) {
  const { workspace, activeBusiness, navigate, refreshWorkspace, toast, user } = useApp();
  const currency = activeBusiness?.currency || 'GHS';
  const inv = (workspace?.invoices || []).find((i) => i.id === invoiceId);
  const cust = inv ? (workspace?.customers || []).find((c) => c.id === inv.customerId) : undefined;
  const invPayments = useMemo(
    () => (workspace?.payments || []).filter((p) => p.invoiceId === invoiceId),
    [workspace?.payments, invoiceId]
  );

  const [payModal, setPayModal] = useState<'payment' | 'recovery' | null>(null);
  const [busy, setBusy] = useState(false);

  if (!inv) {
    return (
      <div className="rounded-xl border border-border bg-card p-8 text-center space-y-3">
        <p className="text-sm text-muted-foreground">Laundry order ticket not found.</p>
        <button
          type="button"
          onClick={() => navigate('/sales/invoices')}
          className="rounded-lg border border-border px-4 py-2 text-xs font-medium hover:bg-muted cursor-pointer"
        >
          Back to Order Tickets
        </button>
      </div>
    );
  }

  const bal = invoiceBalanceDue(inv);
  const recRem = writtenOffRemaining(inv);
  const statusVal = inv.artworkStatus || 'Received / Tagged';

  async function changeStatus(next: string) {
    if (!inv) return;
    setBusy(true);
    try {
      await api.updateInvoice(inv.id, { artworkStatus: next });
      toast(`Status updated to "${next}".`, 'success');
      await refreshWorkspace();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Status update failed.', 'error');
    } finally {
      setBusy(false);
    }
  }

  async function sendReadySms() {
    if (!inv) return;
    const phone = cust?.phone || inv.writtenOffCustomerPhone || '';
    if (!phone) {
      toast('This client has no phone number on file.', 'error');
      return;
    }
    setBusy(true);
    try {
      const msg = `Hello ${inv.customerName}, your laundry order ${inv.invoiceNumber}${
        inv.jobReference ? ` (Tag ${inv.jobReference})` : ''
      } is ${statusVal === 'Ready for Pickup' ? 'clean, pressed, and ready for pickup' : `currently: ${statusVal}`} at ${
        activeBusiness?.name || 'our laundry'
      }.${bal > 0.01 ? ` Balance due: ${formatMoney(bal, currency)}.` : ''} Thank you!`;
      await api.sendBusinessSms(inv.businessId, { phone, message: msg, kind: 'job_ready', invoiceId: inv.id });
      toast(`SMS sent to ${phone}.`, 'success');
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not send SMS.', 'error');
    } finally {
      setBusy(false);
    }
  }

  async function handleWriteOff() {
    if (!inv) return;
    setBusy(true);
    try {
      await api.writeOffInvoice(inv.id, { reason: 'Uncollectible laundry balance' });
      toast(`Ticket ${inv.invoiceNumber} moved to Written-Off Recovery.`, 'success');
      await refreshWorkspace();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not write off invoice.', 'error');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
        <button
          type="button"
          onClick={() => navigate('/sales/invoices')}
          className="inline-flex items-center gap-1.5 rounded-lg border border-border px-3 py-1.5 text-xs font-medium text-foreground hover:bg-muted cursor-pointer"
        >
          <ArrowLeft className="size-3.5" />
          Back
        </button>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              void downloadBrandedInvoicePdf({
                invoice: inv,
                business: activeBusiness,
                allBusinesses: workspace?.businesses,
                customer: cust,
                payments: invPayments,
                issuerName: user?.fullName,
                issuerRole: user?.role ? user.role.replace(/_/g, ' ').toUpperCase() : undefined,
              }).catch((err) =>
                toast((err as Error).message || 'Could not download invoice PDF.', 'error')
              );
            }}
            className="inline-flex items-center gap-1.5 rounded-lg bg-teal-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-teal-700 cursor-pointer"
          >
            <Download className="size-3.5" />
            Download PDF
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-border px-3 py-1.5 text-xs font-medium text-foreground hover:bg-muted cursor-pointer"
          >
            <Printer className="size-3.5" />
            Print Claim Ticket
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={sendReadySms}
            className="inline-flex items-center gap-1.5 rounded-lg border border-border px-3 py-1.5 text-xs font-medium text-foreground hover:bg-muted disabled:opacity-50 cursor-pointer"
          >
            <MessageSquare className="size-3.5" />
            Send Status SMS
          </button>
          {user?.role === 'ceo' && inv.status !== 'written_off' && (
            <button
              type="button"
              onClick={() => navigate(`/sales/invoices/${inv.id}/edit`)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-border px-3 py-1.5 text-xs font-medium text-foreground hover:bg-muted cursor-pointer"
            >
              <Pencil className="size-3.5" />
              Edit
            </button>
          )}
          {inv.status !== 'written_off' && bal > 0.01 && (
            <>
              <button
                type="button"
                onClick={() => setPayModal('payment')}
                className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 cursor-pointer"
              >
                <CreditCard className="size-3.5" />
                Record Payment
              </button>
              {user?.role === 'ceo' && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleWriteOff}
                  className="rounded-lg border border-rose-500/40 px-3 py-1.5 text-xs font-medium text-rose-600 hover:bg-rose-500/10 disabled:opacity-50 cursor-pointer"
                >
                  Write Off
                </button>
              )}
            </>
          )}
          {inv.status === 'written_off' && recRem > 0.01 && (
            <button
              type="button"
              onClick={() => setPayModal('recovery')}
              className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-3 py-1.5 text-xs font-semibold text-primary-foreground hover:opacity-90 cursor-pointer"
            >
              <HandCoins className="size-3.5" />
              Record Recovery
            </button>
          )}
        </div>
      </div>

      {/* Printable Claim Ticket */}
      <div className="rounded-2xl border border-border bg-card p-6 space-y-6">
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-border pb-4">
          <div>
            <div className="text-xs font-semibold uppercase tracking-wider text-primary">
              {activeBusiness?.name || 'Laundry Service'} · Laundry Claim Ticket
            </div>
            <div className="mt-1 flex flex-wrap items-center gap-2.5">
              <h1 className="text-2xl font-bold text-foreground">{inv.invoiceNumber}</h1>
              {inv.jobReference && (
                <span className="inline-flex items-center gap-1 rounded-lg border border-primary/40 bg-primary/10 px-2.5 py-1 text-xs font-bold text-primary">
                  <Tag className="size-3.5" />
                  BAG/TAG: {inv.jobReference}
                </span>
              )}
            </div>
            {inv.subject && <p className="mt-1 text-xs text-muted-foreground">{inv.subject}</p>}
          </div>

          <div className="flex flex-col items-end gap-2">
            <select
              value={statusVal}
              disabled={busy || inv.status === 'written_off'}
              onChange={(e) => changeStatus(e.target.value)}
              className={`rounded-full border px-3 py-1 text-xs font-semibold focus:outline-none cursor-pointer print:border-0 ${statusBadgeTone(statusVal)}`}
            >
              {LAUNDRY_ORDER_STATUSES.map((st) => (
                <option key={st} value={st} className="bg-card text-foreground">
                  {st}
                </option>
              ))}
            </select>
            <span className={`inline-flex rounded-full border px-2 py-0.5 text-[10px] font-semibold uppercase ${invoiceStatusTone(inv.status)}`}>
              {inv.status.replace(/_/g, ' ')}
            </span>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-4 sm:grid-cols-4 text-xs">
          <div>
            <div className="font-semibold text-muted-foreground">Client</div>
            <div className="mt-0.5 font-semibold text-foreground">{inv.customerName}</div>
            {cust?.phone && <div className="text-muted-foreground">{cust.phone}</div>}
          </div>
          <div>
            <div className="font-semibold text-muted-foreground">Drop-Off Date</div>
            <div className="mt-0.5 text-foreground">{formatDate(inv.issueDate)}</div>
          </div>
          <div>
            <div className="font-semibold text-muted-foreground">Pickup / Ready Date</div>
            <div className="mt-0.5 font-medium text-foreground">
              {inv.deliveryDate ? formatDate(inv.deliveryDate) : formatDate(inv.dueDate)}
            </div>
          </div>
          <div>
            <div className="font-semibold text-muted-foreground">Address / Delivery</div>
            <div className="mt-0.5 text-foreground">{cust?.address || 'Counter Pickup'}</div>
          </div>
        </div>

        <div className="overflow-x-auto rounded-xl border border-border">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-border bg-muted/40 text-[11px] font-semibold uppercase text-muted-foreground">
              <tr>
                <th className="px-4 py-2.5">Garment / Laundry Service</th>
                <th className="px-4 py-2.5 text-right">Qty / Kg</th>
                <th className="px-4 py-2.5 text-right">Rate</th>
                <th className="px-4 py-2.5 text-right">Total</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {(inv.lines || []).map((ln, idx) => (
                <tr key={idx}>
                  <td className="px-4 py-2.5 text-foreground">{ln.description}</td>
                  <td className="px-4 py-2.5 text-right text-muted-foreground">{ln.quantity}</td>
                  <td className="px-4 py-2.5 text-right text-muted-foreground">{formatMoney(ln.unitPrice, currency)}</td>
                  <td className="px-4 py-2.5 text-right font-semibold text-foreground">{formatMoney(ln.total, currency)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="max-w-lg text-xs">
            <div className="font-semibold text-foreground mb-1">Care &amp; Special Instructions</div>
            <p className="text-muted-foreground">{inv.notes || 'Standard laundry care & inspection.'}</p>
          </div>
          <div className="w-full max-w-xs space-y-1.5 text-xs">
            <div className="flex justify-between text-muted-foreground">
              <span>Subtotal</span>
              <span>{formatMoney(inv.subtotal, currency)}</span>
            </div>
            {(inv.discountTotal || 0) > 0 && (
              <div className="flex justify-between text-emerald-600">
                <span>Discounts</span>
                <span>-{formatMoney(inv.discountTotal || 0, currency)}</span>
              </div>
            )}
            {(inv.taxAmount || 0) > 0 && (
              <div className="flex justify-between text-muted-foreground">
                <span>GRA Levies &amp; VAT</span>
                <span>{formatMoney(inv.taxAmount, currency)}</span>
              </div>
            )}
            <div className="flex justify-between font-medium text-foreground">
              <span>Stated Invoice Total</span>
              <span>{formatMoney(inv.total, currency)}</span>
            </div>
            {(inv.creditApplied || 0) > 0 && (
              <div className="flex justify-between font-semibold text-emerald-600 dark:text-emerald-400">
                <span>Client Credit Deducted</span>
                <span>-{formatMoney(inv.creditApplied || 0, currency)}</span>
              </div>
            )}
            <div className="flex justify-between font-semibold text-foreground">
              <span>Bill Payable</span>
              <span>{formatMoney(invoiceNetPayable(inv), currency)}</span>
            </div>
            <div className="flex justify-between text-emerald-600 dark:text-emerald-400">
              <span>Paid</span>
              <span>-{formatMoney(inv.paidAmount, currency)}</span>
            </div>
            <div className="border-t border-border pt-2 flex justify-between text-sm font-bold text-foreground">
              <span>{inv.status === 'written_off' ? 'Written-Off Balance' : 'Balance Due'}</span>
              <span className={bal > 0.01 || recRem > 0.01 ? 'text-amber-600 dark:text-amber-400' : 'text-emerald-600'}>
                {formatMoney(inv.status === 'written_off' ? recRem : bal, currency)}
              </span>
            </div>
          </div>
        </div>

        {invPayments.length > 0 && (
          <div className="border-t border-border pt-4 space-y-2">
            <h3 className="text-xs font-semibold text-foreground">Payment Receipts</h3>
            <div className="space-y-1.5">
              {invPayments.map((p) => (
                <div
                  key={p.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-muted/30 px-3 py-2 text-xs"
                >
                  <div>
                    <span className="font-semibold text-foreground">{p.receiptNumber}</span>
                    <span className="ml-2 text-muted-foreground">
                      {formatDate(p.paymentDate)} · {methodLabel(p.method)}
                      {p.reference ? ` · ${p.reference}` : ''}
                    </span>
                  </div>
                  <div className="font-semibold text-emerald-700 dark:text-emerald-300">
                    {formatMoney(p.amount, currency)}
                    {(p.creditedAmount || 0) > 0 && (
                      <span className="ml-2 text-[11px] font-normal">
                        ({formatMoney(p.creditedAmount || 0, currency)} credited)
                      </span>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {payModal && (
        <LaundryPaymentModal
          invoice={inv}
          mode={payModal}
          onClose={() => setPayModal(null)}
          onDone={refreshWorkspace}
        />
      )}
    </div>
  );
}

/* ============================================================================
   7. LAUNDRY PAYMENTS & RECEIPTS (/sales/payments)
   ============================================================================ */
export function LaundryPaymentsPage() {
  const { workspace, activeBusiness, navigate, refreshWorkspace } = useApp();
  const bizId = activeBusiness?.id || '';
  const currency = activeBusiness?.currency || 'GHS';

  const payments = useMemo(
    () => (workspace?.payments || []).filter((p) => p.businessId === bizId),
    [workspace?.payments, bizId]
  );
  const openInvoices = useMemo(
    () =>
      (workspace?.invoices || []).filter(
        (i) => i.businessId === bizId && i.status !== 'written_off' && invoiceBalanceDue(i) > 0.01
      ),
    [workspace?.invoices, bizId]
  );

  const [methodFilter, setMethodFilter] = useState('all');
  const [search, setSearch] = useState('');
  const [pickOpen, setPickOpen] = useState(false);
  const [payTarget, setPayTarget] = useState<Invoice | null>(null);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return payments.filter((p) => {
      if (methodFilter !== 'all' && p.method !== methodFilter) return false;
      if (!q) return true;
      return `${p.receiptNumber} ${p.invoiceNumber} ${p.customerName} ${p.reference || ''}`
        .toLowerCase()
        .includes(q);
    });
  }, [payments, methodFilter, search]);

  const totalCollected = useMemo(
    () => round2(filtered.reduce((acc, p) => acc + Number(p.amount || 0), 0)),
    [filtered]
  );
  const totalCredited = useMemo(
    () => round2(filtered.reduce((acc, p) => acc + Number(p.creditedAmount || 0), 0)),
    [filtered]
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-foreground">Payments &amp; Receipts</h1>
          <p className="text-sm text-muted-foreground">
            Every drop-off deposit, pickup settlement, debt recovery, and overpayment credit issued.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setPickOpen(true)}
          className="inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground hover:opacity-90 cursor-pointer"
        >
          <Plus className="size-4" />
          Record Payment
        </button>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div className="rounded-xl border border-border bg-card p-4">
          <div className="text-xs font-medium text-muted-foreground">Receipts Shown</div>
          <div className="mt-1 text-2xl font-bold text-foreground">{filtered.length}</div>
        </div>
        <div className="rounded-xl border border-border bg-card p-4">
          <div className="text-xs font-medium text-muted-foreground">Total Collected</div>
          <div className="mt-1 text-2xl font-bold text-emerald-600 dark:text-emerald-400">
            {formatMoney(totalCollected, currency)}
          </div>
        </div>
        <div className="rounded-xl border border-border bg-card p-4">
          <div className="text-xs font-medium text-muted-foreground">Overpayments Credited</div>
          <div className="mt-1 text-2xl font-bold text-primary">{formatMoney(totalCredited, currency)}</div>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search receipt #, ticket #, client, reference..."
            className="w-full rounded-lg border border-border bg-card pl-9 pr-3 py-2 text-xs text-foreground"
          />
        </div>
        <select
          value={methodFilter}
          onChange={(e) => setMethodFilter(e.target.value)}
          className="rounded-lg border border-border bg-card px-3 py-2 text-xs text-foreground"
        >
          <option value="all">All Methods</option>
          <option value="cash">Cash</option>
          <option value="mobile_money">Mobile Money</option>
          <option value="bank_transfer">Bank Transfer</option>
          <option value="card">Card</option>
        </select>
      </div>

      <div className="overflow-x-auto rounded-xl border border-border bg-card">
        <table className="w-full text-left text-xs">
          <thead className="border-b border-border bg-muted/40 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
            <tr>
              <th className="px-4 py-3">Receipt #</th>
              <th className="px-4 py-3">Date</th>
              <th className="px-4 py-3">Client</th>
              <th className="px-4 py-3">Order Ticket</th>
              <th className="px-4 py-3">Method / Ref</th>
              <th className="px-4 py-3 text-right">Amount</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {filtered.length === 0 ? (
              <tr>
                <td colSpan={6} className="px-4 py-10 text-center text-muted-foreground">
                  No payments recorded yet.
                </td>
              </tr>
            ) : (
              filtered.map((p) => (
                <tr key={p.id} className="hover:bg-muted/20">
                  <td className="px-4 py-3 font-semibold text-foreground">{p.receiptNumber}</td>
                  <td className="px-4 py-3 text-muted-foreground whitespace-nowrap">{formatDate(p.paymentDate)}</td>
                  <td className="px-4 py-3 font-medium text-foreground">{p.customerName}</td>
                  <td className="px-4 py-3">
                    <button
                      type="button"
                      onClick={() => navigate(`/sales/invoices/${p.invoiceId}`)}
                      className="text-primary hover:underline cursor-pointer"
                    >
                      {p.invoiceNumber}
                    </button>
                    {p.isDebtRecovery && (
                      <span className="ml-1.5 rounded bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-amber-700 dark:text-amber-300">
                        Recovery
                      </span>
                    )}
                  </td>
                  <td className="px-4 py-3 text-muted-foreground">
                    {methodLabel(p.method)}
                    {p.reference ? ` · ${p.reference}` : ''}
                  </td>
                  <td className="px-4 py-3 text-right font-semibold text-emerald-700 dark:text-emerald-300 whitespace-nowrap">
                    {formatMoney(p.amount, currency)}
                    {(p.creditedAmount || 0) > 0 && (
                      <div className="text-[10px] font-normal text-primary">
                        +{formatMoney(p.creditedAmount || 0, currency)} to credit
                      </div>
                    )}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {/* Picker for open order tickets */}
      {pickOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs">
          <div className="w-full max-w-lg rounded-2xl border border-border bg-card shadow-xl">
            <div className="flex items-center justify-between border-b border-border px-5 py-4">
              <h2 className="text-base font-bold text-foreground">Select Unpaid Order Ticket</h2>
              <button
                type="button"
                onClick={() => setPickOpen(false)}
                className="rounded-lg p-1 text-muted-foreground hover:bg-muted cursor-pointer"
              >
                <X className="size-4" />
              </button>
            </div>
            <div className="max-h-96 overflow-y-auto divide-y divide-border p-2">
              {openInvoices.length === 0 ? (
                <p className="p-6 text-center text-xs text-muted-foreground">
                  All laundry order tickets are paid in full!
                </p>
              ) : (
                openInvoices.map((inv) => (
                  <button
                    key={inv.id}
                    type="button"
                    onClick={() => {
                      setPickOpen(false);
                      setPayTarget(inv);
                    }}
                    className="flex w-full items-center justify-between gap-3 rounded-lg px-3 py-3 text-left text-xs hover:bg-muted/60 cursor-pointer"
                  >
                    <div>
                      <div className="font-semibold text-foreground">
                        {inv.invoiceNumber}
                        {inv.jobReference ? ` · Tag ${inv.jobReference}` : ''}
                      </div>
                      <div className="text-muted-foreground">{inv.customerName}</div>
                    </div>
                    <span className="font-bold text-amber-600 dark:text-amber-400">
                      {formatMoney(invoiceBalanceDue(inv), currency)}
                    </span>
                  </button>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {payTarget && (
        <LaundryPaymentModal
          invoice={payTarget}
          mode="payment"
          onClose={() => setPayTarget(null)}
          onDone={refreshWorkspace}
        />
      )}
    </div>
  );
}

/* ============================================================================
   8. LAUNDRY DEBTORS & WRITTEN-OFF RECOVERY (/sales/debtors)
   ============================================================================ */
export function LaundryDebtorsPage() {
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

  const unpaid = useMemo(
    () =>
      (workspace?.invoices || []).filter(
        (i) =>
          i.businessId === bizId &&
          i.status !== 'draft' &&
          i.status !== 'written_off' &&
          invoiceBalanceDue(i) > 0.01
      ),
    [workspace?.invoices, bizId]
  );

  const writtenOff = useMemo(
    () => (workspace?.invoices || []).filter((i) => i.businessId === bizId && i.status === 'written_off'),
    [workspace?.invoices, bizId]
  );

  const [tab, setTab] = useState<'unpaid' | 'written_off'>('unpaid');
  const [search, setSearch] = useState('');
  const [expandedKeys, setExpandedKeys] = useState<Record<string, boolean>>({});
  const [payModal, setPayModal] = useState<{ invoice: Invoice; mode: 'payment' | 'recovery' } | null>(null);
  const [collectTarget, setCollectTarget] = useState<{
    customerName: string;
    customer?: Customer;
    invoices: Invoice[];
  } | null>(null);
  const [busyId, setBusyId] = useState('');

  const totalUnpaid = useMemo(
    () => round2(unpaid.reduce((a, i) => a + invoiceBalanceDue(i), 0)),
    [unpaid]
  );
  const totalWrittenOffRem = useMemo(
    () => round2(writtenOff.reduce((a, i) => a + writtenOffRemaining(i), 0)),
    [writtenOff]
  );

  const groupedUnpaid = useMemo(() => {
    const q = search.trim().toLowerCase();
    const map = new Map<
      string,
      {
        key: string;
        customerId: string;
        customerName: string;
        invoices: Invoice[];
        totalOwed: number;
        oldestDue: string;
      }
    >();
    for (const inv of unpaid) {
      const key = inv.customerId || `name:${inv.customerName.trim().toLowerCase()}`;
      const owed = invoiceBalanceDue(inv);
      const ex = map.get(key);
      if (!ex) {
        map.set(key, {
          key,
          customerId: inv.customerId,
          customerName: inv.customerName,
          invoices: [inv],
          totalOwed: owed,
          oldestDue: inv.dueDate || inv.issueDate || '',
        });
      } else {
        ex.invoices.push(inv);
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
        return `${g.customerName} ${g.invoices.map((i) => `${i.invoiceNumber} ${i.jobReference || ''}`).join(' ')}`
          .toLowerCase()
          .includes(q);
      })
      .sort((a, b) => a.oldestDue.localeCompare(b.oldestDue) || b.totalOwed - a.totalOwed);
  }, [unpaid, search]);

  const rows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return writtenOff.filter((i) => {
      if (!q) return true;
      return `${i.invoiceNumber} ${i.jobReference || ''} ${i.customerName}`.toLowerCase().includes(q);
    });
  }, [writtenOff, search]);

  async function sendGroupReminder(group: (typeof groupedUnpaid)[number]) {
    const cust = customers.find((c) => c.id === group.customerId);
    const phone = cust?.phone || '';
    if (!phone) {
      toast('No phone number found for this client.', 'error');
      return;
    }
    setBusyId(group.key);
    try {
      const refs = group.invoices.map((i) => i.invoiceNumber).join(', ');
      const msg =
        group.invoices.length === 1
          ? `Hello ${group.customerName}, friendly reminder from ${activeBusiness?.name || 'our laundry'} of an outstanding balance of ${formatMoney(group.totalOwed, currency)} on ticket ${refs}. Thank you!`
          : `Hello ${group.customerName}, friendly reminder from ${activeBusiness?.name || 'our laundry'} of a total outstanding balance of ${formatMoney(group.totalOwed, currency)} across ${group.invoices.length} tickets (${refs}). Thank you!`;
      await api.sendBusinessSms(bizId, {
        phone,
        message: msg,
        kind: 'debtor_reminder',
        invoiceIds: group.invoices.map((i) => i.id),
      });
      toast(`Payment reminder sent to ${phone}.`, 'success');
    } catch (err) {
      toast(err instanceof Error ? err.message : 'SMS failed.', 'error');
    } finally {
      setBusyId('');
    }
  }

  async function sendReminder(inv: Invoice) {
    const cust = customers.find((c) => c.id === inv.customerId);
    const phone = cust?.phone || inv.writtenOffCustomerPhone || '';
    if (!phone) {
      toast('No phone number found for this client.', 'error');
      return;
    }
    setBusyId(inv.id);
    try {
      const owed = writtenOffRemaining(inv);
      const msg = `Hello ${inv.customerName}, friendly reminder from ${
        activeBusiness?.name || 'our laundry'
      } of an outstanding balance of ${formatMoney(owed, currency)} on ticket ${inv.invoiceNumber}. Thank you!`;
      await api.sendBusinessSms(bizId, { phone, message: msg, kind: 'debtor_reminder', invoiceId: inv.id });
      toast(`Payment reminder sent to ${phone}.`, 'success');
    } catch (err) {
      toast(err instanceof Error ? err.message : 'SMS failed.', 'error');
    } finally {
      setBusyId('');
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-foreground">Debtors &amp; Written-Off Recovery</h1>
        <p className="text-sm text-muted-foreground">
          Consolidated unpaid laundry balances per client. Paying a lump sum automatically clears multiple unpaid tickets (oldest first), and any excess credits the client&rsquo;s account.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div className="rounded-xl border border-border bg-card p-4">
          <div className="text-xs font-medium text-muted-foreground">
            Active Unpaid Orders ({unpaid.length} across {groupedUnpaid.length} client{groupedUnpaid.length === 1 ? '' : 's'})
          </div>
          <div className="mt-1 text-2xl font-bold text-amber-600 dark:text-amber-400">
            {formatMoney(totalUnpaid, currency)}
          </div>
        </div>
        <div className="rounded-xl border border-border bg-card p-4">
          <div className="text-xs font-medium text-muted-foreground">Written-Off Remaining ({writtenOff.length})</div>
          <div className="mt-1 text-2xl font-bold text-slate-600 dark:text-slate-300">
            {formatMoney(totalWrittenOffRem, currency)}
          </div>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => setTab('unpaid')}
            className={`rounded-lg border px-3.5 py-1.5 text-xs font-semibold cursor-pointer ${
              tab === 'unpaid'
                ? 'border-primary bg-primary text-primary-foreground'
                : 'border-border bg-card text-muted-foreground'
            }`}
          >
            Unpaid Orders ({unpaid.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('written_off')}
            className={`rounded-lg border px-3.5 py-1.5 text-xs font-semibold cursor-pointer ${
              tab === 'written_off'
                ? 'border-primary bg-primary text-primary-foreground'
                : 'border-border bg-card text-muted-foreground'
            }`}
          >
            Written-Off Recovery ({writtenOff.length})
          </button>
        </div>

        <div className="relative min-w-[230px]">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search client or ticket #..."
            className="w-full rounded-lg border border-border bg-card pl-9 pr-3 py-1.5 text-xs text-foreground"
          />
        </div>
      </div>

      {tab === 'unpaid' ? (
        <div className="overflow-x-auto rounded-xl border border-border bg-card">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-border bg-muted/40 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
              <tr>
                <th className="px-4 py-3">Tickets</th>
                <th className="px-4 py-3">Client</th>
                <th className="px-4 py-3">Oldest Due</th>
                <th className="px-4 py-3 text-right">Total Owed</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {groupedUnpaid.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-4 py-10 text-center text-muted-foreground">
                    No unpaid laundry balances.
                  </td>
                </tr>
              ) : (
                groupedUnpaid.map((g) => {
                  const cust = customers.find((c) => c.id === g.customerId);
                  const isMulti = g.invoices.length > 1;
                  const isExpanded = Boolean(expandedKeys[g.key]);
                  return (
                    <React.Fragment key={g.key}>
                      <tr className="hover:bg-muted/20">
                        <td className="px-4 py-3 align-top">
                          {isMulti ? (
                            <div className="space-y-1">
                              <div className="flex items-center gap-2">
                                <span className="rounded bg-primary/10 px-2 py-0.5 text-[10px] font-semibold text-primary">
                                  {g.invoices.length} unpaid tickets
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
                              <div className="font-mono text-[11px] text-primary">
                                {g.invoices.map((i) => i.invoiceNumber).join(', ')}
                              </div>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => navigate(`/sales/invoices/${g.invoices[0].id}`)}
                              className="font-semibold text-primary hover:underline cursor-pointer"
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
                        <td className="px-4 py-3 align-top text-muted-foreground whitespace-nowrap">
                          {formatDate(g.oldestDue)}
                        </td>
                        <td className="px-4 py-3 align-top text-right font-bold text-amber-600 dark:text-amber-400 whitespace-nowrap tabular-nums">
                          {formatMoney(g.totalOwed, currency)}
                        </td>
                        <td className="px-4 py-3 align-top text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              disabled={busyId === g.key}
                              onClick={() => void sendGroupReminder(g)}
                              className="rounded-md border border-border px-2.5 py-1 text-[11px] font-medium text-foreground hover:bg-muted disabled:opacity-50 cursor-pointer"
                            >
                              Remind SMS
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                setCollectTarget({
                                  customerName: g.customerName,
                                  customer: cust,
                                  invoices: g.invoices,
                                })
                              }
                              className="rounded-md bg-emerald-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-emerald-700 cursor-pointer"
                            >
                              Collect
                            </button>
                          </div>
                        </td>
                      </tr>
                      {isMulti && isExpanded && (
                        <tr className="bg-muted/20">
                          <td colSpan={5} className="px-6 py-2.5">
                            <div className="divide-y divide-border rounded-lg border border-border bg-card">
                              {g.invoices.map((inv) => (
                                <div key={inv.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-xs">
                                  <div>
                                    <button
                                      type="button"
                                      onClick={() => navigate(`/sales/invoices/${inv.id}`)}
                                      className="font-mono font-semibold text-primary hover:underline cursor-pointer"
                                    >
                                      {inv.invoiceNumber}
                                    </button>
                                    {inv.jobReference && (
                                      <span className="ml-2 text-muted-foreground">Tag {inv.jobReference}</span>
                                    )}
                                    <span className="ml-2 text-muted-foreground">Due {formatDate(inv.dueDate)}</span>
                                  </div>
                                  <div className="flex items-center gap-3 tabular-nums">
                                    <span className="font-semibold text-amber-600 dark:text-amber-400">
                                      {formatMoney(invoiceBalanceDue(inv), currency)}
                                    </span>
                                    <button
                                      type="button"
                                      onClick={() => setPayModal({ invoice: inv, mode: 'payment' })}
                                      className="rounded border border-border px-2 py-0.5 text-[11px] hover:bg-muted cursor-pointer"
                                    >
                                      Pay Ticket
                                    </button>
                                  </div>
                                </div>
                              ))}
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
      ) : (
        <div className="overflow-x-auto rounded-xl border border-border bg-card">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-border bg-muted/40 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
              <tr>
                <th className="px-4 py-3">Ticket / Tag #</th>
                <th className="px-4 py-3">Client</th>
                <th className="px-4 py-3">Written Off</th>
                <th className="px-4 py-3 text-right">Remaining</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {rows.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-4 py-10 text-center text-muted-foreground">
                    No written-off debts.
                  </td>
                </tr>
              ) : (
                rows.map((inv) => {
                  const rem = writtenOffRemaining(inv);
                  return (
                    <tr key={inv.id} className="hover:bg-muted/20">
                      <td className="px-4 py-3 font-semibold">
                        <button
                          type="button"
                          onClick={() => navigate(`/sales/invoices/${inv.id}`)}
                          className="text-primary hover:underline cursor-pointer"
                        >
                          {inv.invoiceNumber}
                        </button>
                        {inv.jobReference && (
                          <span className="ml-2 text-[11px] font-normal text-muted-foreground">
                            Tag {inv.jobReference}
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3 font-medium text-foreground">{inv.customerName}</td>
                      <td className="px-4 py-3 text-muted-foreground whitespace-nowrap">
                        {inv.writtenOffAt ? formatDate(inv.writtenOffAt) : '—'}
                      </td>
                      <td className="px-4 py-3 text-right font-bold text-amber-600 dark:text-amber-400 whitespace-nowrap">
                        {formatMoney(rem, currency)}
                      </td>
                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            disabled={busyId === inv.id}
                            onClick={() => sendReminder(inv)}
                            className="rounded-md border border-border px-2.5 py-1 text-[11px] font-medium text-foreground hover:bg-muted disabled:opacity-50 cursor-pointer"
                          >
                            Remind SMS
                          </button>
                          {rem > 0.01 && (
                            <button
                              type="button"
                              onClick={() => setPayModal({ invoice: inv, mode: 'recovery' })}
                              className="rounded-md bg-emerald-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-emerald-700 cursor-pointer"
                            >
                              Record Recovery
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
      )}

      {payModal && (
        <LaundryPaymentModal
          invoice={payModal.invoice}
          mode={payModal.mode}
          onClose={() => setPayModal(null)}
          onDone={refreshWorkspace}
        />
      )}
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
   9. LAUNDRY CLIENT STATEMENTS (/sales/statements)
   ============================================================================ */
export function LaundryStatementsPage() {
  const { workspace, activeBusiness, navigate } = useApp();
  const bizId = activeBusiness?.id || '';
  const currency = activeBusiness?.currency || 'GHS';

  const customers = useMemo(
    () => (workspace?.customers || []).filter((c) => c.businessId === bizId),
    [workspace?.customers, bizId]
  );

  const initialCustomerId = useMemo(() => {
    try {
      const param = new URLSearchParams(window.location.search).get('customer');
      if (param && customers.some((c) => c.id === param)) return param;
    } catch {
      // ignore
    }
    return customers[0]?.id || '';
  }, [customers]);

  const [selectedId, setSelectedId] = useState(initialCustomerId);
  const [customerSearch, setCustomerSearch] = useState('');
  const filteredCustomers = useMemo(() => {
    const q = customerSearch.trim().toLowerCase();
    if (!q) return customers;
    return customers.filter((c) =>
      `${c.name} ${c.phone || ''} ${c.email || ''} ${c.id || ''}`.toLowerCase().includes(q)
    );
  }, [customers, customerSearch]);
  const customer =
    filteredCustomers.find((c) => c.id === selectedId) ||
    customers.find((c) => c.id === selectedId) ||
    filteredCustomers[0] ||
    customers[0];

  const ledger = useMemo(() => {
    if (!customer) return { rows: [] as Array<{ date: string; ref: string; detail: string; debit: number; credit: number; tag?: string }>, billed: 0, paid: 0, balance: 0, creditBal: 0 };
    const invs = (workspace?.invoices || []).filter(
      (i) => i.businessId === bizId && i.customerId === customer.id
    );
    const pays = (workspace?.payments || []).filter(
      (p) => p.businessId === bizId && p.customerId === customer.id
    );
    const credits = (workspace?.customerCreditEntries || []).filter(
      (ce) => ce.businessId === bizId && ce.customerId === customer.id
    );

    const rows: Array<{ date: string; ref: string; detail: string; debit: number; credit: number; tag?: string }> = [];
    for (const inv of invs) {
      rows.push({
        date: inv.issueDate,
        ref: inv.invoiceNumber,
        detail: `${inv.subject || 'Laundry Order'}${inv.jobReference ? ` (Tag ${inv.jobReference})` : ''}`,
        debit: round2(inv.total || 0),
        credit: 0,
        tag: inv.status === 'written_off' ? 'Written Off' : undefined,
      });
    }
    for (const p of pays) {
      rows.push({
        date: p.paymentDate,
        ref: p.receiptNumber,
        detail: `Payment (${methodLabel(p.method)})${p.isDebtRecovery ? ' — Debt Recovery' : ''}`,
        debit: 0,
        credit: round2(p.amount || 0),
      });
    }
    for (const ce of credits) {
      if (ce.type === 'applied_to_invoice') {
        rows.push({
          date: ce.entryDate,
          ref: ce.invoiceNumber || 'CREDIT',
          detail: `Account credit deducted on order (${ce.notes || 'auto-applied'})`,
          debit: 0,
          credit: round2(ce.amount || 0),
          tag: 'Credit Applied',
        });
      } else if (ce.type === 'overpayment') {
        rows.push({
          date: ce.entryDate,
          ref: ce.receiptNumber || 'CREDIT',
          detail: `Overpayment added to client credit balance`,
          debit: 0,
          credit: 0,
          tag: `+${formatMoney(ce.amount, currency)} Credit`,
        });
      }
    }
    rows.sort((a, b) => a.date.localeCompare(b.date));

    const billed = round2(invs.reduce((s, i) => s + Number(i.total || 0), 0));
    const paid = round2(pays.reduce((s, p) => s + Number(p.amount || 0), 0));
    const balance = round2(invs.reduce((s, i) => s + invoiceBalanceDue(i), 0));
    const creditBal = round2(Number(customer.creditBalance || 0));
    return { rows, billed, paid, balance, creditBal };
  }, [customer, workspace?.invoices, workspace?.payments, workspace?.customerCreditEntries, bizId, currency]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4 print:hidden">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-foreground">Client Statements</h1>
          <p className="text-sm text-muted-foreground">
            Review every laundry order, payment, overpayment credit, and balance for any household or corporate client.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (filteredCustomers.length > 0) setSelectedId(filteredCustomers[0].id);
            }}
            className="flex items-center gap-1.5"
          >
            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
              <input
                type="text"
                value={customerSearch}
                onChange={(e) => {
                  const val = e.target.value;
                  setCustomerSearch(val);
                  const q = val.trim().toLowerCase();
                  if (q) {
                    const first = customers.find((c) =>
                      `${c.name} ${c.phone || ''} ${c.email || ''} ${c.id || ''}`
                        .toLowerCase()
                        .includes(q)
                    );
                    if (first) setSelectedId(first.id);
                  }
                }}
                placeholder="Search client name or phone..."
                className="rounded-lg border border-border bg-card pl-8 pr-7 py-2 text-xs text-foreground w-52 focus:border-primary focus:outline-none"
              />
              {customerSearch && (
                <button
                  type="button"
                  onClick={() => setCustomerSearch('')}
                  aria-label="Clear client search"
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground cursor-pointer"
                >
                  <X className="size-3.5" />
                </button>
              )}
            </div>
            <button
              type="submit"
              className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-card px-3 py-2 text-xs font-medium text-foreground hover:bg-muted cursor-pointer"
            >
              <Search className="size-3.5" />
              Search
            </button>
          </form>
          <select
            value={customer?.id || ''}
            onChange={(e) => setSelectedId(e.target.value)}
            className="rounded-lg border border-border bg-card px-3 py-2 text-xs text-foreground min-w-[200px]"
          >
            {filteredCustomers.length === 0 ? (
              <option value="">No matching client</option>
            ) : (
              filteredCustomers.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} {c.phone ? `(${c.phone})` : ''}
                </option>
              ))
            )}
          </select>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-card px-3 py-2 text-xs font-medium text-foreground hover:bg-muted cursor-pointer"
          >
            <Printer className="size-3.5" />
            Print Statement
          </button>
        </div>
      </div>

      {!customer ? (
        <div className="rounded-xl border border-border bg-card p-8 text-center text-xs text-muted-foreground">
          Add a laundry client first to view statements.
        </div>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
            <div className="rounded-xl border border-border bg-card p-4">
              <div className="text-xs font-medium text-muted-foreground">Total Billed</div>
              <div className="mt-1 text-xl font-bold text-foreground">{formatMoney(ledger.billed, currency)}</div>
            </div>
            <div className="rounded-xl border border-border bg-card p-4">
              <div className="text-xs font-medium text-muted-foreground">Total Paid</div>
              <div className="mt-1 text-xl font-bold text-emerald-600 dark:text-emerald-400">
                {formatMoney(ledger.paid, currency)}
              </div>
            </div>
            <div className="rounded-xl border border-border bg-card p-4">
              <div className="text-xs font-medium text-muted-foreground">Outstanding Balance</div>
              <div className="mt-1 text-xl font-bold text-amber-600 dark:text-amber-400">
                {formatMoney(ledger.balance, currency)}
              </div>
            </div>
            <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-4">
              <div className="text-xs font-medium text-emerald-800 dark:text-emerald-300">Available Credit Balance</div>
              <div className="mt-1 text-xl font-bold text-emerald-700 dark:text-emerald-300">
                {formatMoney(ledger.creditBal, currency)}
              </div>
            </div>
          </div>

          <div className="rounded-xl border border-border bg-card overflow-hidden">
            <div className="border-b border-border px-4 py-3 flex items-center justify-between">
              <div>
                <div className="text-sm font-bold text-foreground">{customer.name}</div>
                <div className="text-xs text-muted-foreground">
                  {customer.customerType || 'Walk-In'} {customer.phone ? `· ${customer.phone}` : ''}
                </div>
              </div>
              <button
                type="button"
                onClick={() => navigate('/sales/invoices/new')}
                className="print:hidden rounded-lg bg-primary px-3 py-1.5 text-xs font-semibold text-primary-foreground hover:opacity-90 cursor-pointer"
              >
                + New Drop-Off
              </button>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-border bg-muted/40 text-[11px] font-semibold uppercase text-muted-foreground">
                  <tr>
                    <th className="px-4 py-2.5">Date</th>
                    <th className="px-4 py-2.5">Reference</th>
                    <th className="px-4 py-2.5">Description</th>
                    <th className="px-4 py-2.5 text-right">Billed</th>
                    <th className="px-4 py-2.5 text-right">Paid / Credit</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {ledger.rows.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="px-4 py-8 text-center text-muted-foreground">
                        No transactions for this client yet.
                      </td>
                    </tr>
                  ) : (
                    ledger.rows.map((r, i) => (
                      <tr key={i}>
                        <td className="px-4 py-2.5 text-muted-foreground whitespace-nowrap">{formatDate(r.date)}</td>
                        <td className="px-4 py-2.5 font-medium text-foreground whitespace-nowrap">{r.ref}</td>
                        <td className="px-4 py-2.5 text-foreground">
                          {r.detail}
                          {r.tag && (
                            <span className="ml-2 rounded bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-700 dark:text-emerald-300">
                              {r.tag}
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-2.5 text-right text-foreground whitespace-nowrap">
                          {r.debit > 0 ? formatMoney(r.debit, currency) : '—'}
                        </td>
                        <td className="px-4 py-2.5 text-right text-emerald-700 dark:text-emerald-300 whitespace-nowrap">
                          {r.credit > 0 ? formatMoney(r.credit, currency) : '—'}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
    </div>
  );
}

/* ============================================================================
   10. LAUNDRY MESSAGE CENTER (/sales/messages & /message-center)
   ============================================================================ */
export function LaundryMessagesPage() {
  const { workspace, activeBusiness, refreshWorkspace, toast } = useApp();
  const bizId = activeBusiness?.id || '';
  const bizName = activeBusiness?.name || 'our laundry';

  const customers = useMemo(
    () => (workspace?.customers || []).filter((c) => c.businessId === bizId),
    [workspace?.customers, bizId]
  );
  const campaigns = useMemo(
    () => (workspace?.bulkSmsCampaigns || []).filter((c) => c.businessId === bizId),
    [workspace?.bulkSmsCampaigns, bizId]
  );

  const [mode, setMode] = useState<'single' | 'bulk'>('single');
  const [selectedCustomerId, setSelectedCustomerId] = useState(customers[0]?.id || '');
  const [phoneOverride, setPhoneOverride] = useState('');
  const [audiences, setAudiences] = useState<BulkSmsAudienceGroup[]>(['customers']);
  const [message, setMessage] = useState(
    LAUNDRY_SMS_TEMPLATES[0].text.replace('{business}', bizName)
  );
  const [busy, setBusy] = useState(false);

  function applyTemplate(tplText: string) {
    const cust = customers.find((c) => c.id === selectedCustomerId);
    let rendered = tplText.replace(/\{business\}/g, bizName);
    if (mode === 'single') {
      rendered = rendered.replace(/\{name\}/g, cust?.name || 'Customer');
    }
    setMessage(rendered);
  }

  function toggleAudience(aud: BulkSmsAudienceGroup) {
    setAudiences((prev) =>
      prev.includes(aud) ? prev.filter((a) => a !== aud) : [...prev, aud]
    );
  }

  async function handleSend(e: React.FormEvent) {
    e.preventDefault();
    if (!message.trim()) {
      toast('Enter a message first.', 'error');
      return;
    }
    setBusy(true);
    try {
      if (mode === 'single') {
        const cust = customers.find((c) => c.id === selectedCustomerId);
        const phone = phoneOverride.trim() || cust?.phone || '';
        if (!phone) {
          toast('Select a client with a phone number or enter a phone number.', 'error');
          return;
        }
        await api.sendBusinessSms(bizId, { phone, message: message.trim(), kind: 'laundry_update' });
        toast(`Laundry SMS sent to ${phone}.`, 'success');
      } else {
        if (audiences.length === 0) {
          toast('Choose at least one audience group.', 'error');
          return;
        }
        const res = await api.sendBulkSms(bizId, {
          audiences,
          scope: 'active_business',
          message: message.trim(),
        });
        toast(`Bulk SMS finished: ${res.campaign.sentCount} sent, ${res.campaign.failedCount} failed.`, 'success');
      }
      await refreshWorkspace();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not send SMS.', 'error');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-foreground">Laundry Message Center</h1>
        <p className="text-sm text-muted-foreground">
          Notify clients when clothes are received, ready for pickup, out for delivery, or send bulk laundry updates.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <form onSubmit={handleSend} className="lg:col-span-2 rounded-xl border border-border bg-card p-5 space-y-4">
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => setMode('single')}
              className={`rounded-lg border px-3.5 py-1.5 text-xs font-semibold cursor-pointer ${
                mode === 'single' ? 'border-primary bg-primary text-primary-foreground' : 'border-border text-muted-foreground'
              }`}
            >
              Single Client SMS
            </button>
            <button
              type="button"
              onClick={() => setMode('bulk')}
              className={`rounded-lg border px-3.5 py-1.5 text-xs font-semibold cursor-pointer ${
                mode === 'bulk' ? 'border-primary bg-primary text-primary-foreground' : 'border-border text-muted-foreground'
              }`}
            >
              Bulk SMS Broadcast
            </button>
          </div>

          {mode === 'single' ? (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-medium text-foreground">Laundry Client</label>
                <select
                  value={selectedCustomerId}
                  onChange={(e) => setSelectedCustomerId(e.target.value)}
                  className="w-full rounded-lg border border-border bg-background px-3 py-2 text-xs text-foreground"
                >
                  <option value="">Select client...</option>
                  {customers.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} {c.phone ? `(${c.phone})` : '(no phone)'}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-foreground">Or Direct Phone #</label>
                <input
                  type="text"
                  value={phoneOverride}
                  onChange={(e) => setPhoneOverride(e.target.value)}
                  placeholder="Optional override (e.g. 024...)"
                  className="w-full rounded-lg border border-border bg-background px-3 py-2 text-xs text-foreground"
                />
              </div>
            </div>
          ) : (
            <div className="space-y-2">
              <label className="block text-xs font-medium text-foreground">Recipient Groups</label>
              <div className="flex flex-wrap gap-2">
                {(['customers', 'debtors', 'suppliers', 'employees'] as BulkSmsAudienceGroup[]).map((aud) => {
                  const active = audiences.includes(aud);
                  return (
                    <button
                      key={aud}
                      type="button"
                      onClick={() => toggleAudience(aud)}
                      className={`rounded-full border px-3 py-1 text-xs font-medium capitalize cursor-pointer ${
                        active
                          ? 'border-primary bg-primary text-primary-foreground'
                          : 'border-border bg-background text-muted-foreground'
                      }`}
                    >
                      {active ? '✓ ' : ''}
                      {aud === 'customers' ? 'Clients' : aud}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          <div>
            <label className="mb-1.5 block text-xs font-medium text-foreground">Quick Laundry Templates</label>
            <div className="flex flex-wrap gap-1.5">
              {LAUNDRY_SMS_TEMPLATES.map((tpl) => (
                <button
                  key={tpl.key}
                  type="button"
                  onClick={() => applyTemplate(tpl.text)}
                  className="rounded-lg border border-border bg-muted/40 px-2.5 py-1 text-[11px] font-medium text-foreground hover:border-primary/40 cursor-pointer"
                >
                  {tpl.label}
                </button>
              ))}
            </div>
          </div>

          <div>
            <div className="mb-1 flex items-center justify-between text-xs">
              <label className="font-medium text-foreground">Message Text</label>
              <span className="text-muted-foreground">{message.length} chars</span>
            </div>
            <textarea
              rows={4}
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              className="w-full rounded-lg border border-border bg-background px-3 py-2 text-xs text-foreground focus:border-primary focus:outline-none"
            />
          </div>

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={busy}
              className="inline-flex items-center gap-2 rounded-lg bg-primary px-5 py-2 text-xs font-semibold text-primary-foreground hover:opacity-90 disabled:opacity-50 cursor-pointer"
            >
              <Send className="size-3.5" />
              {busy ? 'Sending...' : mode === 'single' ? 'Send Client SMS' : 'Send Bulk Broadcast'}
            </button>
          </div>
        </form>

        <div className="rounded-xl border border-border bg-card p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold text-foreground">Recent Broadcasts</h2>
            <button
              type="button"
              onClick={() => refreshWorkspace()}
              className="rounded-md p-1 text-muted-foreground hover:bg-muted cursor-pointer"
              title="Refresh"
            >
              <RefreshCw className="size-3.5" />
            </button>
          </div>
          {campaigns.length === 0 ? (
            <p className="text-xs text-muted-foreground">No bulk SMS campaigns sent yet.</p>
          ) : (
            <div className="space-y-2.5 max-h-96 overflow-y-auto pr-1">
              {campaigns.slice(0, 12).map((c) => (
                <div key={c.id} className="rounded-lg border border-border bg-muted/30 p-3 text-xs space-y-1">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-foreground capitalize">
                      {c.audiences.join(', ')}
                    </span>
                    <span className="text-[11px] text-muted-foreground">{formatDate(c.createdAt)}</span>
                  </div>
                  <p className="line-clamp-2 text-muted-foreground">{c.message}</p>
                  <div className="flex items-center gap-2 text-[11px]">
                    <span className="font-semibold text-emerald-600 dark:text-emerald-400">
                      {c.sentCount} sent
                    </span>
                    {c.failedCount > 0 && (
                      <span className="font-semibold text-rose-600 dark:text-rose-400">
                        {c.failedCount} failed
                      </span>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
