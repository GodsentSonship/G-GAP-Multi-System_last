import React, { useEffect, useMemo, useRef, useState } from 'react';
import QRCode from 'qrcode';
import {
  ArrowLeft,
  ArrowRight,
  Briefcase,
  Building2,
  Calendar,
  CalendarClock,
  CheckCircle2,
  Copy,
  CreditCard,
  Download,
  FileCheck2,
  FileText,
  Home,
  Landmark,
  MapPin,
  Printer,
  QrCode,
  Receipt,
  Search,
  ShoppingBag,
  Smartphone,
  Star,
  Users,
  Wallet,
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
import {
  PassportPhotoUploader,
  PublicFormHeroCard,
  PublicFormRequiredNotice,
  PublicFormSectionCard,
  PublicFormSheetLayout,
  SHEET_INPUT_CLASS,
  SHEET_TEXTAREA_CLASS,
  SafeRichTextBlock,
  SectionedQuestionsRenderer,
} from './PublicApplicationForms';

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
  const { publicSite, refreshPublic, navigate, toast } = useApp();
  const [loadingSite, setLoadingSite] = useState(false);

  useEffect(() => {
    setLoadingSite(true);
    void refreshPublic().finally(() => setLoadingSite(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [vacancyId]);

  useEffect(() => {
    if (typeof document === 'undefined') return;
    const prev = document.title;
    document.title = "Job Application Form — G'GAP Multi-System";
    return () => {
      document.title = prev;
    };
  }, []);

  const rawVacancy = publicSite?.vacancies.find((v) => v.id === vacancyId);
  const deadlineYmd = /^(\d{4}-\d{2}-\d{2})/.exec(
    String(rawVacancy?.expiry_date || rawVacancy?.closingDate || '').trim()
  )?.[1];
  const isExpired = Boolean(deadlineYmd && deadlineYmd < new Date().toISOString().slice(0, 10));
  const vacancy = rawVacancy && !isExpired ? rawVacancy : undefined;
  const business = publicSite?.businesses.find((b) => b.id === vacancy?.businessId);
  const formConfig = publicSite?.applicationFormConfigs?.find(
    (c) => c.businessId === vacancy?.businessId && c.scope === 'recruitment'
  );
  const sections = formConfig?.sections || [];

  const [form, setForm] = useState({
    fullName: '',
    phone: '',
    email: '',
    residentialAddress: '',
    ssnitNumber: '',
    expectedSalary: '',
    intendedServiceLength: '',
    qualifications: '',
    coverNote: '',
  });
  const [passportPhotoUrl, setPassportPhotoUrl] = useState('');
  const [cvFileName, setCvFileName] = useState('');
  const [cvFileData, setCvFileData] = useState('');
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [submitting, setSubmitting] = useState(false);
  const [done, setDone] = useState(false);

  function handleCvFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) {
      setCvFileName('');
      setCvFileData('');
      return;
    }
    if (file.size > 2 * 1024 * 1024) {
      toast('CV file must be 2MB or smaller (PDF, Word, or image).', 'error');
      e.target.value = '';
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      setCvFileName(file.name);
      setCvFileData(String(reader.result || ''));
    };
    reader.onerror = () => toast('Could not read CV file.', 'error');
    reader.readAsDataURL(file);
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!vacancy) return;
    if (!passportPhotoUrl) {
      toast('Please upload a recent passport-sized photograph before submitting.', 'error');
      return;
    }
    if (vacancy.cvRequirement === 'required' && !cvFileName) {
      toast('Please attach your CV / resume as required for this vacancy.', 'error');
      return;
    }

    const questionSnapshot = sections.flatMap((sec) =>
      sec.questions.map((q) => ({
        section: sec.heading,
        prompt: q.prompt,
        answer: (answers[q.id] || '').trim(),
      }))
    );

    setSubmitting(true);
    try {
      await api.applyVacancy(vacancy.id, {
        fullName: form.fullName.trim(),
        phone: form.phone.trim(),
        email: form.email.trim(),
        residentialAddress: form.residentialAddress.trim(),
        ssnitNumber: form.ssnitNumber.trim(),
        expectedSalary: form.expectedSalary ? Number(form.expectedSalary) : undefined,
        intendedServiceLength: form.intendedServiceLength.trim(),
        qualifications: form.qualifications.trim(),
        coverNote: form.coverNote.trim(),
        passportPhotoUrl,
        cvFileName: cvFileName || undefined,
        cvFileData: cvFileData || undefined,
        answers,
        questionSnapshot,
      });
      setDone(true);
      window.scrollTo({ top: 0, behavior: 'smooth' });
      toast('Application submitted successfully!');
    } catch (err) {
      toast((err as Error).message, 'error');
    } finally {
      setSubmitting(false);
    }
  }

  const currency = business?.currency || 'GHS';
  const slots = vacancy?.slots || 1;
  const locationText = vacancy?.branchName || vacancy?.location || '';
  const salaryChipLabel =
    vacancy?.proposedSalary && vacancy.proposedSalary > 0
      ? `${formatMoney(vacancy.proposedSalary, currency)} / mo`
      : vacancy?.salaryMin && vacancy.salaryMin > 0
        ? `${formatMoney(vacancy.salaryMin, currency)}${vacancy.salaryMax ? ` – ${formatMoney(vacancy.salaryMax, currency)}` : ''} / mo`
        : '';

  const heroChips = vacancy
    ? [
        {
          icon: <Briefcase className="size-3.5" />,
          label: vacancy.employmentType || 'Full time',
        },
        {
          icon: <Users className="size-3.5" />,
          label: `${slots} opening${slots === 1 ? '' : 's'}`,
        },
        {
          icon: <CalendarClock className="size-3.5" />,
          label: deadlineYmd ? `Closes ${deadlineYmd}` : 'Open until filled',
        },
        ...(salaryChipLabel
          ? [{ icon: <Wallet className="size-3.5" />, label: salaryChipLabel }]
          : []),
      ]
    : [];

  return (
    <PublicFormSheetLayout
      footer={
        <button
          type="button"
          onClick={() => navigate('/vacancies')}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-[#4a5750] hover:text-[#0b5d36] transition-colors cursor-pointer"
        >
          <ArrowLeft className="size-3.5" />
          Back to all job vacancies
        </button>
      }
    >
      {!vacancy ? (
        <div className="rounded-2xl border border-[#dce4df] bg-white shadow-[0_1px_3px_rgba(11,93,54,0.06)] overflow-hidden">
          <div className="h-2.5 w-full bg-[#0b5d36]" />
          <div className="p-8 sm:p-10 text-center space-y-4">
            <p className="text-[16px] font-semibold text-[#111815]">
              {loadingSite
                ? 'Loading vacancy details…'
                : 'Vacancy not found or no longer accepting applications.'}
            </p>
            {!loadingSite && (
              <button
                type="button"
                onClick={() => navigate('/vacancies')}
                className="inline-flex min-h-[44px] items-center gap-2 rounded-lg bg-[#0b5d36] px-6 text-sm font-semibold text-white hover:bg-[#094a2b] transition-colors cursor-pointer"
              >
                Browse open vacancies
              </button>
            )}
          </div>
        </div>
      ) : done ? (
        <div className="rounded-2xl border border-[#dce4df] bg-white shadow-[0_1px_3px_rgba(11,93,54,0.06)] overflow-hidden">
          <div className="h-2.5 w-full bg-[#0b5d36]" />
          <div className="p-7 sm:p-10 space-y-4 text-center">
            <div className="mx-auto inline-flex size-12 items-center justify-center rounded-full bg-[#eaf2ec] text-[#0b5d36]">
              <CheckCircle2 className="size-6" />
            </div>
            <h1 className="text-2xl font-bold text-[#111815]">Application Received</h1>
            <p className="text-[15px] text-[#36413b] leading-relaxed max-w-md mx-auto">
              Thank you, <strong className="text-[#111815]">{form.fullName}</strong>, for applying
              for <strong className="text-[#111815]">{vacancy.title}</strong>
              {business ? ` at ${business.name}` : ''}. Your passport photo and completed form
              answers have been recorded. Our HR desk will review your application and contact you
              via phone or email.
            </p>
            <div className="pt-2 flex flex-wrap justify-center gap-3">
              <button
                type="button"
                onClick={() => navigate('/vacancies')}
                className="min-h-[44px] rounded-lg bg-[#0b5d36] px-5 text-sm font-semibold text-white hover:bg-[#094a2b] transition-colors cursor-pointer"
              >
                Back to open vacancies
              </button>
              <button
                type="button"
                onClick={() => navigate('/')}
                className="min-h-[44px] rounded-lg border border-[#cfd8d2] bg-white px-5 text-sm font-medium text-[#111815] hover:bg-[#f4f7f5] transition-colors cursor-pointer"
              >
                Return home
              </button>
            </div>
          </div>
        </div>
      ) : (
        <>
          {/* HERO CARD WITH EMERALD TOP BAR, LOGO, TITLE, CHIPS & FULL VACANCY NOTICE */}
          <PublicFormHeroCard
            business={business}
            formKindLabel="JOB APPLICATION FORM"
            title={vacancy.title}
            chips={heroChips}
          >
            {vacancy.summary && <SafeRichTextBlock content={vacancy.summary} />}

            {vacancy.requirements && (
              <div className="pt-1 space-y-1">
                <h2 className="text-[15px] font-bold text-[#111815]">Requirements</h2>
                <SafeRichTextBlock content={vacancy.requirements} />
              </div>
            )}

            {locationText && (
              <p className="pt-1 text-[15px] leading-[1.6] text-[#1a1f1c]">
                <strong className="font-bold text-[#111815]">Location:</strong> {locationText}
              </p>
            )}
          </PublicFormHeroCard>

          {/* GREEN REQUIRED-FIELDS NOTICE BANNER */}
          <PublicFormRequiredNotice />

          {/* NUMBERED SECTIONED APPLICATION FORM */}
          <form onSubmit={submit} className="space-y-4">
            <PublicFormSectionCard number={1} title="Applicant details">
              <label className="block space-y-1.5 text-[14px]">
                <span className="font-medium text-[#1a1f1c] block">
                  Full name (as on Ghana Card){' '}
                  <span className="text-[#dc2626] font-bold">*</span>
                </span>
                <input
                  required
                  value={form.fullName}
                  onChange={(e) => setForm({ ...form, fullName: e.target.value })}
                  className={SHEET_INPUT_CLASS}
                />
              </label>

              <label className="block space-y-1.5 text-[14px]">
                <span className="font-medium text-[#1a1f1c] block">
                  Phone number <span className="text-[#dc2626] font-bold">*</span>
                </span>
                <input
                  required
                  type="tel"
                  value={form.phone}
                  onChange={(e) => setForm({ ...form, phone: e.target.value })}
                  placeholder="024 000 0000"
                  className={SHEET_INPUT_CLASS}
                />
              </label>

              <label className="block space-y-1.5 text-[14px]">
                <span className="font-medium text-[#1a1f1c] block">
                  Email address{' '}
                  <span className="text-[#64746b] font-normal text-xs ml-1">(optional)</span>
                </span>
                <input
                  type="email"
                  value={form.email}
                  onChange={(e) => setForm({ ...form, email: e.target.value })}
                  placeholder="you@example.com"
                  className={SHEET_INPUT_CLASS}
                />
              </label>

              <label className="block space-y-1.5 text-[14px]">
                <span className="font-medium text-[#1a1f1c] block">
                  Residential address <span className="text-[#dc2626] font-bold">*</span>
                </span>
                <input
                  required
                  value={form.residentialAddress}
                  onChange={(e) => setForm({ ...form, residentialAddress: e.target.value })}
                  placeholder="House no., suburb, town/city"
                  className={SHEET_INPUT_CLASS}
                />
              </label>

              <label className="block space-y-1.5 text-[14px]">
                <span className="font-medium text-[#1a1f1c] block">
                  SSNIT number{' '}
                  <span className="text-[#64746b] font-normal text-xs ml-1">(optional)</span>
                </span>
                <input
                  value={form.ssnitNumber}
                  onChange={(e) => setForm({ ...form, ssnitNumber: e.target.value })}
                  placeholder="e.g. C000000000000"
                  className={SHEET_INPUT_CLASS}
                />
              </label>

              <label className="block space-y-1.5 text-[14px]">
                <span className="font-medium text-[#1a1f1c] block">
                  Expected monthly salary ({currency}){' '}
                  <span className="text-[#64746b] font-normal text-xs ml-1">(optional)</span>
                </span>
                <input
                  type="number"
                  min="0"
                  step="1"
                  value={form.expectedSalary}
                  onChange={(e) => setForm({ ...form, expectedSalary: e.target.value })}
                  placeholder="e.g. 1500"
                  className={SHEET_INPUT_CLASS}
                />
              </label>

              <label className="block space-y-1.5 text-[14px]">
                <span className="font-medium text-[#1a1f1c] block">
                  Intended length of service{' '}
                  <span className="text-[#64746b] font-normal text-xs ml-1">(optional)</span>
                </span>
                <input
                  value={form.intendedServiceLength}
                  onChange={(e) => setForm({ ...form, intendedServiceLength: e.target.value })}
                  placeholder="e.g. 3+ years / Long term"
                  className={SHEET_INPUT_CLASS}
                />
              </label>

              <label className="block space-y-1.5 text-[14px]">
                <span className="font-medium text-[#1a1f1c] block">
                  Highest qualifications{' '}
                  <span className="text-[#64746b] font-normal text-xs ml-1">(optional)</span>
                </span>
                <input
                  value={form.qualifications}
                  onChange={(e) => setForm({ ...form, qualifications: e.target.value })}
                  placeholder="e.g. WASSCE / NVTI / HND / BSc"
                  className={SHEET_INPUT_CLASS}
                />
              </label>

              <label className="block space-y-1.5 text-[14px]">
                <span className="font-medium text-[#1a1f1c] block">
                  Work experience summary &amp; why you suit this role{' '}
                  <span className="text-[#64746b] font-normal text-xs ml-1">(optional)</span>
                </span>
                <textarea
                  rows={4}
                  value={form.coverNote}
                  onChange={(e) => setForm({ ...form, coverNote: e.target.value })}
                  placeholder="Briefly summarise your relevant work history, skills, and why you would be a strong fit…"
                  className={SHEET_TEXTAREA_CLASS}
                />
              </label>

              <div className="pt-1">
                <PassportPhotoUploader
                  value={passportPhotoUrl}
                  onChange={setPassportPhotoUrl}
                  required
                  onError={(msg) => toast(msg, 'error')}
                />
              </div>

              {vacancy.cvRequirement && vacancy.cvRequirement !== 'none' && (
                <div className="rounded-lg border border-[#cfd8d2] bg-[#f8faf9] p-4 space-y-2">
                  <p className="text-[14px] font-medium text-[#1a1f1c]">
                    CV / Resume upload{' '}
                    {vacancy.cvRequirement === 'required' ? (
                      <span className="text-[#dc2626] font-bold">*</span>
                    ) : (
                      <span className="text-[#64746b] font-normal text-xs ml-1">(optional)</span>
                    )}
                  </p>
                  <p className="text-xs text-[#5d6b63]">
                    Attach your CV as PDF, Word document, or clear image (max 2MB).
                  </p>
                  <div className="flex flex-wrap items-center gap-3 pt-1">
                    <input
                      type="file"
                      accept=".pdf,.doc,.docx,image/jpeg,image/png,image/webp"
                      required={vacancy.cvRequirement === 'required' && !cvFileName}
                      onChange={handleCvFile}
                      className="text-xs text-[#5d6b63] file:mr-3 file:rounded-md file:border file:border-[#cfd8d2] file:bg-white file:px-3 file:py-1.5 file:text-xs file:font-semibold file:text-[#111815] cursor-pointer"
                    />
                    {cvFileName && (
                      <span className="inline-flex items-center gap-1 text-xs font-medium text-[#0b5d36]">
                        <FileText className="size-3.5" />
                        {cvFileName}
                      </span>
                    )}
                  </div>
                </div>
              )}
            </PublicFormSectionCard>

            {/* Additional custom questionnaire sections numbered 2, 3, 4... */}
            {sections.length > 0 && (
              <SectionedQuestionsRenderer
                sections={sections}
                answers={answers}
                startIndex={2}
                onChange={(qid, val) => setAnswers((prev) => ({ ...prev, [qid]: val }))}
              />
            )}

            <div className="rounded-2xl border border-[#dce4df] bg-white p-5 sm:p-6 shadow-[0_1px_3px_rgba(11,93,54,0.05)] flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
              <p className="text-xs text-[#5d6b63] leading-relaxed">
                By submitting this form, you confirm that all information provided is true and
                accurate.
              </p>
              <button
                type="submit"
                disabled={submitting}
                className="inline-flex min-h-[46px] shrink-0 items-center justify-center gap-2 rounded-lg bg-[#0b5d36] px-7 text-sm font-semibold text-white hover:bg-[#094a2b] disabled:opacity-50 transition-colors cursor-pointer"
              >
                {submitting ? 'Submitting application…' : 'Submit application'}
                <ArrowRight className="size-4" />
              </button>
            </div>
          </form>
        </>
      )}
    </PublicFormSheetLayout>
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
  const [searching, setSearching] = useState(false);
  const [hasSearched, setHasSearched] = useState(false);
  const [lookup, setLookup] = useState('');
  const [selectedInvoiceId, setSelectedInvoiceId] = useState('');
  const [payerEmail, setPayerEmail] = useState('');
  const [payingPaystack, setPayingPaystack] = useState(false);
  const [paystackCheckoutUrl, setPaystackCheckoutUrl] = useState('');

  async function loadQr(q?: string) {
    if (q !== undefined) {
      setSearching(true);
      setHasSearched(Boolean(q.trim()));
    } else {
      setLoading(true);
    }
    try {
      const res = await api.getQrPay(token, q);
      setData(res);
      if (res.invoice) {
        setSelectedInvoiceId(res.invoice.id);
      } else if (res.openInvoices && res.openInvoices.length > 0) {
        setSelectedInvoiceId(res.openInvoices[0].id);
      } else {
        setSelectedInvoiceId('');
      }
    } catch {
      setData(null);
    } finally {
      setLoading(false);
      setSearching(false);
    }
  }

  useEffect(() => {
    void loadQr();
  }, [token]);

  const activeCounterInv =
    data?.mode === 'counter' && !data.invoice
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

  const ps = data?.business?.paymentSettings;
  const pct = Math.max(0, Number(ps?.serviceChargePercent || 0));
  const fixed = Math.max(0, Number(ps?.serviceChargeFixed || 0));
  const serviceCharge = balance > 0 ? Math.round(((balance * pct) / 100 + fixed) * 100) / 100 : 0;
  const totalPayable = Math.round((balance + serviceCharge) * 100) / 100;
  const linksAccepted = data?.acceptPaymentLinks !== false && ps?.acceptPaymentLinks !== false;

  async function startPaystackCheckout() {
    if (!data || !targetInvId) return;
    setPayingPaystack(true);
    setPaystackCheckoutUrl('');
    try {
      const init = await api.initPublicPaystack(targetInvId, {
        amount: balance,
        email: payerEmail.trim() || undefined,
        callbackUrl: `${window.location.origin}/pay/${targetInvId}?verify=1&qrToken=${encodeURIComponent(token)}`,
      });
      if (!init.authorizationUrl || !/^https:\/\//i.test(init.authorizationUrl)) {
        throw new Error('Invalid Paystack checkout URL returned.');
      }
      setPaystackCheckoutUrl(init.authorizationUrl);
      const inIframe = window.self !== window.top;
      if (inIframe) {
        try {
          window.top!.location.href = init.authorizationUrl;
        } catch {
          // Cross-origin iframe blocks top navigation; user can click the direct link shown below.
        }
        setPayingPaystack(false);
      } else {
        window.location.assign(init.authorizationUrl);
      }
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
              Enter your invoice number to preload your bill, then complete payment securely via Paystack.
            </p>
          </div>

          {loading ? (
            <div className="py-10 text-center text-sm text-muted-foreground">Loading QR checkout…</div>
          ) : !data ? (
            <div className="rounded-lg border border-destructive/30 bg-destructive/5 p-4 text-center text-sm text-destructive">
              Could not find this QR payment link.
            </div>
          ) : (
            <>
              {data.mode === 'counter' && (
                <div className="space-y-3 text-sm">
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      if (!lookup.trim()) {
                        toast('Enter your invoice number to load your bill.', 'error');
                        return;
                      }
                      void loadQr(lookup.trim());
                    }}
                    className="space-y-2"
                  >
                    <label className="block space-y-1">
                      <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                        Invoice Number
                      </span>
                      <div className="flex gap-2">
                        <input
                          value={lookup}
                          onChange={(e) => setLookup(e.target.value)}
                          placeholder="e.g. INV-2026-0026"
                          className="h-11 flex-1 rounded-md border border-input bg-background px-3 font-mono text-sm uppercase"
                        />
                        <button
                          type="submit"
                          disabled={searching}
                          className="inline-flex h-11 items-center gap-1.5 rounded-md bg-primary px-4 text-xs font-semibold text-primary-foreground hover:bg-primary/90 disabled:opacity-50 cursor-pointer"
                        >
                          <Search className="size-3.5" />
                          {searching ? 'Loading...' : 'Load Bill'}
                        </button>
                      </div>
                    </label>
                  </form>

                  {!hasSearched && !targetInvId && (
                    <div className="rounded-lg border border-border bg-muted/40 p-4 text-center text-xs text-muted-foreground">
                      Enter the invoice number printed on your bill or SMS alert to preload the exact amount owed.
                    </div>
                  )}

                  {data.openInvoices && data.openInvoices.length > 1 && !data.invoice && (
                    <label className="block space-y-1 text-xs">
                      <span className="font-medium text-muted-foreground">Multiple matches — select your invoice</span>
                      <select
                        value={targetInvId}
                        onChange={(e) => {
                          setSelectedInvoiceId(e.target.value);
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
                    <span className="text-muted-foreground">Invoice balance</span>
                    <span className="font-medium tabular-nums">{formatMoney(balance, data.business?.currency)}</span>
                  </div>
                  {serviceCharge > 0 && (
                    <div className="flex justify-between text-xs text-muted-foreground">
                      <span>Service charge</span>
                      <span className="tabular-nums">{formatMoney(serviceCharge, data.business?.currency)}</span>
                    </div>
                  )}
                  <div className="flex justify-between border-t border-border pt-2">
                    <span className="font-medium">Total payable</span>
                    <span className="text-lg font-bold text-primary tabular-nums">
                      {formatMoney(totalPayable, data.business?.currency)}
                    </span>
                  </div>
                </div>
              )}

              {data.mode === 'counter' && hasSearched && !targetInvId && (
                <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 p-4 text-center text-xs text-amber-900 dark:text-amber-200">
                  No invoice matched <span className="font-mono font-semibold">{lookup}</span>. Check your invoice number and try again.
                </div>
              )}

              {targetInvId && balance <= 0 ? (
                <div className="space-y-3 text-center">
                  <p className="text-sm font-medium text-emerald-700 dark:text-emerald-300">
                    Invoice {targetInvNumber} is already paid in full.
                  </p>
                  <button
                    type="button"
                    onClick={() => navigate(`/pay/${targetInvId}/receipt`)}
                    className="min-h-[44px] w-full rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground cursor-pointer"
                  >
                    View &amp; Download Receipt
                  </button>
                </div>
              ) : targetInvId && !linksAccepted ? (
                <div className="rounded-lg border border-border bg-muted/40 p-4 text-sm text-muted-foreground text-center">
                  Online link payments are temporarily paused by {data.business.name}. Contact {data.business.phone}.
                </div>
              ) : targetInvId ? (
                <div className="space-y-4 text-sm">
                  <div className="rounded-lg border border-primary/20 bg-primary/5 px-3.5 py-2.5 flex items-center gap-2 text-xs text-foreground">
                    <CreditCard className="size-4 shrink-0 text-primary" />
                    <div>
                      <span className="font-semibold">Paystack Checkout</span>
                      <span className="text-muted-foreground">
                        {' '}— Payments are processed exclusively via Paystack (MoMo Prompt, Visa &amp; Mastercard).
                      </span>
                    </div>
                  </div>

                  {data.paystackReady ? (
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        void startPaystackCheckout();
                      }}
                      className="space-y-3"
                    >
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
                        type="submit"
                        disabled={payingPaystack}
                        className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-md bg-primary px-4 text-sm font-semibold text-primary-foreground hover:bg-primary/90 disabled:opacity-50 cursor-pointer"
                      >
                        <CreditCard className="size-4" />
                        {payingPaystack
                          ? 'Connecting to Paystack...'
                          : `Pay ${formatMoney(totalPayable, data.business?.currency)} with Paystack`}
                      </button>
                      {paystackCheckoutUrl && (
                        <div className="rounded-md border border-emerald-500/30 bg-emerald-500/10 p-3 text-center space-y-2">
                          <p className="text-xs text-emerald-900 dark:text-emerald-200">
                            Checkout link ready. If Paystack did not open automatically, click below:
                          </p>
                          <a
                            href={paystackCheckoutUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex min-h-[40px] w-full items-center justify-center gap-1.5 rounded-md bg-emerald-600 px-4 text-xs font-semibold text-white hover:bg-emerald-700"
                          >
                            Open Paystack Checkout &rarr;
                          </a>
                        </div>
                      )}
                    </form>
                  ) : (
                    <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 p-3.5 text-xs text-amber-900 dark:text-amber-200 space-y-1">
                      <p className="font-semibold">Paystack is not activated yet for {data.business.name}.</p>
                      <p>
                        Online checkout is exclusively processed through Paystack. Ask the CEO / Administrator to enable Paystack under{' '}
                        <strong>Businesses → Payment settings</strong>, or pay at the cash desk.
                      </p>
                    </div>
                  )}
                </div>
              ) : null}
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
                <div className="flex items-start gap-3.5">
                  {data.business?.logoUrl && (
                    <img
                      src={data.business.logoUrl}
                      alt={`${data.business.name} logo`}
                      className="size-14 shrink-0 rounded-lg border border-border bg-white p-1 object-contain"
                    />
                  )}
                  <div>
                    <p className="text-xs font-bold uppercase tracking-widest text-primary">
                      Official Payment Receipt
                    </p>
                    <h1 className="text-2xl font-semibold">{data.business?.name || "G'GAP Group"}</h1>
                    <p className="text-xs text-muted-foreground">
                      {[data.business?.address, data.business?.phone].filter(Boolean).join(' · ')}
                    </p>
                  </div>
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
              <div className="flex items-start gap-3.5">
                {data.business?.logoUrl && (
                  <img
                    src={data.business.logoUrl}
                    alt={`${data.business.name} logo`}
                    className="size-16 shrink-0 rounded-xl border border-border bg-white p-1.5 object-contain"
                  />
                )}
                <div>
                  <p className="text-xs font-bold uppercase tracking-widest text-primary">
                    {data.letter.letterType === 'appointment' ? 'Letter of Appointment' : 'Offer of Employment'}
                  </p>
                  <h1 className="text-2xl font-semibold">{data.business?.name || "G'GAP Group"}</h1>
                  <p className="text-xs text-muted-foreground">
                    {[data.business?.address, data.business?.phone].filter(Boolean).join(' · ')}
                  </p>
                </div>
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
    business?: Business;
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
              <div className="flex items-start gap-3.5">
                {data.business?.logoUrl && (
                  <img
                    src={data.business.logoUrl}
                    alt={`${data.business.name} logo`}
                    className="size-14 shrink-0 rounded-xl border border-border bg-white p-1 object-contain"
                  />
                )}
                <div>
                  <p className="text-xs font-bold uppercase tracking-widest text-primary">
                    {data.business?.name || "G'GAP"} Apprenticeship Programme
                  </p>
                  <h1 className="text-2xl font-semibold">{data.application.programmeTitle}</h1>
                  <p className="text-xs text-muted-foreground">
                    {data.business?.address || data.settings.address} · GPS{' '}
                    {data.business?.ghanaPostGps || data.settings.ghanaPostGps}
                  </p>
                </div>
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
