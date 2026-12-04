import React, { useMemo, useState } from 'react';
import {
  Boxes,
  Calculator,
  CheckCircle2,
  Pencil,
  Plus,
  Printer,
  ShoppingCart,
  Smartphone,
  Trash2,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { api } from '../lib/api';
import { formatMoney } from '../lib/format';
import { enqueueOutbox } from '../lib/outbox';
import type { PrintJob, PrintJobStatus, PurchaseOrder, StockItem } from '../types/ggap';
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

const NEXT_STATUS: Partial<Record<PrintJobStatus, PrintJobStatus>> = {
  new: 'designing',
  designing: 'printing',
  printing: 'finishing',
  finishing: 'ready',
  ready: 'delivered',
};

export function PrintJobsPage() {
  const { workspace, activeBusiness, refreshWorkspace, toast } = useApp();
  const bizId = activeBusiness?.id || '';
  const jobs = (workspace?.printJobs || []).filter((j) => j.businessId === bizId);
  const customers = (workspace?.customers || []).filter((c) => c.businessId === bizId);
  const employees = (workspace?.employees || []).filter((e) => e.businessId === bizId);

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [showNew, setShowNew] = useState(false);
  const [editingJob, setEditingJob] = useState<PrintJob | null>(null);
  const [deleteJob, setDeleteJob] = useState<PrintJob | null>(null);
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

  // New Job Form
  const [title, setTitle] = useState('');
  const [customerId, setCustomerId] = useState(customers[0]?.id || '');
  const [empId, setEmpId] = useState(employees[0]?.id || '');
  const [dueDate, setDueDate] = useState(new Date(Date.now() + 3 * 86400000).toISOString().slice(0, 10));
  const [notes, setNotes] = useState('');

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return jobs
      .filter((j) => statusFilter === 'all' || j.status === statusFilter)
      .filter((j) => !q || `${j.jobNumber} ${j.title} ${j.customerName}`.toLowerCase().includes(q));
  }, [jobs, search, statusFilter]);

  const activeJobs = filtered.filter((j) => j.status !== 'delivered' && j.status !== 'cancelled');
  const closedJobs = filtered.filter((j) => j.status === 'delivered' || j.status === 'cancelled');

  async function createJob(e: React.FormEvent) {
    e.preventDefault();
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
        quotedAmount: calculatedQuote,
        dueDate,
        notes,
      });
      setTitle('');
      setNotes('');
      setShowNew(false);
      await refreshWorkspace();
      toast('Print job card created!');
    } catch (err) {
      toast((err as Error).message, 'error');
    }
  }

  async function advanceStatus(job: PrintJob, status: PrintJobStatus) {
    try {
      await api.updatePrintJob(job.id, { status });
      await refreshWorkspace();
      toast(`${job.jobNumber} moved to ${JOB_STATUS_LABELS[status]}.`);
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
        quotedAmount: Number(editingJob.quotedAmount),
        dueDate: editingJob.dueDate,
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

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight flex items-center gap-2">
            <Printer className="size-6 text-primary" />
            Print Jobs
          </h1>
          <p className="text-sm text-muted-foreground">
            Large-format Flexy &amp; SAV press production board and square-foot job pricing.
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

      {/* Live Sqft Pricing Calculator */}
      <div className="rounded-xl border border-primary/20 bg-primary/5 p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 font-semibold text-sm">
            <Calculator className="size-4 text-primary" />
            Large-Format Pricing Calculator
          </div>
          <div className="text-xs text-muted-foreground tabular-nums">
            Flexy: {formatMoney(flexyStd)}/sqft ({formatMoney(flexyDes)} designer) · SAV: {formatMoney(savStd)}/sqft ({formatMoney(savDes)} designer)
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
            <div className="text-[11px] text-muted-foreground">{sqft} sq.ft × {qty}</div>
            <div className="text-base font-bold text-primary tabular-nums">
              {formatMoney(calculatedQuote, activeBusiness?.currency)}
            </div>
          </div>
        </div>
      </div>

      {showNew && (
        <form onSubmit={createJob} className="rounded-xl border border-border bg-card p-5 space-y-4">
          <h2 className="text-base font-semibold">Create Job Card (Uses Calculator Quote: {formatMoney(calculatedQuote)})</h2>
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
                  {c.name}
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
                  Operator: {emp.fullName}
                </option>
              ))}
            </select>
            <input
              type="date"
              value={dueDate}
              onChange={(e) => setDueDate(e.target.value)}
              className="h-10 rounded-md border border-input bg-background px-3 text-sm"
            />
            <input
              placeholder="Finishing notes (eyelets, hem, etc.)"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="h-10 rounded-md border border-input bg-background px-3 text-sm"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setShowNew(false)} className="min-h-[38px] rounded-md border border-border px-4 text-sm cursor-pointer">
              Cancel
            </button>
            <button type="submit" className="min-h-[38px] rounded-md bg-primary px-5 text-sm font-medium text-primary-foreground cursor-pointer">
              Save job card
            </button>
          </div>
        </form>
      )}

      {editingJob && (
        <form onSubmit={saveJobEdit} className="rounded-xl border border-primary/30 bg-primary/5 p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold">Edit job card {editingJob.jobNumber}</h2>
            <button type="button" onClick={() => setEditingJob(null)} className="text-xs text-muted-foreground underline cursor-pointer">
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
            <input
              type="number"
              step="0.01"
              value={editingJob.quotedAmount}
              onChange={(e) => setEditingJob({ ...editingJob, quotedAmount: Number(e.target.value) })}
              className="h-10 rounded-md border border-input bg-background px-3 text-sm tabular-nums"
            />
            <select
              value={editingJob.status}
              onChange={(e) => setEditingJob({ ...editingJob, status: e.target.value as PrintJobStatus })}
              className="h-10 rounded-md border border-input bg-background px-3 text-sm"
            >
              {Object.entries(JOB_STATUS_LABELS).map(([k, lbl]) => (
                <option key={k} value={k}>
                  {lbl}
                </option>
              ))}
            </select>
            <input
              type="date"
              value={editingJob.dueDate}
              onChange={(e) => setEditingJob({ ...editingJob, dueDate: e.target.value })}
              className="h-10 rounded-md border border-input bg-background px-3 text-sm"
            />
            <input
              placeholder="Notes"
              value={editingJob.notes}
              onChange={(e) => setEditingJob({ ...editingJob, notes: e.target.value })}
              className="h-10 rounded-md border border-input bg-background px-3 text-sm sm:col-span-2"
            />
            <button type="submit" disabled={busy} className="h-10 rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground cursor-pointer">
              Save changes
            </button>
          </div>
        </form>
      )}

      <FilterBar
        search={search}
        onSearchChange={setSearch}
        searchPlaceholder="Search job number, title, or customer..."
        filterValue={statusFilter}
        onFilterChange={setStatusFilter}
        filterOptions={[
          { value: 'all', label: 'All stages' },
          ...Object.entries(JOB_STATUS_LABELS).map(([k, lbl]) => ({ value: k, label: lbl })),
        ]}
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
              return (
                <div key={job.id} className="rounded-xl border border-border bg-card p-5 flex flex-col justify-between gap-4">
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="font-mono font-semibold text-muted-foreground">{job.jobNumber}</span>
                      <StatusLabel status={job.status} label={JOB_STATUS_LABELS[job.status]} />
                    </div>
                    <h3 className="text-base font-semibold">{job.title}</h3>
                    <div className="text-sm text-muted-foreground space-y-0.5">
                      <div>Customer: {job.customerName}</div>
                      <div>
                        {job.quantity} pcs · {job.paperSize} · {job.colors}
                      </div>
                      <div>Handled by: {job.assignedEmployeeName}</div>
                      {job.dueDate && <div>Due: {job.dueDate}</div>}
                    </div>
                    <div className="flex items-center justify-between pt-1">
                      <span className="text-base font-semibold tabular-nums">
                        {formatMoney(job.quotedAmount, activeBusiness?.currency)}
                      </span>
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
                  {next && (
                    <button
                      type="button"
                      onClick={() => void advanceStatus(job, next)}
                      className="min-h-[38px] w-full rounded-md border border-primary/30 bg-primary/5 text-xs font-semibold text-primary hover:bg-primary hover:text-primary-foreground transition-colors cursor-pointer"
                    >
                      Move to {JOB_STATUS_LABELS[next]} →
                    </button>
                  )}
                </div>
              );
            })}
          </div>

          {closedJobs.length > 0 && (
            <div className="rounded-xl border border-border bg-card p-5 space-y-3">
              <h2 className="text-base font-semibold">Completed &amp; delivered</h2>
              <div className="divide-y divide-border text-sm">
                {closedJobs.map((j) => (
                  <div key={j.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                    <span className="font-mono text-xs text-muted-foreground">{j.jobNumber}</span>
                    <span className="flex-1 font-medium">{j.title}</span>
                    <StatusLabel status={j.status} label={JOB_STATUS_LABELS[j.status]} />
                  </div>
                ))}
              </div>
            </div>
          )}
        </>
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
    </div>
  );
}

export function StockLevelsPage() {
  const { workspace, activeBusiness, refreshWorkspace, toast } = useApp();
  const bizId = activeBusiness?.id || '';
  const allStock = (workspace?.stockItems || []).filter((s) => s.businessId === bizId);
  const [search, setSearch] = useState('');
  const [stockFilter, setStockFilter] = useState('all');
  const [form, setForm] = useState({ name: '', sku: '', unit: 'roll', quantityOnHand: '2', unitCost: '' });
  const [deleteTarget, setDeleteTarget] = useState<StockItem | null>(null);
  const [busy, setBusy] = useState(false);

  const stock = useMemo(() => {
    const q = search.trim().toLowerCase();
    return allStock
      .filter((s) => stockFilter === 'all' || s.quantityOnHand <= s.reorderLevel)
      .filter((s) => !q || `${s.name} ${s.sku}`.toLowerCase().includes(q));
  }, [allStock, search, stockFilter]);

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
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Stock Levels</h1>
        <p className="text-sm text-muted-foreground">Track printing rolls, eco-solvent ink sets, and paper inventory.</p>
      </div>

      <form onSubmit={addStock} className="rounded-xl border border-border bg-card p-4 grid gap-3 sm:grid-cols-5">
        <input
          required
          placeholder="Material name"
          value={form.name}
          onChange={(e) => setForm({ ...form, name: e.target.value })}
          className="h-10 rounded-md border border-input bg-background px-3 text-sm sm:col-span-2"
        />
        <input
          placeholder="Unit (roll, box, set)"
          value={form.unit}
          onChange={(e) => setForm({ ...form, unit: e.target.value })}
          className="h-10 rounded-md border border-input bg-background px-3 text-sm"
        />
        <input
          type="number"
          placeholder="Unit cost (GHS)"
          value={form.unitCost}
          onChange={(e) => setForm({ ...form, unitCost: e.target.value })}
          className="h-10 rounded-md border border-input bg-background px-3 text-sm tabular-nums"
        />
        <button type="submit" className="h-10 rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground cursor-pointer">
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
                <th className="px-4 py-3 text-left">SKU</th>
                <th className="px-4 py-3 text-left">Material</th>
                <th className="px-4 py-3 text-right">Unit cost</th>
                <th className="px-4 py-3 text-right">On hand</th>
                <th className="px-4 py-3 text-right">Adjust / Delete</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {stock.map((s) => {
                const low = s.quantityOnHand <= s.reorderLevel;
                return (
                  <tr key={s.id}>
                    <td className="px-4 py-3 font-mono text-xs text-muted-foreground">{s.sku}</td>
                    <td className="px-4 py-3 font-medium">
                      {s.name}
                      {low && <span className="ml-2 text-xs font-semibold text-amber-600">· Low stock</span>}
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums">{formatMoney(s.unitCost)}</td>
                    <td className="px-4 py-3 text-right font-semibold tabular-nums">
                      {s.quantityOnHand} {s.unit}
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

export function PurchaseOrdersPage() {
  const { workspace, activeBusiness, navigate, refreshWorkspace, toast } = useApp();
  const bizId = activeBusiness?.id || '';
  const orders = (workspace?.purchaseOrders || []).filter((p) => p.businessId === bizId);
  const [form, setForm] = useState({ supplierName: '', itemsSummary: '', totalAmount: '' });
  const [deletePo, setDeletePo] = useState<PurchaseOrder | null>(null);
  const [busy, setBusy] = useState(false);

  async function createPo(e: React.FormEvent) {
    e.preventDefault();
    try {
      await api.createPurchaseOrder({
        businessId: bizId,
        ...form,
        totalAmount: Number(form.totalAmount || 0),
      });
      setForm({ supplierName: '', itemsSummary: '', totalAmount: '' });
      await refreshWorkspace();
      toast('Purchase order created.');
    } catch (err) {
      toast((err as Error).message, 'error');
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
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Purchase Orders</h1>
        <p className="text-sm text-muted-foreground">Supplier restock orders for production materials.</p>
      </div>
      <form onSubmit={createPo} className="rounded-xl border border-border bg-card p-4 grid gap-3 sm:grid-cols-4">
        <input
          required
          placeholder="Supplier name"
          value={form.supplierName}
          onChange={(e) => setForm({ ...form, supplierName: e.target.value })}
          className="h-10 rounded-md border border-input bg-background px-3 text-sm"
        />
        <input
          required
          placeholder="Items summary"
          value={form.itemsSummary}
          onChange={(e) => setForm({ ...form, itemsSummary: e.target.value })}
          className="h-10 rounded-md border border-input bg-background px-3 text-sm"
        />
        <input
          required
          type="number"
          placeholder="Total (GHS)"
          value={form.totalAmount}
          onChange={(e) => setForm({ ...form, totalAmount: e.target.value })}
          className="h-10 rounded-md border border-input bg-background px-3 text-sm tabular-nums"
        />
        <button type="submit" className="h-10 rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground cursor-pointer">
          Create PO
        </button>
      </form>
      {orders.length === 0 ? (
        <EmptyState
          icon={ShoppingCart}
          title="No purchase orders yet"
          description="Create a restock order above when ordering ink, paper, or consumables from suppliers."
        />
      ) : (
        <div className="rounded-xl border border-border bg-card overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-muted/50 text-xs text-muted-foreground">
              <tr>
                <th className="px-4 py-3 text-left">PO #</th>
                <th className="px-4 py-3 text-left">Supplier</th>
                <th className="px-4 py-3 text-left">Summary</th>
                <th className="px-4 py-3 text-left">Date</th>
                <th className="px-4 py-3 text-right">Total</th>
                <th className="px-4 py-3 text-left">Status</th>
                <th className="px-4 py-3 text-right">Action</th>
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
                  <td className="px-4 py-3">{po.supplierName}</td>
                  <td className="px-4 py-3 text-muted-foreground">{po.itemsSummary}</td>
                  <td className="px-4 py-3 text-muted-foreground">{po.orderDate}</td>
                  <td className="px-4 py-3 text-right font-semibold tabular-nums">{formatMoney(po.totalAmount)}</td>
                  <td className="px-4 py-3">
                    <StatusLabel status={po.status} />
                  </td>
                  <td className="px-4 py-3 text-right whitespace-nowrap space-x-2">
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
    </div>
  );
}

export function PurchaseOrderDetailPage({ poId }: { poId: string }) {
  const { workspace, navigate, refreshWorkspace, toast } = useApp();
  const po = workspace?.purchaseOrders.find((p) => p.id === poId);

  if (!po) {
    return (
      <div className="rounded-xl border border-border bg-card p-8 text-center text-sm text-muted-foreground">
        Purchase order not found.
      </div>
    );
  }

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
      <button
        type="button"
        onClick={() => navigate('/inventory/purchases')}
        className="text-sm text-muted-foreground hover:text-foreground cursor-pointer"
      >
        ← Back to Purchase Orders
      </button>
      <div className="rounded-xl border border-border bg-card p-6 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-border pb-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-primary">Purchase Order</p>
            <h1 className="text-2xl font-semibold font-mono">{po.poNumber}</h1>
            <p className="text-sm text-muted-foreground">Supplier: {po.supplierName}</p>
          </div>
          <div className="text-right text-sm">
            <div>Order Date: {po.orderDate}</div>
            <div className="font-semibold capitalize text-primary">Status: {po.status}</div>
          </div>
        </div>
        <div className="text-sm">
          <div className="text-xs text-muted-foreground">Items Ordered</div>
          <p className="mt-1 font-medium">{po.itemsSummary}</p>
        </div>
        <div className="flex items-center justify-between border-t border-border pt-4">
          <span className="font-semibold">Total Order Amount</span>
          <span className="text-xl font-bold tabular-nums text-primary">{formatMoney(po.totalAmount)}</span>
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
    </div>
  );
}

export function MomoBalancesPage() {
  const { workspace, activeBusiness, refreshWorkspace, toast } = useApp();
  const bizId = activeBusiness?.id || '';
  const records = (workspace?.momoBalances || []).filter((m) => m.businessId === bizId);
  const [form, setForm] = useState({
    network: 'MTN MoMo',
    openingCash: '',
    openingFloat: '',
    closingCash: '',
    closingFloat: '',
    commissionEarned: '',
  });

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

      <form onSubmit={save} className="rounded-xl border border-border bg-card p-5 grid gap-3 sm:grid-cols-3 lg:grid-cols-6 items-end">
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
        <button type="submit" className="h-10 rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground cursor-pointer">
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
