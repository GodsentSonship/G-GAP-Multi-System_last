import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Bike,
  Calculator,
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  FileText,
  GripVertical,
  Kanban,
  List,
  MapPin,
  MessageSquare,
  Pencil,
  Phone,
  Plus,
  Printer,
  RotateCcw,
  Search,
  Send,
  Store,
  Trash2,
  Undo2,
  UserCheck,
  X,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { api, extractBlacklistAlert } from '../lib/api';
import { findBlacklistedCustomerMatch, type BlacklistMatch } from '../lib/blacklist';
import { computeGraLevies, formatDate, formatDateTime, formatMoney } from '../lib/format';
import { findLinkedInvoiceForJob } from '../lib/invoiceJobGate';
import { getInvoiceCollectibleBalance } from '../lib/writtenOffDebt';
import type { Customer, Employee, Invoice, PrintJob, PrintJobStatus } from '../types/ggap';
import { BlacklistInlineWarning, BlacklistedCustomerModal } from './BlacklistedCustomerAlert';
import { ConfirmDialog, EmptyState } from './UiPrimitives';

const JOB_STATUS_LABELS: Record<PrintJobStatus, string> = {
  new: 'New',
  designing: 'Designing',
  printing: 'Printing',
  finishing: 'Finishing',
  ready: 'Ready',
  delivered: 'Delivered',
  cancelled: 'Cancelled',
};

const JOB_STATUS_FULL_LABELS: Record<PrintJobStatus, string> = {
  new: 'New Order',
  designing: 'Designing',
  printing: 'Printing',
  finishing: 'Finishing',
  ready: 'Ready for Pickup',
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

const STAGE_TOP_ACCENT: Record<PrintJobStatus, string> = {
  new: 'border-t-slate-400 dark:border-t-slate-500',
  designing: 'border-t-violet-500',
  printing: 'border-t-sky-500',
  finishing: 'border-t-amber-500',
  ready: 'border-t-emerald-500',
  delivered: 'border-t-primary',
  cancelled: 'border-t-destructive',
};

const STAGE_TEXT_COLOR: Record<PrintJobStatus, string> = {
  new: 'text-slate-600 dark:text-slate-300',
  designing: 'text-violet-700 dark:text-violet-300',
  printing: 'text-sky-700 dark:text-sky-300',
  finishing: 'text-amber-700 dark:text-amber-300',
  ready: 'text-emerald-700 dark:text-emerald-300',
  delivered: 'text-primary',
  cancelled: 'text-destructive',
};

const NEXT_STATUS: Partial<Record<PrintJobStatus, PrintJobStatus>> = {
  new: 'designing',
  designing: 'printing',
  printing: 'finishing',
  finishing: 'ready',
  ready: 'delivered',
};

const PREV_STATUS: Partial<Record<PrintJobStatus, PrintJobStatus>> = {
  designing: 'new',
  printing: 'designing',
  finishing: 'printing',
  ready: 'finishing',
  delivered: 'ready',
};

const VIEW_MODE_STORAGE_KEY = 'printJobs.viewMode';

type ViewMode = 'board' | 'list';
type QuickFilter = 'active' | 'overdue' | 'ready' | 'delivered' | 'cancelled' | 'all';

interface UndoState {
  jobId: string;
  jobNumber: string;
  fromStatus: PrintJobStatus;
  toStatus: PrintJobStatus;
}

function getDueState(dueDate?: string, status?: PrintJobStatus): 'overdue' | 'today' | 'normal' {
  if (!dueDate || status === 'delivered' || status === 'cancelled') return 'normal';
  const today = new Date().toISOString().slice(0, 10);
  const due = String(dueDate).slice(0, 10);
  if (due < today) return 'overdue';
  if (due === today) return 'today';
  return 'normal';
}

function formatSpecsSummary(job: PrintJob): string {
  const parts: string[] = [];
  if (job.quantity) parts.push(`${job.quantity} pcs`);
  if (job.paperSize) parts.push(job.paperSize);
  else if (job.widthFt && job.heightFt) parts.push(`${job.widthFt}×${job.heightFt} ft`);
  if (job.material === 'flexy') parts.push('Flexy');
  else if (job.material === 'sav') parts.push('SAV');
  return parts.join(' · ');
}

export function PrintJobsWorkspace() {
  const { workspace, activeBusiness, navigate, refreshWorkspace, toast } = useApp();
  const bizId = activeBusiness?.id || '';
  const currency = activeBusiness?.currency || 'GHS';

  const rawJobs = useMemo(
    () => (workspace?.printJobs || []).filter((j) => j.businessId === bizId),
    [workspace?.printJobs, bizId]
  );
  const invoices = useMemo(
    () =>
      (workspace?.invoices || []).filter(
        (inv) => inv.businessId === bizId && inv.status !== 'draft' && inv.status !== 'written_off'
      ),
    [workspace?.invoices, bizId]
  );
  const customers = useMemo(
    () => (workspace?.customers || []).filter((c) => c.businessId === bizId),
    [workspace?.customers, bizId]
  );
  const employees = useMemo(
    () => (workspace?.employees || []).filter((e) => e.businessId === bizId),
    [workspace?.employees, bizId]
  );
  const customerMap = useMemo(() => {
    const map = new Map<string, Customer>();
    for (const c of customers) map.set(c.id, c);
    return map;
  }, [customers]);

  // Optimistic stage overrides so moving a card feels instantaneous
  const [optimisticStatus, setOptimisticStatus] = useState<Record<string, PrintJobStatus>>({});
  const [movingJobId, setMovingJobId] = useState<string | null>(null);
  const [draggedJobId, setDraggedJobId] = useState<string | null>(null);
  const [dragOverStage, setDragOverStage] = useState<PrintJobStatus | null>(null);
  const [undoState, setUndoState] = useState<UndoState | null>(null);
  const undoTimerRef = useRef<number | null>(null);

  // View & Filters
  const [viewMode, setViewMode] = useState<ViewMode>(() => {
    try {
      const saved = window.localStorage.getItem(VIEW_MODE_STORAGE_KEY);
      return saved === 'list' ? 'list' : 'board';
    } catch {
      return 'board';
    }
  });
  const [search, setSearch] = useState('');
  const [handlerFilter, setHandlerFilter] = useState('all');
  const [quickFilter, setQuickFilter] = useState<QuickFilter>('active');
  const [listStageFilter, setListStageFilter] = useState<'all' | PrintJobStatus>('all');
  const [showAllDelivered, setShowAllDelivered] = useState(false);

  // Modals / Drawers
  const [selectedJobId, setSelectedJobId] = useState<string | null>(null);
  const [showNewModal, setShowNewModal] = useState(false);
  const [showCalcModal, setShowCalcModal] = useState(false);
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
  const [blacklistModalMatch, setBlacklistModalMatch] = useState<BlacklistMatch | null>(null);

  // Large-Format Pricing Calculator shared state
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

  // New Job Form state
  const [newTitle, setNewTitle] = useState('');
  const [newCustomerId, setNewCustomerId] = useState('');
  const [newEmpId, setNewEmpId] = useState('');
  const [newDueDate, setNewDueDate] = useState(
    () => new Date(Date.now() + 3 * 86400000).toISOString().slice(0, 10)
  );
  const [newLinkedInvoiceId, setNewLinkedInvoiceId] = useState('');
  const [newStartStage, setNewStartStage] = useState<PrintJobStatus>('new');
  const [newNotes, setNewNotes] = useState('');

  useEffect(() => {
    try {
      window.localStorage.setItem(VIEW_MODE_STORAGE_KEY, viewMode);
    } catch {
      // ignore storage errors
    }
  }, [viewMode]);

  useEffect(() => {
    if (!newCustomerId && customers[0]?.id) setNewCustomerId(customers[0].id);
  }, [customers, newCustomerId]);

  useEffect(() => {
    if (!newEmpId && employees[0]?.id) setNewEmpId(employees[0].id);
  }, [employees, newEmpId]);

  useEffect(() => {
    return () => {
      if (undoTimerRef.current) window.clearTimeout(undoTimerRef.current);
    };
  }, []);

  // Merge optimistic statuses cleanly
  const jobs = useMemo(
    () =>
      rawJobs.map((j) =>
        optimisticStatus[j.id] ? { ...j, status: optimisticStatus[j.id] } : j
      ),
    [rawJobs, optimisticStatus]
  );

  // Map linked invoice once for performance
  const linkedInvoiceMap = useMemo(() => {
    const map = new Map<string, Invoice>();
    for (const j of jobs) {
      const inv = findLinkedInvoiceForJob(j, invoices);
      if (inv) map.set(j.id, inv);
    }
    return map;
  }, [jobs, invoices]);

  const selectedJob = useMemo(
    () => (selectedJobId ? jobs.find((j) => j.id === selectedJobId) || null : null),
    [jobs, selectedJobId]
  );

  // Summary metrics
  const metrics = useMemo(() => {
    const active = jobs.filter((j) => j.status !== 'delivered' && j.status !== 'cancelled');
    const overdue = active.filter((j) => getDueState(j.dueDate, j.status) === 'overdue');
    const ready = jobs.filter((j) => j.status === 'ready');
    const awaitingRider = ready.filter((j) => j.fulfillmentChoice === 'delivery' && !j.riderName);
    const heldInvoices = new Map<string, number>();
    for (const j of active) {
      const inv = linkedInvoiceMap.get(j.id);
      if (!inv) continue;
      const bal = getInvoiceCollectibleBalance(inv);
      if (bal > 0.01) heldInvoices.set(inv.id, bal);
    }
    const heldAmount = Array.from(heldInvoices.values()).reduce((s, v) => s + v, 0);
    return {
      activeCount: active.length,
      overdueCount: overdue.length,
      readyCount: ready.length,
      awaitingRiderCount: awaitingRider.length,
      deliveredCount: jobs.filter((j) => j.status === 'delivered').length,
      cancelledCount: jobs.filter((j) => j.status === 'cancelled').length,
      heldCount: heldInvoices.size,
      heldAmount,
    };
  }, [jobs, linkedInvoiceMap]);

  // Search + handler filter applied to all jobs
  const baseFilteredJobs = useMemo(() => {
    const q = search.trim().toLowerCase();
    return jobs.filter((j) => {
      if (handlerFilter !== 'all') {
        if (handlerFilter === '__unassigned__' && j.assignedEmployeeId) return false;
        if (handlerFilter !== '__unassigned__' && j.assignedEmployeeId !== handlerFilter) return false;
      }
      if (!q) return true;
      const invNum = linkedInvoiceMap.get(j.id)?.invoiceNumber || '';
      return `${j.jobNumber} ${j.title} ${j.customerName} ${j.assignedEmployeeName} ${j.createdByName || ''} ${invNum}`
        .toLowerCase()
        .includes(q);
    });
  }, [jobs, search, handlerFilter, linkedInvoiceMap]);

  // Jobs visible in List View
  const listJobs = useMemo(() => {
    let items = baseFilteredJobs;
    if (quickFilter === 'active') {
      items = items.filter((j) => j.status !== 'delivered' && j.status !== 'cancelled');
    } else if (quickFilter === 'overdue') {
      items = items.filter((j) => getDueState(j.dueDate, j.status) === 'overdue');
    } else if (quickFilter === 'ready') {
      items = items.filter((j) => j.status === 'ready');
    } else if (quickFilter === 'delivered') {
      items = items.filter((j) => j.status === 'delivered');
    } else if (quickFilter === 'cancelled') {
      items = items.filter((j) => j.status === 'cancelled');
    }
    if (listStageFilter !== 'all') {
      items = items.filter((j) => j.status === listStageFilter);
    }
    return [...items].sort((a, b) => {
      const aDue = String(a.dueDate || '9999-12-31');
      const bDue = String(b.dueDate || '9999-12-31');
      if (a.status === 'delivered' && b.status === 'delivered') {
        return String(b.stageUpdatedAt || b.createdAt).localeCompare(String(a.stageUpdatedAt || a.createdAt));
      }
      return aDue.localeCompare(bDue);
    });
  }, [baseFilteredJobs, quickFilter, listStageFilter]);

  // Columns for Board View
  const boardColumns = useMemo(() => {
    const map: Record<PrintJobStatus, PrintJob[]> = {
      new: [],
      designing: [],
      printing: [],
      finishing: [],
      ready: [],
      delivered: [],
      cancelled: [],
    };
    for (const j of baseFilteredJobs) {
      if (quickFilter === 'overdue' && getDueState(j.dueDate, j.status) !== 'overdue') continue;
      if (quickFilter === 'ready' && j.status !== 'ready') continue;
      if (quickFilter === 'delivered' && j.status !== 'delivered') continue;
      if (quickFilter === 'cancelled' && j.status !== 'cancelled') continue;
      map[j.status].push(j);
    }
    for (const st of STAGE_ORDER) {
      map[st].sort((a, b) => {
        if (st === 'delivered') {
          return String(b.stageUpdatedAt || b.createdAt).localeCompare(String(a.stageUpdatedAt || a.createdAt));
        }
        return String(a.dueDate || '9999-12-31').localeCompare(String(b.dueDate || '9999-12-31'));
      });
    }
    return map;
  }, [baseFilteredJobs, quickFilter]);

  const stageCounts = useMemo(() => {
    const counts: Record<string, number> = { all: baseFilteredJobs.length };
    for (const k of Object.keys(JOB_STATUS_LABELS)) {
      counts[k] = baseFilteredJobs.filter((j) => j.status === k).length;
    }
    return counts;
  }, [baseFilteredJobs]);

  const selectedCustomer = useMemo(
    () => customers.find((c) => c.id === newCustomerId),
    [customers, newCustomerId]
  );
  const liveBlacklistMatch = useMemo(
    () =>
      findBlacklistedCustomerMatch({
        businessId: bizId,
        customers: workspace?.customers || [],
        invoices: workspace?.invoices || [],
        customerId: newCustomerId,
        name: selectedCustomer?.name,
        phone: selectedCustomer?.phone,
        email: selectedCustomer?.email,
      }),
    [bizId, workspace?.customers, workspace?.invoices, newCustomerId, selectedCustomer]
  );

  function scheduleUndo(info: UndoState) {
    if (undoTimerRef.current) window.clearTimeout(undoTimerRef.current);
    setUndoState(info);
    undoTimerRef.current = window.setTimeout(() => {
      setUndoState(null);
      undoTimerRef.current = null;
    }, 6500);
  }

  async function moveJobToStage(job: PrintJob, targetStatus: PrintJobStatus, skipUndo = false) {
    const currentStatus = optimisticStatus[job.id] ?? job.status;
    if (currentStatus === targetStatus) return;

    // Instant visual feedback
    setOptimisticStatus((prev) => ({ ...prev, [job.id]: targetStatus }));
    setMovingJobId(job.id);
    try {
      await api.updatePrintJob(job.id, { status: targetStatus });
      await refreshWorkspace();
      setOptimisticStatus((prev) => {
        const next = { ...prev };
        delete next[job.id];
        return next;
      });
      if (!skipUndo) {
        scheduleUndo({
          jobId: job.id,
          jobNumber: job.jobNumber,
          fromStatus: currentStatus,
          toStatus: targetStatus,
        });
      }
      if (targetStatus === 'ready') {
        toast(`${job.jobNumber} is Ready for pickup — customer SMS sent.`);
      } else if (targetStatus === 'delivered') {
        const inv = linkedInvoiceMap.get(job.id);
        const bal = inv ? getInvoiceCollectibleBalance(inv) : 0;
        toast(
          bal > 0.01
            ? `${job.jobNumber} delivered — ${inv!.invoiceNumber} is now in Debtors.`
            : `${job.jobNumber} marked Delivered.`
        );
      } else if (targetStatus === 'cancelled') {
        toast(`${job.jobNumber} cancelled.`);
      }
    } catch (err) {
      setOptimisticStatus((prev) => {
        const next = { ...prev };
        delete next[job.id];
        return next;
      });
      toast((err as Error).message, 'error');
    } finally {
      setMovingJobId(null);
    }
  }

  async function handleUndoMove() {
    if (!undoState) return;
    const job = jobs.find((j) => j.id === undoState.jobId);
    const toRestore = undoState.fromStatus;
    if (undoTimerRef.current) window.clearTimeout(undoTimerRef.current);
    setUndoState(null);
    if (!job) return;
    await moveJobToStage(job, toRestore, true);
    toast(`${job.jobNumber} moved back to ${JOB_STATUS_LABELS[toRestore]}.`);
  }

  async function reassignHandler(job: PrintJob, employeeId: string) {
    try {
      await api.updatePrintJob(job.id, { assignedEmployeeId: employeeId || null });
      await refreshWorkspace();
      const emp = employees.find((e) => e.id === employeeId);
      toast(`${job.jobNumber} assigned to ${emp?.fullName || 'Unassigned'}.`);
    } catch (err) {
      toast((err as Error).message, 'error');
    }
  }

  async function createJob(e: React.FormEvent) {
    e.preventDefault();
    if (liveBlacklistMatch) {
      setBlacklistModalMatch(liveBlacklistMatch);
      return;
    }
    setBusy(true);
    try {
      const created = await api.createPrintJob({
        businessId: bizId,
        title: newTitle.trim() || `${material.toUpperCase()} ${widthFt}×${heightFt}ft Print`,
        customerId: newCustomerId,
        assignedEmployeeId: newEmpId,
        material,
        widthFt: Number(widthFt || 1),
        heightFt: Number(heightFt || 1),
        quantity: Number(qty || 1),
        isDesignerRate: designerRate,
        baseAmount: calculatedQuote,
        quotedAmount: calculatedQuote,
        dueDate: newDueDate,
        invoiceId: newLinkedInvoiceId || null,
        notes: newNotes.trim(),
      });
      if (newStartStage !== 'new') {
        await api.updatePrintJob(created.id, { status: newStartStage });
      }
      setNewTitle('');
      setNewLinkedInvoiceId('');
      setNewNotes('');
      setNewStartStage('new');
      setShowNewModal(false);
      await refreshWorkspace();
      toast(
        newStartStage !== 'new'
          ? `${created.jobNumber} created in ${JOB_STATUS_LABELS[newStartStage]}.`
          : `${created.jobNumber} created.`
      );
    } catch (err) {
      const alertMatch = extractBlacklistAlert(err);
      if (alertMatch) {
        setBlacklistModalMatch(alertMatch);
      } else {
        toast((err as Error).message, 'error');
      }
    } finally {
      setBusy(false);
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
      toast(`${editingJob.jobNumber} updated.`);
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
      const removedId = deleteJob.id;
      await api.deletePrintJob(removedId);
      setDeleteJob(null);
      if (selectedJobId === removedId) setSelectedJobId(null);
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
      deliveryFee:
        typeof job.deliveryFee === 'number' && job.deliveryFee > 0 ? String(job.deliveryFee) : '',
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
            ? `Motor rider ${riderForm.riderName.trim()} saved and SMS sent.`
            : `Rider saved, SMS not sent: ${res.smsDetail}`,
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
        toast('Customer pickup/delivery link copied.');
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
        res.smsSent ? 'Ready-for-pickup SMS sent.' : `Could not send SMS: ${res.smsDetail}`,
        res.smsSent ? 'success' : 'error'
      );
    } catch (err) {
      toast((err as Error).message, 'error');
    } finally {
      setBusy(false);
    }
  }

  function handleDragStart(e: React.DragEvent, jobId: string) {
    setDraggedJobId(jobId);
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', jobId);
  }

  function handleDragOverColumn(e: React.DragEvent, stage: PrintJobStatus) {
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    if (dragOverStage !== stage) setDragOverStage(stage);
  }

  function handleDropOnColumn(e: React.DragEvent, stage: PrintJobStatus) {
    e.preventDefault();
    const jobId = e.dataTransfer.getData('text/plain') || draggedJobId;
    setDraggedJobId(null);
    setDragOverStage(null);
    if (!jobId) return;
    const job = jobs.find((j) => j.id === jobId);
    if (!job) return;
    void moveJobToStage(job, stage);
  }

  function handleDragEnd() {
    setDraggedJobId(null);
    setDragOverStage(null);
  }

  function renderCalculatorFields() {
    return (
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
          <span className="font-medium text-foreground">Large-Format Price Calculator</span>
          <span className="tabular-nums">
            Flexy {formatMoney(flexyStd, currency)}/sqft · SAV {formatMoney(savStd, currency)}/sqft
          </span>
        </div>
        <div className="grid gap-2.5 grid-cols-2 sm:grid-cols-5 items-end">
          <label className="block space-y-1 text-xs font-medium col-span-2 sm:col-span-1">
            <span className="text-muted-foreground">Material</span>
            <select
              value={material}
              onChange={(e) => setMaterial(e.target.value as 'flexy' | 'sav')}
              className="h-10 w-full rounded-md border border-input bg-background px-2.5 text-sm"
            >
              <option value="flexy">Flexy Banner</option>
              <option value="sav">SAV Sticker</option>
            </select>
          </label>
          <label className="block space-y-1 text-xs font-medium">
            <span className="text-muted-foreground">Width (ft)</span>
            <input
              type="number"
              step="0.5"
              min="0.5"
              value={widthFt}
              onChange={(e) => setWidthFt(e.target.value)}
              className="h-10 w-full rounded-md border border-input bg-background px-2.5 text-sm tabular-nums"
            />
          </label>
          <label className="block space-y-1 text-xs font-medium">
            <span className="text-muted-foreground">Height (ft)</span>
            <input
              type="number"
              step="0.5"
              min="0.5"
              value={heightFt}
              onChange={(e) => setHeightFt(e.target.value)}
              className="h-10 w-full rounded-md border border-input bg-background px-2.5 text-sm tabular-nums"
            />
          </label>
          <label className="block space-y-1 text-xs font-medium">
            <span className="text-muted-foreground">Qty</span>
            <input
              type="number"
              min="1"
              value={qty}
              onChange={(e) => setQty(e.target.value)}
              className="h-10 w-full rounded-md border border-input bg-background px-2.5 text-sm tabular-nums"
            />
          </label>
          <label className="flex h-10 items-center gap-2 text-xs font-medium cursor-pointer select-none">
            <input
              type="checkbox"
              checked={designerRate}
              onChange={(e) => setDesignerRate(e.target.checked)}
              className="size-4 accent-primary"
            />
            <span>Designer rate</span>
          </label>
        </div>
        <div className="flex flex-wrap items-baseline justify-between gap-2 border-t border-border pt-2.5 text-xs">
          <span className="text-muted-foreground tabular-nums">
            {sqft} sq.ft × {qty} pcs @ {formatMoney(ratePerSqft, currency)}/sq.ft
            {(jobGra.leviesApplied || jobGra.vatApplied) &&
              ` · Base ${formatMoney(calculatedQuote, currency)} + Tax ${formatMoney(jobGra.totalGraTax, currency)}`}
          </span>
          <span className="text-lg font-semibold text-primary tabular-nums">
            {formatMoney(quoteWithTax, currency)}
          </span>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-5 pb-16">
      {/* Clean Single-Row Header */}
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-foreground">Print Jobs</h1>
          <p className="text-sm text-muted-foreground">
            Drag cards across columns or click any stage to move a job forward or back. Pickup SMS sends strictly at Ready.
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setShowCalcModal(true)}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-md border border-border bg-card px-3.5 text-sm font-medium text-foreground hover:bg-secondary transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Calculator className="size-4 text-muted-foreground" />
            <span>Price Calculator</span>
          </button>
          <button
            type="button"
            onClick={() => setShowNewModal(true)}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground hover:opacity-90 transition-opacity whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="size-4" />
            <span>New job</span>
          </button>
        </div>
      </div>

      {/* Quiet Clickable Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-border rounded-lg border border-border bg-card overflow-hidden">
        <button
          type="button"
          onClick={() => {
            setQuickFilter('active');
            setListStageFilter('all');
          }}
          className={`p-4 text-left transition-colors cursor-pointer ${
            quickFilter === 'active' ? 'bg-secondary/50' : 'hover:bg-secondary/30'
          }`}
        >
          <div className="text-xs font-medium text-muted-foreground">Active on floor</div>
          <div className="mt-1 flex items-baseline gap-2">
            <span className="text-2xl font-semibold tabular-nums text-foreground">
              {metrics.activeCount}
            </span>
            <span className="text-xs text-muted-foreground">in progress</span>
          </div>
        </button>

        <button
          type="button"
          onClick={() => {
            setQuickFilter('overdue');
            setListStageFilter('all');
          }}
          className={`p-4 text-left transition-colors cursor-pointer ${
            quickFilter === 'overdue' ? 'bg-destructive/10' : 'hover:bg-secondary/30'
          }`}
        >
          <div className="text-xs font-medium text-muted-foreground">Overdue</div>
          <div className="mt-1 flex items-baseline gap-2">
            <span
              className={`text-2xl font-semibold tabular-nums ${
                metrics.overdueCount > 0 ? 'text-destructive' : 'text-foreground'
              }`}
            >
              {metrics.overdueCount}
            </span>
            <span className="text-xs text-muted-foreground">past due date</span>
          </div>
        </button>

        <button
          type="button"
          onClick={() => {
            setQuickFilter('ready');
            setListStageFilter('all');
          }}
          className={`p-4 text-left transition-colors cursor-pointer ${
            quickFilter === 'ready' ? 'bg-emerald-500/10' : 'hover:bg-secondary/30'
          }`}
        >
          <div className="text-xs font-medium text-muted-foreground">Ready for pickup</div>
          <div className="mt-1 flex items-baseline gap-2">
            <span className="text-2xl font-semibold tabular-nums text-emerald-700 dark:text-emerald-300">
              {metrics.readyCount}
            </span>
            <span className="text-xs text-muted-foreground">
              {metrics.awaitingRiderCount > 0
                ? `${metrics.awaitingRiderCount} need rider`
                : 'awaiting collection'}
            </span>
          </div>
        </button>

        <button
          type="button"
          onClick={() => navigate('/sales/debtors')}
          className="p-4 text-left hover:bg-secondary/30 transition-colors cursor-pointer"
        >
          <div className="text-xs font-medium text-muted-foreground">Held from Debtors</div>
          <div className="mt-1 flex items-baseline gap-2">
            <span className="text-2xl font-semibold tabular-nums text-foreground">
              {formatMoney(metrics.heldAmount, currency)}
            </span>
            <span className="text-xs text-muted-foreground">
              {metrics.heldCount} invoice{metrics.heldCount === 1 ? '' : 's'}
            </span>
          </div>
        </button>
      </div>

      {/* Unified Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2 flex-1 min-w-0">
          <div className="relative w-full sm:w-72">
            <Search className="pointer-events-none absolute left-3 top-3 size-4 text-muted-foreground" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search job #, title, customer..."
              aria-label="Search print jobs"
              className="h-10 w-full rounded-md border border-input bg-card pl-9 pr-8 text-sm"
            />
            {search && (
              <button
                type="button"
                onClick={() => setSearch('')}
                aria-label="Clear search"
                className="absolute right-2 top-2.5 rounded p-0.5 text-muted-foreground hover:text-foreground cursor-pointer"
              >
                <X className="size-4" />
              </button>
            )}
          </div>

          <select
            value={handlerFilter}
            onChange={(e) => setHandlerFilter(e.target.value)}
            aria-label="Filter by handler"
            className="h-10 rounded-md border border-input bg-card px-3 text-sm"
          >
            <option value="all">All handlers</option>
            <option value="__unassigned__">Unassigned</option>
            {employees.map((emp) => (
              <option key={emp.id} value={emp.id}>
                {emp.fullName}
              </option>
            ))}
          </select>

          <div className="inline-flex items-center gap-1 rounded-lg bg-muted p-1">
            {(
              [
                { id: 'active', label: 'Active' },
                { id: 'overdue', label: 'Overdue' },
                { id: 'ready', label: 'Ready' },
                { id: 'delivered', label: 'Delivered' },
                { id: 'cancelled', label: `Cancelled (${metrics.cancelledCount})` },
              ] as { id: QuickFilter; label: string }[]
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => {
                  setQuickFilter(opt.id);
                  setListStageFilter('all');
                }}
                className={`rounded-md px-2.5 py-1.5 text-xs font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                  quickFilter === opt.id
                    ? 'bg-card text-foreground shadow-xs'
                    : 'text-muted-foreground hover:text-foreground'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        {/* View Mode Switch */}
        <div className="inline-flex items-center gap-1 rounded-lg bg-muted p-1 shrink-0">
          <button
            type="button"
            onClick={() => setViewMode('board')}
            className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap cursor-pointer transition-colors ${
              viewMode === 'board'
                ? 'bg-card text-foreground shadow-xs'
                : 'text-muted-foreground hover:text-foreground'
            }`}
          >
            <Kanban className="size-3.5" />
            <span>Board</span>
          </button>
          <button
            type="button"
            onClick={() => setViewMode('list')}
            className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap cursor-pointer transition-colors ${
              viewMode === 'list'
                ? 'bg-card text-foreground shadow-xs'
                : 'text-muted-foreground hover:text-foreground'
            }`}
          >
            <List className="size-3.5" />
            <span>List</span>
          </button>
        </div>
      </div>

      {/* Empty State */}
      {jobs.length === 0 ? (
        <EmptyState
          icon={Printer}
          title="No print jobs yet"
          description="Create your first print job card to track design, printing, finishing, pickup SMS, and delivery in one place."
          actionLabel="Create first job"
          onAction={() => setShowNewModal(true)}
        />
      ) : quickFilter === 'cancelled' ? (
        <CancelledJobsList
          jobs={boardColumns.cancelled}
          currency={currency}
          onOpen={(j) => setSelectedJobId(j.id)}
          onRestore={(j) => void moveJobToStage(j, 'new')}
          onDelete={(j) => setDeleteJob(j)}
        />
      ) : viewMode === 'board' ? (
        /* BOARD VIEW — Drag & Drop + 1-Click Stage Buttons */
        <div className="overflow-x-auto pb-2 -mx-1 px-1">
          <div className="grid grid-flow-col auto-cols-[minmax(272px,1fr)] gap-3.5 min-w-max xl:min-w-0 xl:grid-flow-row xl:grid-cols-6">
            {STAGE_ORDER.map((stage) => {
              const colJobs = boardColumns[stage];
              const isDropTarget = dragOverStage === stage && draggedJobId !== null;
              const isDeliveredCol = stage === 'delivered';
              const visibleJobs =
                isDeliveredCol && !showAllDelivered && quickFilter !== 'delivered'
                  ? colJobs.slice(0, 6)
                  : colJobs;
              const hiddenDeliveredCount = colJobs.length - visibleJobs.length;

              return (
                <section
                  key={stage}
                  aria-label={`${JOB_STATUS_LABELS[stage]} stage`}
                  onDragOver={(e) => handleDragOverColumn(e, stage)}
                  onDragLeave={() => {
                    if (dragOverStage === stage) setDragOverStage(null);
                  }}
                  onDrop={(e) => handleDropOnColumn(e, stage)}
                  className={`flex flex-col rounded-lg border border-t-2 ${STAGE_TOP_ACCENT[stage]} transition-colors min-h-[380px] ${
                    isDropTarget
                      ? 'border-primary border-dashed bg-primary/5'
                      : 'border-border bg-muted/35'
                  }`}
                >
                  {/* Column Header */}
                  <div className="flex items-center justify-between px-3 py-2.5 border-b border-border/70">
                    <div className="flex items-center gap-2 min-w-0">
                      <h2 className="text-xs font-semibold text-foreground truncate">
                        {JOB_STATUS_LABELS[stage]}
                      </h2>
                      <span className="text-xs font-medium text-muted-foreground tabular-nums">
                        {colJobs.length}
                      </span>
                    </div>
                    {stage === 'ready' && (
                      <span className="text-[11px] font-medium text-emerald-700 dark:text-emerald-300">
                        SMS
                      </span>
                    )}
                  </div>

                  {/* Column Cards */}
                  <div className="flex-1 p-2 space-y-2.5">
                    {isDropTarget && (
                      <div className="rounded-md border border-dashed border-primary/50 bg-primary/10 px-2.5 py-2 text-center text-xs font-medium text-primary">
                        Drop to move to {JOB_STATUS_LABELS[stage]}
                      </div>
                    )}

                    {visibleJobs.length === 0 && !isDropTarget ? (
                      <div className="py-10 text-center text-xs text-muted-foreground/80">
                        No jobs
                      </div>
                    ) : (
                      visibleJobs.map((job) => (
                        <BoardJobCard
                          key={job.id}
                          job={job}
                          linkedInvoice={linkedInvoiceMap.get(job.id) || null}
                          currency={currency}
                          isDragging={draggedJobId === job.id}
                          isMoving={movingJobId === job.id}
                          onDragStart={handleDragStart}
                          onDragEnd={handleDragEnd}
                          onOpen={() => setSelectedJobId(job.id)}
                          onMove={(target) => void moveJobToStage(job, target)}
                          onAssignRider={() => openRiderModal(job)}
                          onOpenInvoice={(invId) => navigate(`/sales/invoices/${invId}`)}
                        />
                      ))
                    )}

                    {hiddenDeliveredCount > 0 && (
                      <button
                        type="button"
                        onClick={() => setShowAllDelivered(true)}
                        className="w-full rounded-md border border-border bg-card py-2 text-xs font-medium text-muted-foreground hover:text-foreground hover:bg-secondary transition-colors cursor-pointer"
                      >
                        Show {hiddenDeliveredCount} more delivered
                      </button>
                    )}
                  </div>
                </section>
              );
            })}
          </div>
        </div>
      ) : (
        /* LIST VIEW — High-Density Table with Inline Stage Picker */
        <div className="space-y-3">
          <div className="flex flex-wrap items-center gap-1.5 border-b border-border pb-2.5">
            {[{ key: 'all' as const, label: 'All stages' }, ...STAGE_ORDER.map((s) => ({ key: s, label: JOB_STATUS_LABELS[s] }))].map(
              (tab) => (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => setListStageFilter(tab.key)}
                  className={`rounded-md px-2.5 py-1 text-xs font-medium whitespace-nowrap cursor-pointer transition-colors tabular-nums ${
                    listStageFilter === tab.key
                      ? 'bg-primary text-primary-foreground'
                      : 'text-muted-foreground hover:bg-secondary hover:text-foreground'
                  }`}
                >
                  {tab.label} · {stageCounts[tab.key] ?? 0}
                </button>
              )
            )}
          </div>

          <div className="rounded-lg border border-border bg-card overflow-x-auto">
            {listJobs.length === 0 ? (
              <div className="p-10 text-center text-sm text-muted-foreground">
                No jobs match your current filters.
              </div>
            ) : (
              <table className="w-full text-sm">
                <thead className="bg-muted/40 text-xs text-muted-foreground border-b border-border">
                  <tr>
                    <th className="px-4 py-2.5 text-left font-medium">Job</th>
                    <th className="px-4 py-2.5 text-left font-medium">Customer</th>
                    <th className="px-4 py-2.5 text-left font-medium">Handler</th>
                    <th className="px-4 py-2.5 text-left font-medium">Due</th>
                    <th className="px-4 py-2.5 text-right font-medium">Amount</th>
                    <th className="px-4 py-2.5 text-left font-medium">Stage</th>
                    <th className="px-4 py-2.5 text-right font-medium">Move</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {listJobs.map((job) => {
                    const dueState = getDueState(job.dueDate, job.status);
                    const next = NEXT_STATUS[job.status];
                    const prev = PREV_STATUS[job.status];
                    const linkedInv = linkedInvoiceMap.get(job.id);
                    const heldBal = linkedInv ? getInvoiceCollectibleBalance(linkedInv) : 0;

                    return (
                      <tr key={job.id} className="hover:bg-muted/30 transition-colors">
                        <td className="px-4 py-3 align-middle">
                          <button
                            type="button"
                            onClick={() => setSelectedJobId(job.id)}
                            className="text-left group cursor-pointer"
                          >
                            <div className="font-medium text-foreground group-hover:text-primary transition-colors">
                              {job.title}
                            </div>
                            <div className="flex items-center gap-1.5 text-xs text-muted-foreground tabular-nums">
                              <span className="font-mono">{job.jobNumber}</span>
                              <span aria-hidden="true">·</span>
                              <span>{formatSpecsSummary(job)}</span>
                              {linkedInv && (
                                <>
                                  <span aria-hidden="true">·</span>
                                  <span className={heldBal > 0.01 ? 'text-amber-700 dark:text-amber-300' : ''}>
                                    {linkedInv.invoiceNumber}
                                  </span>
                                </>
                              )}
                            </div>
                          </button>
                        </td>
                        <td className="px-4 py-3 align-middle text-xs text-foreground">
                          <div>{job.customerName}</div>
                          {job.fulfillmentChoice === 'delivery' && (
                            <div className="text-sky-700 dark:text-sky-300">
                              Delivery{job.riderName ? ` · ${job.riderName}` : ' · Needs rider'}
                            </div>
                          )}
                          {job.fulfillmentChoice === 'pickup' && (
                            <div className="text-muted-foreground">Shop pickup</div>
                          )}
                        </td>
                        <td className="px-4 py-3 align-middle">
                          <select
                            value={job.assignedEmployeeId || ''}
                            onChange={(e) => void reassignHandler(job, e.target.value)}
                            aria-label={`Handler for ${job.jobNumber}`}
                            className="h-8 rounded-md border border-transparent bg-transparent px-1.5 text-xs text-foreground hover:border-border focus:border-input focus:bg-background cursor-pointer"
                          >
                            <option value="">Unassigned</option>
                            {employees.map((emp) => (
                              <option key={emp.id} value={emp.id}>
                                {emp.fullName}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td
                          className={`px-4 py-3 align-middle text-xs tabular-nums whitespace-nowrap ${
                            dueState === 'overdue'
                              ? 'font-semibold text-destructive'
                              : dueState === 'today'
                              ? 'font-semibold text-amber-700 dark:text-amber-300'
                              : 'text-muted-foreground'
                          }`}
                        >
                          {dueState === 'overdue'
                            ? `Overdue · ${formatDate(job.dueDate)}`
                            : dueState === 'today'
                            ? 'Today'
                            : formatDate(job.dueDate)}
                        </td>
                        <td className="px-4 py-3 align-middle text-right text-xs font-medium tabular-nums whitespace-nowrap">
                          {formatMoney(job.quotedAmount, currency)}
                        </td>
                        <td className="px-4 py-3 align-middle">
                          <select
                            value={job.status}
                            disabled={movingJobId === job.id}
                            onChange={(e) =>
                              void moveJobToStage(job, e.target.value as PrintJobStatus)
                            }
                            aria-label={`Stage for ${job.jobNumber}`}
                            className={`h-8 rounded-md border border-border bg-background px-2 text-xs font-semibold cursor-pointer ${STAGE_TEXT_COLOR[job.status]}`}
                          >
                            {STAGE_ORDER.map((st) => (
                              <option key={st} value={st}>
                                {JOB_STATUS_FULL_LABELS[st]}
                                {st === 'ready' ? ' (SMS)' : ''}
                              </option>
                            ))}
                            <option value="cancelled">Cancelled</option>
                          </select>
                        </td>
                        <td className="px-4 py-3 align-middle text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1">
                            {prev && (
                              <button
                                type="button"
                                disabled={movingJobId === job.id}
                                onClick={() => void moveJobToStage(job, prev)}
                                title={`Back to ${JOB_STATUS_LABELS[prev]}`}
                                aria-label={`Move ${job.jobNumber} back to ${JOB_STATUS_LABELS[prev]}`}
                                className="inline-flex size-8 items-center justify-center rounded-md border border-border bg-background text-muted-foreground hover:bg-secondary hover:text-foreground cursor-pointer"
                              >
                                <ChevronLeft className="size-4" />
                              </button>
                            )}
                            {next && (
                              <button
                                type="button"
                                disabled={movingJobId === job.id}
                                onClick={() => void moveJobToStage(job, next)}
                                className="inline-flex h-8 items-center gap-1 rounded-md bg-primary/10 px-2.5 text-xs font-semibold text-primary hover:bg-primary hover:text-primary-foreground transition-colors cursor-pointer"
                              >
                                <span>{JOB_STATUS_LABELS[next]}</span>
                                <ChevronRight className="size-3.5" />
                              </button>
                            )}
                            {job.status === 'ready' && (
                              <button
                                type="button"
                                onClick={() => openRiderModal(job)}
                                title="Assign motor rider"
                                aria-label={`Assign rider for ${job.jobNumber}`}
                                className="inline-flex size-8 items-center justify-center rounded-md border border-border bg-background text-sky-700 dark:text-sky-300 hover:bg-secondary cursor-pointer"
                              >
                                <Bike className="size-4" />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </div>
        </div>
      )}

      {/* Undo Stage Move Banner */}
      {undoState && (
        <div
          role="status"
          className="fixed bottom-5 left-1/2 z-40 -translate-x-1/2 flex items-center gap-3 rounded-lg border border-border bg-foreground text-background px-4 py-2.5 shadow-lg text-sm"
        >
          <span>
            <strong className="font-mono">{undoState.jobNumber}</strong> moved to{' '}
            <strong>{JOB_STATUS_LABELS[undoState.toStatus]}</strong>
          </span>
          <button
            type="button"
            onClick={() => void handleUndoMove()}
            className="inline-flex items-center gap-1 rounded-md bg-background/15 px-2.5 py-1 text-xs font-semibold hover:bg-background/25 transition-colors cursor-pointer"
          >
            <Undo2 className="size-3.5" />
            Undo
          </button>
          <button
            type="button"
            onClick={() => setUndoState(null)}
            aria-label="Dismiss"
            className="rounded p-0.5 opacity-70 hover:opacity-100 cursor-pointer"
          >
            <X className="size-4" />
          </button>
        </div>
      )}

      {/* Slide-Over Job Detail Drawer with Full Stage Stepper */}
      {selectedJob && (
        <JobDetailDrawer
          job={selectedJob}
          customer={selectedJob.customerId ? customerMap.get(selectedJob.customerId) || null : null}
          linkedInvoice={linkedInvoiceMap.get(selectedJob.id) || null}
          employees={employees}
          currency={currency}
          busy={busy || movingJobId === selectedJob.id}
          onClose={() => setSelectedJobId(null)}
          onMoveStage={(st) => void moveJobToStage(selectedJob, st)}
          onReassignHandler={(empId) => void reassignHandler(selectedJob, empId)}
          onOpenInvoice={(invId) => {
            setSelectedJobId(null);
            navigate(`/sales/invoices/${invId}`);
          }}
          onAssignRider={() => openRiderModal(selectedJob)}
          onCopyLink={() => void handleCopyPickupLink(selectedJob)}
          onResendSms={() => void handleResendPickupSms(selectedJob)}
          onEdit={() => {
            setEditingJob(selectedJob);
            setSelectedJobId(null);
          }}
          onDelete={() => setDeleteJob(selectedJob)}
        />
      )}

      {/* New Job Modal (with built-in Price Calculator) */}
      {showNewModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Create new print job"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4"
          onClick={() => !busy && setShowNewModal(false)}
        >
          <form
            onSubmit={createJob}
            onClick={(e) => e.stopPropagation()}
            className="max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-xl border border-border bg-card shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-border px-5 py-4">
              <div>
                <h2 className="text-base font-semibold text-foreground">New print job</h2>
                <p className="text-xs text-muted-foreground">
                  Set size &amp; material to calculate the price automatically, then assign a handler.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowNewModal(false)}
                className="rounded-md p-1.5 text-muted-foreground hover:bg-secondary cursor-pointer"
                aria-label="Close"
              >
                <X className="size-4" />
              </button>
            </div>

            <div className="p-5 space-y-5">
              <div className="rounded-lg bg-muted/50 p-4">{renderCalculatorFields()}</div>

              <div className="grid gap-3.5 sm:grid-cols-2">
                <label className="block space-y-1 text-xs font-medium sm:col-span-2">
                  <span className="text-muted-foreground">Job title *</span>
                  <input
                    required
                    placeholder="e.g. Church Convention Banner"
                    value={newTitle}
                    onChange={(e) => setNewTitle(e.target.value)}
                    className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
                  />
                </label>

                <label className="block space-y-1 text-xs font-medium">
                  <span className="text-muted-foreground">Customer</span>
                  <select
                    value={newCustomerId}
                    onChange={(e) => setNewCustomerId(e.target.value)}
                    className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
                  >
                    {customers.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                        {c.isBlacklisted ? ' [BLACKLISTED]' : ''}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="block space-y-1 text-xs font-medium">
                  <span className="text-muted-foreground">Assigned handler</span>
                  <select
                    value={newEmpId}
                    onChange={(e) => setNewEmpId(e.target.value)}
                    className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
                  >
                    <option value="">Unassigned</option>
                    {employees.map((emp) => (
                      <option key={emp.id} value={emp.id}>
                        {emp.fullName}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="block space-y-1 text-xs font-medium">
                  <span className="text-muted-foreground">Due date</span>
                  <input
                    type="date"
                    value={newDueDate}
                    onChange={(e) => setNewDueDate(e.target.value)}
                    className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
                  />
                </label>

                <label className="block space-y-1 text-xs font-medium">
                  <span className="text-muted-foreground">Start stage</span>
                  <select
                    value={newStartStage}
                    onChange={(e) => setNewStartStage(e.target.value as PrintJobStatus)}
                    className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
                  >
                    {STAGE_ORDER.filter((s) => s !== 'delivered').map((st) => (
                      <option key={st} value={st}>
                        {JOB_STATUS_FULL_LABELS[st]}
                        {st === 'ready' ? ' (sends SMS)' : ''}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="block space-y-1 text-xs font-medium sm:col-span-2">
                  <span className="text-muted-foreground">Link to invoice (optional)</span>
                  <select
                    value={newLinkedInvoiceId}
                    onChange={(e) => setNewLinkedInvoiceId(e.target.value)}
                    className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
                  >
                    <option value="">No linked invoice</option>
                    {invoices.map((inv) => (
                      <option key={inv.id} value={inv.id}>
                        {inv.invoiceNumber} · {inv.customerName}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="block space-y-1 text-xs font-medium sm:col-span-2">
                  <span className="text-muted-foreground">Finishing notes</span>
                  <textarea
                    rows={2}
                    placeholder="Eyelets, hemming, trimming, laminated, urgent notes..."
                    value={newNotes}
                    onChange={(e) => setNewNotes(e.target.value)}
                    className="w-full rounded-md border border-input bg-background p-3 text-sm resize-none"
                  />
                </label>
              </div>

              {liveBlacklistMatch && (
                <BlacklistInlineWarning
                  match={liveBlacklistMatch}
                  currency={currency}
                  onReview={() => setBlacklistModalMatch(liveBlacklistMatch)}
                />
              )}
            </div>

            <div className="flex items-center justify-end gap-2 border-t border-border px-5 py-3.5">
              <button
                type="button"
                disabled={busy}
                onClick={() => setShowNewModal(false)}
                className="min-h-[40px] rounded-md border border-border px-4 text-sm font-medium hover:bg-secondary cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={busy}
                className="min-h-[40px] rounded-md bg-primary px-5 text-sm font-medium text-primary-foreground hover:opacity-90 disabled:opacity-50 cursor-pointer"
              >
                {busy ? 'Creating...' : `Create job (${formatMoney(quoteWithTax, currency)})`}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Standalone Quick Calculator Modal */}
      {showCalcModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Large-format price calculator"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4"
          onClick={() => setShowCalcModal(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-xl rounded-xl border border-border bg-card shadow-2xl overflow-hidden"
          >
            <div className="flex items-center justify-between border-b border-border px-5 py-4">
              <h2 className="text-base font-semibold text-foreground">Price Calculator</h2>
              <button
                type="button"
                onClick={() => setShowCalcModal(false)}
                className="rounded-md p-1.5 text-muted-foreground hover:bg-secondary cursor-pointer"
                aria-label="Close"
              >
                <X className="size-4" />
              </button>
            </div>
            <div className="p-5">{renderCalculatorFields()}</div>
            <div className="flex items-center justify-end gap-2 border-t border-border px-5 py-3.5">
              <button
                type="button"
                onClick={() => setShowCalcModal(false)}
                className="min-h-[40px] rounded-md border border-border px-4 text-sm font-medium hover:bg-secondary cursor-pointer"
              >
                Close
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowCalcModal(false);
                  setShowNewModal(true);
                }}
                className="min-h-[40px] rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground hover:opacity-90 cursor-pointer"
              >
                Create job from quote
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Edit Job Modal */}
      {editingJob && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`Edit ${editingJob.jobNumber}`}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4"
          onClick={() => !busy && setEditingJob(null)}
        >
          <form
            onSubmit={saveJobEdit}
            onClick={(e) => e.stopPropagation()}
            className="max-h-[92vh] w-full max-w-xl overflow-y-auto rounded-xl border border-border bg-card shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-border px-5 py-4">
              <h2 className="text-base font-semibold text-foreground">
                Edit <span className="font-mono text-muted-foreground">{editingJob.jobNumber}</span>
              </h2>
              <button
                type="button"
                onClick={() => setEditingJob(null)}
                className="rounded-md p-1.5 text-muted-foreground hover:bg-secondary cursor-pointer"
                aria-label="Close"
              >
                <X className="size-4" />
              </button>
            </div>
            <div className="p-5 grid gap-3.5 sm:grid-cols-2">
              <label className="block space-y-1 text-xs font-medium sm:col-span-2">
                <span className="text-muted-foreground">Job title</span>
                <input
                  required
                  value={editingJob.title}
                  onChange={(e) => setEditingJob({ ...editingJob, title: e.target.value })}
                  className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
                />
              </label>

              <label className="block space-y-1 text-xs font-medium">
                <span className="text-muted-foreground">Stage</span>
                <select
                  value={editingJob.status}
                  onChange={(e) =>
                    setEditingJob({ ...editingJob, status: e.target.value as PrintJobStatus })
                  }
                  className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
                >
                  {Object.entries(JOB_STATUS_FULL_LABELS).map(([k, lbl]) => (
                    <option key={k} value={k}>
                      {lbl} {k === 'ready' ? '(Sends SMS)' : ''}
                    </option>
                  ))}
                </select>
              </label>

              <label className="block space-y-1 text-xs font-medium">
                <span className="text-muted-foreground">Assigned handler</span>
                <select
                  value={editingJob.assignedEmployeeId || ''}
                  onChange={(e) =>
                    setEditingJob({ ...editingJob, assignedEmployeeId: e.target.value || null })
                  }
                  className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
                >
                  <option value="">Unassigned</option>
                  {employees.map((emp) => (
                    <option key={emp.id} value={emp.id}>
                      {emp.fullName}
                    </option>
                  ))}
                </select>
              </label>

              <label className="block space-y-1 text-xs font-medium">
                <span className="text-muted-foreground">Quoted amount ({currency})</span>
                <input
                  type="number"
                  step="0.01"
                  value={editingJob.quotedAmount}
                  onChange={(e) =>
                    setEditingJob({ ...editingJob, quotedAmount: Number(e.target.value) })
                  }
                  className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm tabular-nums"
                />
              </label>

              <label className="block space-y-1 text-xs font-medium">
                <span className="text-muted-foreground">Due date</span>
                <input
                  type="date"
                  value={editingJob.dueDate}
                  onChange={(e) => setEditingJob({ ...editingJob, dueDate: e.target.value })}
                  className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
                />
              </label>

              <label className="block space-y-1 text-xs font-medium sm:col-span-2">
                <span className="text-muted-foreground">Linked invoice</span>
                <select
                  value={editingJob.invoiceId || findLinkedInvoiceForJob(editingJob, invoices)?.id || ''}
                  onChange={(e) => setEditingJob({ ...editingJob, invoiceId: e.target.value || null })}
                  className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
                >
                  <option value="">No linked invoice</option>
                  {invoices.map((inv) => (
                    <option key={inv.id} value={inv.id}>
                      {inv.invoiceNumber} · {inv.customerName}
                    </option>
                  ))}
                </select>
              </label>

              <label className="block space-y-1 text-xs font-medium sm:col-span-2">
                <span className="text-muted-foreground">Notes</span>
                <textarea
                  rows={3}
                  value={editingJob.notes}
                  onChange={(e) => setEditingJob({ ...editingJob, notes: e.target.value })}
                  className="w-full rounded-md border border-input bg-background p-3 text-sm resize-none"
                />
              </label>
            </div>
            <div className="flex items-center justify-end gap-2 border-t border-border px-5 py-3.5">
              <button
                type="button"
                disabled={busy}
                onClick={() => setEditingJob(null)}
                className="min-h-[40px] rounded-md border border-border px-4 text-sm font-medium hover:bg-secondary cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={busy}
                className="min-h-[40px] rounded-md bg-primary px-5 text-sm font-medium text-primary-foreground hover:opacity-90 disabled:opacity-50 cursor-pointer"
              >
                {busy ? 'Saving...' : 'Save changes'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Assign Motor Rider Modal */}
      {riderJob && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Assign motor rider"
          className="fixed inset-0 z-[60] flex items-center justify-center bg-black/55 p-4"
          onClick={() => !busy && setRiderJob(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-xl border border-border bg-card shadow-2xl overflow-hidden"
          >
            <div className="flex items-center justify-between border-b border-border px-5 py-4">
              <div>
                <h3 className="text-base font-semibold text-foreground">Assign motor rider</h3>
                <p className="text-xs text-muted-foreground">
                  {riderJob.jobNumber} · {riderJob.customerName}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setRiderJob(null)}
                className="rounded-md p-1.5 text-muted-foreground hover:bg-secondary cursor-pointer"
                aria-label="Close"
              >
                <X className="size-4" />
              </button>
            </div>
            <form onSubmit={saveRiderAndSendSms} className="p-5 space-y-4">
              {riderJob.deliveryLocation && (
                <div className="rounded-lg bg-sky-500/10 p-3 text-xs space-y-1 text-sky-900 dark:text-sky-200">
                  <div className="font-semibold flex items-center gap-1.5">
                    <MapPin className="size-3.5" />
                    Delivery location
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

              <label className="block space-y-1 text-xs font-medium">
                <span className="text-muted-foreground">Rider name *</span>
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

              <label className="block space-y-1 text-xs font-medium">
                <span className="text-muted-foreground">Rider phone *</span>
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

              <label className="block space-y-1 text-xs font-medium">
                <span className="text-muted-foreground">Delivery fee ({currency}, optional)</span>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  value={riderForm.deliveryFee}
                  onChange={(e) => setRiderForm((f) => ({ ...f, deliveryFee: e.target.value }))}
                  placeholder="e.g. 25.00"
                  className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm tabular-nums"
                />
              </label>

              <label className="flex items-start gap-2.5 rounded-lg border border-border bg-muted/40 p-3 text-xs cursor-pointer">
                <input
                  type="checkbox"
                  checked={riderForm.sendSms}
                  onChange={(e) => setRiderForm((f) => ({ ...f, sendSms: e.target.checked }))}
                  className="mt-0.5 size-4 accent-primary"
                />
                <span>
                  <strong className="text-foreground">Send rider details via SMS</strong>
                  <span className="block text-muted-foreground mt-0.5">
                    Shares rider name, phone, delivery fee, and confirmation link.
                  </span>
                </span>
              </label>

              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setRiderJob(null)}
                  className="min-h-[40px] rounded-md border border-border px-4 text-sm font-medium hover:bg-secondary cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={busy}
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground hover:opacity-90 disabled:opacity-50 cursor-pointer"
                >
                  <Send className="size-3.5" />
                  {busy ? 'Saving...' : riderForm.sendSms ? 'Save & send SMS' : 'Save rider'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deleteJob)}
        title={`Delete ${deleteJob?.jobNumber}?`}
        message={`Remove "${deleteJob?.title}" from Print Jobs?`}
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

/* -------------------------------------------------------------------------- */
/* Clean Board Card — minimal clutter, instant drag & drop + 1-click controls */
/* -------------------------------------------------------------------------- */

function BoardJobCard({
  job,
  linkedInvoice,
  currency,
  isDragging,
  isMoving,
  onDragStart,
  onDragEnd,
  onOpen,
  onMove,
  onAssignRider,
  onOpenInvoice,
}: {
  job: PrintJob;
  linkedInvoice: Invoice | null;
  currency: string;
  isDragging: boolean;
  isMoving: boolean;
  onDragStart: (e: React.DragEvent, jobId: string) => void;
  onDragEnd: () => void;
  onOpen: () => void;
  onMove: (stage: PrintJobStatus) => void;
  onAssignRider: () => void;
  onOpenInvoice: (invoiceId: string) => void;
}) {
  const dueState = getDueState(job.dueDate, job.status);
  const next = NEXT_STATUS[job.status];
  const prev = PREV_STATUS[job.status];
  const heldBal = linkedInvoice ? getInvoiceCollectibleBalance(linkedInvoice) : 0;

  return (
    <article
      draggable={!isMoving}
      onDragStart={(e) => onDragStart(e, job.id)}
      onDragEnd={onDragEnd}
      className={`group rounded-lg border border-border bg-card p-3 space-y-2.5 transition-all select-none ${
        isDragging ? 'opacity-40 scale-[0.98]' : 'hover:border-primary/40 hover:shadow-xs'
      } ${isMoving ? 'opacity-60 pointer-events-none' : 'cursor-grab active:cursor-grabbing'}`}
    >
      {/* Top quiet meta line */}
      <div className="flex items-center justify-between gap-2 text-[11px] tabular-nums">
        <span className="inline-flex items-center gap-1 font-mono text-muted-foreground min-w-0">
          <GripVertical className="size-3 shrink-0 opacity-40 group-hover:opacity-90" />
          <span className="truncate">{job.jobNumber}</span>
        </span>
        <span
          className={`shrink-0 ${
            dueState === 'overdue'
              ? 'font-semibold text-destructive'
              : dueState === 'today'
              ? 'font-semibold text-amber-700 dark:text-amber-300'
              : 'text-muted-foreground'
          }`}
        >
          {dueState === 'overdue'
            ? 'Overdue'
            : dueState === 'today'
            ? 'Due today'
            : job.dueDate
            ? formatDate(job.dueDate)
            : ''}
        </span>
      </div>

      {/* Title + Customer */}
      <button type="button" onClick={onOpen} className="block w-full text-left space-y-1 cursor-pointer">
        <h3 className="text-sm font-semibold leading-snug text-foreground line-clamp-2 group-hover:text-primary transition-colors">
          {job.title}
        </h3>
        <p className="text-xs text-muted-foreground truncate">
          {job.customerName}
          {formatSpecsSummary(job) ? ` · ${formatSpecsSummary(job)}` : ''}
        </p>
      </button>

      {/* Quiet contextual line (handler / invoice / fulfillment) */}
      <div className="flex flex-wrap items-center justify-between gap-1 text-[11px] text-muted-foreground">
        <span className="truncate">{job.assignedEmployeeName || 'Unassigned'}</span>
        <span className="font-medium text-foreground tabular-nums shrink-0">
          {formatMoney(job.quotedAmount, currency)}
        </span>
      </div>

      {(linkedInvoice || job.fulfillmentChoice || job.pickupSmsSentAt) && (
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] border-t border-border/60 pt-2">
          {linkedInvoice && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onOpenInvoice(linkedInvoice.id);
              }}
              className={`font-mono font-medium hover:underline cursor-pointer ${
                heldBal > 0.01 ? 'text-amber-700 dark:text-amber-300' : 'text-primary'
              }`}
            >
              {linkedInvoice.invoiceNumber}
            </button>
          )}
          {job.fulfillmentChoice === 'delivery' && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onAssignRider();
              }}
              className={`inline-flex items-center gap-1 font-medium cursor-pointer hover:underline ${
                job.riderName ? 'text-sky-700 dark:text-sky-300' : 'text-amber-700 dark:text-amber-300'
              }`}
            >
              <Bike className="size-3" />
              <span>{job.riderName ? job.riderName : 'Assign rider'}</span>
            </button>
          )}
          {job.fulfillmentChoice === 'pickup' && (
            <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-300">
              <Store className="size-3" />
              Pickup
            </span>
          )}
          {job.status === 'ready' && job.pickupSmsSentAt && !job.fulfillmentChoice && (
            <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-300">
              <MessageSquare className="size-3" />
              SMS sent
            </span>
          )}
        </div>
      )}

      {/* Compact 1-Click Stage Controls */}
      {(prev || next) && (
        <div className="flex items-center gap-1.5 pt-0.5">
          {prev && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onMove(prev);
              }}
              title={`Move back to ${JOB_STATUS_LABELS[prev]}`}
              aria-label={`Move ${job.jobNumber} back to ${JOB_STATUS_LABELS[prev]}`}
              className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-border bg-background text-muted-foreground hover:bg-secondary hover:text-foreground transition-colors cursor-pointer"
            >
              <ArrowLeft className="size-3.5" />
            </button>
          )}
          {next && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onMove(next);
              }}
              className={`inline-flex h-8 flex-1 items-center justify-center gap-1 rounded-md px-2 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                next === 'ready'
                  ? 'bg-emerald-600/10 text-emerald-800 hover:bg-emerald-600 hover:text-white dark:text-emerald-300'
                  : 'bg-primary/10 text-primary hover:bg-primary hover:text-primary-foreground'
              }`}
            >
              <span>
                {next === 'ready'
                  ? 'Ready · SMS'
                  : next === 'delivered'
                  ? 'Mark delivered'
                  : JOB_STATUS_LABELS[next]}
              </span>
              <ArrowRight className="size-3" />
            </button>
          )}
        </div>
      )}
    </article>
  );
}

/* -------------------------------------------------------------------------- */
/* Slide-Over Job Detail Drawer — Clickable Horizontal Stage Stepper          */
/* -------------------------------------------------------------------------- */

function JobDetailDrawer({
  job,
  customer,
  linkedInvoice,
  employees,
  currency,
  busy,
  onClose,
  onMoveStage,
  onReassignHandler,
  onOpenInvoice,
  onAssignRider,
  onCopyLink,
  onResendSms,
  onEdit,
  onDelete,
}: {
  job: PrintJob;
  customer: Customer | null;
  linkedInvoice: Invoice | null;
  employees: Employee[];
  currency: string;
  busy: boolean;
  onClose: () => void;
  onMoveStage: (stage: PrintJobStatus) => void;
  onReassignHandler: (empId: string) => void;
  onOpenInvoice: (invId: string) => void;
  onAssignRider: () => void;
  onCopyLink: () => void;
  onResendSms: () => void;
  onEdit: () => void;
  onDelete: () => void;
}) {
  const stageIdx = STAGE_ORDER.indexOf(job.status);
  const dueState = getDueState(job.dueDate, job.status);
  const heldBal = linkedInvoice ? getInvoiceCollectibleBalance(linkedInvoice) : 0;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Details for ${job.jobNumber}`}
      className="fixed inset-0 z-50 flex justify-end bg-black/50"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="flex h-full w-full max-w-lg flex-col bg-card border-l border-border shadow-2xl"
      >
        {/* Drawer Header */}
        <div className="flex items-start justify-between gap-3 border-b border-border px-5 py-4">
          <div className="min-w-0 space-y-1">
            <div className="flex items-center gap-2 text-xs text-muted-foreground tabular-nums">
              <span className="font-mono font-semibold text-foreground">{job.jobNumber}</span>
              <span aria-hidden="true">·</span>
              <span className={STAGE_TEXT_COLOR[job.status] + ' font-semibold'}>
                {JOB_STATUS_FULL_LABELS[job.status]}
              </span>
            </div>
            <h2 className="text-lg font-semibold leading-snug text-foreground">{job.title}</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close drawer"
            className="rounded-md p-1.5 text-muted-foreground hover:bg-secondary cursor-pointer"
          >
            <X className="size-5" />
          </button>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto px-5 py-5 space-y-6">
          {/* Interactive Stage Stepper */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-foreground">Move stage</span>
              <span className="text-muted-foreground">Click any step to jump</span>
            </div>
            <div className="grid grid-cols-3 sm:grid-cols-6 gap-1.5">
              {STAGE_ORDER.map((st, idx) => {
                const isCurrent = job.status === st;
                const isPast = stageIdx > idx;
                return (
                  <button
                    key={st}
                    type="button"
                    disabled={busy || isCurrent}
                    onClick={() => onMoveStage(st)}
                    className={`flex flex-col items-center justify-center rounded-md border px-2 py-2.5 text-center transition-colors cursor-pointer disabled:cursor-default ${
                      isCurrent
                        ? 'border-primary bg-primary text-primary-foreground'
                        : isPast
                        ? 'border-primary/30 bg-primary/10 text-primary hover:bg-primary/20'
                        : 'border-border bg-background text-muted-foreground hover:border-primary/50 hover:text-foreground'
                    }`}
                  >
                    <span className="text-[11px] font-semibold leading-tight flex items-center gap-0.5">
                      {isPast && <Check className="size-3 shrink-0" />}
                      {JOB_STATUS_LABELS[st]}
                    </span>
                    {st === 'ready' && (
                      <span
                        className={`mt-0.5 text-[10px] ${
                          isCurrent ? 'text-primary-foreground/80' : 'text-emerald-700 dark:text-emerald-300'
                        }`}
                      >
                        SMS
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
            {job.stageUpdatedAt && (
              <p className="text-[11px] text-muted-foreground">
                Last stage update: {formatDateTime(job.stageUpdatedAt)}
              </p>
            )}
          </div>

          {/* Key Details Grid */}
          <div className="grid grid-cols-2 gap-4 border-t border-border pt-5 text-sm">
            <div>
              <div className="text-xs text-muted-foreground">Customer</div>
              <div className="mt-0.5 font-medium text-foreground">{job.customerName}</div>
              {customer?.phone && (
                <a
                  href={`tel:${customer.phone}`}
                  className="mt-0.5 inline-flex items-center gap-1 text-xs font-mono text-primary hover:underline"
                >
                  <Phone className="size-3" />
                  {customer.phone}
                </a>
              )}
            </div>

            <div>
              <div className="text-xs text-muted-foreground">Amount</div>
              <div className="mt-0.5 font-semibold text-foreground tabular-nums">
                {formatMoney(job.quotedAmount, currency)}
              </div>
              {(job.leviesApplied || job.vatApplied) && (
                <div className="text-[11px] text-muted-foreground tabular-nums">
                  Incl. tax {formatMoney(Number(job.taxAmount || 0), currency)}
                </div>
              )}
            </div>

            <div>
              <div className="text-xs text-muted-foreground">Due date</div>
              <div
                className={`mt-0.5 font-medium tabular-nums ${
                  dueState === 'overdue'
                    ? 'text-destructive'
                    : dueState === 'today'
                    ? 'text-amber-700 dark:text-amber-300'
                    : 'text-foreground'
                }`}
              >
                {job.dueDate ? formatDate(job.dueDate) : '—'}
                {dueState === 'overdue' && ' (Overdue)'}
                {dueState === 'today' && ' (Today)'}
              </div>
            </div>

            <div>
              <div className="text-xs text-muted-foreground">Specs</div>
              <div className="mt-0.5 font-medium text-foreground">
                {formatSpecsSummary(job) || '—'}
              </div>
              {job.colors && (
                <div className="text-[11px] text-muted-foreground">{job.colors}</div>
              )}
            </div>

            <div>
              <label className="block space-y-1">
                <span className="text-xs text-muted-foreground">Assigned handler</span>
                <select
                  value={job.assignedEmployeeId || ''}
                  onChange={(e) => onReassignHandler(e.target.value)}
                  className="h-9 w-full rounded-md border border-input bg-background px-2.5 text-sm"
                >
                  <option value="">Unassigned</option>
                  {employees.map((emp) => (
                    <option key={emp.id} value={emp.id}>
                      {emp.fullName}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <div>
              <div className="text-xs text-muted-foreground">Created by</div>
              <div className="mt-2 inline-flex items-center gap-1.5 text-sm text-foreground">
                <UserCheck className="size-3.5 text-muted-foreground" />
                {job.createdByName || 'System'}
              </div>
            </div>
          </div>

          {/* Linked Invoice */}
          {linkedInvoice && (
            <div className="flex items-center justify-between gap-3 rounded-lg border border-border bg-muted/35 p-3.5">
              <div className="space-y-0.5">
                <div className="flex items-center gap-1.5 text-xs font-medium text-foreground">
                  <FileText className="size-3.5 text-primary" />
                  <span className="font-mono">{linkedInvoice.invoiceNumber}</span>
                </div>
                {heldBal > 0.01 && job.status !== 'delivered' && (
                  <p className="text-xs text-amber-700 dark:text-amber-300 tabular-nums">
                    {formatMoney(heldBal, currency)} held from Debtors until delivered.
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={() => onOpenInvoice(linkedInvoice.id)}
                className="text-xs font-semibold text-primary hover:underline whitespace-nowrap cursor-pointer"
              >
                Open invoice →
              </button>
            </div>
          )}

          {/* Pickup & Delivery Fulfillment */}
          <div className="space-y-3 border-t border-border pt-5">
            <h3 className="text-xs font-semibold text-foreground">Pickup &amp; delivery</h3>

            {job.fulfillmentChoice === 'delivery' ? (
              <div className="rounded-lg bg-sky-500/10 p-3.5 space-y-1.5 text-xs text-sky-900 dark:text-sky-200">
                <div className="font-semibold flex items-center gap-1.5">
                  <MapPin className="size-3.5" />
                  Customer requested delivery
                </div>
                {job.deliveryLocation && <div className="text-foreground">{job.deliveryLocation}</div>}
                {job.deliveryLandmark && (
                  <div className="text-muted-foreground">Landmark: {job.deliveryLandmark}</div>
                )}
                {job.deliveryPhone && (
                  <div className="font-mono text-muted-foreground">Tel: {job.deliveryPhone}</div>
                )}
                {typeof job.deliveryFee === 'number' && job.deliveryFee > 0 && (
                  <div className="font-medium tabular-nums">
                    Delivery fee: {formatMoney(job.deliveryFee, currency)}
                  </div>
                )}
                {job.riderName ? (
                  <div className="pt-1.5 mt-1.5 border-t border-sky-500/20 flex items-center gap-1.5 font-semibold">
                    <Bike className="size-3.5" />
                    <span>
                      {job.riderName} ({job.riderPhone})
                    </span>
                  </div>
                ) : (
                  <div className="font-medium text-amber-700 dark:text-amber-300">
                    Waiting for motor rider assignment
                  </div>
                )}
              </div>
            ) : job.fulfillmentChoice === 'pickup' ? (
              <div className="rounded-lg bg-emerald-500/10 p-3 text-xs font-medium text-emerald-800 dark:text-emerald-300 flex items-center gap-2">
                <Store className="size-4" />
                Customer chose Shop Pickup
              </div>
            ) : (
              <p className="text-xs text-muted-foreground">
                {job.status === 'ready'
                  ? 'Pickup link is available below. Customer can choose shop pickup or delivery.'
                  : 'Customer will receive a pickup/delivery link via SMS once moved to Ready.'}
              </p>
            )}

            {job.pickupSmsSentAt && (
              <div className="flex items-center gap-1.5 text-xs text-emerald-700 dark:text-emerald-300">
                <MessageSquare className="size-3.5" />
                Pickup SMS sent {formatDateTime(job.pickupSmsSentAt)}
              </div>
            )}

            {job.parcelReceivedAt && (
              <div className="text-xs text-emerald-700 dark:text-emerald-300">
                Customer confirmed receipt {formatDateTime(job.parcelReceivedAt)}
              </div>
            )}

            {(job.status === 'ready' || job.status === 'delivered') && (
              <div className="grid grid-cols-2 gap-2 pt-1">
                {job.status === 'ready' && (
                  <button
                    type="button"
                    onClick={onAssignRider}
                    className="col-span-2 inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-md border border-sky-500/40 bg-sky-500/10 px-3 text-xs font-semibold text-sky-800 dark:text-sky-200 hover:bg-sky-600 hover:text-white transition-colors cursor-pointer"
                  >
                    <Bike className="size-4" />
                    {job.riderName ? 'Update rider & resend SMS' : 'Assign motor rider & send SMS'}
                  </button>
                )}
                <button
                  type="button"
                  onClick={onCopyLink}
                  className="inline-flex min-h-[36px] items-center justify-center gap-1.5 rounded-md border border-border bg-background px-3 text-xs font-medium hover:bg-secondary cursor-pointer"
                >
                  <Copy className="size-3.5" />
                  Copy pickup link
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={onResendSms}
                  className="inline-flex min-h-[36px] items-center justify-center gap-1.5 rounded-md border border-border bg-background px-3 text-xs font-medium hover:bg-secondary disabled:opacity-50 cursor-pointer"
                >
                  <Send className="size-3.5" />
                  Send pickup SMS
                </button>
              </div>
            )}
          </div>

          {/* Notes */}
          {job.notes && (
            <div className="space-y-1.5 border-t border-border pt-5">
              <h3 className="text-xs font-semibold text-foreground">Notes</h3>
              <p className="text-sm text-muted-foreground whitespace-pre-wrap leading-relaxed">
                {job.notes}
              </p>
            </div>
          )}
        </div>

        {/* Drawer Footer */}
        <div className="flex items-center justify-between gap-2 border-t border-border px-5 py-3.5 bg-muted/20">
          <div className="flex items-center gap-1.5">
            {job.status === 'cancelled' ? (
              <button
                type="button"
                onClick={() => onMoveStage('new')}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-md border border-border bg-background px-3 text-xs font-medium hover:bg-secondary cursor-pointer"
              >
                <RotateCcw className="size-3.5" />
                Reopen job
              </button>
            ) : (
              <button
                type="button"
                onClick={() => onMoveStage('cancelled')}
                className="min-h-[38px] rounded-md border border-border bg-background px-3 text-xs font-medium text-muted-foreground hover:text-destructive hover:border-destructive/40 cursor-pointer"
              >
                Cancel job
              </button>
            )}
            <button
              type="button"
              onClick={onDelete}
              title="Delete job"
              aria-label={`Delete ${job.jobNumber}`}
              className="inline-flex min-h-[38px] w-[38px] items-center justify-center rounded-md border border-border bg-background text-destructive hover:bg-destructive/10 cursor-pointer"
            >
              <Trash2 className="size-4" />
            </button>
          </div>
          <button
            type="button"
            onClick={onEdit}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-md bg-primary px-4 text-xs font-semibold text-primary-foreground hover:opacity-90 cursor-pointer"
          >
            <Pencil className="size-3.5" />
            Edit details
          </button>
        </div>
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Cancelled Jobs List                                                        */
/* -------------------------------------------------------------------------- */

function CancelledJobsList({
  jobs,
  currency,
  onOpen,
  onRestore,
  onDelete,
}: {
  jobs: PrintJob[];
  currency: string;
  onOpen: (job: PrintJob) => void;
  onRestore: (job: PrintJob) => void;
  onDelete: (job: PrintJob) => void;
}) {
  if (jobs.length === 0) {
    return (
      <div className="rounded-lg border border-border bg-card p-10 text-center text-sm text-muted-foreground">
        No cancelled print jobs.
      </div>
    );
  }
  return (
    <div className="rounded-lg border border-border bg-card overflow-x-auto">
      <table className="w-full text-sm">
        <thead className="bg-muted/40 text-xs text-muted-foreground border-b border-border">
          <tr>
            <th className="px-4 py-2.5 text-left font-medium">Job</th>
            <th className="px-4 py-2.5 text-left font-medium">Customer</th>
            <th className="px-4 py-2.5 text-right font-medium">Amount</th>
            <th className="px-4 py-2.5 text-right font-medium">Actions</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-border">
          {jobs.map((job) => (
            <tr key={job.id} className="hover:bg-muted/30">
              <td className="px-4 py-3">
                <button
                  type="button"
                  onClick={() => onOpen(job)}
                  className="text-left hover:text-primary cursor-pointer"
                >
                  <div className="font-medium text-foreground">{job.title}</div>
                  <div className="text-xs font-mono text-muted-foreground">{job.jobNumber}</div>
                </button>
              </td>
              <td className="px-4 py-3 text-xs text-muted-foreground">{job.customerName}</td>
              <td className="px-4 py-3 text-right text-xs tabular-nums">
                {formatMoney(job.quotedAmount, currency)}
              </td>
              <td className="px-4 py-3 text-right whitespace-nowrap">
                <div className="inline-flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => onRestore(job)}
                    className="inline-flex h-8 items-center gap-1 rounded-md border border-border bg-background px-2.5 text-xs font-medium hover:bg-secondary cursor-pointer"
                  >
                    <RotateCcw className="size-3.5" />
                    Reopen
                  </button>
                  <button
                    type="button"
                    onClick={() => onDelete(job)}
                    aria-label={`Delete ${job.jobNumber}`}
                    className="inline-flex size-8 items-center justify-center rounded-md border border-border bg-background text-destructive hover:bg-destructive/10 cursor-pointer"
                  >
                    <Trash2 className="size-3.5" />
                  </button>
                </div>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
