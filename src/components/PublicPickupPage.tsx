import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  Bike,
  CheckCircle2,
  Clock,
  Home,
  MapPin,
  PackageCheck,
  Phone,
  ShieldCheck,
  Star,
  Store,
  Truck,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { api } from '../lib/api';
import { formatDateTime, formatMoney } from '../lib/format';
import type { Business } from '../types/ggap';
import { ConfirmDialog } from './UiPrimitives';

type PickupJobPayload = {
  jobNumber: string;
  title: string;
  customerName: string;
  status: string;
  quantity?: number;
  paperSize?: string;
  quotedAmount?: number;
  pickupSmsSentAt?: string;
  fulfillmentChoice?: 'pickup' | 'delivery';
  fulfillmentChosenAt?: string;
  deliveryLocation?: string;
  deliveryLandmark?: string;
  deliveryPhone?: string;
  deliveryFee?: number;
  riderName?: string;
  riderPhone?: string;
  riderAssignedAt?: string;
  riderSmsSentAt?: string;
  parcelReceivedAt?: string;
  parcelReceivedNote?: string;
  reviewToken?: string;
  reviewAvailable?: boolean;
};

export function PublicPickupPage({ token }: { token: string }) {
  const { navigate, toast } = useApp();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [job, setJob] = useState<PickupJobPayload | null>(null);
  const [business, setBusiness] = useState<Partial<Business> | undefined>(undefined);

  // Selection form state (starts blank unless customer previously saved a choice)
  const [selectedChoice, setSelectedChoice] = useState<'pickup' | 'delivery' | null>(null);
  const [deliveryLocation, setDeliveryLocation] = useState('');
  const [deliveryLandmark, setDeliveryLandmark] = useState('');
  const [deliveryPhone, setDeliveryPhone] = useState('');
  const [savingChoice, setSavingChoice] = useState(false);

  // Receipt confirmation state
  const [receiptNote, setReceiptNote] = useState('');
  const [confirmReceiptOpen, setConfirmReceiptOpen] = useState(false);
  const [confirmingReceipt, setConfirmingReceipt] = useState(false);

  const loadOrder = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await api.getPublicPickup(token);
      setJob(res.job);
      setBusiness(res.business);
      setSelectedChoice(res.job.fulfillmentChoice || null);
      setDeliveryLocation(res.job.deliveryLocation || '');
      setDeliveryLandmark(res.job.deliveryLandmark || '');
      setDeliveryPhone(res.job.deliveryPhone || '');
      setReceiptNote(res.job.parcelReceivedNote || '');
    } catch (err) {
      setError((err as Error).message || 'This pickup link could not be found.');
      setJob(null);
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    void loadOrder();
  }, [loadOrder]);

  const currency = business?.currency || 'GHS';
  const bizName = business?.name || "G'GAP Printing Press";
  const shopLocation = [business?.address, business?.district, business?.region].filter(Boolean).join(', ');
  const isReceived = Boolean(job?.parcelReceivedAt || job?.status === 'delivered');
  const isCancelled = job?.status === 'cancelled';

  const safeTelHref = (raw?: string) => {
    const cleaned = String(raw || '').replace(/[^0-9+]/g, '');
    return cleaned ? `tel:${cleaned}` : undefined;
  };

  async function handleSaveChoice(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedChoice) {
      toast('Please choose either shop pickup or delivery.', 'error');
      return;
    }
    if (selectedChoice === 'delivery' && deliveryLocation.trim().length < 3) {
      toast('Please enter your delivery location so our rider can locate you.', 'error');
      return;
    }
    setSavingChoice(true);
    try {
      const res = await api.submitPublicPickupChoice(token, {
        choice: selectedChoice,
        deliveryLocation: selectedChoice === 'delivery' ? deliveryLocation.trim() : undefined,
        deliveryLandmark: selectedChoice === 'delivery' ? deliveryLandmark.trim() : undefined,
        deliveryPhone: selectedChoice === 'delivery' ? deliveryPhone.trim() : undefined,
      });
      setJob((prev) => ({ ...(prev || res.job), ...res.job }));
      toast(
        selectedChoice === 'delivery'
          ? 'Delivery request saved! We will send you motor rider details by SMS once dispatched.'
          : 'Shop pickup confirmed! We look forward to seeing you.'
      );
    } catch (err) {
      toast((err as Error).message, 'error');
    } finally {
      setSavingChoice(false);
    }
  }

  async function handleConfirmReceived() {
    setConfirmingReceipt(true);
    try {
      const res = await api.confirmPublicParcelReceived(token, receiptNote.trim());
      setJob((prev) =>
        prev
          ? {
              ...prev,
              status: 'delivered',
              parcelReceivedAt: res.parcelReceivedAt,
              parcelReceivedNote: receiptNote.trim() || prev.parcelReceivedNote,
              reviewToken: res.reviewToken ?? prev.reviewToken,
              reviewAvailable: res.reviewAvailable ?? prev.reviewAvailable,
            }
          : prev
      );
      setConfirmReceiptOpen(false);
      toast('Thank you! Your order has been marked as received.');
    } catch (err) {
      toast((err as Error).message, 'error');
    } finally {
      setConfirmingReceipt(false);
    }
  }

  // Visual step progression
  const stepOrder = [
    { key: 'ready', label: 'Ready', done: Boolean(job) },
    { key: 'choice', label: 'Choice Saved', done: Boolean(job?.fulfillmentChoice || isReceived) },
    {
      key: 'dispatch',
      label: job?.fulfillmentChoice === 'delivery' ? 'Rider Sent' : 'Awaiting Pickup',
      done: Boolean(job?.riderName || isReceived),
    },
    { key: 'received', label: 'Received', done: isReceived },
  ];

  return (
    <div className="min-h-screen bg-gradient-to-b from-primary/[0.04] via-background to-secondary/40 px-4 py-6 sm:py-10">
      <div className="mx-auto max-w-xl space-y-4">
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => navigate('/')}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-border bg-card px-3.5 text-xs font-medium text-foreground shadow-xs transition-colors hover:bg-secondary cursor-pointer"
          >
            <Home className="size-3.5" />
            Home
          </button>
          <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-muted-foreground">
            <ShieldCheck className="size-3.5 text-primary" />
            Secure Order Tracking
          </span>
        </div>

        <div className="overflow-hidden rounded-2xl border border-border bg-card shadow-sm">
          {/* Branded Header */}
          <div className="border-b border-border bg-primary/[0.04] px-5 py-6 sm:px-7">
            <div className="flex items-center gap-3.5">
              {business?.logoUrl ? (
                <img
                  src={business.logoUrl}
                  alt={bizName}
                  className="size-12 shrink-0 rounded-xl border border-border bg-white object-contain p-1"
                />
              ) : (
                <div className="flex size-12 shrink-0 items-center justify-center rounded-xl bg-primary text-primary-foreground shadow-xs">
                  <PackageCheck className="size-6" />
                </div>
              )}
              <div className="min-w-0">
                <p className="text-[11px] font-bold uppercase tracking-widest text-primary">
                  Order Pickup &amp; Delivery
                </p>
                <h1 className="truncate text-xl font-semibold tracking-tight text-foreground sm:text-2xl">
                  {bizName}
                </h1>
                {shopLocation && <p className="truncate text-xs text-muted-foreground">{shopLocation}</p>}
              </div>
            </div>
          </div>

          <div className="p-5 sm:p-7 space-y-6">
            {loading ? (
              <div className="py-12 text-center text-sm text-muted-foreground">Loading your order details…</div>
            ) : !job ? (
              <div className="rounded-xl border border-destructive/25 bg-destructive/5 p-6 text-center space-y-2">
                <AlertCircle className="mx-auto size-8 text-destructive" />
                <div className="font-semibold text-foreground">Link unavailable</div>
                <p className="text-xs text-muted-foreground">
                  {error || 'Please check the link in your SMS or contact our shop for help.'}
                </p>
              </div>
            ) : (
              <>
                {/* Order Summary Box */}
                <div className="rounded-xl border border-border bg-secondary/30 p-4 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-mono text-xs font-bold text-primary">{job.jobNumber}</span>
                    <span
                      className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                        isReceived
                          ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                          : isCancelled
                          ? 'bg-destructive/15 text-destructive'
                          : job.riderName
                          ? 'bg-sky-500/15 text-sky-700 dark:text-sky-300'
                          : 'bg-amber-500/15 text-amber-800 dark:text-amber-300'
                      }`}
                    >
                      {isReceived
                        ? 'Parcel Received'
                        : isCancelled
                        ? 'Cancelled'
                        : job.riderName
                        ? 'Out for Delivery'
                        : 'Ready for Collection'}
                    </span>
                  </div>
                  <div className="text-base font-semibold text-foreground">{job.title}</div>
                  <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
                    <span>
                      Customer: <strong className="text-foreground">{job.customerName}</strong>
                    </span>
                    {job.quantity ? (
                      <span>
                        Qty: <strong className="text-foreground">{job.quantity}</strong>
                      </span>
                    ) : null}
                    {job.paperSize ? <span>Size: {job.paperSize}</span> : null}
                  </div>
                </div>

                {/* Progress Tracker */}
                {!isCancelled && (
                  <div className="grid grid-cols-4 gap-2">
                    {stepOrder.map((step, idx) => (
                      <div key={step.key} className="space-y-1.5 text-center">
                        <div className="relative flex items-center justify-center">
                          <div
                            className={`flex size-7 items-center justify-center rounded-full border text-[11px] font-bold transition-colors ${
                              step.done
                                ? 'border-primary bg-primary text-primary-foreground'
                                : 'border-border bg-background text-muted-foreground'
                            }`}
                          >
                            {step.done ? <CheckCircle2 className="size-4" /> : idx + 1}
                          </div>
                        </div>
                        <div
                          className={`text-[10px] leading-tight font-medium ${
                            step.done ? 'text-foreground' : 'text-muted-foreground'
                          }`}
                        >
                          {step.label}
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                {isCancelled ? (
                  <div className="rounded-xl border border-destructive/30 bg-destructive/5 p-5 text-center space-y-1.5">
                    <div className="font-semibold text-destructive">This order has been cancelled</div>
                    <p className="text-xs text-muted-foreground">
                      Please contact {bizName}
                      {business?.phone ? ` on ${business.phone}` : ''} for assistance.
                    </p>
                  </div>
                ) : isReceived ? (
                  /* Completed Receipt State */
                  <div className="space-y-4">
                    <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-6 text-center space-y-2">
                      <CheckCircle2 className="mx-auto size-10 text-emerald-600 dark:text-emerald-400" />
                      <h2 className="text-lg font-semibold text-foreground">Parcel Received</h2>
                      <p className="text-xs text-muted-foreground">
                        Confirmed received
                        {job.parcelReceivedAt ? ` on ${formatDateTime(job.parcelReceivedAt)}` : ''}. Thank you for
                        doing business with {bizName}!
                      </p>
                      {job.riderName && (
                        <p className="text-xs text-muted-foreground">
                          Delivered by rider: <strong className="text-foreground">{job.riderName}</strong>
                        </p>
                      )}
                      {job.parcelReceivedNote && (
                        <p className="rounded-lg bg-background/70 px-3 py-2 text-xs italic text-foreground">
                          “{job.parcelReceivedNote}”
                        </p>
                      )}
                    </div>

                    {job.reviewAvailable && job.reviewToken && (
                      <div className="rounded-xl border border-primary/25 bg-primary/[0.04] p-5 text-center space-y-3">
                        <div className="flex justify-center gap-1 text-amber-500">
                          {[1, 2, 3, 4, 5].map((n) => (
                            <Star key={n} className="size-4 fill-current" />
                          ))}
                        </div>
                        <div>
                          <div className="text-sm font-semibold text-foreground">How was your experience?</div>
                          <p className="text-xs text-muted-foreground">
                            We&apos;d love your honest feedback on our service, quality, and timeliness.
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => navigate(`/review/${job.reviewToken}`)}
                          className="inline-flex min-h-[42px] items-center justify-center gap-2 rounded-lg bg-primary px-5 text-sm font-semibold text-primary-foreground shadow-xs hover:bg-primary/90 cursor-pointer"
                        >
                          <Star className="size-4" />
                          Leave a Review
                        </button>
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="space-y-6">
                    {/* Motor Rider Details Card (shown once assigned by staff) */}
                    {job.riderName && (
                      <div className="rounded-xl border border-sky-500/35 bg-sky-500/[0.07] p-5 space-y-3">
                        <div className="flex items-start justify-between gap-3">
                          <div className="flex items-center gap-2.5">
                            <div className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-sky-600 text-white">
                              <Bike className="size-5" />
                            </div>
                            <div>
                              <p className="text-[11px] font-bold uppercase tracking-wider text-sky-700 dark:text-sky-300">
                                Your Delivery Motor Rider
                              </p>
                              <h2 className="text-base font-semibold text-foreground">{job.riderName}</h2>
                            </div>
                          </div>
                          {typeof job.deliveryFee === 'number' && job.deliveryFee > 0 && (
                            <div className="rounded-lg border border-sky-500/30 bg-background px-2.5 py-1 text-right">
                              <div className="text-[10px] uppercase text-muted-foreground">Delivery Fee</div>
                              <div className="text-xs font-bold tabular-nums text-foreground">
                                {formatMoney(job.deliveryFee, currency)}
                              </div>
                            </div>
                          )}
                        </div>
                        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-sky-500/20 pt-3">
                          <div className="space-y-0.5 text-xs">
                            <div className="flex items-center gap-1.5 font-mono text-sm font-semibold text-foreground">
                              <Phone className="size-3.5 text-sky-600" />
                              {job.riderPhone}
                            </div>
                            {job.riderAssignedAt && (
                              <div className="text-[11px] text-muted-foreground">
                                Dispatched {formatDateTime(job.riderAssignedAt)}
                              </div>
                            )}
                          </div>
                          {safeTelHref(job.riderPhone) && (
                            <a
                              href={safeTelHref(job.riderPhone)}
                              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-sky-600 px-4 text-xs font-semibold text-white hover:bg-sky-700"
                            >
                              <Phone className="size-3.5" />
                              Call Rider
                            </a>
                          )}
                        </div>
                      </div>
                    )}

                    {/* Pickup or Delivery Choice Form */}
                    <form onSubmit={handleSaveChoice} className="space-y-4">
                      <div className="space-y-1">
                        <h2 className="text-base font-semibold text-foreground">
                          {job.fulfillmentChoice
                            ? 'Your collection preference'
                            : 'How would you like to receive your order?'}
                        </h2>
                        <p className="text-xs text-muted-foreground">
                          Choose to pick up in person at our shop or request motor rider delivery to your location.
                        </p>
                      </div>

                      <div className="grid gap-3 sm:grid-cols-2">
                        <button
                          type="button"
                          onClick={() => setSelectedChoice('pickup')}
                          className={`flex flex-col items-start gap-2 rounded-xl border-2 p-4 text-left transition-all cursor-pointer ${
                            selectedChoice === 'pickup'
                              ? 'border-primary bg-primary/[0.06] shadow-xs'
                              : 'border-border bg-background hover:border-primary/40'
                          }`}
                        >
                          <div className="flex w-full items-center justify-between">
                            <div
                              className={`flex size-9 items-center justify-center rounded-lg ${
                                selectedChoice === 'pickup'
                                  ? 'bg-primary text-primary-foreground'
                                  : 'bg-secondary text-muted-foreground'
                              }`}
                            >
                              <Store className="size-4.5" />
                            </div>
                            <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-semibold text-emerald-700 dark:text-emerald-300">
                              Free
                            </span>
                          </div>
                          <div>
                            <div className="text-sm font-semibold text-foreground">Pick Up from Shop</div>
                            <p className="mt-0.5 text-xs text-muted-foreground">
                              Collect your finished order directly at {bizName}.
                            </p>
                          </div>
                        </button>

                        <button
                          type="button"
                          onClick={() => setSelectedChoice('delivery')}
                          className={`flex flex-col items-start gap-2 rounded-xl border-2 p-4 text-left transition-all cursor-pointer ${
                            selectedChoice === 'delivery'
                              ? 'border-primary bg-primary/[0.06] shadow-xs'
                              : 'border-border bg-background hover:border-primary/40'
                          }`}
                        >
                          <div className="flex w-full items-center justify-between">
                            <div
                              className={`flex size-9 items-center justify-center rounded-lg ${
                                selectedChoice === 'delivery'
                                  ? 'bg-primary text-primary-foreground'
                                  : 'bg-secondary text-muted-foreground'
                              }`}
                            >
                              <Truck className="size-4.5" />
                            </div>
                            <span className="rounded-full bg-amber-500/15 px-2 py-0.5 text-[10px] font-semibold text-amber-800 dark:text-amber-300">
                              At a Cost
                            </span>
                          </div>
                          <div>
                            <div className="text-sm font-semibold text-foreground">Deliver to My Location</div>
                            <p className="mt-0.5 text-xs text-muted-foreground">
                              Sent by motor rider. A delivery fee applies based on distance.
                            </p>
                          </div>
                        </button>
                      </div>

                      {selectedChoice === 'pickup' && (
                        <div className="rounded-xl border border-border bg-secondary/25 p-4 text-xs space-y-1">
                          <div className="flex items-center gap-1.5 font-semibold text-foreground">
                            <MapPin className="size-3.5 text-primary" />
                            Shop Pickup Address
                          </div>
                          <p className="text-muted-foreground">
                            {shopLocation || bizName}
                            {business?.phone ? ` · Tel: ${business.phone}` : ''}
                          </p>
                        </div>
                      )}

                      {selectedChoice === 'delivery' && (
                        <div className="space-y-3 rounded-xl border border-primary/25 bg-primary/[0.03] p-4">
                          <div className="flex items-start gap-2 rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-900 dark:text-amber-200">
                            <AlertCircle className="mt-0.5 size-4 shrink-0" />
                            <span>
                              Delivery comes at a cost (motor rider fee) payable upon delivery or as confirmed by our
                              team. Once a rider is arranged, you will receive their name and telephone number by SMS.
                            </span>
                          </div>

                          <label className="block space-y-1 text-xs">
                            <span className="font-semibold text-foreground">
                              Delivery Location / Area / GPS Address <span className="text-destructive">*</span>
                            </span>
                            <textarea
                              rows={2}
                              required
                              maxLength={300}
                              value={deliveryLocation}
                              onChange={(e) => setDeliveryLocation(e.target.value)}
                              placeholder="e.g. Mankessim Market Roundabout, opposite Shell Filling Station, or GhanaPost GPS"
                              className="w-full rounded-lg border border-input bg-background px-3 py-2.5 text-sm text-foreground focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20"
                            />
                          </label>

                          <div className="grid gap-3 sm:grid-cols-2">
                            <label className="block space-y-1 text-xs">
                              <span className="font-semibold text-foreground">Landmark / Directions (optional)</span>
                              <input
                                type="text"
                                maxLength={200}
                                value={deliveryLandmark}
                                onChange={(e) => setDeliveryLandmark(e.target.value)}
                                placeholder="e.g. Blue gate near pharmacy"
                                className="h-10 w-full rounded-lg border border-input bg-background px-3 text-sm text-foreground focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20"
                              />
                            </label>
                            <label className="block space-y-1 text-xs">
                              <span className="font-semibold text-foreground">Contact Phone (optional)</span>
                              <input
                                type="tel"
                                maxLength={30}
                                value={deliveryPhone}
                                onChange={(e) => setDeliveryPhone(e.target.value)}
                                placeholder="e.g. 024 000 0000"
                                className="h-10 w-full rounded-lg border border-input bg-background px-3 text-sm text-foreground focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20"
                              />
                            </label>
                          </div>
                        </div>
                      )}

                      <button
                        type="submit"
                        disabled={savingChoice || !selectedChoice}
                        className="min-h-[44px] w-full rounded-lg bg-primary px-4 text-sm font-semibold text-primary-foreground shadow-xs transition-colors hover:bg-primary/90 disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer"
                      >
                        {savingChoice
                          ? 'Saving preference…'
                          : job.fulfillmentChoice
                          ? 'Update Preference'
                          : selectedChoice === 'delivery'
                          ? 'Request Delivery'
                          : selectedChoice === 'pickup'
                          ? 'Confirm Shop Pickup'
                          : 'Select an option above'}
                      </button>

                      {job.fulfillmentChosenAt && (
                        <p className="flex items-center justify-center gap-1 text-[11px] text-muted-foreground">
                          <Clock className="size-3" />
                          Preference saved {formatDateTime(job.fulfillmentChosenAt)}
                          {job.fulfillmentChoice === 'delivery' && !job.riderName
                            ? ' — awaiting motor rider assignment.'
                            : ''}
                        </p>
                      )}
                    </form>

                    {/* Parcel Received Confirmation Section */}
                    <div className="border-t border-border pt-5 space-y-3">
                      <div className="space-y-0.5">
                        <h3 className="text-sm font-semibold text-foreground">Already received your parcel?</h3>
                        <p className="text-xs text-muted-foreground">
                          Once your order is safely in your hands (via motor rider or shop pickup), confirm receipt
                          below.
                        </p>
                      </div>
                      <label className="block space-y-1 text-xs">
                        <span className="font-medium text-muted-foreground">Optional note</span>
                        <input
                          type="text"
                          maxLength={300}
                          value={receiptNote}
                          onChange={(e) => setReceiptNote(e.target.value)}
                          placeholder="e.g. Received in good condition"
                          className="h-10 w-full rounded-lg border border-input bg-background px-3 text-sm text-foreground focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20"
                        />
                      </label>
                      <button
                        type="button"
                        onClick={() => setConfirmReceiptOpen(true)}
                        className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-lg border border-emerald-600/40 bg-emerald-600 px-4 text-sm font-semibold text-white shadow-xs transition-colors hover:bg-emerald-700 cursor-pointer"
                      >
                        <PackageCheck className="size-4" />
                        I Have Received My Parcel
                      </button>
                    </div>
                  </div>
                )}
              </>
            )}
          </div>
        </div>

        {business?.phone && (
          <p className="text-center text-xs text-muted-foreground">
            Need help with your order? Call{' '}
            <a href={safeTelHref(business.phone)} className="font-medium text-primary hover:underline">
              {business.phone}
            </a>
          </p>
        )}
      </div>

      <ConfirmDialog
        open={confirmReceiptOpen}
        title="Confirm parcel received?"
        message={`Confirm that you have safely received order ${job?.jobNumber || ''} (${job?.title || ''}). This will notify ${bizName} that delivery is complete.`}
        confirmLabel="Yes, I received it"
        busy={confirmingReceipt}
        onConfirm={() => void handleConfirmReceived()}
        onCancel={() => setConfirmReceiptOpen(false)}
      />
    </div>
  );
}
