import React, { useEffect, useMemo, useRef, useState } from 'react';
import QRCode from 'qrcode';
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Copy,
  CreditCard,
  Download,
  FileCheck2,
  Home,
  Landmark,
  Printer,
  QrCode,
  Receipt,
  Search,
  ShoppingBag,
  Smartphone,
  Star,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { api } from '../lib/api';
import { downloadOfficialReceiptPdf } from '../lib/receiptPdf';
import { INDUSTRY_LABELS, formatDate, formatMoney } from '../lib/format';
import type {
  ApprenticeshipApplication,
  ApprenticeshipProgramme,
  Business,
  CatalogItem,
  GlobalSettings,
  HrLetter,
  Invoice,
  Payment,
} from '../types/ggap';
import { PublicLayout } from './PublicWebsite';

export function PublicPricesPage({ businessId }: { businessId: string }) {
  const { navigate, toast } = useApp();
  const [business, setBusiness] = useState<Business | null>(null);
  const [items, setItems] = useState<CatalogItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [cart, setCart] = useState<Record<string, number>>({});
  const [form, setForm] = useState({ customerName: '', customerPhone: '', customerEmail: '', notes: '' });
  const [submittedId, setSubmittedId] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    setLoading(true);
    api
      .getPublicPrices(businessId)
      .then((res) => {
        setBusiness(res.business);
        setItems(res.items);
      })
      .catch(() => setBusiness(null))
      .finally(() => setLoading(false));
  }, [businessId]);

  const selectedLines = useMemo(() => {
    return items
      .filter((i) => (cart[i.id] || 0) > 0)
      .map((i) => ({
        itemId: i.id,
        description: i.name,
        quantity: cart[i.id],
        unitPrice: i.unitPrice,
        total: cart[i.id] * i.unitPrice,
      }));
  }, [items, cart]);

  const cartTotal = selectedLines.reduce((s, l) => s + l.total, 0);

  async function submitRequest(e: React.FormEvent) {
    e.preventDefault();
    if (!business) return;
    if (selectedLines.length === 0) {
      toast('Choose at least one item.', 'error');
      return;
    }
    setSubmitting(true);
    try {
      const req = await api.submitInvoiceRequest(business.id, {
        ...form,
        lines: selectedLines,
      });
      setSubmittedId(req.id);
      setCart({});
      toast('Invoice request sent! Our team will contact you shortly.');
    } catch (err) {
      toast((err as Error).message, 'error');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <PublicLayout>
      <div className="mx-auto max-w-6xl px-6 py-10 sm:px-8 lg:px-12 space-y-8">
        <button
          type="button"
          onClick={() => navigate('/about')}
          className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-primary cursor-pointer"
        >
          <ArrowLeft className="size-4" />
          Back to businesses
        </button>

        {loading ? (
          <div className="py-16 text-center text-sm text-muted-foreground">Loading price list…</div>
        ) : !business ? (
          <div className="rounded-xl border border-border bg-card p-8 text-center text-sm text-muted-foreground">
            Price list not found.
          </div>
        ) : (
          <>
            <div className="rounded-xl border border-border bg-card p-6 space-y-2">
              <p className="text-xs font-bold uppercase tracking-widest text-primary">
                {INDUSTRY_LABELS[business.industry]} · Official Price List
              </p>
              <h1 className="text-3xl font-semibold tracking-tight">{business.name}</h1>
              {business.slogan && <p className="text-sm italic text-muted-foreground">“{business.slogan}”</p>}
              <p className="text-xs text-muted-foreground">
                {[business.phone, business.email, business.ghanaPostGps].filter(Boolean).join(' · ')}
              </p>
              {business.industry === 'printing_press' && (
                <div className="mt-3 grid gap-2 border-t border-border pt-3 text-xs sm:grid-cols-4">
                  <div>
                    <span className="text-muted-foreground">Flexy / sq.ft: </span>
                    <strong className="tabular-nums">{formatMoney(business.flexyPricePerSqft)}</strong>
                  </div>
                  <div>
                    <span className="text-muted-foreground">SAV / sq.ft: </span>
                    <strong className="tabular-nums">{formatMoney(business.savPricePerSqft)}</strong>
                  </div>
                  <div>
                    <span className="text-muted-foreground">Designer Flexy: </span>
                    <strong className="tabular-nums">{formatMoney(business.flexyPricePerSqftDesigner)}</strong>
                  </div>
                  <div>
                    <span className="text-muted-foreground">Designer SAV: </span>
                    <strong className="tabular-nums">{formatMoney(business.savPricePerSqftDesigner)}</strong>
                  </div>
                </div>
              )}
            </div>

            {submittedId ? (
              <div className="rounded-xl border border-primary/30 bg-primary/5 p-6 space-y-3">
                <div className="flex items-center gap-2 text-primary font-semibold">
                  <CheckCircle2 className="size-5" />
                  Invoice Request Submitted
                </div>
                <p className="text-sm text-muted-foreground">
                  Reference <span className="font-mono font-medium text-foreground">{submittedId}</span> has been sent
                  to {business.name}. A team member will issue your invoice and send your Mobile Money pay link.
                </p>
                <button
                  type="button"
                  onClick={() => setSubmittedId('')}
                  className="min-h-[44px] rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground cursor-pointer"
                >
                  Request another order
                </button>
              </div>
            ) : (
              <div className="grid gap-6 lg:grid-cols-[1.4fr_1fr]">
                <div className="rounded-xl border border-border bg-card overflow-hidden">
                  <div className="border-b border-border px-5 py-4 flex items-center justify-between">
                    <h2 className="font-semibold flex items-center gap-2">
                      <ShoppingBag className="size-4 text-primary" />
                      Available Products & Services ({items.length})
                    </h2>
                    <span className="text-xs text-muted-foreground">Select quantities to request invoice</span>
                  </div>
                  {items.length === 0 ? (
                    <div className="p-8 text-center text-sm text-muted-foreground">
                      Contact {business.phone || 'us'} for custom quotes on {business.name}.
                    </div>
                  ) : (
                    <div className="divide-y divide-border">
                      {items.map((item) => {
                        const qty = cart[item.id] || 0;
                        return (
                          <div key={item.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 text-sm">
                            <div className="min-w-0">
                              <div className="font-medium">{item.name}</div>
                              <div className="text-xs text-muted-foreground">
                                {item.code} · per {item.unit}
                              </div>
                            </div>
                            <div className="flex items-center gap-3">
                              <span className="font-semibold tabular-nums">
                                {formatMoney(item.unitPrice, business.currency)}
                              </span>
                              <input
                                type="number"
                                min={0}
                                aria-label={`Quantity for ${item.name}`}
                                value={qty}
                                onChange={(e) =>
                                  setCart((c) => ({ ...c, [item.id]: Math.max(0, Number(e.target.value || 0)) }))
                                }
                                className="h-10 w-20 rounded-md border border-input bg-background px-2.5 text-center tabular-nums"
                              />
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                <form onSubmit={submitRequest} className="rounded-xl border border-border bg-card p-5 space-y-4 self-start">
                  <h2 className="font-semibold">Request an Invoice</h2>
                  <div className="rounded-lg bg-muted/50 p-3 text-sm space-y-1">
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">Selected items</span>
                      <span className="font-medium tabular-nums">{selectedLines.length}</span>
                    </div>
                    <div className="flex justify-between text-base font-semibold">
                      <span>Estimated total</span>
                      <span className="text-primary tabular-nums">{formatMoney(cartTotal, business.currency)}</span>
                    </div>
                  </div>
                  <label className="block space-y-1 text-sm">
                    <span className="font-medium">Your name *</span>
                    <input
                      required
                      value={form.customerName}
                      onChange={(e) => setForm({ ...form, customerName: e.target.value })}
                      className="h-11 w-full rounded-md border border-input bg-background px-3"
                    />
                  </label>
                  <label className="block space-y-1 text-sm">
                    <span className="font-medium">Phone number *</span>
                    <input
                      required
                      placeholder="055..."
                      value={form.customerPhone}
                      onChange={(e) => setForm({ ...form, customerPhone: e.target.value })}
                      className="h-11 w-full rounded-md border border-input bg-background px-3"
                    />
                  </label>
                  <label className="block space-y-1 text-sm">
                    <span className="font-medium">Email (optional)</span>
                    <input
                      type="email"
                      value={form.customerEmail}
                      onChange={(e) => setForm({ ...form, customerEmail: e.target.value })}
                      className="h-11 w-full rounded-md border border-input bg-background px-3"
                    />
                  </label>
                  <label className="block space-y-1 text-sm">
                    <span className="font-medium">Notes / Dimensions / Deadline</span>
                    <textarea
                      rows={3}
                      value={form.notes}
                      onChange={(e) => setForm({ ...form, notes: e.target.value })}
                      className="w-full rounded-md border border-input bg-background p-3 text-sm"
                    />
                  </label>
                  <button
                    type="submit"
                    disabled={submitting || selectedLines.length === 0}
                    className="min-h-[44px] w-full rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground hover:bg-primary/90 disabled:opacity-50 cursor-pointer"
                  >
                    {submitting ? 'Submitting...' : 'Submit invoice request'}
                  </button>
                </form>
              </div>
            )}
          </>
        )}
      </div>
    </PublicLayout>
  );
}

export function ApplyVacancyPage({ vacancyId }: { vacancyId: string }) {
  const { publicSite, navigate, toast } = useApp();
  const vacancy = publicSite?.vacancies.find((v) => v.id === vacancyId);
  const [form, setForm] = useState({ fullName: '', phone: '', email: '', qualifications: '', coverNote: '' });
  const [submitting, setSubmitting] = useState(false);
  const [done, setDone] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!vacancy) return;
    setSubmitting(true);
    try {
      await api.applyVacancy(vacancy.id, form);
      setDone(true);
      toast('Application submitted!');
    } catch (err) {
      toast((err as Error).message, 'error');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <PublicLayout>
      <div className="mx-auto max-w-3xl px-6 py-12 sm:px-8 space-y-6">
        <button
          type="button"
          onClick={() => navigate('/vacancies')}
          className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-primary cursor-pointer"
        >
          <ArrowLeft className="size-4" />
          All job vacancies
        </button>

        {!vacancy ? (
          <div className="rounded-xl border border-border bg-card p-8 text-center text-sm text-muted-foreground">
            Vacancy not found or closed.
          </div>
        ) : done ? (
          <div className="rounded-xl border border-primary/30 bg-primary/5 p-8 space-y-3">
            <h1 className="text-2xl font-semibold text-primary">Application Received</h1>
            <p className="text-sm text-muted-foreground">
              Thank you for applying for <strong>{vacancy.title}</strong>. Our HR team will review your qualifications
              and reach out via phone or email.
            </p>
            <button
              type="button"
              onClick={() => navigate('/vacancies')}
              className="min-h-[44px] rounded-md bg-primary px-5 text-sm font-medium text-primary-foreground cursor-pointer"
            >
              Back to vacancies
            </button>
          </div>
        ) : (
          <div className="rounded-xl border border-border bg-card p-6 sm:p-8 space-y-6">
            <div className="border-b border-border pb-4 space-y-2">
              <p className="text-xs font-bold uppercase tracking-widest text-primary">
                {vacancy.department} · {vacancy.employmentType}
              </p>
              <h1 className="text-2xl sm:text-3xl font-semibold">{vacancy.title}</h1>
              <p className="text-sm text-muted-foreground">
                Location: {vacancy.location} · Closes {formatDate(vacancy.closingDate)}
              </p>
              <p className="pt-2 text-sm leading-6">{vacancy.summary}</p>
              {vacancy.requirements && (
                <p className="text-xs text-muted-foreground">
                  <strong>Requirements:</strong> {vacancy.requirements}
                </p>
              )}
            </div>

            <form onSubmit={submit} className="space-y-4">
              <div className="grid gap-4 sm:grid-cols-2">
                <label className="block space-y-1 text-sm">
                  <span className="font-medium">Full name *</span>
                  <input
                    required
                    value={form.fullName}
                    onChange={(e) => setForm({ ...form, fullName: e.target.value })}
                    className="h-11 w-full rounded-md border border-input bg-background px-3"
                  />
                </label>
                <label className="block space-y-1 text-sm">
                  <span className="font-medium">Phone number *</span>
                  <input
                    required
                    value={form.phone}
                    onChange={(e) => setForm({ ...form, phone: e.target.value })}
                    className="h-11 w-full rounded-md border border-input bg-background px-3"
                  />
                </label>
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <label className="block space-y-1 text-sm">
                  <span className="font-medium">Email</span>
                  <input
                    type="email"
                    value={form.email}
                    onChange={(e) => setForm({ ...form, email: e.target.value })}
                    className="h-11 w-full rounded-md border border-input bg-background px-3"
                  />
                </label>
                <label className="block space-y-1 text-sm">
                  <span className="font-medium">Qualifications</span>
                  <input
                    placeholder="e.g. SHS / HND / BSc"
                    value={form.qualifications}
                    onChange={(e) => setForm({ ...form, qualifications: e.target.value })}
                    className="h-11 w-full rounded-md border border-input bg-background px-3"
                  />
                </label>
              </div>
              <label className="block space-y-1 text-sm">
                <span className="font-medium">Cover note / experience</span>
                <textarea
                  rows={4}
                  value={form.coverNote}
                  onChange={(e) => setForm({ ...form, coverNote: e.target.value })}
                  className="w-full rounded-md border border-input bg-background p-3 text-sm"
                />
              </label>
              <button
                type="submit"
                disabled={submitting}
                className="min-h-[44px] rounded-md bg-primary px-6 text-sm font-medium text-primary-foreground hover:bg-primary/90 disabled:opacity-50 cursor-pointer"
              >
                {submitting ? 'Submitting...' : 'Submit application'}
              </button>
            </form>
          </div>
        )}
      </div>
    </PublicLayout>
  );
}

interface CounterOpenInvoice {
  id: string;
  invoiceNumber: string;
  customerName: string;
  issueDate: string;
  dueDate: string;
  total: number;
  paidAmount: number;
  balance: number;
  status: string;
  reviewToken?: string;
}

export function PublicQrPayPage({ token }: { token: string }) {
  const { user, navigate, toast } = useApp();
  const [data, setData] = useState<{
    mode?: 'invoice' | 'counter';
    invoice?: Invoice;
    openInvoices?: CounterOpenInvoice[];
    business: Business;
    customerPhone?: string;
    payable: boolean;
    paystackReady?: boolean;
    acceptPaymentLinks?: boolean;
  } | null>(null);
  const [loading, setLoading] = useState(true);
  const [lookup, setLookup] = useState('');
  const [selectedInvoiceId, setSelectedInvoiceId] = useState('');
  const [payPlatform, setPayPlatform] = useState<'mobile_money' | 'bank_transfer' | 'paystack'>('mobile_money');
  const [network, setNetwork] = useState('MTN MoMo');
  const [payerName, setPayerName] = useState('');
  const [payerPhone, setPayerPhone] = useState('');
  const [reference, setReference] = useState('');
  const [payerEmail, setPayerEmail] = useState('');
  const [paying, setPaying] = useState(false);
  const [payingPaystack, setPayingPaystack] = useState(false);

  async function loadQr(q?: string) {
    setLoading(true);
    try {
      const res = await api.getQrPay(token, q);
      setData(res);
      const ps = res.business?.paymentSettings;
      if (ps?.acceptMomo === false) {
        if (ps?.acceptBankTransfer !== false) setPayPlatform('bank_transfer');
        else if (res.paystackReady) setPayPlatform('paystack');
      }
      if (res.invoice) {
        setSelectedInvoiceId(res.invoice.id);
        setPayerName(res.invoice.customerName);
        setPayerPhone(res.customerPhone || '');
      } else if (res.openInvoices && res.openInvoices.length > 0) {
        setSelectedInvoiceId((curr) =>
          curr && res.openInvoices!.some((i) => i.id === curr) ? curr : res.openInvoices![0].id
        );
      }
    } catch {
      setData(null);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadQr();
  }, [token]);

  const activeCounterInv =
    data?.mode === 'counter'
      ? data.openInvoices?.find((i) => i.id === selectedInvoiceId) || data.openInvoices?.[0]
      : undefined;

  const targetInvId = data?.invoice?.id || activeCounterInv?.id || '';
  const targetInvNumber = data?.invoice?.invoiceNumber || activeCounterInv?.invoiceNumber || '';
  const targetCustomerName = data?.invoice?.customerName || activeCounterInv?.customerName || '';
  const balance = data?.invoice
    ? Math.max(0, data.invoice.total - data.invoice.paidAmount)
    : activeCounterInv
    ? Math.max(0, activeCounterInv.balance)
    : 0;

  async function handlePay(e: React.FormEvent) {
    e.preventDefault();
    if (!data || !targetInvId) return;
    setPaying(true);
    try {
      const res = await api.payQr(token, {
        invoiceId: targetInvId,
        method: payPlatform === 'bank_transfer' ? 'bank_transfer' : 'mobile_money',
        network,
        bankName: data.business?.paymentSettings?.bankName || '',
        payerName: payerName || targetCustomerName,
        payerPhone,
        reference: reference.trim() || undefined,
      });
      toast(`Payment ${res.payment.receiptNumber} confirmed! Invoice ${res.invoice.status.toUpperCase()}.`);
      navigate(`/receipt/${res.payment.id}?confirmed=1&qrToken=${encodeURIComponent(token)}`);
    } catch (err) {
      toast((err as Error).message, 'error');
    } finally {
      setPaying(false);
    }
  }

  async function startPaystackCheckout() {
    if (!data || !targetInvId) return;
    setPayingPaystack(true);
    try {
      const init = await api.initPublicPaystack(targetInvId, {
        amount: balance,
        email: payerEmail.trim() || undefined,
        callbackUrl: `${window.location.origin}/pay/${targetInvId}?verify=1&qrToken=${encodeURIComponent(token)}`,
      });
      window.location.assign(init.authorizationUrl);
    } catch (error) {
      toast((error as Error).message, 'error');
      setPayingPaystack(false);
    }
  }

  function handleBackToPaymentPage() {
    if (user) {
      navigate('/sales/payments');
      return;
    }
    if (targetInvId) {
      navigate(`/pay/${targetInvId}?qrToken=${encodeURIComponent(token)}`);
      return;
    }
    if (typeof window !== 'undefined' && window.history.length > 1) {
      window.history.back();
      return;
    }
    navigate('/');
  }

  const ps = data?.business?.paymentSettings;
  const pct = Math.max(0, Number(ps?.serviceChargePercent || 0));
  const fixed = Math.max(0, Number(ps?.serviceChargeFixed || 0));
  const serviceCharge = balance > 0 ? Math.round(((balance * pct) / 100 + fixed) * 100) / 100 : 0;
  const totalPayable = Math.round((balance + serviceCharge) * 100) / 100;
  const linksAccepted =
    data?.acceptPaymentLinks !== false && ps?.acceptPaymentLinks !== false;
  const momoAllowed = ps?.acceptMomo !== false;
  const bankAllowed = ps?.acceptBankTransfer !== false;

  return (
    <div className="min-h-screen bg-secondary/40 px-4 py-10">
      <div className="mx-auto max-w-lg space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <button
            type="button"
            onClick={handleBackToPaymentPage}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-md border border-border bg-card px-3.5 text-xs font-medium text-foreground hover:bg-secondary cursor-pointer"
          >
            <ArrowLeft className="size-3.5" />
            Back to Payment Page
          </button>
          <button
            type="button"
            onClick={() => navigate('/')}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-md border border-border bg-card px-3.5 text-xs font-medium text-foreground hover:bg-secondary cursor-pointer"
          >
            <Home className="size-3.5" />
            Back to Home Page
          </button>
        </div>

        <div className="rounded-xl border border-border bg-card p-6 shadow-sm space-y-5">
          <div className="text-center space-y-1">
            <div className="mx-auto flex size-11 items-center justify-center rounded-lg bg-primary/10 text-primary">
              <QrCode className="size-6" />
            </div>
            <h1 className="text-xl font-semibold">{data?.business?.name || "G'GAP QR Checkout"}</h1>
            <p className="text-xs text-muted-foreground">
              Select your invoice and pay via Direct MoMo, Bank Transfer, or Paystack for instant receipt confirmation.
            </p>
          </div>

          {loading ? (
            <div className="py-10 text-center text-sm text-muted-foreground">Looking up QR payment link…</div>
          ) : !data ? (
            <div className="rounded-lg border border-destructive/30 bg-destructive/5 p-4 text-center text-sm text-destructive">
              Could not find your bill.
            </div>
          ) : (
            <>
              {data.mode === 'counter' && (
                <div className="space-y-2.5 text-sm">
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      void loadQr(lookup);
                    }}
                    className="flex gap-2"
                  >
                    <input
                      value={lookup}
                      onChange={(e) => setLookup(e.target.value)}
                      placeholder="Search invoice # or customer name..."
                      className="h-10 flex-1 rounded-md border border-input bg-background px-3 text-sm"
                    />
                    <button
                      type="submit"
                      className="inline-flex h-10 items-center gap-1 rounded-md border border-border px-3 text-xs font-medium hover:bg-secondary cursor-pointer"
                    >
                      <Search className="size-3.5" />
                      Find
                    </button>
                  </form>
                  {data.openInvoices && data.openInvoices.length > 0 && (
                    <label className="block space-y-1 text-xs">
                      <span className="font-medium text-muted-foreground">Select open invoice</span>
                      <select
                        value={targetInvId}
                        onChange={(e) => {
                          const chosen = data.openInvoices?.find((i) => i.id === e.target.value);
                          setSelectedInvoiceId(e.target.value);
                          if (chosen) setPayerName(chosen.customerName);
                        }}
                        className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
                      >
                        {data.openInvoices.map((inv) => (
                          <option key={inv.id} value={inv.id}>
                            {inv.invoiceNumber} — {inv.customerName} ({formatMoney(inv.balance, data.business.currency)})
                          </option>
                        ))}
                      </select>
                    </label>
                  )}
                </div>
              )}

              {targetInvId && (
                <div className="rounded-lg border border-border bg-muted/40 p-4 text-sm space-y-1.5">
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Invoice</span>
                    <span className="font-mono font-semibold">{targetInvNumber}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Customer</span>
                    <span className="font-medium">{targetCustomerName}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Balance owed</span>
                    <span className="font-medium tabular-nums">{formatMoney(balance, data.business?.currency)}</span>
                  </div>
                  {serviceCharge > 0 && (
                    <div className="flex justify-between text-xs text-muted-foreground">
                      <span>Service charge</span>
                      <span className="tabular-nums">{formatMoney(serviceCharge, data.business?.currency)}</span>
                    </div>
                  )}
                  <div className="flex justify-between border-t border-border pt-2">
                    <span className="font-medium">Total to pay</span>
                    <span className="text-lg font-bold text-primary tabular-nums">
                      {formatMoney(totalPayable, data.business?.currency)}
                    </span>
                  </div>
                </div>
              )}

              {!data.payable || balance <= 0 ? (
                <div className="space-y-3 text-center">
                  <p className="text-sm font-medium text-primary">
                    {data.mode === 'counter'
                      ? 'No unpaid invoices match your search right now.'
                      : 'This invoice is already paid in full.'}
                  </p>
                  {data.invoice && (
                    <button
                      type="button"
                      onClick={() => navigate(`/pay/${data.invoice!.id}/receipt`)}
                      className="min-h-[44px] w-full rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground cursor-pointer"
                    >
                      View payment receipt
                    </button>
                  )}
                </div>
              ) : !linksAccepted ? (
                <div className="rounded-lg border border-border bg-muted/40 p-4 text-sm text-muted-foreground text-center">
                  Online link payments are temporarily paused by {data.business.name}. Contact {data.business.phone}.
                </div>
              ) : (
                <div className="space-y-4 text-sm">
                  <div className="grid gap-2 sm:grid-cols-3">
                    {momoAllowed && (
                      <button
                        type="button"
                        onClick={() => setPayPlatform('mobile_money')}
                        className={`inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-lg border px-2.5 text-xs font-semibold cursor-pointer ${
                          payPlatform === 'mobile_money'
                            ? 'border-primary bg-primary text-primary-foreground'
                            : 'border-border bg-background text-foreground hover:bg-secondary'
                        }`}
                      >
                        <Smartphone className="size-3.5" />
                        Direct MoMo
                      </button>
                    )}
                    {bankAllowed && (
                      <button
                        type="button"
                        onClick={() => setPayPlatform('bank_transfer')}
                        className={`inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-lg border px-2.5 text-xs font-semibold cursor-pointer ${
                          payPlatform === 'bank_transfer'
                            ? 'border-primary bg-primary text-primary-foreground'
                            : 'border-border bg-background text-foreground hover:bg-secondary'
                        }`}
                      >
                        <Landmark className="size-3.5" />
                        Bank Transfer
                      </button>
                    )}
                    {data.paystackReady && (
                      <button
                        type="button"
                        onClick={() => setPayPlatform('paystack')}
                        className={`inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-lg border px-2.5 text-xs font-semibold cursor-pointer ${
                          payPlatform === 'paystack'
                            ? 'border-primary bg-primary text-primary-foreground'
                            : 'border-border bg-background text-foreground hover:bg-secondary'
                        }`}
                      >
                        <CreditCard className="size-3.5" />
                        Paystack
                      </button>
                    )}
                  </div>

                  {payPlatform === 'mobile_money' && (
                    <div className="rounded-lg bg-secondary/50 p-3 text-xs space-y-1">
                      <div className="font-semibold">
                        Merchant: {ps?.momoMerchantNetwork || 'MTN MoMo'} · {ps?.momoMerchantNumber || data.business.phone}
                      </div>
                      <div className="text-muted-foreground">
                        {ps?.momoAccountName || data.business.name} · Ref: {targetInvNumber}
                      </div>
                    </div>
                  )}

                  {payPlatform === 'bank_transfer' && (
                    <div className="rounded-lg bg-secondary/50 p-3 text-xs space-y-1">
                      <div className="font-semibold">
                        Bank: {ps?.bankName || 'Business Bank'} · Acc: {ps?.bankAccountNumber || data.business.phone}
                      </div>
                      <div className="text-muted-foreground">
                        {ps?.momoAccountName || data.business.name}
                        {ps?.bankBranch ? ` · ${ps.bankBranch}` : ''} · Ref: {targetInvNumber}
                      </div>
                    </div>
                  )}

                  {payPlatform === 'paystack' && data.paystackReady ? (
                    <div className="space-y-3">
                      <label className="block space-y-1">
                        <span className="font-medium">Receipt email (optional)</span>
                        <input
                          type="email"
                          placeholder="customer@email.com"
                          value={payerEmail}
                          onChange={(e) => setPayerEmail(e.target.value)}
                          className="h-11 w-full rounded-md border border-input bg-background px-3"
                        />
                      </label>
                      <button
                        type="button"
                        disabled={payingPaystack}
                        onClick={() => void startPaystackCheckout()}
                        className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-md bg-primary px-4 text-sm font-semibold text-primary-foreground hover:bg-primary/90 disabled:opacity-50 cursor-pointer"
                      >
                        <CreditCard className="size-4" />
                        {payingPaystack
                          ? 'Connecting Paystack...'
                          : `Pay ${formatMoney(totalPayable, data.business?.currency)} via Paystack`}
                      </button>
                    </div>
                  ) : (
                    <form onSubmit={handlePay} className="space-y-3">
                      <label className="block space-y-1">
                        <span className="font-medium">Your / Sender name</span>
                        <input
                          required
                          value={payerName || targetCustomerName}
                          onChange={(e) => setPayerName(e.target.value)}
                          className="h-11 w-full rounded-md border border-input bg-background px-3"
                        />
                      </label>

                      {payPlatform === 'mobile_money' ? (
                        <div className="grid gap-3 sm:grid-cols-2">
                          <label className="block space-y-1">
                            <span className="font-medium">Network</span>
                            <select
                              value={network}
                              onChange={(e) => setNetwork(e.target.value)}
                              className="h-11 w-full rounded-md border border-input bg-background px-3"
                            >
                              <option value="MTN MoMo">MTN MoMo</option>
                              <option value="Telecel Cash">Telecel Cash</option>
                              <option value="AT Money">AT Money</option>
                            </select>
                          </label>
                          <label className="block space-y-1">
                            <span className="font-medium">Mobile Money number *</span>
                            <input
                              required
                              placeholder="055..."
                              value={payerPhone}
                              onChange={(e) => setPayerPhone(e.target.value)}
                              className="h-11 w-full rounded-md border border-input bg-background px-3"
                            />
                          </label>
                        </div>
                      ) : (
                        <label className="block space-y-1">
                          <span className="font-medium">Bank Transfer Reference *</span>
                          <input
                            required
                            placeholder="e.g. TRF-928371"
                            value={reference}
                            onChange={(e) => setReference(e.target.value)}
                            className="h-11 w-full rounded-md border border-input bg-background px-3 font-mono"
                          />
                        </label>
                      )}

                      <button
                        type="submit"
                        disabled={paying}
                        className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground hover:bg-primary/90 disabled:opacity-50 cursor-pointer"
                      >
                        {payPlatform === 'bank_transfer' ? <Landmark className="size-4" /> : <Smartphone className="size-4" />}
                        {paying
                          ? 'Confirming payment...'
                          : payPlatform === 'bank_transfer'
                          ? `Confirm Bank Transfer (${formatMoney(totalPayable, data.business?.currency)})`
                          : `Pay ${formatMoney(totalPayable, data.business?.currency)} with Direct MoMo`}
                      </button>
                    </form>
                  )}
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}

export function PublicReceiptPage({ id }: { id: string }) {
  const { user, navigate, toast } = useApp();
  const [data, setData] = useState<{ payment: Payment; invoice?: Invoice; business?: Business } | null>(null);
  const [loading, setLoading] = useState(true);
  const [downloadingPdf, setDownloadingPdf] = useState(false);
  const [reviewQrUrl, setReviewQrUrl] = useState('');
  const autoDownloadedRef = useRef(false);

  const searchParams =
    typeof window !== 'undefined' ? new URLSearchParams(window.location.search) : new URLSearchParams();
  const justConfirmed = searchParams.get('confirmed') === '1';
  const autoDownload = searchParams.get('download') === '1';
  const qrToken = searchParams.get('qrToken') || '';

  useEffect(() => {
    setLoading(true);
    autoDownloadedRef.current = false;
    api
      .getPublicReceipt(id)
      .then(setData)
      .catch(() => setData(null))
      .finally(() => setLoading(false));
  }, [id]);

  const payOrigin =
    data?.business?.paymentSettings?.paymentLinkBaseUrl?.replace(/\/+$/, '') ||
    (typeof window !== 'undefined' ? window.location.origin : 'https://g-gap-buz.app');
  const receiptLink = data ? `${payOrigin}/receipt/${data.payment.id}` : '';
  const reviewToken = data?.invoice?.reviewToken || (data ? `rev-${data.payment.invoiceNumber.toLowerCase()}` : '');
  const reviewLink = reviewToken ? `${payOrigin}/review/${reviewToken}` : '';

  useEffect(() => {
    if (!reviewLink) {
      setReviewQrUrl('');
      return;
    }
    let alive = true;
    QRCode.toDataURL(reviewLink, { width: 180, margin: 1 })
      .then((u) => {
        if (alive) setReviewQrUrl(u);
      })
      .catch(() => {
        if (alive) setReviewQrUrl('');
      });
    return () => {
      alive = false;
    };
  }, [reviewLink]);

  async function handleDownloadPdf() {
    if (!data) return;
    setDownloadingPdf(true);
    try {
      await downloadOfficialReceiptPdf({
        payment: data.payment,
        invoice: data.invoice,
        business: data.business,
        origin: payOrigin,
      });
      toast(`Downloaded ${data.payment.receiptNumber}.pdf`);
    } catch (err) {
      toast((err as Error).message, 'error');
    } finally {
      setDownloadingPdf(false);
    }
  }

  useEffect(() => {
    if (autoDownload && data && !autoDownloadedRef.current) {
      autoDownloadedRef.current = true;
      void handleDownloadPdf();
    }
  }, [autoDownload, data]);

  function handleBackToPaymentPage() {
    if (user) {
      navigate('/sales/payments');
      return;
    }
    if (qrToken) {
      navigate(`/qr-pay/${qrToken}`);
      return;
    }
    if (data?.payment?.invoiceId) {
      navigate(`/pay/${data.payment.invoiceId}`);
      return;
    }
    navigate('/');
  }

  const balanceRemaining = data?.invoice
    ? Math.max(0, data.invoice.total - data.invoice.paidAmount)
    : 0;

  return (
    <div className="min-h-screen bg-secondary/40 px-4 py-10">
      <div className="mx-auto max-w-xl space-y-4">
        <div className="no-print flex flex-wrap items-center justify-between gap-2">
          <button
            type="button"
            onClick={handleBackToPaymentPage}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-md border border-border bg-card px-3.5 text-xs font-medium text-foreground hover:bg-secondary cursor-pointer"
          >
            <ArrowLeft className="size-3.5" />
            Back to Payment Page
          </button>
          <button
            type="button"
            onClick={() => navigate('/')}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-md border border-border bg-card px-3.5 text-xs font-medium text-foreground hover:bg-secondary cursor-pointer"
          >
            <Home className="size-3.5" />
            Back to Home Page
          </button>
        </div>

        {data && (
          <div className="no-print rounded-xl border border-emerald-600/30 bg-emerald-500/10 p-4 flex items-start gap-3">
            <CheckCircle2 className="size-5 shrink-0 text-emerald-700 dark:text-emerald-400 mt-0.5" />
            <div className="text-sm space-y-1">
              <div className="font-semibold text-emerald-900 dark:text-emerald-200">
                {justConfirmed
                  ? `Payment Confirmed — Official Receipt ${data.payment.receiptNumber} Issued`
                  : `Confirmed Official Payment Receipt (${data.payment.receiptNumber})`}
              </div>
              <p className="text-xs text-muted-foreground">
                {balanceRemaining <= 0
                  ? `Invoice ${data.payment.invoiceNumber} is now PAID IN FULL and recorded in today's receipts.`
                  : `Recorded against ${data.payment.invoiceNumber}. Remaining balance: ${formatMoney(balanceRemaining, data.business?.currency)}.`}
              </p>
            </div>
          </div>
        )}

        <div className="rounded-xl border border-border bg-card p-6 sm:p-8 shadow-sm space-y-6">
          {loading ? (
            <div className="py-12 text-center text-sm text-muted-foreground">Loading payment receipt…</div>
          ) : !data ? (
            <div className="py-10 text-center text-sm text-muted-foreground">Payment receipt not found.</div>
          ) : (
            <>
              <div className="flex flex-wrap items-start justify-between gap-4 border-b border-border pb-4">
                <div>
                  <p className="text-xs font-bold uppercase tracking-widest text-primary">
                    Official Payment Receipt
                  </p>
                  <h1 className="text-2xl font-semibold">{data.business?.name || "G'GAP Group"}</h1>
                  <p className="text-xs text-muted-foreground">
                    {data.business?.address} · {data.business?.phone}
                  </p>
                </div>
                <div className="text-right">
                  <div className="font-mono text-sm font-semibold">{data.payment.receiptNumber}</div>
                  <div className="text-xs text-muted-foreground">{formatDate(data.payment.paymentDate)}</div>
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-2 text-sm">
                <div>
                  <div className="text-xs text-muted-foreground">Received from</div>
                  <div className="font-semibold">{data.payment.customerName}</div>
                </div>
                <div>
                  <div className="text-xs text-muted-foreground">Invoice settled</div>
                  <div className="font-mono font-medium">{data.payment.invoiceNumber}</div>
                </div>
                <div>
                  <div className="text-xs text-muted-foreground">Payment method</div>
                  <div className="capitalize">{data.payment.method.replace('_', ' ')}</div>
                </div>
                <div>
                  <div className="text-xs text-muted-foreground">Reference</div>
                  <div className="font-mono">{data.payment.reference || '—'}</div>
                </div>
              </div>

              <div className="rounded-lg border border-primary/20 bg-primary/5 p-5 flex items-center justify-between">
                <div className="flex items-center gap-2 text-sm font-medium">
                  <Receipt className="size-5 text-primary" />
                  Amount Paid
                </div>
                <div className="text-2xl font-bold text-primary tabular-nums">
                  {formatMoney(data.payment.amount, data.business?.currency)}
                </div>
              </div>

              <div className="no-print flex flex-wrap justify-between gap-2 border-t border-border pt-4">
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={downloadingPdf}
                    onClick={() => void handleDownloadPdf()}
                    className="inline-flex min-h-[44px] items-center gap-2 rounded-md bg-primary px-4 text-sm font-semibold text-primary-foreground hover:bg-primary/90 disabled:opacity-50 cursor-pointer"
                  >
                    <Download className="size-4" />
                    {downloadingPdf ? 'Preparing PDF...' : 'Download receipt (PDF)'}
                  </button>
                  <button
                    type="button"
                    onClick={() => window.print()}
                    className="inline-flex min-h-[44px] items-center gap-2 rounded-md border border-border px-4 text-sm font-medium hover:bg-secondary cursor-pointer"
                  >
                    <Printer className="size-4" />
                    Print
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard?.writeText(`${receiptLink}?download=1`);
                      toast('Receipt download link copied!');
                    }}
                    className="inline-flex min-h-[44px] items-center gap-2 rounded-md border border-border px-3.5 text-sm font-medium hover:bg-secondary cursor-pointer"
                  >
                    <Copy className="size-4" />
                    Copy link
                  </button>
                </div>
              </div>

              {/* Post-Payment Service Rating Card for Management Decisions */}
              {reviewToken && (
                <div className="no-print rounded-xl border border-amber-500/30 bg-amber-500/5 p-4 flex flex-col sm:flex-row items-start sm:items-center gap-4">
                  {reviewQrUrl && (
                    <img
                      src={reviewQrUrl}
                      alt="Scan to rate our service"
                      className="size-20 shrink-0 rounded-md border border-border bg-white p-1"
                    />
                  )}
                  <div className="min-w-0 flex-1 space-y-2">
                    <div className="flex items-center gap-1.5 text-sm font-semibold text-foreground">
                      <Star className="size-4 text-amber-500 fill-amber-500" />
                      Rate Our Service for Management
                    </div>
                    <p className="text-xs text-muted-foreground">
                      Tell management how we performed on customer service, quality, and delivery speed.
                    </p>
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => navigate(`/review/${reviewToken}`)}
                        className="inline-flex min-h-[38px] items-center gap-1.5 rounded-md bg-amber-600 px-3.5 text-xs font-semibold text-white hover:bg-amber-700 cursor-pointer"
                      >
                        <Star className="size-3.5" />
                        Rate our service →
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          navigator.clipboard?.writeText(reviewLink);
                          toast('Service rating link copied!');
                        }}
                        className="inline-flex min-h-[38px] items-center gap-1.5 rounded-md border border-border bg-background px-3 text-xs font-medium hover:bg-secondary cursor-pointer"
                      >
                        <Copy className="size-3.5" />
                        Copy rating link
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}

export function PublicReviewPage({ token }: { token: string }) {
  const { user, navigate, toast } = useApp();
  const [info, setInfo] = useState<{
    businessName: string;
    invoiceNumber: string;
    customerName: string;
    submitted: boolean;
  } | null>(null);
  const [loading, setLoading] = useState(true);
  const [ratings, setRatings] = useState({ service: 5, quality: 5, timeliness: 5 });
  const [comments, setComments] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    setLoading(true);
    api
      .getPublicReview(token)
      .then((res) => setInfo(res))
      .catch(() => setInfo(null))
      .finally(() => setLoading(false));
  }, [token]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    try {
      await api.submitPublicReview(token, {
        serviceRating: ratings.service,
        qualityRating: ratings.quality,
        timelinessRating: ratings.timeliness,
        comments,
      });
      setInfo((prev) => (prev ? { ...prev, submitted: true } : prev));
      toast('Thank you for rating G’GAP!');
    } catch (err) {
      toast((err as Error).message, 'error');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="min-h-screen bg-secondary/40 px-4 py-10">
      <div className="mx-auto max-w-lg space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => navigate(user ? '/sales/payments' : '/')}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-md border border-border bg-card px-3.5 text-xs font-medium text-foreground hover:bg-secondary cursor-pointer"
          >
            <ArrowLeft className="size-3.5" />
            {user ? 'Back to Payment Page' : 'Back'}
          </button>
          <button
            type="button"
            onClick={() => navigate('/')}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-md border border-border bg-card px-3.5 text-xs font-medium text-foreground hover:bg-secondary cursor-pointer"
          >
            <Home className="size-3.5" />
            Back to Home Page
          </button>
        </div>

        <div className="rounded-xl border border-border bg-card p-6 sm:p-8 shadow-sm space-y-6">
          {loading ? (
            <div className="py-12 text-center text-sm text-muted-foreground">Loading review form…</div>
          ) : !info ? (
            <div className="py-10 text-center text-sm text-muted-foreground">Review link not found.</div>
          ) : (
            <>
              <div className="border-b border-border pb-4 space-y-1">
                <p className="text-xs font-bold uppercase tracking-widest text-primary">Customer Feedback</p>
                <h1 className="text-2xl font-semibold">{info.businessName}</h1>
                <p className="text-sm text-muted-foreground">
                  {info.customerName} · Invoice <span className="font-mono">{info.invoiceNumber}</span>
                </p>
              </div>

              {info.submitted ? (
                <div className="rounded-lg border border-primary/30 bg-primary/5 p-5 text-center space-y-2">
                  <CheckCircle2 className="mx-auto size-8 text-primary" />
                  <div className="font-semibold">Thank you! Your review has been recorded.</div>
                  <p className="text-xs text-muted-foreground">
                    Your feedback helps our Ekumfi Essarkyir team maintain high standards.
                  </p>
                </div>
              ) : (
                <form onSubmit={submit} className="space-y-5">
                  {[
                    { key: 'service' as const, label: 'Customer service' },
                    { key: 'quality' as const, label: 'Service / production quality' },
                    { key: 'timeliness' as const, label: 'Timeliness' },
                  ].map((area) => (
                    <fieldset key={area.key} className="space-y-2">
                      <legend className="text-sm font-medium">{area.label}</legend>
                      <div className="flex gap-2">
                        {[1, 2, 3, 4, 5].map((n) => (
                          <button
                            key={n}
                            type="button"
                            onClick={() => setRatings((r) => ({ ...r, [area.key]: n }))}
                            aria-label={`${area.label}: ${n} stars`}
                            className={`inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-md border transition-colors cursor-pointer ${
                              ratings[area.key] >= n
                                ? 'border-accent bg-accent/15 text-accent'
                                : 'border-border bg-background text-muted-foreground'
                            }`}
                          >
                            <Star className={`size-5 ${ratings[area.key] >= n ? 'fill-current' : ''}`} />
                          </button>
                        ))}
                      </div>
                    </fieldset>
                  ))}
                <label className="block space-y-1 text-sm">
                  <span className="font-medium">Comments (optional)</span>
                  <textarea
                    rows={3}
                    placeholder="Share what stood out or what we can improve…"
                    value={comments}
                    onChange={(e) => setComments(e.target.value)}
                    className="w-full rounded-md border border-input bg-background p-3 text-sm"
                  />
                </label>
                <button
                  type="submit"
                  disabled={submitting}
                  className="min-h-[44px] w-full rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground hover:bg-primary/90 disabled:opacity-50 cursor-pointer"
                >
                  {submitting ? 'Submitting...' : 'Submit review'}
                </button>
              </form>
            )}
          </>
        )}
        </div>
      </div>
    </div>
  );
}

export function PublicOfferPage({ token }: { token: string }) {
  const { toast } = useApp();
  const [data, setData] = useState<{ letter: HrLetter; business?: Business } | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setLoading(true);
    api
      .getPublicOffer(token)
      .then(setData)
      .catch(() => setData(null))
      .finally(() => setLoading(false));
  }, [token]);

  async function respond(decision: 'accepted' | 'declined') {
    setBusy(true);
    try {
      const updated = await api.respondPublicOffer(token, decision);
      setData((d) => (d ? { ...d, letter: updated } : d));
      toast(`Offer ${decision}.`);
    } catch (err) {
      toast((err as Error).message, 'error');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="min-h-screen bg-secondary/40 px-4 py-10">
      <article className="mx-auto max-w-2xl rounded-xl border border-border bg-card p-6 sm:p-8 shadow-sm space-y-6">
        {loading ? (
          <div className="py-12 text-center text-sm text-muted-foreground">Loading letter…</div>
        ) : !data ? (
          <div className="py-10 text-center text-sm text-muted-foreground">Offer or appointment letter not found.</div>
        ) : (
          <>
            <div className="flex flex-wrap items-start justify-between gap-4 border-b border-border pb-4">
              <div>
                <p className="text-xs font-bold uppercase tracking-widest text-primary">
                  {data.letter.letterType === 'appointment' ? 'Letter of Appointment' : 'Offer of Employment'}
                </p>
                <h1 className="text-2xl font-semibold">{data.business?.name || "G'GAP Group"}</h1>
                <p className="text-xs text-muted-foreground">
                  {[data.business?.address, data.business?.phone].filter(Boolean).join(' · ')}
                </p>
              </div>
              <div className="text-right text-sm">
                <div className="font-semibold">{data.letter.recipientName}</div>
                <div className="text-xs text-muted-foreground">Role: {data.letter.roleTitle}</div>
                <div className="text-xs text-muted-foreground">Status: {data.letter.status}</div>
              </div>
            </div>

            <div className="whitespace-pre-line text-sm leading-7 text-foreground">{data.letter.body}</div>

            <div className="no-print flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4">
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex min-h-[44px] items-center gap-2 rounded-md border border-border px-4 text-sm font-medium hover:bg-secondary cursor-pointer"
              >
                <Printer className="size-4" />
                Print letter
              </button>
              {data.letter.status === 'pending' && (
                <div className="flex gap-2">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => respond('declined')}
                    className="min-h-[44px] rounded-md border border-destructive/40 px-4 text-sm font-medium text-destructive hover:bg-destructive/10 cursor-pointer"
                  >
                    Decline
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => respond('accepted')}
                    className="min-h-[44px] rounded-md bg-primary px-5 text-sm font-medium text-primary-foreground hover:bg-primary/90 cursor-pointer"
                  >
                    Accept offer
                  </button>
                </div>
              )}
            </div>
          </>
        )}
      </article>
    </div>
  );
}

export function ApprenticeshipDocPage({ token }: { token: string }) {
  const { navigate } = useApp();
  const [data, setData] = useState<{
    application: ApprenticeshipApplication;
    programme?: ApprenticeshipProgramme;
    settings: GlobalSettings;
  } | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setLoading(true);
    api
      .getApprenticeshipDocument(token)
      .then(setData)
      .catch(() => setData(null))
      .finally(() => setLoading(false));
  }, [token]);

  return (
    <div className="min-h-screen bg-secondary/40 px-4 py-10">
      <div className="mx-auto max-w-2xl rounded-xl border border-border bg-card p-6 sm:p-8 shadow-sm space-y-6">
        {loading ? (
          <div className="py-12 text-center text-sm text-muted-foreground">Loading apprenticeship record…</div>
        ) : !data ? (
          <div className="py-10 text-center text-sm text-muted-foreground space-y-3">
            <p>Apprenticeship application record not found.</p>
            <button
              type="button"
              onClick={() => navigate('/apprenticeship')}
              className="min-h-[44px] rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground cursor-pointer"
            >
              Return to Apprenticeship Portal
            </button>
          </div>
        ) : (
          <>
            <div className="flex flex-wrap items-start justify-between gap-4 border-b border-border pb-4">
              <div>
                <p className="text-xs font-bold uppercase tracking-widest text-primary">
                  G'GAP Apprenticeship Programme
                </p>
                <h1 className="text-2xl font-semibold">{data.application.programmeTitle}</h1>
                <p className="text-xs text-muted-foreground">
                  {data.settings.address} · GPS {data.settings.ghanaPostGps}
                </p>
              </div>
              <div className="text-right">
                <div className="font-mono text-sm font-bold text-primary">{data.application.accessCode}</div>
                <div className="text-xs capitalize text-muted-foreground">Status: {data.application.status}</div>
              </div>
            </div>

            <dl className="grid gap-3 sm:grid-cols-2 text-sm">
              <div>
                <dt className="text-xs text-muted-foreground">Applicant name</dt>
                <dd className="font-semibold">{data.application.fullName}</dd>
              </div>
              <div>
                <dt className="text-xs text-muted-foreground">Phone</dt>
                <dd className="font-medium">{data.application.phone}</dd>
              </div>
              <div>
                <dt className="text-xs text-muted-foreground">Guardian phone</dt>
                <dd className="font-medium">{data.application.guardianPhone || '—'}</dd>
              </div>
              <div>
                <dt className="text-xs text-muted-foreground">Address</dt>
                <dd className="font-medium">{data.application.address || '—'}</dd>
              </div>
            </dl>

            {data.programme?.requirements && (
              <div className="rounded-lg border border-border bg-muted/40 p-4 text-sm space-y-1">
                <div className="font-semibold flex items-center gap-2">
                  <FileCheck2 className="size-4 text-primary" />
                  Admission Requirements
                </div>
                <p className="whitespace-pre-line text-muted-foreground">{data.programme.requirements}</p>
              </div>
            )}

            <div className="no-print flex flex-wrap justify-between gap-2 pt-2">
              <button
                type="button"
                onClick={() => navigate('/apprenticeship')}
                className="min-h-[44px] rounded-md border border-border px-4 text-sm cursor-pointer"
              >
                Back
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex min-h-[44px] items-center gap-2 rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground cursor-pointer"
              >
                <Printer className="size-4" />
                Print application sheet
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
