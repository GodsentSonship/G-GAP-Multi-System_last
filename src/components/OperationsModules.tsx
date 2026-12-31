import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Bike,
  Boxes,
  Calculator,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Copy,
  MapPin,
  MessageSquare,
  PackageCheck,
  Pencil,
  Phone,
  Plus,
  Printer,
  Send,
  ShoppingCart,
  Smartphone,
  Store,
  Trash2,
  UserCheck,
  X,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { api, extractBlacklistAlert } from '../lib/api';
import { findBlacklistedCustomerMatch, type BlacklistMatch } from '../lib/blacklist';
import { computeGraLevies, formatDate, formatDateTime, formatMoney } from '../lib/format';
import { findLinkedInvoiceForJob } from '../lib/invoiceJobGate';
import { getInvoiceCollectibleBalance } from '../lib/writtenOffDebt';
import { enqueueOutbox } from '../lib/outbox';
import type {
  PrintJob,
  PrintJobStatus,
  PurchaseOrder,
  StockItem,
  Supplier,
  SupplierPayment,
} from '../types/ggap';
import { BlacklistInlineWarning, BlacklistedCustomerModal } from './BlacklistedCustomerAlert';
import { ConfirmDialog, EmptyState, FilterBar, StatusLabel } from './UiPrimitives';

const JOB_STATUS_LABELS: Record<PrintJobStatus, string> = {
  new: 'New',
  designing: 'Designing',
  printing: 'Printing',
  finishing: 'Finishing',
  ready: 'Ready for pickup',
  delivered: 'Delivered',
  cancelled: 'Cancelled',
};

const STAGE_ORDER: PrintJobStatus[] = [
  'new',
  'designing',
  'printing',
  'finishing',
  'ready',
  'delivered',
];

const NEXT_STATUS: Partial<Record<PrintJobStatus, PrintJobStatus>> = {
  new: 'designing',
  designing: 'printing',
  printing: 'finishing',
  finishing: 'ready',
  ready: 'delivered',
};

export function PrintJobsPage() {
  const { workspace, activeBusiness, navigate, refreshWorkspace, toast } = useApp();
  const bizId = activeBusiness?.id || '';
  const currency = activeBusiness?.currency || 'GHS';
  const jobs = (workspace?.printJobs || []).filter((j) => j.businessId === bizId);
  const invoices = (workspace?.invoices || []).filter(
    (inv) => inv.businessId === bizId && inv.status !== 'draft' && inv.status !== 'written_off'
  );
  const customers = (workspace?.customers || []).filter((c) => c.businessId === bizId);
  const employees = (workspace?.employees || []).filter((e) => e.businessId === bizId);

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [showNew, setShowNew] = useState(false);
  const [editingJob, setEditingJob] = useState<PrintJob | null>(null);
  const [deleteJob, setDeleteJob] = useState<PrintJob | null>(null);
  const [riderJob, setRiderJob] = useState<PrintJob | null>(null);
  const [riderForm, setRiderForm] = useState({
    riderName: '',
    riderPhone: '',
    deliveryFee: '',
    sendSms: true,
  });
  const [busy, setBusy] = useState(false);

  // Live Sqft Calculator state
  const [material, setMaterial] = useState<'flexy' | 'sav'>('flexy');
  const [widthFt, setWidthFt] = useState('4');
  const [heightFt, setHeightFt] = useState('3');
  const [qty, setQty] = useState('1');
  const [designerRate, setDesignerRate] = useState(false);

  const savStd = activeBusiness?.savPricePerSqft ?? 3.5;
  const flexyStd = activeBusiness?.flexyPricePerSqft ?? 4.0;
  const savDes = activeBusiness?.savPricePerSqftDesigner ?? 2.6;
  const flexyDes = activeBusiness?.flexyPricePerSqftDesigner ?? 3.0;

  const ratePerSqft =
    material === 'flexy' ? (designerRate ? flexyDes : flexyStd) : designerRate ? savDes : savStd;
  const sqft = Math.max(0, Number(widthFt || 0) * Number(heightFt || 0));
  const calculatedQuote = Math.round(sqft * ratePerSqft * Math.max(1, Number(qty || 1)) * 100) / 100;
  const jobGra = useMemo(
    () => computeGraLevies(calculatedQuote, activeBusiness?.taxSettings),
    [calculatedQuote, activeBusiness?.taxSettings]
  );
  const quoteWithTax = Math.round((calculatedQuote + jobGra.totalGraTax) * 100) / 100;

  // New Job Form
  const [title, setTitle] = useState('');
  const [customerId, setCustomerId] = useState(customers[0]?.id || '');
  const [empId, setEmpId] = useState(employees[0]?.id || '');
  const [dueDate, setDueDate] = useState(new Date(Date.now() + 3 * 86400000).toISOString().slice(0, 10));
  const [linkedInvoiceId, setLinkedInvoiceId] = useState('');
  const [notes, setNotes] = useState('');
  const [blacklistModalMatch, setBlacklistModalMatch] = useState<BlacklistMatch | null>(null);

  const selectedCustomer = useMemo(
    () => customers.find((c) => c.id === customerId),
    [customers, customerId]
  );
  const liveBlacklistMatch = useMemo(
    () =>
      findBlacklistedCustomerMatch({
        businessId: bizId,
        customers: workspace?.customers || [],
        invoices: workspace?.invoices || [],
        customerId,
        name: selectedCustomer?.name,
        phone: selectedCustomer?.phone,
        email: selectedCustomer?.email,
      }),
    [bizId, workspace?.customers, workspace?.invoices, customerId, selectedCustomer]
  );

  const stageCounts = useMemo(() => {
    const counts: Record<string, number> = { all: jobs.length };
    Object.keys(JOB_STATUS_LABELS).forEach((k) => {
      counts[k] = jobs.filter((j) => j.status === k).length;
    });
    return counts;
  }, [jobs]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return jobs
      .filter((j) => statusFilter === 'all' || j.status === statusFilter)
      .filter(
        (j) =>
          !q ||
          `${j.jobNumber} ${j.title} ${j.customerName} ${j.assignedEmployeeName} ${j.createdByName || ''}`
            .toLowerCase()
            .includes(q)
      );
  }, [jobs, search, statusFilter]);

  const activeJobs = filtered.filter((j) => j.status !== 'delivered' && j.status !== 'cancelled');
  const closedJobs = filtered.filter((j) => j.status === 'delivered' || j.status === 'cancelled');

  async function createJob(e: React.FormEvent) {
    e.preventDefault();
    if (liveBlacklistMatch) {
      setBlacklistModalMatch(liveBlacklistMatch);
      return;
    }
    try {
      await api.createPrintJob({
        businessId: bizId,
        title: title || `${material.toUpperCase()} ${widthFt}x${heightFt}ft Print`,
        customerId,
        assignedEmployeeId: empId,
        material,
        widthFt: Number(widthFt || 1),
        heightFt: Number(heightFt || 1),
        quantity: Number(qty || 1),
        isDesignerRate: designerRate,
        baseAmount: calculatedQuote,
        quotedAmount: calculatedQuote,
        dueDate,
        invoiceId: linkedInvoiceId || null,
        notes,
      });
      setTitle('');
      setLinkedInvoiceId('');
      setNotes('');
      setShowNew(false);
      await refreshWorkspace();
      toast('Print job card created.');
    } catch (err) {
      const alertMatch = extractBlacklistAlert(err);
      if (alertMatch) {
        setBlacklistModalMatch(alertMatch);
      } else {
        toast((err as Error).message, 'error');
      }
    }
  }

  async function advanceStatus(job: PrintJob, status: PrintJobStatus) {
    try {
      await api.updatePrintJob(job.id, { status });
      await refreshWorkspace();
      if (status === 'ready') {
        toast(`${job.jobNumber} is Ready for pickup — customer pickup SMS triggered.`);
      } else if (status === 'delivered') {
        toast(`${job.jobNumber} marked Delivered — any linked unpaid invoice can now enter Debtors.`);
      } else {
        toast(`${job.jobNumber} moved to ${JOB_STATUS_LABELS[status]} (no SMS sent).`);
      }
    } catch (err) {
      toast((err as Error).message, 'error');
    }
  }

  async function saveJobEdit(e: React.FormEvent) {
    e.preventDefault();
    if (!editingJob) return;
    setBusy(true);
    try {
      await api.updatePrintJob(editingJob.id, {
        title: editingJob.title,
        assignedEmployeeId: editingJob.assignedEmployeeId,
        quotedAmount: Number(editingJob.quotedAmount),
        dueDate: editingJob.dueDate,
        invoiceId: editingJob.invoiceId || null,
        notes: editingJob.notes,
        status: editingJob.status,
      });
      setEditingJob(null);
      await refreshWorkspace();
      toast('Print job updated.');
    } catch (err) {
      toast((err as Error).message, 'error');
    } finally {
      setBusy(false);
    }
  }

  async function confirmDeleteJob() {
    if (!deleteJob) return;
    setBusy(true);
    try {
      await api.deletePrintJob(deleteJob.id);
      setDeleteJob(null);
      await refreshWorkspace();
      toast('Print job removed.');
    } catch (err) {
      toast((err as Error).message, 'error');
    } finally {
      setBusy(false);
    }
  }

  function openRiderModal(job: PrintJob) {
    setRiderJob(job);
    setRiderForm({
      riderName: job.riderName || '',
      riderPhone: job.riderPhone || '',
      deliveryFee: typeof job.deliveryFee === 'number' && job.deliveryFee > 0 ? String(job.deliveryFee) : '',
      sendSms: true,
    });
  }

  async function saveRiderAndSendSms(e: React.FormEvent) {
    e.preventDefault();
    if (!riderJob) return;
    setBusy(true);
    try {
      const feeVal = riderForm.deliveryFee.trim() === '' ? null : Number(riderForm.deliveryFee);
      const res = await api.assignPrintJobRider(riderJob.id, {
        riderName: riderForm.riderName.trim(),
        riderPhone: riderForm.riderPhone.trim(),
        deliveryFee: feeVal,
        sendSms: riderForm.sendSms,
      });
      await refreshWorkspace();
      setRiderJob(null);
      if (riderForm.sendSms) {
        toast(
          res.smsSent
            ? `Motor rider ${riderForm.riderName.trim()} saved and details sent by SMS!`
            : `Rider saved, but SMS was not sent: ${res.smsDetail}`,
          res.smsSent ? 'success' : 'error'
        );
      } else {
        toast(`Motor rider ${riderForm.riderName.trim()} saved.`);
      }
    } catch (err) {
      toast((err as Error).message, 'error');
    } finally {
      setBusy(false);
    }
  }

  async function handleCopyPickupLink(job: PrintJob) {
    try {
      const res = await api.getPrintJobPickupLink(job.id);
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(res.url);
        toast('Customer pickup/delivery link copied!');
      } else {
        toast(`Pickup link ready: ${res.url}`);
      }
    } catch (err) {
      toast((err as Error).message, 'error');
    }
  }

  async function handleResendPickupSms(job: PrintJob) {
    setBusy(true);
    try {
      const res = await api.resendPrintJobPickupSms(job.id);
      await refreshWorkspace();
      toast(
        res.smsSent
          ? `Ready-for-pickup SMS sent with customer link!`
          : `Could not send SMS: ${res.smsDetail}`,
        res.smsSent ? 'success' : 'error'
      );
    } catch (err) {
      toast((err as Error).message, 'error');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight flex items-center gap-2">
            <Printer className="size-6 text-primary" />
            Print Jobs
          </h1>
          <p className="text-sm text-muted-foreground">
            Track job creator, assigned handler, and production stage. Customer SMS is sent strictly when a job becomes Ready for pickup.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowNew((v) => !v)}
          className="inline-flex min-h-[40px] items-center gap-1.5 rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground cursor-pointer"
        >
          <Plus className="size-4" />
          New job card
        </button>
      </div>

      {/* Stage Filter Strip */}
      <div className="flex flex-wrap gap-2">
        {[
          { key: 'all', label: 'All' },
          ...STAGE_ORDER.map((s) => ({ key: s, label: JOB_STATUS_LABELS[s] })),
          { key: 'cancelled', label: 'Cancelled' },
        ].map((tab) => (
          <button
            key={tab.key}
            type="button"
            onClick={() => setStatusFilter(tab.key)}
            className={`rounded-md border px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer tabular-nums ${
              statusFilter === tab.key
                ? 'border-primary bg-primary text-primary-foreground'
                : 'border-border bg-card text-foreground hover:bg-secondary'
            }`}
          >
            {tab.label} ({stageCounts[tab.key] ?? 0})
          </button>
        ))}
      </div>

      {/* Live Sqft Pricing Calculator */}
      <div className="rounded-xl border border-primary/20 bg-primary/5 p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 font-semibold text-sm">
            <Calculator className="size-4 text-primary" />
            Large-Format Pricing Calculator
          </div>
          <div className="text-xs text-muted-foreground tabular-nums">
            Flexy: {formatMoney(flexyStd, currency)}/sqft ({formatMoney(flexyDes, currency)} designer) · SAV:{' '}
            {formatMoney(savStd, currency)}/sqft ({formatMoney(savDes, currency)} designer)
          </div>
        </div>
        <div className="grid gap-3 sm:grid-cols-6 items-end">
          <label className="block space-y-1 text-xs font-medium">
            <span>Material</span>
            <select
              value={material}
              onChange={(e) => setMaterial(e.target.value as 'flexy' | 'sav')}
              className="h-10 w-full rounded-md border border-input bg-card px-3 text-sm"
            >
              <option value="flexy">Flexy Banner</option>
              <option value="sav">SAV Sticker</option>
            </select>
          </label>
          <label className="block space-y-1 text-xs font-medium">
            <span>Width (ft)</span>
            <input
              type="number"
              step="0.5"
              value={widthFt}
              onChange={(e) => setWidthFt(e.target.value)}
              className="h-10 w-full rounded-md border border-input bg-card px-3 text-sm tabular-nums"
            />
          </label>
          <label className="block space-y-1 text-xs font-medium">
            <span>Height (ft)</span>
            <input
              type="number"
              step="0.5"
              value={heightFt}
              onChange={(e) => setHeightFt(e.target.value)}
              className="h-10 w-full rounded-md border border-input bg-card px-3 text-sm tabular-nums"
            />
          </label>
          <label className="block space-y-1 text-xs font-medium">
            <span>Quantity</span>
            <input
              type="number"
              min="1"
              value={qty}
              onChange={(e) => setQty(e.target.value)}
              className="h-10 w-full rounded-md border border-input bg-card px-3 text-sm tabular-nums"
            />
          </label>
          <label className="flex h-10 items-center gap-2 text-xs font-medium cursor-pointer">
            <input
              type="checkbox"
              checked={designerRate}
              onChange={(e) => setDesignerRate(e.target.checked)}
              className="size-4 accent-primary"
            />
            Designer rate
          </label>
          <div className="rounded-md bg-card border border-border px-3 py-2 text-right">
            <div className="text-[11px] text-muted-foreground">
              {sqft} sq.ft × {qty}
              {(jobGra.leviesApplied || jobGra.vatApplied) && (
                <span> · Base {formatMoney(calculatedQuote, currency)}</span>
              )}
            </div>
            <div className="text-base font-bold text-primary tabular-nums">
              {formatMoney(quoteWithTax, currency)}
            </div>
            {(jobGra.leviesApplied || jobGra.vatApplied) && (
              <div className="text-[10px] text-muted-foreground tabular-nums">
                {jobGra.leviesApplied &&
                  `NHIL ${jobGra.nhilRate}% + GETFund ${jobGra.getfundRate}% + COVID ${jobGra.covidRate}%`}
                {jobGra.leviesApplied && jobGra.vatApplied ? ' + ' : ''}
                {jobGra.vatApplied && `VAT ${jobGra.vatRate}%`}
                {` (${formatMoney(jobGra.totalGraTax, currency)})`}
              </div>
            )}
          </div>
        </div>
      </div>

      {showNew && (
        <form onSubmit={createJob} className="rounded-xl border border-border bg-card p-5 space-y-4">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="text-base font-semibold">
              Create Job Card (Uses Calculator Quote: {formatMoney(quoteWithTax, currency)})
            </h2>
            {(jobGra.leviesApplied || jobGra.vatApplied) && (
              <span className="text-xs text-muted-foreground tabular-nums">
                Base {formatMoney(calculatedQuote, currency)}
                {jobGra.leviesApplied &&
                  ` + NHIL ${formatMoney(jobGra.nhilAmount, currency)} + GETFund ${formatMoney(jobGra.getfundAmount, currency)} + COVID ${formatMoney(jobGra.covidAmount, currency)}`}
                {jobGra.vatApplied && ` + VAT ${formatMoney(jobGra.vatAmount, currency)}`}
              </span>
            )}
          </div>
          <div className="grid gap-3 sm:grid-cols-3">
            <input
              required
              placeholder="Job title (e.g. Church Convention Banner)"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="h-10 rounded-md border border-input bg-background px-3 text-sm sm:col-span-2"
            />
            <select
              value={customerId}
              onChange={(e) => setCustomerId(e.target.value)}
              className="h-10 rounded-md border border-input bg-background px-3 text-sm"
            >
              {customers.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}{c.isBlacklisted ? ' [BLACKLISTED]' : ''}
                </option>
              ))}
            </select>
            <select
              value={empId}
              onChange={(e) => setEmpId(e.target.value)}
              className="h-10 rounded-md border border-input bg-background px-3 text-sm"
            >
              {employees.map((emp) => (
                <option key={emp.id} value={emp.id}>
                  Handler: {emp.fullName}
                </option>
              ))}
            </select>
            <input
              type="date"
              value={dueDate}
              onChange={(e) => setDueDate(e.target.value)}
              className="h-10 rounded-md border border-input bg-background px-3 text-sm"
            />
            <select
              value={linkedInvoiceId}
              onChange={(e) => setLinkedInvoiceId(e.target.value)}
              className="h-10 rounded-md border border-input bg-background px-3 text-sm"
            >
              <option value="">No linked invoice (optional)</option>
              {invoices.map((inv) => (
                <option key={inv.id} value={inv.id}>
                  {inv.invoiceNumber} · {inv.customerName}
                </option>
              ))}
            </select>
            <input
              placeholder="Finishing notes (eyelets, hem, etc.)"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="h-10 rounded-md border border-input bg-background px-3 text-sm sm:col-span-2"
            />
          </div>
          {liveBlacklistMatch && (
            <BlacklistInlineWarning
              match={liveBlacklistMatch}
              currency={currency}
              onReview={() => setBlacklistModalMatch(liveBlacklistMatch)}
            />
          )}
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowNew(false)}
              className="min-h-[38px] rounded-md border border-border px-4 text-sm cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="min-h-[38px] rounded-md bg-primary px-5 text-sm font-medium text-primary-foreground cursor-pointer"
            >
              Save job card
            </button>
          </div>
        </form>
      )}

      {editingJob && (
        <form onSubmit={saveJobEdit} className="rounded-xl border border-primary/30 bg-primary/5 p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold">Edit job card {editingJob.jobNumber}</h2>
            <button
              type="button"
              onClick={() => setEditingJob(null)}
              className="text-xs text-muted-foreground underline cursor-pointer"
            >
              Cancel
            </button>
          </div>
          <div className="grid gap-3 sm:grid-cols-4">
            <input
              required
              value={editingJob.title}
              onChange={(e) => setEditingJob({ ...editingJob, title: e.target.value })}
              className="h-10 rounded-md border border-input bg-background px-3 text-sm sm:col-span-2"
            />
            <select
              value={editingJob.assignedEmployeeId || ''}
              onChange={(e) => setEditingJob({ ...editingJob, assignedEmployeeId: e.target.value || null })}
              className="h-10 rounded-md border border-input bg-background px-3 text-sm"
            >
              <option value="">Unassigned</option>
              {employees.map((emp) => (
                <option key={emp.id} value={emp.id}>
                  Handler: {emp.fullName}
                </option>
              ))}
            </select>
            <select
              value={editingJob.status}
              onChange={(e) => setEditingJob({ ...editingJob, status: e.target.value as PrintJobStatus })}
              className="h-10 rounded-md border border-input bg-background px-3 text-sm"
            >
              {Object.entries(JOB_STATUS_LABELS).map(([k, lbl]) => (
                <option key={k} value={k}>
                  {lbl} {k === 'ready' ? '(Sends SMS)' : ''}
                </option>
              ))}
            </select>
            <input
              type="number"
              step="0.01"
              value={editingJob.quotedAmount}
              onChange={(e) => setEditingJob({ ...editingJob, quotedAmount: Number(e.target.value) })}
              className="h-10 rounded-md border border-input bg-background px-3 text-sm tabular-nums"
            />
            <input
              type="date"
              value={editingJob.dueDate}
              onChange={(e) => setEditingJob({ ...editingJob, dueDate: e.target.value })}
              className="h-10 rounded-md border border-input bg-background px-3 text-sm"
            />
            <select
              value={editingJob.invoiceId || findLinkedInvoiceForJob(editingJob, invoices)?.id || ''}
              onChange={(e) =>
                setEditingJob({
                  ...editingJob,
                  invoiceId: e.target.value || null,
                })
              }
              className="h-10 rounded-md border border-input bg-background px-3 text-sm"
            >
              <option value="">No linked invoice</option>
              {invoices.map((inv) => (
                <option key={inv.id} value={inv.id}>
                  {inv.invoiceNumber} · {inv.customerName}
                </option>
              ))}
            </select>
            <input
              placeholder="Notes"
              value={editingJob.notes}
              onChange={(e) => setEditingJob({ ...editingJob, notes: e.target.value })}
              className="h-10 rounded-md border border-input bg-background px-3 text-sm sm:col-span-2"
            />
            <button
              type="submit"
              disabled={busy}
              className="h-10 rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground cursor-pointer"
            >
              Save changes
            </button>
          </div>
        </form>
      )}

      <FilterBar
        search={search}
        onSearchChange={setSearch}
        searchPlaceholder="Search job number, title, customer, creator, or handler..."
      />

      {filtered.length === 0 ? (
        <EmptyState
          icon={Printer}
          title="No print job cards found"
          description="Use the pricing calculator above to create a new large-format or press job card."
          actionLabel="New job card"
          onAction={() => setShowNew(true)}
        />
      ) : (
        <>
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {activeJobs.map((job) => {
              const next = NEXT_STATUS[job.status];
              const stageIdx = STAGE_ORDER.indexOf(job.status);
              return (
                <div
                  key={job.id}
                  className="rounded-xl border border-border bg-card p-5 flex flex-col justify-between gap-4"
                >
                  <div className="space-y-3">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="font-mono font-semibold text-muted-foreground">{job.jobNumber}</span>
                      <StatusLabel status={job.status} label={JOB_STATUS_LABELS[job.status]} />
                    </div>
                    <h3 className="text-base font-semibold">{job.title}</h3>

                    {/* Stage Pipeline Progress */}
                    <div className="space-y-1">
                      <div className="grid grid-cols-6 gap-1">
                        {STAGE_ORDER.map((st, idx) => (
                          <div
                            key={st}
                            title={JOB_STATUS_LABELS[st]}
                            className={`h-1.5 rounded-sm ${
                              idx <= stageIdx ? 'bg-primary' : 'bg-muted'
                            }`}
                          />
                        ))}
                      </div>
                      <div className="flex items-center justify-between text-[11px] text-muted-foreground">
                        <span>
                          Stage {Math.max(1, stageIdx + 1)} of {STAGE_ORDER.length}:{' '}
                          <strong className="text-foreground">{JOB_STATUS_LABELS[job.status]}</strong>
                        </span>
                        {job.stageUpdatedAt && <span>{formatDate(job.stageUpdatedAt)}</span>}
                      </div>
                    </div>

                    <div className="text-xs text-muted-foreground space-y-1 border-t border-border pt-2.5">
                      <div>
                        Customer: <span className="font-medium text-foreground">{job.customerName}</span>
                      </div>
                      <div>
                        Specs: {job.quantity} pcs · {job.paperSize} · {job.colors}
                      </div>
                      <div className="flex items-center gap-1">
                        <UserCheck className="size-3.5 text-primary shrink-0" />
                        Created by:{' '}
                        <span className="font-medium text-foreground">{job.createdByName || 'System'}</span>
                      </div>
                      <div>
                        Assigned handler:{' '}
                        <span className="font-medium text-foreground">{job.assignedEmployeeName || 'Unassigned'}</span>
                      </div>
                      {job.dueDate && <div>Due: {job.dueDate}</div>}
                      {(() => {
                        const linkedInv = findLinkedInvoiceForJob(job, invoices);
                        if (!linkedInv) return null;
                        const invBal = getInvoiceCollectibleBalance(linkedInv);
                        return (
                          <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                            <button
                              type="button"
                              onClick={() => navigate(`/sales/invoices/${linkedInv.id}`)}
                              className="font-mono font-semibold text-primary hover:underline cursor-pointer"
                            >
                              Invoice {linkedInv.invoiceNumber}
                            </button>
                            {invBal > 0.01 && (
                              <span className="rounded bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-amber-800 dark:text-amber-300">
                                Held from Debtors ({formatMoney(invBal, currency)})
                              </span>
                            )}
                          </div>
                        );
                      })()}
                      {job.pickupSmsSentAt && (
                        <div className="inline-flex items-center gap-1 text-emerald-700 font-medium pt-0.5">
                          <MessageSquare className="size-3" />
                          Pickup SMS sent {formatDateTime(job.pickupSmsSentAt)}
                        </div>
                      )}
                      {job.fulfillmentChoice === 'pickup' && (
                        <div className="mt-1.5 flex items-center gap-1.5 rounded-md border border-emerald-500/25 bg-emerald-500/10 px-2.5 py-1.5 text-[11px] font-medium text-emerald-800 dark:text-emerald-300">
                          <Store className="size-3.5 shrink-0" />
                          <span>Customer chose: <strong>Shop Pickup</strong></span>
                        </div>
                      )}
                      {job.fulfillmentChoice === 'delivery' && (
                        <div className="mt-1.5 space-y-1 rounded-md border border-sky-500/30 bg-sky-500/10 px-2.5 py-2 text-[11px] text-sky-900 dark:text-sky-200">
                          <div className="flex items-center gap-1.5 font-semibold">
                            <MapPin className="size-3.5 shrink-0" />
                            <span>Customer requested delivery</span>
                          </div>
                          {job.deliveryLocation && (
                            <div className="leading-snug">{job.deliveryLocation}</div>
                          )}
                          {job.deliveryLandmark && (
                            <div className="opacity-80">Landmark: {job.deliveryLandmark}</div>
                          )}
                          {job.deliveryPhone && (
                            <div className="flex items-center gap-1 font-mono">
                              <Phone className="size-3" />
                              {job.deliveryPhone}
                            </div>
                          )}
                          {typeof job.deliveryFee === 'number' && job.deliveryFee > 0 && (
                            <div className="font-semibold">
                              Delivery fee: {formatMoney(job.deliveryFee, currency)}
                            </div>
                          )}
                          {job.riderName ? (
                            <div className="mt-1 border-t border-sky-500/20 pt-1 space-y-0.5">
                              <div className="flex items-center gap-1 font-semibold">
                                <Bike className="size-3.5 shrink-0" />
                                Rider: {job.riderName} ({job.riderPhone})
                              </div>
                              {job.riderSmsSentAt && (
                                <div className="text-[10px] text-emerald-700 dark:text-emerald-300">
                                  Rider SMS sent {formatDateTime(job.riderSmsSentAt)}
                                </div>
                              )}
                            </div>
                          ) : (
                            <div className="text-[10px] font-medium text-amber-800 dark:text-amber-300">
                              Awaiting motor rider assignment
                            </div>
                          )}
                        </div>
                      )}
                    </div>

                    <div className="flex items-center justify-between pt-1">
                      <div>
                        <span className="text-base font-semibold tabular-nums">
                          {formatMoney(job.quotedAmount, currency)}
                        </span>
                        {(job.leviesApplied || job.vatApplied) && (
                          <span className="block text-[10px] text-muted-foreground tabular-nums">
                            incl. GRA levies ({formatMoney(Number(job.taxAmount || 0), currency)})
                          </span>
                        )}
                      </div>
                      <div className="flex gap-1.5">
                        <button
                          type="button"
                          onClick={() => setEditingJob(job)}
                          className="inline-flex items-center gap-1 rounded border border-border px-2 py-1 text-xs hover:bg-secondary cursor-pointer"
                        >
                          <Pencil className="size-3" />
                          Edit
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteJob(job)}
                          className="inline-flex items-center rounded border border-destructive/30 px-2 py-1 text-xs text-destructive hover:bg-destructive/10 cursor-pointer"
                        >
                          <Trash2 className="size-3" />
                        </button>
                      </div>
                    </div>
                  </div>
                  <div className="space-y-2">
                    {job.status === 'ready' && (
                      <div className="grid grid-cols-2 gap-1.5">
                        <button
                          type="button"
                          onClick={() => openRiderModal(job)}
                          className="col-span-2 inline-flex min-h-[36px] items-center justify-center gap-1.5 rounded-md border border-sky-500/40 bg-sky-500/10 px-2.5 text-xs font-semibold text-sky-800 hover:bg-sky-600 hover:text-white transition-colors dark:text-sky-200 cursor-pointer"
                        >
                          <Bike className="size-3.5" />
                          {job.riderName ? 'Update Motor Rider & Resend SMS' : 'Assign Motor Rider & Send SMS'}
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleCopyPickupLink(job)}
                          className="inline-flex min-h-[34px] items-center justify-center gap-1 rounded-md border border-border bg-background px-2 text-[11px] font-medium text-foreground hover:bg-secondary cursor-pointer"
                        >
                          <Copy className="size-3" />
                          Copy Link
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void handleResendPickupSms(job)}
                          className="inline-flex min-h-[34px] items-center justify-center gap-1 rounded-md border border-border bg-background px-2 text-[11px] font-medium text-foreground hover:bg-secondary disabled:opacity-50 cursor-pointer"
                        >
                          <Send className="size-3" />
                          Send Pickup SMS
                        </button>
                      </div>
                    )}
                    {next && (
                      <button
                        type="button"
                        onClick={() => void advanceStatus(job, next)}
                        className="min-h-[38px] w-full rounded-md border border-primary/30 bg-primary/5 text-xs font-semibold text-primary hover:bg-primary hover:text-primary-foreground transition-colors cursor-pointer"
                      >
                        {next === 'ready'
                          ? 'Mark Ready for Pickup (Sends SMS) →'
                          : next === 'delivered'
                          ? 'Mark Delivered (Releases to Debtors) →'
                          : `Move to ${JOB_STATUS_LABELS[next]} →`}
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          {closedJobs.length > 0 && (
            <div className="rounded-xl border border-border bg-card overflow-x-auto">
              <div className="border-b border-border px-4 py-3">
                <h2 className="text-sm font-semibold">Completed &amp; delivered jobs</h2>
              </div>
              <table className="w-full text-sm">
                <thead className="bg-muted/50 text-xs text-muted-foreground">
                  <tr>
                    <th className="px-4 py-2.5 text-left font-medium">Job #</th>
                    <th className="px-4 py-2.5 text-left font-medium">Title</th>
                    <th className="px-4 py-2.5 text-left font-medium">Created By</th>
                    <th className="px-4 py-2.5 text-left font-medium">Handler</th>
                    <th className="px-4 py-2.5 text-left font-medium">Pickup SMS</th>
                    <th className="px-4 py-2.5 text-left font-medium">Fulfillment / Rider</th>
                    <th className="px-4 py-2.5 text-left font-medium">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {closedJobs.map((j) => (
                    <tr key={j.id}>
                      <td className="px-4 py-2.5 font-mono text-xs text-muted-foreground">{j.jobNumber}</td>
                      <td className="px-4 py-2.5 font-medium">{j.title}</td>
                      <td className="px-4 py-2.5 text-xs text-muted-foreground">{j.createdByName || '—'}</td>
                      <td className="px-4 py-2.5 text-xs text-muted-foreground">{j.assignedEmployeeName || '—'}</td>
                      <td className="px-4 py-2.5 text-xs text-muted-foreground">
                        {j.pickupSmsSentAt ? formatDate(j.pickupSmsSentAt) : '—'}
                      </td>
                      <td className="px-4 py-2.5 text-xs text-muted-foreground">
                        {j.fulfillmentChoice === 'delivery' ? (
                          <div>
                            <span className="font-medium text-foreground">Delivery</span>
                            {j.riderName ? ` · ${j.riderName}` : ''}
                          </div>
                        ) : j.fulfillmentChoice === 'pickup' ? (
                          <span>Shop Pickup</span>
                        ) : (
                          '—'
                        )}
                        {j.parcelReceivedAt && (
                          <div className="text-[10px] text-emerald-700 dark:text-emerald-400">
                            Customer confirmed {formatDate(j.parcelReceivedAt)}
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-2.5">
                        <StatusLabel status={j.status} label={JOB_STATUS_LABELS[j.status]} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}

      {riderJob && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-md rounded-xl border border-border bg-card shadow-xl overflow-hidden">
            <div className="flex items-center justify-between border-b border-border px-5 py-4">
              <div className="flex items-center gap-2">
                <Bike className="size-5 text-sky-600" />
                <div>
                  <h3 className="text-sm font-semibold">Assign Motor Rider</h3>
                  <p className="text-xs text-muted-foreground">
                    {riderJob.jobNumber} · {riderJob.customerName}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setRiderJob(null)}
                className="rounded-md p-1 text-muted-foreground hover:bg-secondary cursor-pointer"
                aria-label="Close"
              >
                <X className="size-4" />
              </button>
            </div>
            <form onSubmit={saveRiderAndSendSms} className="p-5 space-y-4">
              {riderJob.deliveryLocation && (
                <div className="rounded-lg border border-sky-500/25 bg-sky-500/10 p-3 text-xs space-y-1">
                  <div className="font-semibold text-sky-900 dark:text-sky-200 flex items-center gap-1">
                    <MapPin className="size-3.5" />
                    Customer Delivery Location
                  </div>
                  <div className="text-foreground">{riderJob.deliveryLocation}</div>
                  {riderJob.deliveryLandmark && (
                    <div className="text-muted-foreground">Landmark: {riderJob.deliveryLandmark}</div>
                  )}
                  {riderJob.deliveryPhone && (
                    <div className="font-mono text-muted-foreground">Tel: {riderJob.deliveryPhone}</div>
                  )}
                </div>
              )}

              <label className="block space-y-1 text-xs">
                <span className="font-semibold">
                  Motor Rider Name <span className="text-destructive">*</span>
                </span>
                <input
                  type="text"
                  required
                  maxLength={120}
                  value={riderForm.riderName}
                  onChange={(e) => setRiderForm((f) => ({ ...f, riderName: e.target.value }))}
                  placeholder="e.g. Kwame Mensah"
                  className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
                />
              </label>

              <label className="block space-y-1 text-xs">
                <span className="font-semibold">
                  Motor Rider Telephone Number <span className="text-destructive">*</span>
                </span>
                <input
                  type="tel"
                  required
                  maxLength={30}
                  value={riderForm.riderPhone}
                  onChange={(e) => setRiderForm((f) => ({ ...f, riderPhone: e.target.value }))}
                  placeholder="e.g. 024 123 4567"
                  className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
                />
              </label>

              <label className="block space-y-1 text-xs">
                <span className="font-semibold">Delivery Fee ({currency}, optional)</span>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  value={riderForm.deliveryFee}
                  onChange={(e) => setRiderForm((f) => ({ ...f, deliveryFee: e.target.value }))}
                  placeholder="e.g. 25.00"
                  className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
                />
              </label>

              <label className="flex items-start gap-2 rounded-lg border border-border bg-secondary/30 p-3 text-xs cursor-pointer">
                <input
                  type="checkbox"
                  checked={riderForm.sendSms}
                  onChange={(e) => setRiderForm((f) => ({ ...f, sendSms: e.target.checked }))}
                  className="mt-0.5 size-4 rounded border-border"
                />
                <span>
                  <strong className="text-foreground">Send rider details to customer via SMS now</strong>
                  <span className="block text-muted-foreground">
                    Includes the rider&apos;s name, telephone number, delivery fee, and parcel receipt confirmation
                    link.
                  </span>
                </span>
              </label>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setRiderJob(null)}
                  className="min-h-[38px] rounded-md border border-border px-4 text-xs font-medium hover:bg-secondary cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={busy}
                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-md bg-primary px-4 text-xs font-semibold text-primary-foreground hover:bg-primary/90 disabled:opacity-50 cursor-pointer"
                >
                  <Send className="size-3.5" />
                  {busy
                    ? 'Saving…'
                    : riderForm.sendSms
                    ? 'Save Rider & Send SMS'
                    : 'Save Rider Details'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deleteJob)}
        title={`Delete print job ${deleteJob?.jobNumber}?`}
        message={`Remove "${deleteJob?.title}" from the production board?`}
        confirmLabel="Delete job"
        busy={busy}
        onConfirm={() => void confirmDeleteJob()}
        onCancel={() => setDeleteJob(null)}
      />
      <BlacklistedCustomerModal
        open={Boolean(blacklistModalMatch)}
        initialMatch={blacklistModalMatch}
        onClose={() => setBlacklistModalMatch(null)}
      />
    </div>
  );
}

export function StockLevelsPage() {
  const { workspace, activeBusiness, refreshWorkspace, toast } = useApp();
  const bizId = activeBusiness?.id || '';
  const currency = activeBusiness?.currency || 'GHS';
  const allStock = useMemo(
    () => (workspace?.stockItems || []).filter((s) => s.businessId === bizId),
    [workspace?.stockItems, bizId]
  );
  const pendingSupplierPayments = useMemo(
    () =>
      (workspace?.supplierPayments || []).filter(
        (p) => p.businessId === bizId && !p.inventoryReceived
      ),
    [workspace?.supplierPayments, bizId]
  );
  const stockCounts = useMemo(
    () =>
      (workspace?.stockCounts || [])
        .filter((c) => c.businessId === bizId)
        .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || '')),
    [workspace?.stockCounts, bizId]
  );

  const [tab, setTab] = useState<'levels' | 'receiving' | 'eod'>('levels');
  const [search, setSearch] = useState('');
  const [stockFilter, setStockFilter] = useState('all');
  const [form, setForm] = useState({ name: '', sku: '', unit: 'roll', quantityOnHand: '2', unitCost: '' });
  const [deleteTarget, setDeleteTarget] = useState<StockItem | null>(null);
  const [receiveTarget, setReceiveTarget] = useState<SupplierPayment | null>(null);
  const [receiveForm, setReceiveForm] = useState({
    stockItemId: '',
    newItemName: '',
    unit: 'roll',
    quantity: '1',
    unitCost: '',
    notes: '',
  });
  const [eodCounts, setEodCounts] = useState<Record<string, string>>({});
  const [eodNotes, setEodNotes] = useState('');
  const [busy, setBusy] = useState(false);

  const nowMs = Date.now();
  const overdueCount = pendingSupplierPayments.filter(
    (p) => p.receiveAlertAt && new Date(p.receiveAlertAt).getTime() <= nowMs
  ).length;
  const lowStockCount = allStock.filter((s) => s.quantityOnHand <= s.reorderLevel).length;
  const totalInventoryValue = allStock.reduce(
    (s, item) => s + Number(item.quantityOnHand || 0) * Number(item.unitCost || 0),
    0
  );

  const stock = useMemo(() => {
    const q = search.trim().toLowerCase();
    return allStock
      .filter((s) => stockFilter === 'all' || s.quantityOnHand <= s.reorderLevel)
      .filter((s) => !q || `${s.name} ${s.sku}`.toLowerCase().includes(q));
  }, [allStock, search, stockFilter]);

  function openReceiveModal(sp: SupplierPayment) {
    setReceiveTarget(sp);
    setReceiveForm({
      stockItemId: allStock[0]?.id || 'new',
      newItemName: sp.itemsExpected || `Material from ${sp.supplierName}`,
      unit: 'roll',
      quantity: '1',
      unitCost: String(sp.amount || ''),
      notes: `Received from ${sp.supplierName}`,
    });
  }

  async function submitReceive(e: React.FormEvent) {
    e.preventDefault();
    if (!receiveTarget) return;
    setBusy(true);
    try {
      const isNew = !receiveForm.stockItemId || receiveForm.stockItemId === 'new';
      await api.receiveSupplierPayment(receiveTarget.id, {
        stockItemId: isNew ? undefined : receiveForm.stockItemId,
        newItemName: isNew ? receiveForm.newItemName : undefined,
        unit: receiveForm.unit,
        quantity: Number(receiveForm.quantity || 1),
        unitCost: Number(receiveForm.unitCost || 0),
        notes: receiveForm.notes,
      });
      setReceiveTarget(null);
      await refreshWorkspace();
      toast('Supplier materials received into inventory.');
    } catch (err) {
      toast((err as Error).message, 'error');
    } finally {
      setBusy(false);
    }
  }

  async function submitEodCount(e: React.FormEvent) {
    e.preventDefault();
    if (allStock.length === 0) return;
    setBusy(true);
    try {
      const lines = allStock.map((item) => ({
        stockItemId: item.id,
        countedQty:
          eodCounts[item.id] !== undefined && eodCounts[item.id] !== ''
            ? Number(eodCounts[item.id])
            : item.quantityOnHand,
      }));
      await api.submitEodStockCount({
        businessId: bizId,
        countDate: new Date().toISOString().slice(0, 10),
        notes: eodNotes,
        lines,
      });
      setEodCounts({});
      setEodNotes('');
      await refreshWorkspace();
      toast('End-of-day physical stock count saved and stock levels updated.');
    } catch (err) {
      toast((err as Error).message, 'error');
    } finally {
      setBusy(false);
    }
  }

  async function addStock(e: React.FormEvent) {
    e.preventDefault();
    try {
      await api.createStock({
        businessId: bizId,
        ...form,
        quantityOnHand: Number(form.quantityOnHand || 0),
        unitCost: Number(form.unitCost || 0),
      });
      setForm({ name: '', sku: '', unit: 'roll', quantityOnHand: '2', unitCost: '' });
      await refreshWorkspace();
      toast('Stock item added.');
    } catch (err) {
      toast((err as Error).message, 'error');
    }
  }

  async function adjust(id: string, nextQty: number) {
    if (nextQty < 0) return;
    try {
      await api.updateStockQty(id, nextQty);
      await refreshWorkspace();
    } catch (err) {
      toast((err as Error).message, 'error');
    }
  }

  async function confirmDelete() {
    if (!deleteTarget) return;
    setBusy(true);
    try {
      await api.deleteStock(deleteTarget.id);
      setDeleteTarget(null);
      await refreshWorkspace();
      toast('Stock item removed.');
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
          <h1 className="text-2xl font-semibold tracking-tight">Inventory &amp; Stock Levels</h1>
          <p className="text-sm text-muted-foreground">
            Receive paid supplier deliveries (12-hour alert tracking), manage stock on hand, and run End-of-Day physical counts.
          </p>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border border-border bg-card p-4">
          <div className="text-xs font-medium text-muted-foreground">Tracked Materials</div>
          <div className="mt-1 text-2xl font-semibold tabular-nums">{allStock.length}</div>
          <div className="mt-0.5 text-xs text-muted-foreground">{lowStockCount} low-stock alerts</div>
        </div>
        <div className="rounded-xl border border-border bg-card p-4">
          <div className="text-xs font-medium text-muted-foreground">Inventory Value</div>
          <div className="mt-1 text-2xl font-semibold tabular-nums">
            {formatMoney(totalInventoryValue, currency)}
          </div>
          <div className="mt-0.5 text-xs text-muted-foreground">At current unit cost</div>
        </div>
        <div className="rounded-xl border border-border bg-card p-4">
          <div className="text-xs font-medium text-muted-foreground">Pending Supplier Receipts</div>
          <div className={`mt-1 text-2xl font-semibold tabular-nums ${overdueCount > 0 ? 'text-destructive' : ''}`}>
            {pendingSupplierPayments.length}
          </div>
          <div className="mt-0.5 text-xs text-muted-foreground">
            {overdueCount > 0 ? `${overdueCount} overdue (12h+)` : 'Within 12-hour window'}
          </div>
        </div>
        <div className="rounded-xl border border-border bg-card p-4">
          <div className="text-xs font-medium text-muted-foreground">EOD Stock Counts</div>
          <div className="mt-1 text-2xl font-semibold tabular-nums">{stockCounts.length}</div>
          <div className="mt-0.5 text-xs text-muted-foreground">
            {stockCounts[0] ? `Last: ${formatDate(stockCounts[0].countDate)}` : 'No count logged yet'}
          </div>
        </div>
      </div>

      {/* Sub-tabs */}
      <div className="flex flex-wrap gap-2 border-b border-border pb-3">
        <button
          type="button"
          onClick={() => setTab('levels')}
          className={`inline-flex items-center gap-1.5 rounded-md border px-3.5 py-2 text-xs font-medium cursor-pointer ${
            tab === 'levels'
              ? 'border-primary bg-primary text-primary-foreground'
              : 'border-border bg-card hover:bg-secondary'
          }`}
        >
          <Boxes className="size-3.5" />
          Stock On Hand ({allStock.length})
        </button>
        <button
          type="button"
          onClick={() => setTab('receiving')}
          className={`inline-flex items-center gap-1.5 rounded-md border px-3.5 py-2 text-xs font-medium cursor-pointer ${
            tab === 'receiving'
              ? 'border-primary bg-primary text-primary-foreground'
              : overdueCount > 0
                ? 'border-destructive/40 bg-destructive/5 text-destructive hover:bg-destructive/10'
                : 'border-border bg-card hover:bg-secondary'
          }`}
        >
          <PackageCheck className="size-3.5" />
          Receive Supplier Deliveries ({pendingSupplierPayments.length})
        </button>
        <button
          type="button"
          onClick={() => setTab('eod')}
          className={`inline-flex items-center gap-1.5 rounded-md border px-3.5 py-2 text-xs font-medium cursor-pointer ${
            tab === 'eod'
              ? 'border-primary bg-primary text-primary-foreground'
              : 'border-border bg-card hover:bg-secondary'
          }`}
        >
          <ClipboardCheck className="size-3.5" />
          End-of-Day Physical Count
        </button>
      </div>

      {tab === 'receiving' && (
        <div className="space-y-4">
          {pendingSupplierPayments.length === 0 ? (
            <EmptyState
              icon={PackageCheck}
              title="All supplier deliveries received"
              description="When you pay a supplier on the Suppliers page, it appears here with a 12-hour alert until received into stock."
            />
          ) : (
            <div className="rounded-xl border border-border bg-card overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-muted/50 text-xs text-muted-foreground">
                  <tr>
                    <th className="px-4 py-3 text-left font-medium">Paid On</th>
                    <th className="px-4 py-3 text-left font-medium">Supplier</th>
                    <th className="px-4 py-3 text-left font-medium">Expected Materials</th>
                    <th className="px-4 py-3 text-right font-medium">Amount Paid</th>
                    <th className="px-4 py-3 text-left font-medium">12h Alert Status</th>
                    <th className="px-4 py-3 text-right font-medium">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {pendingSupplierPayments.map((sp) => {
                    const isOverdue =
                      sp.receiveAlertAt && new Date(sp.receiveAlertAt).getTime() <= nowMs;
                    const hoursLeft = sp.receiveAlertAt
                      ? Math.max(0, Math.ceil((new Date(sp.receiveAlertAt).getTime() - nowMs) / 3600000))
                      : 0;
                    return (
                      <tr key={sp.id}>
                        <td className="px-4 py-3 text-xs text-muted-foreground whitespace-nowrap">
                          {formatDateTime(sp.paidAt || sp.paymentDate)}
                        </td>
                        <td className="px-4 py-3 font-medium">{sp.supplierName}</td>
                        <td className="px-4 py-3 text-xs text-muted-foreground">{sp.itemsExpected}</td>
                        <td className="px-4 py-3 text-right font-semibold tabular-nums">
                          {formatMoney(sp.amount, currency)}
                        </td>
                        <td className="px-4 py-3 text-xs">
                          {isOverdue ? (
                            <span className="inline-flex items-center gap-1 font-semibold text-destructive">
                              <AlertTriangle className="size-3.5" />
                              Overdue (12h+ elapsed)
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 text-amber-700">
                              <Clock className="size-3.5" />
                              {hoursLeft}h remaining
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-3 text-right">
                          <button
                            type="button"
                            onClick={() => openReceiveModal(sp)}
                            className="inline-flex items-center gap-1 rounded-md bg-primary px-3 py-1.5 text-xs font-medium text-primary-foreground cursor-pointer"
                          >
                            <CheckCircle2 className="size-3.5" />
                            Receive into Stock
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
      )}

      {tab === 'eod' && (
        <div className="space-y-5">
          <form onSubmit={submitEodCount} className="rounded-xl border border-border bg-card overflow-hidden">
            <div className="border-b border-border px-4 py-3 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-semibold">End-of-Day Physical Stock Count</h2>
                <p className="text-xs text-muted-foreground">
                  Enter the actual physical count remaining for each item at close of business. Variances are logged automatically.
                </p>
              </div>
              <button
                type="submit"
                disabled={busy || allStock.length === 0}
                className="h-9 rounded-md bg-primary px-4 text-xs font-medium text-primary-foreground cursor-pointer"
              >
                {busy ? 'Saving...' : 'Save EOD Stock Count'}
              </button>
            </div>
            {allStock.length === 0 ? (
              <div className="p-6 text-sm text-muted-foreground">Add stock materials first to run a count.</div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="bg-muted/50 text-xs text-muted-foreground">
                    <tr>
                      <th className="px-4 py-2.5 text-left font-medium">SKU</th>
                      <th className="px-4 py-2.5 text-left font-medium">Material</th>
                      <th className="px-4 py-2.5 text-right font-medium">System Qty</th>
                      <th className="px-4 py-2.5 text-right font-medium">Physical Count</th>
                      <th className="px-4 py-2.5 text-right font-medium">Variance</th>
                      <th className="px-4 py-2.5 text-right font-medium">Variance Value</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {allStock.map((item) => {
                      const raw = eodCounts[item.id];
                      const counted = raw !== undefined && raw !== '' ? Number(raw) : item.quantityOnHand;
                      const variance = counted - item.quantityOnHand;
                      const varVal = variance * Number(item.unitCost || 0);
                      return (
                        <tr key={item.id}>
                          <td className="px-4 py-2.5 font-mono text-xs text-muted-foreground">{item.sku}</td>
                          <td className="px-4 py-2.5 font-medium">{item.name}</td>
                          <td className="px-4 py-2.5 text-right tabular-nums text-muted-foreground">
                            {item.quantityOnHand} {item.unit}
                          </td>
                          <td className="px-4 py-2.5 text-right">
                            <input
                              type="number"
                              step="0.01"
                              min="0"
                              value={raw !== undefined ? raw : String(item.quantityOnHand)}
                              onChange={(e) => setEodCounts({ ...eodCounts, [item.id]: e.target.value })}
                              className="h-8 w-24 rounded-md border border-input bg-background px-2 text-right text-sm tabular-nums"
                            />
                          </td>
                          <td
                            className={`px-4 py-2.5 text-right text-xs font-semibold tabular-nums ${
                              variance < 0
                                ? 'text-destructive'
                                : variance > 0
                                  ? 'text-emerald-700'
                                  : 'text-muted-foreground'
                            }`}
                          >
                            {variance > 0 ? `+${variance}` : variance} {item.unit}
                          </td>
                          <td className="px-4 py-2.5 text-right text-xs tabular-nums">
                            {formatMoney(varVal, currency)}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
            <div className="border-t border-border p-4">
              <input
                placeholder="Notes on usage, spoilage, or discrepancies..."
                value={eodNotes}
                onChange={(e) => setEodNotes(e.target.value)}
                className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm"
              />
            </div>
          </form>

          {stockCounts.length > 0 && (
            <div className="rounded-xl border border-border bg-card overflow-x-auto">
              <div className="border-b border-border px-4 py-3">
                <h3 className="text-sm font-semibold">Recent Physical Stock Counts</h3>
              </div>
              <table className="w-full text-sm">
                <thead className="bg-muted/50 text-xs text-muted-foreground">
                  <tr>
                    <th className="px-4 py-2.5 text-left font-medium">Date</th>
                    <th className="px-4 py-2.5 text-left font-medium">Recorded By</th>
                    <th className="px-4 py-2.5 text-right font-medium">Items Counted</th>
                    <th className="px-4 py-2.5 text-right font-medium">Total Variance Value</th>
                    <th className="px-4 py-2.5 text-left font-medium">Notes</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {stockCounts.slice(0, 10).map((c) => (
                    <tr key={c.id}>
                      <td className="px-4 py-2.5 text-xs">{formatDate(c.countDate)}</td>
                      <td className="px-4 py-2.5 text-xs font-medium">{c.recordedBy}</td>
                      <td className="px-4 py-2.5 text-right tabular-nums text-xs">{c.lines.length}</td>
                      <td
                        className={`px-4 py-2.5 text-right tabular-nums text-xs font-semibold ${
                          c.totalVarianceValue < 0
                            ? 'text-destructive'
                            : c.totalVarianceValue > 0
                              ? 'text-emerald-700'
                              : 'text-muted-foreground'
                        }`}
                      >
                        {formatMoney(c.totalVarianceValue, currency)}
                      </td>
                      <td className="px-4 py-2.5 text-xs text-muted-foreground">{c.notes || '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {tab === 'levels' && (
        <>
          <form onSubmit={addStock} className="rounded-xl border border-border bg-card p-4 grid gap-3 sm:grid-cols-6">
            <input
              required
              placeholder="Material name"
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              className="h-10 rounded-md border border-input bg-background px-3 text-sm sm:col-span-2"
            />
            <input
              placeholder="SKU (optional)"
              value={form.sku}
              onChange={(e) => setForm({ ...form, sku: e.target.value })}
              className="h-10 rounded-md border border-input bg-background px-3 text-sm font-mono"
            />
            <input
              placeholder="Unit (roll, box, set)"
              value={form.unit}
              onChange={(e) => setForm({ ...form, unit: e.target.value })}
              className="h-10 rounded-md border border-input bg-background px-3 text-sm"
            />
            <input
              type="number"
              step="0.01"
              placeholder={`Unit cost (${currency})`}
              value={form.unitCost}
              onChange={(e) => setForm({ ...form, unitCost: e.target.value })}
              className="h-10 rounded-md border border-input bg-background px-3 text-sm tabular-nums"
            />
            <button
              type="submit"
              className="h-10 rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground cursor-pointer"
            >
              Add material
            </button>
          </form>

          <FilterBar
            search={search}
            onSearchChange={setSearch}
            searchPlaceholder="Search SKU or material..."
            filterValue={stockFilter}
            onFilterChange={setStockFilter}
            filterOptions={[
              { value: 'all', label: 'All materials' },
              { value: 'low', label: 'Low stock alerts only' },
            ]}
          />

          {stock.length === 0 ? (
            <EmptyState
              icon={Boxes}
              title="No stock materials found"
              description="Add a material above or switch the stock filter to view all items."
            />
          ) : (
            <div className="rounded-xl border border-border bg-card overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-muted/50 text-xs text-muted-foreground">
                  <tr>
                    <th className="px-4 py-3 text-left font-medium">SKU</th>
                    <th className="px-4 py-3 text-left font-medium">Material</th>
                    <th className="px-4 py-3 text-right font-medium">Unit Cost</th>
                    <th className="px-4 py-3 text-right font-medium">On Hand</th>
                    <th className="px-4 py-3 text-right font-medium">Stock Value</th>
                    <th className="px-4 py-3 text-right font-medium">Adjust / Delete</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {stock.map((s) => {
                    const low = s.quantityOnHand <= s.reorderLevel;
                    return (
                      <tr key={s.id} className="hover:bg-muted/30">
                        <td className="px-4 py-3 font-mono text-xs text-muted-foreground">{s.sku}</td>
                        <td className="px-4 py-3 font-medium">
                          {s.name}
                          {low && <span className="ml-2 text-xs font-semibold text-amber-600">· Low stock</span>}
                        </td>
                        <td className="px-4 py-3 text-right tabular-nums">{formatMoney(s.unitCost, currency)}</td>
                        <td className="px-4 py-3 text-right font-semibold tabular-nums">
                          {s.quantityOnHand} {s.unit}
                        </td>
                        <td className="px-4 py-3 text-right tabular-nums text-muted-foreground">
                          {formatMoney(s.quantityOnHand * s.unitCost, currency)}
                        </td>
                        <td className="px-4 py-3 text-right whitespace-nowrap space-x-1">
                          <button
                            type="button"
                            onClick={() => void adjust(s.id, s.quantityOnHand - 1)}
                            className="inline-flex size-8 items-center justify-center rounded border border-border hover:bg-secondary cursor-pointer"
                          >
                            −
                          </button>
                          <button
                            type="button"
                            onClick={() => void adjust(s.id, s.quantityOnHand + 1)}
                            className="inline-flex size-8 items-center justify-center rounded border border-border hover:bg-secondary cursor-pointer"
                          >
                            +
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeleteTarget(s)}
                            aria-label={`Delete ${s.name}`}
                            className="inline-flex size-8 items-center justify-center rounded border border-destructive/30 text-destructive hover:bg-destructive/10 cursor-pointer"
                          >
                            <Trash2 className="size-3.5" />
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}

      {/* Receive Supplier Payment Modal */}
      {receiveTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <form
            onSubmit={submitReceive}
            className="max-h-[90vh] w-full max-w-md overflow-y-auto rounded-xl border border-border bg-card p-5 sm:p-6 shadow-xl space-y-4"
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <h2 className="text-base font-semibold">Receive Supplier Delivery</h2>
                <p className="text-xs text-muted-foreground">
                  {receiveTarget.supplierName} · Paid {formatMoney(receiveTarget.amount, currency)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setReceiveTarget(null)}
                className="rounded p-1 text-muted-foreground hover:bg-secondary cursor-pointer"
              >
                <X className="size-4" />
              </button>
            </div>
            <div className="rounded-md bg-muted/50 px-3 py-2 text-xs text-muted-foreground">
              Expected: <strong className="text-foreground">{receiveTarget.itemsExpected}</strong>
            </div>
            <label className="block space-y-1 text-xs font-medium">
              <span>Add Quantity To</span>
              <select
                value={receiveForm.stockItemId}
                onChange={(e) => setReceiveForm({ ...receiveForm, stockItemId: e.target.value })}
                className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
              >
                <option value="new">+ Create new stock material</option>
                {allStock.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name} (Current: {s.quantityOnHand} {s.unit})
                  </option>
                ))}
              </select>
            </label>
            {receiveForm.stockItemId === 'new' && (
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="block space-y-1 text-xs font-medium">
                  <span>New Material Name *</span>
                  <input
                    required
                    value={receiveForm.newItemName}
                    onChange={(e) => setReceiveForm({ ...receiveForm, newItemName: e.target.value })}
                    className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
                  />
                </label>
                <label className="block space-y-1 text-xs font-medium">
                  <span>Unit</span>
                  <input
                    value={receiveForm.unit}
                    onChange={(e) => setReceiveForm({ ...receiveForm, unit: e.target.value })}
                    className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
                  />
                </label>
              </div>
            )}
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="block space-y-1 text-xs font-medium">
                <span>Quantity Received *</span>
                <input
                  required
                  type="number"
                  step="0.01"
                  min="0.01"
                  value={receiveForm.quantity}
                  onChange={(e) => setReceiveForm({ ...receiveForm, quantity: e.target.value })}
                  className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm tabular-nums"
                />
              </label>
              <label className="block space-y-1 text-xs font-medium">
                <span>Unit Cost ({currency})</span>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  value={receiveForm.unitCost}
                  onChange={(e) => setReceiveForm({ ...receiveForm, unitCost: e.target.value })}
                  className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm tabular-nums"
                />
              </label>
            </div>
            <label className="block space-y-1 text-xs font-medium">
              <span>Receiving Notes</span>
              <input
                value={receiveForm.notes}
                onChange={(e) => setReceiveForm({ ...receiveForm, notes: e.target.value })}
                className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
              />
            </label>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setReceiveTarget(null)}
                className="h-9 rounded-md border border-border px-4 text-xs font-medium cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={busy}
                className="h-9 rounded-md bg-primary px-4 text-xs font-medium text-primary-foreground cursor-pointer"
              >
                {busy ? 'Receiving...' : 'Confirm Receipt'}
              </button>
            </div>
          </form>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete stock material?"
        message={`Remove "${deleteTarget?.name}" from inventory tracking?`}
        confirmLabel="Delete material"
        busy={busy}
        onConfirm={() => void confirmDelete()}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}

function EditPurchaseOrderModal({
  po,
  suppliers,
  moneyAccounts,
  currency,
  onClose,
  onSaved,
}: {
  po: PurchaseOrder | null;
  suppliers: Supplier[];
  moneyAccounts: Array<{ id: string; name: string; balance: number }>;
  currency: string;
  onClose: () => void;
  onSaved: () => Promise<void>;
}) {
  const { toast } = useApp();
  const [supplierId, setSupplierId] = useState('');
  const [supplierName, setSupplierName] = useState('');
  const [supplierPhone, setSupplierPhone] = useState('');
  const [orderDate, setOrderDate] = useState('');
  const [itemsSummary, setItemsSummary] = useState('');
  const [totalAmount, setTotalAmount] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<'cash' | 'mobile_money' | 'bank_transfer'>('cash');
  const [moneyAccountId, setMoneyAccountId] = useState('');
  const [status, setStatus] = useState<'ordered' | 'received' | 'cancelled'>('ordered');
  const [saving, setSaving] = useState(false);

  React.useEffect(() => {
    if (!po) return;
    setSupplierId(po.supplierId || '');
    setSupplierName(po.supplierName || '');
    setSupplierPhone(po.supplierPhone || '');
    setOrderDate(po.orderDate || new Date().toISOString().slice(0, 10));
    setItemsSummary(po.itemsSummary || '');
    setTotalAmount(String(po.totalAmount ?? 0));
    setPaymentMethod(po.paymentMethod || 'cash');
    setMoneyAccountId(po.moneyAccountId || moneyAccounts[0]?.id || '');
    setStatus(po.status || 'ordered');
  }, [po, moneyAccounts]);

  if (!po) return null;

  async function submitEdit(e: React.FormEvent) {
    e.preventDefault();
    if (!po) return;
    if (!supplierId && !supplierName.trim()) {
      toast('Select a supplier or enter a supplier name.', 'error');
      return;
    }
    if (!itemsSummary.trim()) {
      toast('Enter items or materials purchased.', 'error');
      return;
    }
    setSaving(true);
    try {
      await api.updatePurchaseOrder(po.id, {
        supplierId: supplierId || '',
        supplierName: supplierName.trim(),
        supplierPhone: supplierPhone.trim(),
        isUnknownSupplier: !supplierId,
        orderDate,
        itemsSummary: itemsSummary.trim(),
        totalAmount: Number(totalAmount || 0),
        paymentMethod,
        moneyAccountId,
        status,
      });
      await onSaved();
      toast(`Purchase order ${po.poNumber} updated.`);
      onClose();
    } catch (err) {
      toast((err as Error).message, 'error');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
      onClick={() => !saving && onClose()}
    >
      <form
        onSubmit={submitEdit}
        onClick={(e) => e.stopPropagation()}
        className="max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-xl border border-border bg-card p-5 sm:p-6 space-y-4 shadow-xl"
      >
        <div className="flex items-center justify-between border-b border-border pb-3">
          <div>
            <h2 className="text-lg font-semibold">Edit Purchase Order {po.poNumber}</h2>
            <p className="text-xs text-muted-foreground">
              Changes to total or money account automatically reconcile the linked expense and account balance.
            </p>
          </div>
          <button
            type="button"
            disabled={saving}
            onClick={onClose}
            className="rounded p-1 text-muted-foreground hover:bg-secondary cursor-pointer"
          >
            <X className="size-4" />
          </button>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-xs font-medium text-muted-foreground">
              Supplier from List
            </label>
            <select
              value={supplierId}
              onChange={(e) => {
                const val = e.target.value;
                setSupplierId(val);
                if (val) {
                  const sup = suppliers.find((s) => s.id === val);
                  if (sup) {
                    setSupplierName(sup.name);
                    setSupplierPhone(sup.phone || sup.momoNumber || '');
                  }
                }
              }}
              className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
            >
              <option value="">-- Custom / Walk-in Supplier --</option>
              {suppliers.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name} {s.phone ? `(${s.phone})` : ''}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-muted-foreground">
              Supplier Name *
            </label>
            <input
              required
              readOnly={Boolean(supplierId)}
              value={supplierName}
              onChange={(e) => setSupplierName(e.target.value)}
              className={`h-10 w-full rounded-md border border-input px-3 text-sm ${
                supplierId ? 'bg-muted/40 font-medium' : 'bg-background'
              }`}
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-muted-foreground">
              Supplier Phone
            </label>
            <input
              value={supplierPhone}
              onChange={(e) => setSupplierPhone(e.target.value)}
              placeholder="e.g. 024..."
              className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm font-mono"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-muted-foreground">
              Order Date *
            </label>
            <input
              type="date"
              required
              value={orderDate}
              onChange={(e) => setOrderDate(e.target.value)}
              className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
            />
          </div>
        </div>

        <div>
          <label className="mb-1 block text-xs font-medium text-muted-foreground">
            Items / Materials Bought *
          </label>
          <input
            required
            value={itemsSummary}
            onChange={(e) => setItemsSummary(e.target.value)}
            className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
          />
        </div>

        <div className="grid gap-3 sm:grid-cols-3">
          <div>
            <label className="mb-1 block text-xs font-medium text-muted-foreground">
              Total Amount ({currency}) *
            </label>
            <input
              required
              type="number"
              step="0.01"
              min="0"
              value={totalAmount}
              onChange={(e) => setTotalAmount(e.target.value)}
              className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm tabular-nums"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-muted-foreground">
              Payment Method
            </label>
            <select
              value={paymentMethod}
              onChange={(e) =>
                setPaymentMethod(e.target.value as 'cash' | 'mobile_money' | 'bank_transfer')
              }
              className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
            >
              <option value="cash">Cash</option>
              <option value="mobile_money">Mobile Money</option>
              <option value="bank_transfer">Bank Transfer</option>
            </select>
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-muted-foreground">
              Status
            </label>
            <select
              value={status}
              onChange={(e) => setStatus(e.target.value as 'ordered' | 'received' | 'cancelled')}
              className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
            >
              <option value="ordered">Ordered</option>
              <option value="received">Received</option>
              <option value="cancelled">Cancelled</option>
            </select>
          </div>
        </div>

        {moneyAccounts.length > 0 && (
          <div>
            <label className="mb-1 block text-xs font-medium text-muted-foreground">
              Paid From Account
            </label>
            <select
              value={moneyAccountId}
              onChange={(e) => setMoneyAccountId(e.target.value)}
              className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
            >
              {moneyAccounts.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name} ({formatMoney(a.balance, currency)})
                </option>
              ))}
            </select>
          </div>
        )}

        <div className="flex justify-end gap-2 pt-2 border-t border-border">
          <button
            type="button"
            disabled={saving}
            onClick={onClose}
            className="h-9 rounded-md border border-border px-4 text-xs font-medium hover:bg-secondary cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={saving}
            className="h-9 rounded-md bg-primary px-5 text-xs font-medium text-primary-foreground hover:bg-primary/90 disabled:opacity-50 cursor-pointer"
          >
            {saving ? 'Saving...' : 'Save Changes'}
          </button>
        </div>
      </form>
    </div>
  );
}

export function PurchaseOrdersPage() {
  const { workspace, activeBusiness, user, navigate, refreshWorkspace, toast } = useApp();
  const isCeo = user?.role === 'ceo';
  const bizId = activeBusiness?.id || '';
  const currency = activeBusiness?.currency || 'GHS';
  const orders = (workspace?.purchaseOrders || []).filter((p) => p.businessId === bizId);
  const suppliers = useMemo(
    () =>
      (workspace?.suppliers || [])
        .filter((s) => s.businessId === bizId)
        .slice()
        .sort((a, b) => a.name.localeCompare(b.name)),
    [workspace?.suppliers, bizId]
  );
  const supplierCategories = useMemo(() => {
    const defaults = ['Supplies', 'Paper & Ink', 'Printing Materials', 'Packaging', 'Hardware', 'Equipment', 'Other'];
    const set = new Set(defaults);
    suppliers.forEach((s) => {
      if (s.category?.trim()) set.add(s.category.trim());
    });
    return Array.from(set).sort();
  }, [suppliers]);
  const moneyAccounts = (workspace?.moneyAccounts || []).filter((m) => m.businessId === bizId);

  const [selectedSupplierId, setSelectedSupplierId] = useState('');
  const [saveToSupplierList, setSaveToSupplierList] = useState(true);
  const [form, setForm] = useState({
    supplierName: '',
    supplierPhone: '',
    supplierContactPerson: '',
    supplierCategory: 'Supplies',
    supplierMomoNumber: '',
    supplierMomoNetwork: 'MTN MoMo',
    supplierEmail: '',
    supplierAddress: '',
    itemsSummary: '',
    totalAmount: '',
    paymentMethod: 'cash' as 'cash' | 'mobile_money' | 'bank_transfer',
    moneyAccountId: '',
  });
  const [deletePo, setDeletePo] = useState<PurchaseOrder | null>(null);
  const [editingPo, setEditingPo] = useState<PurchaseOrder | null>(null);
  const [busy, setBusy] = useState(false);

  const selectedSupplier: Supplier | undefined = useMemo(
    () => (selectedSupplierId ? suppliers.find((s) => s.id === selectedSupplierId) : undefined),
    [suppliers, selectedSupplierId]
  );

  const matchedSuppliers = useMemo(() => {
    if (selectedSupplierId) return [];
    const q = form.supplierName.trim().toLowerCase();
    if (!q) return [];
    return suppliers
      .filter(
        (s) =>
          s.name.toLowerCase().includes(q) ||
          (s.phone || '').toLowerCase().includes(q) ||
          (s.contactPerson || '').toLowerCase().includes(q)
      )
      .slice(0, 5);
  }, [suppliers, form.supplierName, selectedSupplierId]);

  const totalSpent = orders.reduce((s, o) => s + Number(o.totalAmount || 0), 0);

  function selectRegisteredSupplier(sup: Supplier) {
    setSelectedSupplierId(sup.id);
    setForm((prev) => ({
      ...prev,
      supplierName: sup.name,
      supplierPhone: sup.phone || sup.momoNumber || '',
      supplierContactPerson: sup.contactPerson || '',
      supplierCategory: sup.category || 'Supplies',
      supplierMomoNumber: sup.momoNumber || sup.phone || '',
      supplierMomoNetwork: sup.momoNetwork || 'MTN MoMo',
      supplierEmail: sup.email || '',
      supplierAddress: sup.address || '',
    }));
  }

  function clearSelectedSupplier() {
    setSelectedSupplierId('');
    setForm((prev) => ({
      ...prev,
      supplierName: '',
      supplierPhone: '',
      supplierContactPerson: '',
      supplierCategory: 'Supplies',
      supplierMomoNumber: '',
      supplierMomoNetwork: 'MTN MoMo',
      supplierEmail: '',
      supplierAddress: '',
    }));
  }

  async function createPo(e: React.FormEvent) {
    e.preventDefault();
    const cleanName = form.supplierName.trim();
    if (!selectedSupplierId && !cleanName) {
      toast('Select a supplier from the list or type a supplier name.', 'error');
      return;
    }
    setBusy(true);
    try {
      const created = await api.createPurchaseOrder({
        businessId: bizId,
        supplierId: selectedSupplierId || undefined,
        supplierName: cleanName,
        supplierPhone: form.supplierPhone.trim(),
        saveToSupplierList: !selectedSupplierId && saveToSupplierList,
        supplierContactPerson: form.supplierContactPerson.trim(),
        supplierCategory: form.supplierCategory.trim() || 'Supplies',
        supplierMomoNumber: (form.supplierMomoNumber || form.supplierPhone).trim(),
        supplierMomoNetwork: form.supplierMomoNetwork,
        supplierEmail: form.supplierEmail.trim(),
        supplierAddress: form.supplierAddress.trim(),
        isUnknownSupplier: !selectedSupplierId && !saveToSupplierList,
        itemsSummary: form.itemsSummary,
        totalAmount: Number(form.totalAmount || 0),
        paymentMethod: form.paymentMethod,
        moneyAccountId: form.moneyAccountId || moneyAccounts[0]?.id || '',
      });
      setSelectedSupplierId('');
      setForm({
        supplierName: '',
        supplierPhone: '',
        supplierContactPerson: '',
        supplierCategory: 'Supplies',
        supplierMomoNumber: '',
        supplierMomoNetwork: 'MTN MoMo',
        supplierEmail: '',
        supplierAddress: '',
        itemsSummary: '',
        totalAmount: '',
        paymentMethod: 'cash',
        moneyAccountId: '',
      });
      await refreshWorkspace();
      if (!selectedSupplierId && saveToSupplierList && created.supplierId) {
        toast(`Purchase order ${created.poNumber} recorded & "${created.supplierName}" added to Suppliers List.`);
      } else {
        toast(`Purchase order ${created.poNumber} recorded and automatically logged as an Expense.`);
      }
    } catch (err) {
      toast((err as Error).message, 'error');
    } finally {
      setBusy(false);
    }
  }

  async function receivePo(id: string) {
    try {
      const updated = await api.receivePurchaseOrder(id);
      await refreshWorkspace();
      toast(`${updated.poNumber} marked as received into stock.`);
    } catch (err) {
      toast((err as Error).message, 'error');
    }
  }

  async function confirmDeletePo() {
    if (!deletePo) return;
    setBusy(true);
    try {
      await api.deletePurchaseOrder(deletePo.id);
      setDeletePo(null);
      await refreshWorkspace();
      toast('Purchase order deleted.');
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
          <h1 className="text-2xl font-semibold tracking-tight">Purchase Orders</h1>
          <p className="text-sm text-muted-foreground">
            Select a supplier from your Suppliers List or type a new supplier&apos;s information straight in to save them and record the purchase. Every purchase auto-logs as an Expense.
          </p>
        </div>
        <button
          type="button"
          onClick={() => navigate('/sales/suppliers')}
          className="h-9 rounded-md border border-border bg-card px-3 text-xs font-medium hover:bg-secondary cursor-pointer"
        >
          Manage Suppliers ({suppliers.length}) →
        </button>
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        <div className="rounded-xl border border-border bg-card p-4">
          <div className="text-xs font-medium text-muted-foreground">Purchase Orders</div>
          <div className="mt-1 text-2xl font-semibold tabular-nums">{orders.length}</div>
        </div>
        <div className="rounded-xl border border-border bg-card p-4">
          <div className="text-xs font-medium text-muted-foreground">Total Expensed</div>
          <div className="mt-1 text-2xl font-semibold tabular-nums">{formatMoney(totalSpent, currency)}</div>
        </div>
        <div className="rounded-xl border border-border bg-card p-4">
          <div className="text-xs font-medium text-muted-foreground">Awaiting Delivery</div>
          <div className="mt-1 text-2xl font-semibold tabular-nums">
            {orders.filter((o) => o.status === 'ordered').length}
          </div>
        </div>
      </div>

      <form onSubmit={createPo} className="rounded-xl border border-border bg-card p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="text-sm font-semibold">Create Purchase Order</div>
          <span className="text-xs text-muted-foreground">
            Pick an existing supplier or type a new supplier&apos;s details straight below
          </span>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-xs font-medium text-muted-foreground">
              Select from Suppliers List ({suppliers.length})
            </label>
            <select
              value={selectedSupplierId}
              onChange={(e) => {
                const val = e.target.value;
                if (!val) {
                  clearSelectedSupplier();
                } else {
                  const found = suppliers.find((s) => s.id === val);
                  if (found) selectRegisteredSupplier(found);
                }
              }}
              className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
            >
              <option value="">-- Type / Add New Supplier Straight Below --</option>
              {suppliers.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                  {s.phone ? ` (${s.phone})` : ''}
                  {s.category ? ` · ${s.category}` : ''}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-muted-foreground">
              {selectedSupplier ? 'Selected Supplier' : 'Or Type Supplier Name *'}
            </label>
            <div className="relative">
              <input
                required
                placeholder="Type supplier or shop name *"
                value={form.supplierName}
                readOnly={Boolean(selectedSupplier)}
                onChange={(e) => {
                  if (selectedSupplierId) setSelectedSupplierId('');
                  setForm({ ...form, supplierName: e.target.value });
                }}
                className={`h-10 w-full rounded-md border border-input px-3 text-sm ${
                  selectedSupplier ? 'bg-muted/40 font-medium' : 'bg-background'
                }`}
              />
              {matchedSuppliers.length > 0 && (
                <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                  <span className="text-[11px] text-muted-foreground">Existing match:</span>
                  {matchedSuppliers.map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => selectRegisteredSupplier(m)}
                      className="inline-flex items-center gap-1 rounded-md border border-primary/30 bg-primary/5 px-2 py-0.5 text-[11px] font-medium text-primary hover:bg-primary/10 cursor-pointer"
                    >
                      <UserCheck className="size-3" />
                      {m.name}
                      {m.phone ? ` (${m.phone})` : ''}
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>

        {selectedSupplier ? (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-emerald-500/30 bg-emerald-500/5 px-3.5 py-2.5 text-xs">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <span className="inline-flex items-center gap-1 font-semibold text-emerald-700">
                <UserCheck className="size-3.5" />
                From Suppliers List: {selectedSupplier.name}
              </span>
              {(selectedSupplier.phone || selectedSupplier.momoNumber) && (
                <span className="font-mono text-muted-foreground">
                  {selectedSupplier.phone || selectedSupplier.momoNumber}
                </span>
              )}
              {selectedSupplier.contactPerson && (
                <span className="text-muted-foreground">Contact: {selectedSupplier.contactPerson}</span>
              )}
              {selectedSupplier.category && (
                <span className="text-muted-foreground">Category: {selectedSupplier.category}</span>
              )}
            </div>
            <button
              type="button"
              onClick={clearSelectedSupplier}
              className="text-xs font-medium text-primary hover:underline cursor-pointer"
            >
              Switch / Enter New Supplier
            </button>
          </div>
        ) : (
          <div className="rounded-lg border border-border bg-muted/20 p-3.5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="inline-flex items-center gap-2 text-xs font-medium cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={saveToSupplierList}
                  onChange={(e) => setSaveToSupplierList(e.target.checked)}
                  className="size-4 rounded border-input accent-primary"
                />
                <span>Add this supplier straight to Suppliers List when creating order</span>
              </label>
              <span className="text-[11px] text-muted-foreground">
                {saveToSupplierList
                  ? 'Supplier will be saved to your Suppliers List for future POs & payments'
                  : 'One-off walk-in purchase (will not be added to Suppliers List)'}
              </span>
            </div>

            <div className="grid gap-3 sm:grid-cols-3">
              <input
                placeholder="Supplier phone (e.g. 024...)"
                value={form.supplierPhone}
                onChange={(e) => setForm({ ...form, supplierPhone: e.target.value })}
                className="h-9 rounded-md border border-input bg-background px-3 text-sm font-mono"
              />
              {saveToSupplierList && (
                <>
                  <input
                    placeholder="Contact person (optional)"
                    value={form.supplierContactPerson}
                    onChange={(e) => setForm({ ...form, supplierContactPerson: e.target.value })}
                    className="h-9 rounded-md border border-input bg-background px-3 text-sm"
                  />
                  <div>
                    <input
                      list="po-supplier-categories"
                      placeholder="Category (e.g. Paper & Ink)"
                      value={form.supplierCategory}
                      onChange={(e) => setForm({ ...form, supplierCategory: e.target.value })}
                      className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm"
                    />
                    <datalist id="po-supplier-categories">
                      {supplierCategories.map((cat) => (
                        <option key={cat} value={cat} />
                      ))}
                    </datalist>
                  </div>
                  <input
                    placeholder="MoMo number (defaults to phone)"
                    value={form.supplierMomoNumber}
                    onChange={(e) => setForm({ ...form, supplierMomoNumber: e.target.value })}
                    className="h-9 rounded-md border border-input bg-background px-3 text-sm font-mono"
                  />
                  <select
                    value={form.supplierMomoNetwork}
                    onChange={(e) => setForm({ ...form, supplierMomoNetwork: e.target.value })}
                    className="h-9 rounded-md border border-input bg-background px-3 text-sm"
                  >
                    <option value="MTN MoMo">MTN MoMo</option>
                    <option value="Telecel Cash">Telecel Cash</option>
                    <option value="AT Money">AT Money</option>
                    <option value="Bank Transfer">Bank Transfer</option>
                  </select>
                  <input
                    type="email"
                    placeholder="Supplier email (optional)"
                    value={form.supplierEmail}
                    onChange={(e) => setForm({ ...form, supplierEmail: e.target.value })}
                    className="h-9 rounded-md border border-input bg-background px-3 text-sm"
                  />
                  <input
                    placeholder="Supplier address / location (optional)"
                    value={form.supplierAddress}
                    onChange={(e) => setForm({ ...form, supplierAddress: e.target.value })}
                    className="h-9 rounded-md border border-input bg-background px-3 text-sm sm:col-span-3"
                  />
                </>
              )}
            </div>
          </div>
        )}

        <div className="grid gap-3 sm:grid-cols-4">
          <input
            required
            placeholder="Items / materials bought *"
            value={form.itemsSummary}
            onChange={(e) => setForm({ ...form, itemsSummary: e.target.value })}
            className="h-10 rounded-md border border-input bg-background px-3 text-sm sm:col-span-2"
          />
          <input
            required
            type="number"
            step="0.01"
            min="0.01"
            placeholder={`Total paid (${currency}) *`}
            value={form.totalAmount}
            onChange={(e) => setForm({ ...form, totalAmount: e.target.value })}
            className="h-10 rounded-md border border-input bg-background px-3 text-sm tabular-nums"
          />
          <select
            value={form.paymentMethod}
            onChange={(e) => {
              const nextMethod = e.target.value as 'cash' | 'mobile_money' | 'bank_transfer';
              const desiredKind = nextMethod === 'cash' ? 'cash' : nextMethod === 'mobile_money' ? 'momo' : 'bank';
              const matchedAcct =
                moneyAccounts.find((a) => a.kind === desiredKind)?.id || moneyAccounts[0]?.id || '';
              setForm({
                ...form,
                paymentMethod: nextMethod,
                moneyAccountId: matchedAcct,
              });
            }}
            className="h-10 rounded-md border border-input bg-background px-3 text-sm"
          >
            <option value="cash">Paid by Cash</option>
            <option value="mobile_money">Paid by Mobile Money</option>
            <option value="bank_transfer">Paid by Bank Transfer</option>
          </select>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <div className="flex flex-wrap items-center gap-3">
            <select
              value={
                form.moneyAccountId ||
                moneyAccounts.find((a) => a.kind === (form.paymentMethod === 'cash' ? 'cash' : form.paymentMethod === 'mobile_money' ? 'momo' : 'bank'))?.id ||
                moneyAccounts[0]?.id ||
                ''
              }
              onChange={(e) => setForm({ ...form, moneyAccountId: e.target.value })}
              className="h-9 rounded-md border border-input bg-background px-3 text-xs"
            >
              {moneyAccounts.map((a) => (
                <option key={a.id} value={a.id}>
                  Deduct: {a.name} ({formatMoney(a.balance, currency)})
                </option>
              ))}
            </select>
            <span className="text-xs text-muted-foreground">
              Auto-creates a matching Expense entry and updates the chosen account balance.
            </span>
          </div>
          <button
            type="submit"
            disabled={busy}
            className="h-9 rounded-md bg-primary px-5 text-xs font-medium text-primary-foreground cursor-pointer"
          >
            {busy
              ? 'Recording...'
              : !selectedSupplierId && saveToSupplierList
                ? 'Save Supplier & Record PO'
                : 'Record PO & Log Expense'}
          </button>
        </div>
      </form>

      {orders.length === 0 ? (
        <EmptyState
          icon={ShoppingCart}
          title="No purchase orders yet"
          description="Select a supplier from your list or type a new supplier's details above to create your first purchase order."
        />
      ) : (
        <div className="rounded-xl border border-border bg-card overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-muted/50 text-xs text-muted-foreground">
              <tr>
                <th className="px-4 py-3 text-left font-medium">PO #</th>
                <th className="px-4 py-3 text-left font-medium">Supplier</th>
                <th className="px-4 py-3 text-left font-medium">Items</th>
                <th className="px-4 py-3 text-left font-medium">Date</th>
                <th className="px-4 py-3 text-left font-medium">Expense Sync</th>
                <th className="px-4 py-3 text-right font-medium">Total</th>
                <th className="px-4 py-3 text-left font-medium">Status</th>
                <th className="px-4 py-3 text-right font-medium">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {orders.map((po) => (
                <tr key={po.id} className="hover:bg-muted/30">
                  <td
                    onClick={() => navigate(`/inventory/purchases/${po.id}`)}
                    className="px-4 py-3 font-mono font-medium text-primary cursor-pointer hover:underline"
                  >
                    {po.poNumber}
                  </td>
                  <td className="px-4 py-3">
                    <div className="font-medium flex items-center gap-1.5">
                      <span>{po.supplierName}</span>
                      {(po.supplierId || po.isUnknownSupplier === false) && (
                        <span className="text-[10px] font-medium text-emerald-700 bg-emerald-500/10 px-1.5 py-0.5 rounded">
                          Supplier List
                        </span>
                      )}
                    </div>
                    {po.supplierPhone && (
                      <div className="text-[11px] font-mono text-muted-foreground">{po.supplierPhone}</div>
                    )}
                  </td>
                  <td className="px-4 py-3 text-muted-foreground">{po.itemsSummary}</td>
                  <td className="px-4 py-3 text-xs text-muted-foreground">{po.orderDate}</td>
                  <td className="px-4 py-3 text-xs">
                    {po.expenseId ? (
                      <span className="font-medium text-emerald-700">Auto-expensed</span>
                    ) : (
                      <span className="text-muted-foreground">Manual</span>
                    )}
                  </td>
                  <td className="px-4 py-3 text-right font-semibold tabular-nums">
                    {formatMoney(po.totalAmount, currency)}
                  </td>
                  <td className="px-4 py-3">
                    <StatusLabel status={po.status} />
                  </td>
                  <td className="px-4 py-3 text-right whitespace-nowrap space-x-2">
                    {isCeo && (
                      <button
                        type="button"
                        onClick={() => setEditingPo(po)}
                        title={`Edit ${po.poNumber}`}
                        className="inline-flex items-center gap-1 rounded border border-border px-2 py-1 text-[11px] font-medium text-foreground hover:bg-secondary cursor-pointer"
                      >
                        <Pencil className="size-3" />
                        Edit
                      </button>
                    )}
                    {po.status === 'ordered' ? (
                      <>
                        <button
                          type="button"
                          onClick={() => void receivePo(po.id)}
                          className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline cursor-pointer"
                        >
                          <CheckCircle2 className="size-3.5" />
                          Receive
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeletePo(po)}
                          aria-label={`Delete ${po.poNumber}`}
                          className="inline-flex items-center rounded border border-destructive/30 px-2 py-1 text-xs text-destructive hover:bg-destructive/10 cursor-pointer"
                        >
                          <Trash2 className="size-3" />
                        </button>
                      </>
                    ) : (
                      <button
                        type="button"
                        onClick={() => navigate(`/inventory/purchases/${po.id}`)}
                        className="text-xs text-muted-foreground hover:underline cursor-pointer"
                      >
                        View
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deletePo)}
        title={`Delete ${deletePo?.poNumber}?`}
        message={`Remove purchase order for "${deletePo?.supplierName}"?`}
        confirmLabel="Delete order"
        busy={busy}
        onConfirm={() => void confirmDeletePo()}
        onCancel={() => setDeletePo(null)}
      />
      <EditPurchaseOrderModal
        po={editingPo}
        suppliers={suppliers}
        moneyAccounts={moneyAccounts}
        currency={currency}
        onClose={() => setEditingPo(null)}
        onSaved={async () => {
          await refreshWorkspace();
        }}
      />
    </div>
  );
}

export function PurchaseOrderDetailPage({ poId }: { poId: string }) {
  const { workspace, activeBusiness, user, navigate, refreshWorkspace, toast } = useApp();
  const isCeo = user?.role === 'ceo';
  const po = workspace?.purchaseOrders.find((p) => p.id === poId);
  const [editOpen, setEditOpen] = useState(false);

  if (!po) {
    return (
      <div className="rounded-xl border border-border bg-card p-8 text-center text-sm text-muted-foreground">
        Purchase order not found.
      </div>
    );
  }

  const currency = activeBusiness?.currency || 'GHS';
  const suppliers = (workspace?.suppliers || [])
    .filter((s) => s.businessId === po.businessId)
    .slice()
    .sort((a, b) => a.name.localeCompare(b.name));
  const moneyAccounts = (workspace?.moneyAccounts || []).filter((m) => m.businessId === po.businessId);

  async function receive() {
    try {
      await api.receivePurchaseOrder(po!.id);
      await refreshWorkspace();
      toast('Stock received.');
    } catch (err) {
      toast((err as Error).message, 'error');
    }
  }

  return (
    <div className="max-w-2xl space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => navigate('/inventory/purchases')}
          className="text-sm text-muted-foreground hover:text-foreground cursor-pointer"
        >
          ← Back to Purchase Orders
        </button>
        {isCeo && (
          <button
            type="button"
            onClick={() => setEditOpen(true)}
            className="inline-flex h-9 items-center gap-1.5 rounded-md border border-border bg-card px-3 text-xs font-medium hover:bg-secondary cursor-pointer"
          >
            <Pencil className="size-3.5" />
            Edit Purchase Order
          </button>
        )}
      </div>
      <div className="rounded-xl border border-border bg-card p-6 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-border pb-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-primary">
              {po.supplierId || po.isUnknownSupplier === false ? 'Supplier Purchase Order' : 'Walk-In Purchase Order'}
            </p>
            <h1 className="text-2xl font-semibold font-mono">{po.poNumber}</h1>
            <p className="text-sm text-muted-foreground">
              Supplier: {po.supplierName}
              {po.supplierPhone ? ` · ${po.supplierPhone}` : ''}
            </p>
          </div>
          <div className="text-right text-sm">
            <div>Order Date: {po.orderDate}</div>
            <div className="font-semibold capitalize text-primary">Status: {po.status}</div>
            {po.expenseId && (
              <div className="text-xs text-emerald-700 font-medium mt-0.5">Linked to Expense Ledger</div>
            )}
          </div>
        </div>
        <div className="text-sm">
          <div className="text-xs text-muted-foreground">Items Ordered</div>
          <p className="mt-1 font-medium">{po.itemsSummary}</p>
        </div>
        <div className="flex items-center justify-between border-t border-border pt-4">
          <span className="font-semibold">Total Order Amount</span>
          <span className="text-xl font-bold tabular-nums text-primary">{formatMoney(po.totalAmount, currency)}</span>
        </div>
        {po.status === 'ordered' && (
          <button
            type="button"
            onClick={() => void receive()}
            className="min-h-[42px] rounded-md bg-primary px-5 text-sm font-medium text-primary-foreground cursor-pointer"
          >
            Mark as Received into Stock
          </button>
        )}
      </div>

      <EditPurchaseOrderModal
        po={editOpen ? po : null}
        suppliers={suppliers}
        moneyAccounts={moneyAccounts}
        currency={currency}
        onClose={() => setEditOpen(false)}
        onSaved={async () => {
          await refreshWorkspace();
        }}
      />
    </div>
  );
}

export function MomoBalancesPage() {
  const { workspace, activeBusiness, navigate, refreshWorkspace, toast } = useApp();
  const bizId = activeBusiness?.id || '';
  const isMomoBiz = activeBusiness?.industry === 'mobile_money_services';
  const records = (workspace?.momoBalances || []).filter((m) => m.businessId === bizId);
  const [form, setForm] = useState({
    network: 'MTN MoMo',
    openingCash: '',
    openingFloat: '',
    closingCash: '',
    closingFloat: '',
    commissionEarned: '',
  });

  if (!isMomoBiz) {
    return (
      <div className="rounded-xl border border-border bg-card p-8 text-center space-y-3">
        <Smartphone className="mx-auto size-8 text-muted-foreground" />
        <h1 className="text-lg font-semibold">Mobile Money Operations Not Enabled</h1>
        <p className="text-sm text-muted-foreground max-w-md mx-auto">
          Daily MoMo float and commission tracking is only available under a Mobile Money Services business. Switch to your Mobile Money business from the header selector.
        </p>
        <button
          type="button"
          onClick={() => navigate('/hub')}
          className="h-9 rounded-md border border-border px-4 text-xs font-medium hover:bg-secondary cursor-pointer"
        >
          Back to Global Hub
        </button>
      </div>
    );
  }

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      enqueueOutbox({
        kind: 'momo_balance',
        label: `${form.network} EOD Balance`,
        businessName: activeBusiness?.name || "G'GAP",
        payload: { businessId: bizId, ...form },
      });
      setForm({
        network: 'MTN MoMo',
        openingCash: '',
        openingFloat: '',
        closingCash: '',
        closingFloat: '',
        commissionEarned: '',
      });
      toast('Saved offline — queued in Device Sync Outbox.');
      return;
    }
    try {
      await api.createMomoBalance({ businessId: bizId, ...form });
      setForm({
        network: 'MTN MoMo',
        openingCash: '',
        openingFloat: '',
        closingCash: '',
        closingFloat: '',
        commissionEarned: '',
      });
      await refreshWorkspace();
      toast('Daily MoMo balance recorded!');
    } catch (err) {
      toast((err as Error).message, 'error');
    }
  }

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight flex items-center gap-2">
          <Smartphone className="size-6 text-primary" />
          Mobile Money Daily Balances
        </h1>
        <p className="text-sm text-muted-foreground">
          Opening and closing cash + e-cash float reconciliation for MTN MoMo, Telecel Cash, and AT Money.
        </p>
      </div>

      <form
        onSubmit={save}
        className="rounded-xl border border-border bg-card p-5 grid gap-3 sm:grid-cols-3 lg:grid-cols-7 items-end"
      >
        <label className="block space-y-1 text-xs font-medium">
          <span>Network</span>
          <select
            value={form.network}
            onChange={(e) => setForm({ ...form, network: e.target.value })}
            className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
          >
            <option>MTN MoMo</option>
            <option>Telecel Cash</option>
            <option>AT Money</option>
          </select>
        </label>
        <label className="block space-y-1 text-xs font-medium">
          <span>Opening Cash</span>
          <input
            required
            type="number"
            value={form.openingCash}
            onChange={(e) => setForm({ ...form, openingCash: e.target.value })}
            className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm tabular-nums"
          />
        </label>
        <label className="block space-y-1 text-xs font-medium">
          <span>Opening Float</span>
          <input
            required
            type="number"
            value={form.openingFloat}
            onChange={(e) => setForm({ ...form, openingFloat: e.target.value })}
            className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm tabular-nums"
          />
        </label>
        <label className="block space-y-1 text-xs font-medium">
          <span>Closing Cash</span>
          <input
            required
            type="number"
            value={form.closingCash}
            onChange={(e) => setForm({ ...form, closingCash: e.target.value })}
            className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm tabular-nums"
          />
        </label>
        <label className="block space-y-1 text-xs font-medium">
          <span>Closing Float</span>
          <input
            required
            type="number"
            value={form.closingFloat}
            onChange={(e) => setForm({ ...form, closingFloat: e.target.value })}
            className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm tabular-nums"
          />
        </label>
        <label className="block space-y-1 text-xs font-medium">
          <span>Commission</span>
          <input
            type="number"
            step="0.01"
            value={form.commissionEarned}
            onChange={(e) => setForm({ ...form, commissionEarned: e.target.value })}
            className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm tabular-nums"
          />
        </label>
        <button
          type="submit"
          className="h-10 rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground cursor-pointer"
        >
          Log day
        </button>
      </form>

      <div className="rounded-xl border border-border bg-card overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="bg-muted/50 text-xs text-muted-foreground">
            <tr>
              <th className="px-4 py-3 text-left">Date</th>
              <th className="px-4 py-3 text-left">Network</th>
              <th className="px-4 py-3 text-right">Opening Total</th>
              <th className="px-4 py-3 text-right">Closing Total</th>
              <th className="px-4 py-3 text-right">Commission</th>
              <th className="px-4 py-3 text-left">Recorded by</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {records.map((r) => (
              <tr key={r.id}>
                <td className="px-4 py-3">{r.date}</td>
                <td className="px-4 py-3 font-medium">{r.network}</td>
                <td className="px-4 py-3 text-right tabular-nums">
                  {formatMoney(r.openingCash + r.openingFloat)}
                </td>
                <td className="px-4 py-3 text-right tabular-nums font-semibold">
                  {formatMoney(r.closingCash + r.closingFloat)}
                </td>
                <td className="px-4 py-3 text-right tabular-nums text-primary">
                  {formatMoney(r.commissionEarned)}
                </td>
                <td className="px-4 py-3 text-muted-foreground">{r.recordedBy}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
