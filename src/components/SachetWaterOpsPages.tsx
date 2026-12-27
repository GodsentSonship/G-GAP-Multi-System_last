import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownRight,
  ArrowUpRight,
  Boxes,
  CheckCircle2,
  ClipboardCheck,
  Factory,
  Plus,
  Printer,
  Save,
  Search,
  Trash2,
  X,
  XCircle,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { api } from '../lib/api';
import { formatDateTime, formatMoney } from '../lib/format';
import {
  WATER_BATCH_STATUSES,
  buildDefaultWaterSettings,
  canSetWaterSellingPrice,
} from '../lib/sachetWaterConfig';
import type {
  WaterBatchStatus,
  WaterInventoryTxType,
  WaterProductionBatch,
} from '../types/ggap';

function statusMeta(status: WaterBatchStatus) {
  return (
    WATER_BATCH_STATUSES.find((s) => s.key === status) || {
      key: status,
      label: status,
      tone: 'text-muted-foreground',
    }
  );
}

function canApproveBatch(role?: string) {
  return role === 'ceo' || role === 'business_manager' || role === 'supervisor';
}

const TX_TYPE_LABELS: Record<WaterInventoryTxType, string> = {
  opening: 'Opening Stock',
  purchase: 'Stock Purchase',
  receipt: 'Stock Receipt',
  production_consumption: 'Issued to Production',
  production_approved: 'Approved Production',
  sale_deduction: 'Sales Deduction',
  return_restock: 'Saleable Return',
  damaged: 'Damaged Material',
  expired: 'Expired Material',
  supplier_return: 'Supplier Return',
  adjustment: 'Authorised Adjustment',
  stock_count: 'Physical Stock Count',
};

interface ConsumptionDraft {
  stockItemId: string;
  plannedQty: string;
  actualQty: string;
}

export function WaterProductionPage() {
  const { activeBusiness, workspace, refreshWorkspace, toast, user, navigate } = useApp();
  const businessId = activeBusiness?.id || '';
  const canApprove = canApproveBatch(user?.role);

  const products = useMemo(
    () => (workspace?.waterProducts || []).filter((p) => p.businessId === businessId),
    [workspace?.waterProducts, businessId]
  );
  const stockItems = useMemo(
    () => (workspace?.stockItems || []).filter((s) => s.businessId === businessId),
    [workspace?.stockItems, businessId]
  );
  const assets = useMemo(
    () => (workspace?.assets || []).filter((a) => a.businessId === businessId),
    [workspace?.assets, businessId]
  );
  const employees = useMemo(
    () => (workspace?.employees || []).filter((e) => e.businessId === businessId),
    [workspace?.employees, businessId]
  );
  const settings = useMemo(() => {
    const found = (workspace?.waterSettings || []).find((s) => s.businessId === businessId);
    return found || buildDefaultWaterSettings(businessId);
  }, [workspace?.waterSettings, businessId]);
  const batches = useMemo(
    () =>
      (workspace?.waterProductionBatches || [])
        .filter((b) => b.businessId === businessId)
        .sort((a, b) => (b.productionDate || b.createdAt).localeCompare(a.productionDate || a.createdAt)),
    [workspace?.waterProductionBatches, businessId]
  );

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [planOpen, setPlanOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [recordingBatch, setRecordingBatch] = useState<WaterProductionBatch | null>(null);
  const [detailBatch, setDetailBatch] = useState<WaterProductionBatch | null>(null);

  const defaultProd = products.find((p) => p.isDefault) || products[0];

  const [planForm, setPlanForm] = useState({
    productionDate: new Date().toISOString().slice(0, 10),
    productId: '',
    plannedBags: '300',
    machineName: '',
    operatorName: '',
    supervisorName: '',
    shift: '',
    expectedDurationMins: '',
    filmBatchCode: '',
    notes: '',
  });

  const [recForm, setRecForm] = useState({
    actualBags: '',
    damagedBags: '0',
    rejectedSachets: '0',
    startTime: '',
    endTime: '',
    downtimeMins: '0',
    downtimeReason: '',
    filmBatchCode: '',
    filmConsumed: '',
    waterConsumedLitres: '',
    electricityKwh: '',
    directLabourCost: '0',
    electricityCost: '0',
    fuelCost: '0',
    maintenanceCost: '0',
    otherOverheadCost: '0',
    operatorComments: '',
    status: 'in_progress' as WaterBatchStatus,
    consumptionLines: [] as ConsumptionDraft[],
  });

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return batches.filter((b) => {
      if (statusFilter !== 'all' && b.status !== statusFilter) return false;
      if (!q) return true;
      return `${b.batchNumber} ${b.productName} ${b.operatorName || ''} ${b.machineName || ''} ${b.shift}`
        .toLowerCase()
        .includes(q);
    });
  }, [batches, search, statusFilter]);

  const totals = useMemo(() => {
    return {
      totalBatches: batches.length,
      inProgress: batches.filter((b) => b.status === 'in_progress' || b.status === 'paused').length,
      approvedBags: batches.reduce((s, b) => s + Number(b.approvedBags || 0), 0),
      totalCost: batches.reduce((s, b) => s + Number(b.totalBatchCost || 0), 0),
    };
  }, [batches]);

  function openPlanModal() {
    setPlanForm({
      productionDate: new Date().toISOString().slice(0, 10),
      productId: defaultProd?.id || '',
      plannedBags: String(settings.dailyProductionTargetBags || 300),
      machineName: assets[0]?.name || '',
      operatorName: '',
      supervisorName: '',
      shift: settings.shifts[0] || 'Morning Shift',
      expectedDurationMins: '',
      filmBatchCode: '',
      notes: '',
    });
    setPlanOpen(true);
  }

  function openRecordModal(b: WaterProductionBatch) {
    setRecordingBatch(b);
    setRecForm({
      actualBags: b.actualBags > 0 ? String(b.actualBags) : String(b.plannedBags),
      damagedBags: String(b.damagedBags || 0),
      rejectedSachets: String(b.rejectedSachets || 0),
      startTime: b.startTime || '',
      endTime: b.endTime || '',
      downtimeMins: String(b.downtimeMins || 0),
      downtimeReason: b.downtimeReason || '',
      filmBatchCode: b.filmBatchCode || '',
      filmConsumed: b.filmConsumed !== undefined ? String(b.filmConsumed) : '',
      waterConsumedLitres: b.waterConsumedLitres !== undefined ? String(b.waterConsumedLitres) : '',
      electricityKwh: b.electricityKwh !== undefined ? String(b.electricityKwh) : '',
      directLabourCost: String(b.directLabourCost || 0),
      electricityCost: String(b.electricityCost || 0),
      fuelCost: String(b.fuelCost || 0),
      maintenanceCost: String(b.maintenanceCost || 0),
      otherOverheadCost: String(b.otherOverheadCost || 0),
      operatorComments: b.operatorComments || '',
      status: b.status,
      consumptionLines: (b.consumptionLines || []).map((l) => ({
        stockItemId: l.stockItemId,
        plannedQty: l.plannedQty !== undefined ? String(l.plannedQty) : '',
        actualQty: String(l.actualQty || 0),
      })),
    });
  }

  async function submitPlan(e: React.FormEvent) {
    e.preventDefault();
    if (!businessId) return;
    setSaving(true);
    try {
      const selectedProd = products.find((p) => p.id === planForm.productId);
      const created = await api.createWaterBatch({
        businessId,
        productionDate: planForm.productionDate,
        productId: selectedProd?.id || '',
        productName: selectedProd?.name || settings.defaultProductName,
        sachetSizeMl: selectedProd?.sachetSizeMl || settings.defaultSachetSizeMl,
        sachetsPerBag: selectedProd?.sachetsPerBag || settings.defaultSachetsPerBag,
        plannedBags: Number(planForm.plannedBags || 0),
        machineName: planForm.machineName,
        operatorName: planForm.operatorName,
        supervisorName: planForm.supervisorName,
        shift: planForm.shift,
        expectedDurationMins: planForm.expectedDurationMins ? Number(planForm.expectedDurationMins) : undefined,
        filmBatchCode: planForm.filmBatchCode,
        notes: planForm.notes,
      });
      toast(`Batch ${created.batchNumber} planned.`);
      setPlanOpen(false);
      await refreshWorkspace();
    } catch (err) {
      toast((err as Error).message || 'Could not create production plan.', 'error');
    } finally {
      setSaving(false);
    }
  }

  async function submitRecord(e: React.FormEvent) {
    e.preventDefault();
    if (!recordingBatch) return;
    setSaving(true);
    try {
      await api.updateWaterBatch(recordingBatch.id, {
        actualBags: Number(recForm.actualBags || 0),
        damagedBags: Number(recForm.damagedBags || 0),
        rejectedSachets: Number(recForm.rejectedSachets || 0),
        startTime: recForm.startTime,
        endTime: recForm.endTime,
        downtimeMins: Number(recForm.downtimeMins || 0),
        downtimeReason: recForm.downtimeReason,
        filmBatchCode: recForm.filmBatchCode,
        filmConsumed: recForm.filmConsumed === '' ? null : Number(recForm.filmConsumed),
        waterConsumedLitres: recForm.waterConsumedLitres === '' ? null : Number(recForm.waterConsumedLitres),
        electricityKwh: recForm.electricityKwh === '' ? null : Number(recForm.electricityKwh),
        directLabourCost: Number(recForm.directLabourCost || 0),
        electricityCost: Number(recForm.electricityCost || 0),
        fuelCost: Number(recForm.fuelCost || 0),
        maintenanceCost: Number(recForm.maintenanceCost || 0),
        otherOverheadCost: Number(recForm.otherOverheadCost || 0),
        operatorComments: recForm.operatorComments,
        status: recForm.status,
        consumptionLines: recForm.consumptionLines
          .filter((l) => l.stockItemId)
          .map((l) => ({
            stockItemId: l.stockItemId,
            plannedQty: l.plannedQty === '' ? undefined : Number(l.plannedQty),
            actualQty: Number(l.actualQty || 0),
          })),
      });
      toast(`Batch ${recordingBatch.batchNumber} updated.`);
      setRecordingBatch(null);
      await refreshWorkspace();
    } catch (err) {
      toast((err as Error).message || 'Could not update batch.', 'error');
    } finally {
      setSaving(false);
    }
  }

  async function quickStatus(b: WaterProductionBatch, nextStatus: WaterBatchStatus) {
    try {
      await api.updateWaterBatch(b.id, { status: nextStatus });
      toast(
        nextStatus === 'approved'
          ? `Batch ${b.batchNumber} approved and ${b.approvedBags} bags added to finished goods.`
          : `Batch ${b.batchNumber} moved to ${statusMeta(nextStatus).label}.`
      );
      await refreshWorkspace();
      if (detailBatch?.id === b.id) setDetailBatch(null);
    } catch (err) {
      toast((err as Error).message || 'Could not update batch status.', 'error');
    }
  }

  const liveActualBags = Number(recForm.actualBags || 0);
  const liveDamaged = Number(recForm.damagedBags || 0);
  const liveApproved = Math.max(0, liveActualBags - liveDamaged);
  const liveSpb = recordingBatch?.sachetsPerBag || 30;
  const livePlanned = recordingBatch?.plannedBags || 0;
  const liveEff = livePlanned > 0 ? Math.round((liveActualBags / livePlanned) * 1000) / 10 : 0;
  const liveMatCost = recForm.consumptionLines.reduce((sum, l) => {
    const item = stockItems.find((s) => s.id === l.stockItemId);
    return sum + Number(l.actualQty || 0) * Number(item?.unitCost || 0);
  }, 0);
  const liveTotalCost =
    liveMatCost +
    Number(recForm.directLabourCost || 0) +
    Number(recForm.electricityCost || 0) +
    Number(recForm.fuelCost || 0) +
    Number(recForm.maintenanceCost || 0) +
    Number(recForm.otherOverheadCost || 0);

  if (!activeBusiness) {
    return (
      <div className="rounded-xl border border-border bg-card p-6 text-sm text-muted-foreground">
        Select a Sachet Water business unit to manage production.
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="flex items-center gap-2 text-xl font-bold text-foreground">
            <Factory className="h-5 w-5 text-sky-600 dark:text-sky-400" />
            Production Management
          </h1>
          <p className="text-xs text-muted-foreground">
            Batch planning, output recording, automatic raw material consumption, and approval-only
            transfer into finished goods.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => navigate('/water/quality')}
            className="rounded-lg border border-border bg-card px-3 py-2 text-xs font-medium hover:bg-muted cursor-pointer"
          >
            Quality Control
          </button>
          <button
            type="button"
            onClick={openPlanModal}
            className="inline-flex items-center gap-1.5 rounded-lg bg-sky-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-sky-700 cursor-pointer"
          >
            <Plus className="h-3.5 w-3.5" />
            Plan Production Batch
          </button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rounded-lg border border-border bg-card p-3.5">
          <div className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">Total Batches</div>
          <div className="mt-1 text-lg font-bold tabular-nums">{totals.totalBatches}</div>
        </div>
        <div className="rounded-lg border border-border bg-card p-3.5">
          <div className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">Active / Paused</div>
          <div className="mt-1 text-lg font-bold tabular-nums text-sky-700 dark:text-sky-300">{totals.inProgress}</div>
        </div>
        <div className="rounded-lg border border-border bg-card p-3.5">
          <div className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">Approved Saleable Bags</div>
          <div className="mt-1 text-lg font-bold tabular-nums text-emerald-700 dark:text-emerald-400">
            {totals.approvedBags.toLocaleString()}
          </div>
        </div>
        <div className="rounded-lg border border-border bg-card p-3.5">
          <div className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">Total Production Cost</div>
          <div className="mt-1 text-lg font-bold tabular-nums">{formatMoney(totals.totalCost)}</div>
        </div>
      </div>

      {/* Filter Bar */}
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative flex-1 max-w-sm">
          <Search className="pointer-events-none absolute left-3 top-2.5 h-3.5 w-3.5 text-muted-foreground" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search batch #, product, operator, machine..."
            className="h-9 w-full rounded-lg border border-input bg-card pl-8 pr-3 text-xs"
          />
        </div>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="h-9 rounded-lg border border-input bg-card px-3 text-xs"
        >
          <option value="all">All Statuses</option>
          {WATER_BATCH_STATUSES.map((s) => (
            <option key={s.key} value={s.key}>
              {s.label}
            </option>
          ))}
        </select>
      </div>

      {/* Batches Table */}
      <div className="rounded-xl border border-border bg-card overflow-hidden">
        {filtered.length === 0 ? (
          <div className="p-8 text-center text-xs text-muted-foreground">
            {batches.length === 0
              ? 'No production batches planned yet. Click Plan Production Batch to start.'
              : 'No batches match your current filter.'}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-border bg-muted/40 text-muted-foreground">
                  <th className="px-4 py-2.5 font-medium">Batch # / Date</th>
                  <th className="px-3 py-2.5 font-medium">Product / Shift</th>
                  <th className="px-3 py-2.5 text-right font-medium">Planned</th>
                  <th className="px-3 py-2.5 text-right font-medium">Actual / Damaged</th>
                  <th className="px-3 py-2.5 text-right font-medium">Approved</th>
                  <th className="px-3 py-2.5 text-right font-medium">Efficiency</th>
                  <th className="px-3 py-2.5 text-right font-medium">Cost / Bag</th>
                  <th className="px-3 py-2.5 font-medium">Status</th>
                  <th className="px-4 py-2.5 text-right font-medium">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/70">
                {filtered.map((b) => {
                  const sm = statusMeta(b.status);
                  const eff = b.plannedBags > 0 ? Math.round((b.actualBags / b.plannedBags) * 1000) / 10 : 0;
                  const isFinal = b.status === 'approved' || b.status === 'rejected';
                  return (
                    <tr key={b.id} className="hover:bg-muted/20">
                      <td className="px-4 py-2.5">
                        <button
                          type="button"
                          onClick={() => setDetailBatch(b)}
                          className="font-semibold text-sky-700 hover:underline dark:text-sky-300 cursor-pointer"
                        >
                          {b.batchNumber}
                        </button>
                        <div className="text-[11px] text-muted-foreground">{b.productionDate}</div>
                      </td>
                      <td className="px-3 py-2.5">
                        <div className="font-medium text-foreground">{b.productName}</div>
                        <div className="text-[11px] text-muted-foreground">
                          {b.shift}
                          {b.operatorName ? ` · ${b.operatorName}` : ''}
                        </div>
                      </td>
                      <td className="px-3 py-2.5 text-right tabular-nums">
                        {b.plannedBags.toLocaleString()}
                        <div className="text-[11px] text-muted-foreground">
                          {b.plannedSachets.toLocaleString()} sch
                        </div>
                      </td>
                      <td className="px-3 py-2.5 text-right tabular-nums">
                        <span className="font-semibold">{b.actualBags.toLocaleString()}</span>
                        {b.damagedBags > 0 && (
                          <div className="text-[11px] text-rose-600 dark:text-rose-400">
                            -{b.damagedBags} dmg
                          </div>
                        )}
                      </td>
                      <td className="px-3 py-2.5 text-right tabular-nums font-semibold text-emerald-700 dark:text-emerald-400">
                        {b.approvedBags.toLocaleString()}
                      </td>
                      <td className="px-3 py-2.5 text-right tabular-nums">{eff.toFixed(1)}%</td>
                      <td className="px-3 py-2.5 text-right tabular-nums">
                        {b.costPerBag > 0 ? formatMoney(b.costPerBag) : '—'}
                      </td>
                      <td className="px-3 py-2.5">
                        <span className={`font-semibold ${sm.tone}`}>{sm.label}</span>
                        {b.transferredToFinishedGoods && (
                          <div className="text-[10px] text-emerald-700 dark:text-emerald-400">In Stock</div>
                        )}
                      </td>
                      <td className="px-4 py-2.5 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          {!isFinal && (
                            <button
                              type="button"
                              onClick={() => openRecordModal(b)}
                              className="rounded-md border border-border px-2 py-1 text-[11px] font-medium hover:bg-muted cursor-pointer"
                            >
                              Record
                            </button>
                          )}
                          {!isFinal && canApprove && b.actualBags > 0 && (
                            <button
                              type="button"
                              onClick={() => quickStatus(b, 'approved')}
                              className="rounded-md bg-emerald-600 px-2 py-1 text-[11px] font-semibold text-white hover:bg-emerald-700 cursor-pointer"
                            >
                              Approve
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => setDetailBatch(b)}
                            className="rounded-md border border-border px-2 py-1 text-[11px] font-medium hover:bg-muted cursor-pointer"
                          >
                            View
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Plan New Batch Modal */}
      {planOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <form
            onSubmit={submitPlan}
            className="w-full max-w-lg rounded-xl border border-border bg-card p-5 shadow-lg space-y-4 max-h-[90vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between border-b border-border pb-3">
              <h3 className="text-sm font-bold text-foreground">Plan Production Batch</h3>
              <button
                type="button"
                onClick={() => setPlanOpen(false)}
                className="rounded p-1 text-muted-foreground hover:bg-muted cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            {products.length === 0 && (
              <div className="rounded-lg border border-amber-300 bg-amber-50 p-2.5 text-xs text-amber-800 dark:border-amber-800 dark:bg-amber-950/30 dark:text-amber-300">
                Tip: Configure your default water product in{' '}
                <button
                  type="button"
                  onClick={() => navigate('/water/settings')}
                  className="underline font-semibold cursor-pointer"
                >
                  Water Settings
                </button>{' '}
                so approved batches transfer straight into finished goods.
              </div>
            )}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 text-xs">
              <label className="space-y-1">
                <span className="font-medium">Production Date</span>
                <input
                  type="date"
                  required
                  value={planForm.productionDate}
                  onChange={(e) => setPlanForm((f) => ({ ...f, productionDate: e.target.value }))}
                  className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm"
                />
              </label>
              <label className="space-y-1">
                <span className="font-medium">Planned Bags</span>
                <input
                  type="number"
                  min={1}
                  required
                  value={planForm.plannedBags}
                  onChange={(e) => setPlanForm((f) => ({ ...f, plannedBags: e.target.value }))}
                  className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm tabular-nums"
                />
              </label>
              <label className="sm:col-span-2 space-y-1">
                <span className="font-medium">Water Product</span>
                <select
                  value={planForm.productId}
                  onChange={(e) => setPlanForm((f) => ({ ...f, productId: e.target.value }))}
                  className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm"
                >
                  {products.length === 0 && (
                    <option value="">
                      {settings.defaultProductName} ({settings.defaultSachetsPerBag}/bag)
                    </option>
                  )}
                  {products.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} ({p.sachetSizeMl}ml · {p.sachetsPerBag} sachets/bag)
                    </option>
                  ))}
                </select>
              </label>
              <label className="space-y-1">
                <span className="font-medium">Assigned Machine</span>
                <input
                  list="water-machines-list"
                  value={planForm.machineName}
                  onChange={(e) => setPlanForm((f) => ({ ...f, machineName: e.target.value }))}
                  placeholder="Sachet machine #1"
                  className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm"
                />
                <datalist id="water-machines-list">
                  {assets.map((a) => (
                    <option key={a.id} value={a.name} />
                  ))}
                </datalist>
              </label>
              <label className="space-y-1">
                <span className="font-medium">Shift</span>
                <select
                  value={planForm.shift}
                  onChange={(e) => setPlanForm((f) => ({ ...f, shift: e.target.value }))}
                  className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm"
                >
                  {settings.shifts.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
              </label>
              <label className="space-y-1">
                <span className="font-medium">Operator</span>
                <input
                  list="water-staff-list"
                  value={planForm.operatorName}
                  onChange={(e) => setPlanForm((f) => ({ ...f, operatorName: e.target.value }))}
                  placeholder="Operator name"
                  className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm"
                />
              </label>
              <label className="space-y-1">
                <span className="font-medium">Supervisor</span>
                <input
                  list="water-staff-list"
                  value={planForm.supervisorName}
                  onChange={(e) => setPlanForm((f) => ({ ...f, supervisorName: e.target.value }))}
                  placeholder="Supervisor name"
                  className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm"
                />
              </label>
              <datalist id="water-staff-list">
                {employees.map((e) => (
                  <option key={e.id} value={e.fullName} />
                ))}
              </datalist>
              <label className="space-y-1">
                <span className="font-medium">Packaging Film Batch Code</span>
                <input
                  value={planForm.filmBatchCode}
                  onChange={(e) => setPlanForm((f) => ({ ...f, filmBatchCode: e.target.value }))}
                  placeholder="Optional batch code"
                  className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm"
                />
              </label>
              <label className="space-y-1">
                <span className="font-medium">Expected Duration (mins)</span>
                <input
                  type="number"
                  min={0}
                  value={planForm.expectedDurationMins}
                  onChange={(e) => setPlanForm((f) => ({ ...f, expectedDurationMins: e.target.value }))}
                  placeholder="Optional"
                  className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm tabular-nums"
                />
              </label>
              <label className="sm:col-span-2 space-y-1">
                <span className="font-medium">Production Notes</span>
                <textarea
                  rows={2}
                  value={planForm.notes}
                  onChange={(e) => setPlanForm((f) => ({ ...f, notes: e.target.value }))}
                  className="w-full rounded-md border border-input bg-background p-2.5 text-sm"
                />
              </label>
            </div>
            <div className="flex justify-end gap-2 border-t border-border pt-3">
              <button
                type="button"
                onClick={() => setPlanOpen(false)}
                className="rounded-lg border border-border px-3.5 py-2 text-xs font-medium hover:bg-muted cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="inline-flex items-center gap-1.5 rounded-lg bg-sky-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-sky-700 disabled:opacity-60 cursor-pointer"
              >
                <Save className="h-3.5 w-3.5" />
                {saving ? 'Creating...' : 'Create Batch Plan'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Record Production Output & Costs Modal */}
      {recordingBatch && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <form
            onSubmit={submitRecord}
            className="w-full max-w-2xl rounded-xl border border-border bg-card p-5 shadow-lg space-y-4 max-h-[92vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between border-b border-border pb-3">
              <div>
                <h3 className="text-sm font-bold text-foreground">
                  Record Output — {recordingBatch.batchNumber}
                </h3>
                <p className="text-xs text-muted-foreground">
                  {recordingBatch.productName} · Planned {recordingBatch.plannedBags} bags (
                  {recordingBatch.sachetsPerBag} sachets/bag)
                </p>
              </div>
              <button
                type="button"
                onClick={() => setRecordingBatch(null)}
                className="rounded p-1 text-muted-foreground hover:bg-muted cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Live Calculations Banner */}
            <div className="grid grid-cols-2 gap-2 rounded-lg border border-sky-200 bg-sky-50/70 p-3 text-xs dark:border-sky-900/60 dark:bg-sky-950/30 sm:grid-cols-4">
              <div>
                <div className="text-[10px] uppercase text-muted-foreground">Total Sachets</div>
                <div className="font-bold tabular-nums">{(liveActualBags * liveSpb).toLocaleString()}</div>
              </div>
              <div>
                <div className="text-[10px] uppercase text-muted-foreground">Variance / Eff.</div>
                <div className="font-bold tabular-nums">
                  {liveActualBags - livePlanned >= 0 ? '+' : ''}
                  {liveActualBags - livePlanned} ({liveEff}%)
                </div>
              </div>
              <div>
                <div className="text-[10px] uppercase text-muted-foreground">Saleable Bags</div>
                <div className="font-bold tabular-nums text-emerald-700 dark:text-emerald-400">
                  {liveApproved.toLocaleString()}
                </div>
              </div>
              <div>
                <div className="text-[10px] uppercase text-muted-foreground">Est. Cost / Bag</div>
                <div className="font-bold tabular-nums">
                  {liveApproved > 0 ? formatMoney(liveTotalCost / liveApproved) : '—'}
                </div>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 text-xs">
              <label className="space-y-1">
                <span className="font-medium">Actual Bags</span>
                <input
                  type="number"
                  min={0}
                  value={recForm.actualBags}
                  onChange={(e) => setRecForm((f) => ({ ...f, actualBags: e.target.value }))}
                  className="h-9 w-full rounded-md border border-input bg-background px-2.5 text-sm tabular-nums"
                />
              </label>
              <label className="space-y-1">
                <span className="font-medium">Damaged Bags</span>
                <input
                  type="number"
                  min={0}
                  value={recForm.damagedBags}
                  onChange={(e) => setRecForm((f) => ({ ...f, damagedBags: e.target.value }))}
                  className="h-9 w-full rounded-md border border-input bg-background px-2.5 text-sm tabular-nums"
                />
              </label>
              <label className="space-y-1">
                <span className="font-medium">Rejected Sachets</span>
                <input
                  type="number"
                  min={0}
                  value={recForm.rejectedSachets}
                  onChange={(e) => setRecForm((f) => ({ ...f, rejectedSachets: e.target.value }))}
                  className="h-9 w-full rounded-md border border-input bg-background px-2.5 text-sm tabular-nums"
                />
              </label>
              <label className="space-y-1">
                <span className="font-medium">Batch Status</span>
                <select
                  value={recForm.status}
                  onChange={(e) => setRecForm((f) => ({ ...f, status: e.target.value as WaterBatchStatus }))}
                  className="h-9 w-full rounded-md border border-input bg-background px-2 text-xs"
                >
                  {WATER_BATCH_STATUSES.filter((s) =>
                    canApprove ? true : s.key !== 'approved' && s.key !== 'rejected'
                  ).map((s) => (
                    <option key={s.key} value={s.key}>
                      {s.label}
                    </option>
                  ))}
                </select>
              </label>
              <label className="space-y-1">
                <span className="font-medium">Start Time</span>
                <input
                  type="time"
                  value={recForm.startTime}
                  onChange={(e) => setRecForm((f) => ({ ...f, startTime: e.target.value }))}
                  className="h-9 w-full rounded-md border border-input bg-background px-2.5 text-sm"
                />
              </label>
              <label className="space-y-1">
                <span className="font-medium">End Time</span>
                <input
                  type="time"
                  value={recForm.endTime}
                  onChange={(e) => setRecForm((f) => ({ ...f, endTime: e.target.value }))}
                  className="h-9 w-full rounded-md border border-input bg-background px-2.5 text-sm"
                />
              </label>
              <label className="space-y-1">
                <span className="font-medium">Downtime (mins)</span>
                <input
                  type="number"
                  min={0}
                  value={recForm.downtimeMins}
                  onChange={(e) => setRecForm((f) => ({ ...f, downtimeMins: e.target.value }))}
                  className="h-9 w-full rounded-md border border-input bg-background px-2.5 text-sm tabular-nums"
                />
              </label>
              <label className="space-y-1">
                <span className="font-medium">Film Batch Code</span>
                <input
                  value={recForm.filmBatchCode}
                  onChange={(e) => setRecForm((f) => ({ ...f, filmBatchCode: e.target.value }))}
                  className="h-9 w-full rounded-md border border-input bg-background px-2.5 text-sm"
                />
              </label>
            </div>

            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 text-xs">
              <label className="space-y-1">
                <span className="font-medium">Water Consumed (L)</span>
                <input
                  type="number"
                  min={0}
                  step="0.1"
                  value={recForm.waterConsumedLitres}
                  onChange={(e) => setRecForm((f) => ({ ...f, waterConsumedLitres: e.target.value }))}
                  className="h-9 w-full rounded-md border border-input bg-background px-2.5 text-sm tabular-nums"
                />
              </label>
              <label className="space-y-1">
                <span className="font-medium">Electricity (kWh)</span>
                <input
                  type="number"
                  min={0}
                  step="0.1"
                  value={recForm.electricityKwh}
                  onChange={(e) => setRecForm((f) => ({ ...f, electricityKwh: e.target.value }))}
                  className="h-9 w-full rounded-md border border-input bg-background px-2.5 text-sm tabular-nums"
                />
              </label>
              <label className="space-y-1">
                <span className="font-medium">Downtime Reason</span>
                <input
                  value={recForm.downtimeReason}
                  onChange={(e) => setRecForm((f) => ({ ...f, downtimeReason: e.target.value }))}
                  placeholder="Optional"
                  className="h-9 w-full rounded-md border border-input bg-background px-2.5 text-sm"
                />
              </label>
            </div>

            {/* Raw Material Consumption Lines */}
            <div className="space-y-2 rounded-lg border border-border p-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-foreground">
                  Raw Materials Consumed (Auto-deducted on Complete / Approval)
                </span>
                {!recordingBatch.consumptionDeducted && (
                  <button
                    type="button"
                    onClick={() =>
                      setRecForm((f) => ({
                        ...f,
                        consumptionLines: [
                          ...f.consumptionLines,
                          { stockItemId: stockItems[0]?.id || '', plannedQty: '', actualQty: '' },
                        ],
                      }))
                    }
                    className="inline-flex items-center gap-1 rounded-md border border-border px-2 py-1 text-[11px] font-medium hover:bg-muted cursor-pointer"
                  >
                    <Plus className="h-3 w-3" /> Add Material
                  </button>
                )}
              </div>
              {recordingBatch.consumptionDeducted ? (
                <div className="text-xs text-emerald-700 dark:text-emerald-400">
                  Raw materials for this batch have already been deducted from inventory.
                </div>
              ) : recForm.consumptionLines.length === 0 ? (
                <div className="text-xs text-muted-foreground">
                  Add packaging film, outer bags, or treatment chemicals used in this batch.
                </div>
              ) : (
                <div className="space-y-2">
                  {recForm.consumptionLines.map((line, idx) => (
                    <div key={idx} className="grid grid-cols-12 gap-2 items-center">
                      <select
                        value={line.stockItemId}
                        onChange={(e) =>
                          setRecForm((f) => ({
                            ...f,
                            consumptionLines: f.consumptionLines.map((l, i) =>
                              i === idx ? { ...l, stockItemId: e.target.value } : l
                            ),
                          }))
                        }
                        className="col-span-6 h-8 rounded-md border border-input bg-background px-2 text-xs"
                      >
                        <option value="">Select stock item</option>
                        {stockItems.map((si) => (
                          <option key={si.id} value={si.id}>
                            {si.name} (Avail: {si.quantityOnHand} {si.unit})
                          </option>
                        ))}
                      </select>
                      <input
                        type="number"
                        min={0}
                        step="0.01"
                        placeholder="Planned"
                        value={line.plannedQty}
                        onChange={(e) =>
                          setRecForm((f) => ({
                            ...f,
                            consumptionLines: f.consumptionLines.map((l, i) =>
                              i === idx ? { ...l, plannedQty: e.target.value } : l
                            ),
                          }))
                        }
                        className="col-span-2 h-8 rounded-md border border-input bg-background px-2 text-xs tabular-nums"
                      />
                      <input
                        type="number"
                        min={0}
                        step="0.01"
                        placeholder="Actual"
                        value={line.actualQty}
                        onChange={(e) =>
                          setRecForm((f) => ({
                            ...f,
                            consumptionLines: f.consumptionLines.map((l, i) =>
                              i === idx ? { ...l, actualQty: e.target.value } : l
                            ),
                          }))
                        }
                        className="col-span-3 h-8 rounded-md border border-input bg-background px-2 text-xs tabular-nums"
                      />
                      <button
                        type="button"
                        onClick={() =>
                          setRecForm((f) => ({
                            ...f,
                            consumptionLines: f.consumptionLines.filter((_, i) => i !== idx),
                          }))
                        }
                        className="col-span-1 flex justify-center text-rose-500 hover:text-rose-700 cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Batch Costing Breakdown */}
            <div className="space-y-2 rounded-lg border border-border p-3">
              <div className="text-xs font-semibold text-foreground">
                Batch Costs (GHS) — Total: {formatMoney(liveTotalCost)}
              </div>
              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-5 text-xs">
                {(
                  [
                    ['directLabourCost', 'Direct Labour'],
                    ['electricityCost', 'Electricity'],
                    ['fuelCost', 'Fuel / Gen'],
                    ['maintenanceCost', 'Maintenance'],
                    ['otherOverheadCost', 'Other Overheads'],
                  ] as const
                ).map(([key, label]) => (
                  <label key={key} className="space-y-1">
                    <span className="text-muted-foreground">{label}</span>
                    <input
                      type="number"
                      min={0}
                      step="0.01"
                      value={recForm[key]}
                      onChange={(e) => setRecForm((f) => ({ ...f, [key]: e.target.value }))}
                      className="h-8 w-full rounded-md border border-input bg-background px-2 text-xs tabular-nums"
                    />
                  </label>
                ))}
              </div>
            </div>

            <label className="block space-y-1 text-xs">
              <span className="font-medium">Operator Comments</span>
              <textarea
                rows={2}
                value={recForm.operatorComments}
                onChange={(e) => setRecForm((f) => ({ ...f, operatorComments: e.target.value }))}
                className="w-full rounded-md border border-input bg-background p-2.5 text-sm"
              />
            </label>

            <div className="flex justify-end gap-2 border-t border-border pt-3">
              <button
                type="button"
                onClick={() => setRecordingBatch(null)}
                className="rounded-lg border border-border px-3.5 py-2 text-xs font-medium hover:bg-muted cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="inline-flex items-center gap-1.5 rounded-lg bg-sky-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-sky-700 disabled:opacity-60 cursor-pointer"
              >
                <Save className="h-3.5 w-3.5" />
                {saving ? 'Saving...' : 'Save Batch Record'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Traceable Batch Detail & Printable Report Modal */}
      {detailBatch && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-2xl rounded-xl border border-border bg-card p-6 shadow-lg space-y-4 max-h-[92vh] overflow-y-auto">
            <div className="flex items-start justify-between border-b border-border pb-3">
              <div>
                <div className="text-[11px] font-semibold uppercase tracking-wider text-sky-700 dark:text-sky-300">
                  Traceable Production Batch Report
                </div>
                <h3 className="text-lg font-bold text-foreground">{detailBatch.batchNumber}</h3>
                <p className="text-xs text-muted-foreground">
                  {activeBusiness.name} · {detailBatch.productionDate} · {detailBatch.shift}
                </p>
              </div>
              <div className="flex items-center gap-2 print:hidden">
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="inline-flex items-center gap-1 rounded-md border border-border px-2.5 py-1.5 text-xs font-medium hover:bg-muted cursor-pointer"
                >
                  <Printer className="h-3.5 w-3.5" /> Print
                </button>
                <button
                  type="button"
                  onClick={() => setDetailBatch(null)}
                  className="rounded p-1 text-muted-foreground hover:bg-muted cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 text-xs">
              <div>
                <div className="text-muted-foreground">Product</div>
                <div className="font-semibold">{detailBatch.productName}</div>
              </div>
              <div>
                <div className="text-muted-foreground">Machine</div>
                <div className="font-semibold">{detailBatch.machineName || '—'}</div>
              </div>
              <div>
                <div className="text-muted-foreground">Operator / Supervisor</div>
                <div className="font-semibold">
                  {detailBatch.operatorName || '—'} / {detailBatch.supervisorName || '—'}
                </div>
              </div>
              <div>
                <div className="text-muted-foreground">Planned Output</div>
                <div className="font-semibold tabular-nums">
                  {detailBatch.plannedBags} bags ({detailBatch.plannedSachets.toLocaleString()} sch)
                </div>
              </div>
              <div>
                <div className="text-muted-foreground">Actual Output</div>
                <div className="font-semibold tabular-nums">
                  {detailBatch.actualBags} bags ({detailBatch.actualSachets.toLocaleString()} sch)
                </div>
              </div>
              <div>
                <div className="text-muted-foreground">Approved / Damaged</div>
                <div className="font-semibold tabular-nums text-emerald-700 dark:text-emerald-400">
                  {detailBatch.approvedBags} approved ·{' '}
                  <span className="text-rose-600 dark:text-rose-400">{detailBatch.damagedBags} dmg</span>
                </div>
              </div>
              <div>
                <div className="text-muted-foreground">Packaging Film Batch</div>
                <div className="font-semibold">{detailBatch.filmBatchCode || '—'}</div>
              </div>
              <div>
                <div className="text-muted-foreground">Downtime</div>
                <div className="font-semibold">
                  {detailBatch.downtimeMins} mins
                  {detailBatch.downtimeReason ? ` (${detailBatch.downtimeReason})` : ''}
                </div>
              </div>
              <div>
                <div className="text-muted-foreground">Total Cost / Cost per Bag</div>
                <div className="font-semibold tabular-nums">
                  {formatMoney(detailBatch.totalBatchCost)} ({formatMoney(detailBatch.costPerBag)}/bag)
                </div>
              </div>
            </div>

            {detailBatch.consumptionLines && detailBatch.consumptionLines.length > 0 && (
              <div className="rounded-lg border border-border overflow-hidden">
                <div className="bg-muted/40 px-3 py-2 text-xs font-semibold">Raw Materials Consumed</div>
                <table className="w-full text-left text-xs">
                  <tbody className="divide-y divide-border/60">
                    {detailBatch.consumptionLines.map((l, idx) => (
                      <tr key={idx}>
                        <td className="px-3 py-1.5 font-medium">{l.itemName}</td>
                        <td className="px-3 py-1.5 text-right tabular-nums">
                          {l.actualQty} {l.unit}
                        </td>
                        <td className="px-3 py-1.5 text-right tabular-nums">{formatMoney(l.totalCost)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3 text-xs">
              <div className="text-muted-foreground">
                Status: <strong className={statusMeta(detailBatch.status).tone}>{statusMeta(detailBatch.status).label}</strong>
                {detailBatch.approvedBy ? ` · By ${detailBatch.approvedBy}` : ''}
                {detailBatch.approvedAt ? ` (${formatDateTime(detailBatch.approvedAt)})` : ''}
              </div>
              {canApprove && detailBatch.status !== 'approved' && detailBatch.status !== 'rejected' && (
                <div className="flex gap-2 print:hidden">
                  <button
                    type="button"
                    onClick={() => quickStatus(detailBatch, 'rejected')}
                    className="inline-flex items-center gap-1 rounded-md border border-rose-300 px-3 py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-50 dark:border-rose-800 dark:text-rose-300 cursor-pointer"
                  >
                    <XCircle className="h-3.5 w-3.5" /> Reject
                  </button>
                  <button
                    type="button"
                    onClick={() => quickStatus(detailBatch, 'approved')}
                    className="inline-flex items-center gap-1 rounded-md bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 cursor-pointer"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" /> Approve & Transfer
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export function WaterMaterialsPage() {
  const { activeBusiness, workspace, refreshWorkspace, toast, user, navigate } = useApp();
  const businessId = activeBusiness?.id || '';
  const canAdjust = canSetWaterSellingPrice(user?.role);

  const stockItems = useMemo(
    () => (workspace?.stockItems || []).filter((s) => s.businessId === businessId),
    [workspace?.stockItems, businessId]
  );
  const ledger = useMemo(
    () =>
      (workspace?.waterInventoryTransactions || [])
        .filter((t) => t.businessId === businessId && t.itemKind === 'raw_material')
        .sort((a, b) => b.recordedAt.localeCompare(a.recordedAt)),
    [workspace?.waterInventoryTransactions, businessId]
  );

  const lowStock = useMemo(
    () =>
      stockItems.filter(
        (i) => Number(i.reorderLevel || 0) > 0 && Number(i.quantityOnHand || 0) <= Number(i.reorderLevel || 0)
      ),
    [stockItems]
  );

  const [txOpen, setTxOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [filterType, setFilterType] = useState('all');
  const [form, setForm] = useState({
    stockItemId: '',
    txType: 'purchase' as WaterInventoryTxType,
    quantity: '',
    unitCost: '',
    referenceLabel: '',
    reason: '',
  });

  const filteredLedger = useMemo(
    () => ledger.filter((t) => filterType === 'all' || t.txType === filterType),
    [ledger, filterType]
  );

  function openTxModal(defaultItemId?: string) {
    setForm({
      stockItemId: defaultItemId || stockItems[0]?.id || '',
      txType: 'purchase',
      quantity: '',
      unitCost: '',
      referenceLabel: '',
      reason: '',
    });
    setTxOpen(true);
  }

  async function submitTx(e: React.FormEvent) {
    e.preventDefault();
    if (!businessId || !form.stockItemId) return;
    setSaving(true);
    try {
      const payload: Record<string, unknown> = {
        businessId,
        stockItemId: form.stockItemId,
        txType: form.txType,
        quantity: Number(form.quantity || 0),
        unitCost: form.unitCost === '' ? undefined : Number(form.unitCost),
        referenceLabel: form.referenceLabel,
        reason: form.reason,
      };
      if (form.txType === 'stock_count') {
        payload.countedQuantity = Number(form.quantity || 0);
      }
      await api.createWaterMaterialTx(payload);
      toast('Stock movement recorded in ledger.');
      setTxOpen(false);
      await refreshWorkspace();
    } catch (err) {
      toast((err as Error).message || 'Could not record stock movement.', 'error');
    } finally {
      setSaving(false);
    }
  }

  if (!activeBusiness) {
    return (
      <div className="rounded-xl border border-border bg-card p-6 text-sm text-muted-foreground">
        Select a Sachet Water business unit to view raw materials.
      </div>
    );
  }

  const totalValue = stockItems.reduce(
    (s, i) => s + Number(i.quantityOnHand || 0) * Number(i.unitCost || 0),
    0
  );

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="flex items-center gap-2 text-xl font-bold text-foreground">
            <Boxes className="h-5 w-5 text-sky-600 dark:text-sky-400" />
            Raw Materials & Inventory Ledger
          </h1>
          <p className="text-xs text-muted-foreground">
            Track sachet packaging film, chemicals, filters, spare parts, purchases, issuances, and
            full audit ledger. Negative stock is blocked.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => navigate('/inventory/stock')}
            className="rounded-lg border border-border bg-card px-3 py-2 text-xs font-medium hover:bg-muted cursor-pointer"
          >
            Add / Edit Stock Items
          </button>
          <button
            type="button"
            onClick={() => openTxModal()}
            disabled={stockItems.length === 0}
            className="inline-flex items-center gap-1.5 rounded-lg bg-sky-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-sky-700 disabled:opacity-50 cursor-pointer"
          >
            <Plus className="h-3.5 w-3.5" />
            Record Stock Movement
          </button>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rounded-lg border border-border bg-card p-3.5">
          <div className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">Stock Items</div>
          <div className="mt-1 text-lg font-bold tabular-nums">{stockItems.length}</div>
        </div>
        <div className="rounded-lg border border-border bg-card p-3.5">
          <div className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">Total Value</div>
          <div className="mt-1 text-lg font-bold tabular-nums">{formatMoney(totalValue)}</div>
        </div>
        <div className="rounded-lg border border-border bg-card p-3.5">
          <div className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">Low-Stock Alerts</div>
          <div className={`mt-1 text-lg font-bold tabular-nums ${lowStock.length > 0 ? 'text-amber-600 dark:text-amber-400' : 'text-emerald-700 dark:text-emerald-400'}`}>
            {lowStock.length}
          </div>
        </div>
        <div className="rounded-lg border border-border bg-card p-3.5">
          <div className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">Ledger Movements</div>
          <div className="mt-1 text-lg font-bold tabular-nums">{ledger.length}</div>
        </div>
      </div>

      {lowStock.length > 0 && (
        <div className="rounded-xl border border-amber-200 bg-amber-50/50 p-4 dark:border-amber-900/60 dark:bg-amber-950/20">
          <div className="mb-2 flex items-center gap-1.5 text-xs font-semibold text-amber-800 dark:text-amber-300">
            <AlertTriangle className="h-3.5 w-3.5" />
            Low-Stock Replenishment Alerts
          </div>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {lowStock.map((item) => {
              const rec = Math.max(1, Number(item.reorderLevel || 0) * 2 - Number(item.quantityOnHand || 0));
              return (
                <div
                  key={item.id}
                  className="flex items-center justify-between rounded-lg border border-amber-200/80 bg-card px-3 py-2 text-xs dark:border-amber-900/50"
                >
                  <div>
                    <div className="font-semibold text-foreground">{item.name}</div>
                    <div className="text-[11px] text-muted-foreground">
                      On hand: <span className="text-rose-600 dark:text-rose-400 font-semibold">{item.quantityOnHand}</span> / Reorder: {item.reorderLevel} {item.unit}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => openTxModal(item.id)}
                    className="rounded-md bg-amber-600 px-2 py-1 text-[11px] font-semibold text-white hover:bg-amber-700 cursor-pointer"
                  >
                    Restock +{rec}
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Transaction Ledger Table */}
      <div className="rounded-xl border border-border bg-card overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-4 py-3">
          <h2 className="text-sm font-bold text-foreground">Inventory Transaction Ledger</h2>
          <select
            value={filterType}
            onChange={(e) => setFilterType(e.target.value)}
            className="h-8 rounded-md border border-input bg-background px-2.5 text-xs"
          >
            <option value="all">All Movements</option>
            {Object.entries(TX_TYPE_LABELS).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
        </div>
        {filteredLedger.length === 0 ? (
          <div className="p-8 text-center text-xs text-muted-foreground">
            No raw material ledger movements recorded yet.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-border bg-muted/40 text-muted-foreground">
                  <th className="px-4 py-2.5 font-medium">Date</th>
                  <th className="px-3 py-2.5 font-medium">Item</th>
                  <th className="px-3 py-2.5 font-medium">Movement</th>
                  <th className="px-3 py-2.5 text-right font-medium">Qty Change</th>
                  <th className="px-3 py-2.5 text-right font-medium">Balance After</th>
                  <th className="px-3 py-2.5 text-right font-medium">Value</th>
                  <th className="px-4 py-2.5 font-medium">Recorded By / Ref</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/70">
                {filteredLedger.map((tx) => {
                  const pos = tx.quantityDelta >= 0;
                  return (
                    <tr key={tx.id} className="hover:bg-muted/20">
                      <td className="px-4 py-2.5 whitespace-nowrap text-muted-foreground">
                        {formatDateTime(tx.recordedAt)}
                      </td>
                      <td className="px-3 py-2.5 font-semibold text-foreground">{tx.itemName}</td>
                      <td className="px-3 py-2.5">{TX_TYPE_LABELS[tx.txType] || tx.txType}</td>
                      <td className={`px-3 py-2.5 text-right tabular-nums font-semibold ${pos ? 'text-emerald-700 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}`}>
                        <span className="inline-flex items-center gap-0.5">
                          {pos ? <ArrowUpRight className="h-3 w-3" /> : <ArrowDownRight className="h-3 w-3" />}
                          {pos ? '+' : ''}
                          {tx.quantityDelta}
                        </span>
                      </td>
                      <td className="px-3 py-2.5 text-right tabular-nums">{tx.balanceAfter}</td>
                      <td className="px-3 py-2.5 text-right tabular-nums">
                        {tx.totalValue !== undefined ? formatMoney(tx.totalValue) : '—'}
                      </td>
                      <td className="px-4 py-2.5 text-[11px] text-muted-foreground">
                        <div>{tx.recordedBy}</div>
                        {(tx.referenceLabel || tx.reason) && (
                          <div>{[tx.referenceLabel, tx.reason].filter(Boolean).join(' · ')}</div>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Stock Movement Modal */}
      {txOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <form
            onSubmit={submitTx}
            className="w-full max-w-md rounded-xl border border-border bg-card p-5 shadow-lg space-y-4"
          >
            <div className="flex items-center justify-between border-b border-border pb-3">
              <h3 className="text-sm font-bold text-foreground">Record Raw Material Movement</h3>
              <button
                type="button"
                onClick={() => setTxOpen(false)}
                className="rounded p-1 text-muted-foreground hover:bg-muted cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="space-y-3 text-xs">
              <label className="block space-y-1">
                <span className="font-medium">Raw Material Item</span>
                <select
                  required
                  value={form.stockItemId}
                  onChange={(e) => setForm((f) => ({ ...f, stockItemId: e.target.value }))}
                  className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm"
                >
                  {stockItems.map((i) => (
                    <option key={i.id} value={i.id}>
                      {i.name} (On hand: {i.quantityOnHand} {i.unit})
                    </option>
                  ))}
                </select>
              </label>
              <label className="block space-y-1">
                <span className="font-medium">Movement Type</span>
                <select
                  value={form.txType}
                  onChange={(e) => setForm((f) => ({ ...f, txType: e.target.value as WaterInventoryTxType }))}
                  className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm"
                >
                  <option value="purchase">Stock Purchase (+)</option>
                  <option value="receipt">Stock Receipt (+)</option>
                  <option value="production_consumption">Issue to Production (-)</option>
                  <option value="damaged">Damaged Material (-)</option>
                  <option value="expired">Expired Material (-)</option>
                  <option value="supplier_return">Supplier Return (-)</option>
                  {canAdjust && <option value="opening">Opening Stock (CEO/Manager)</option>}
                  {canAdjust && <option value="adjustment">Authorised Adjustment (+/-)</option>}
                  {canAdjust && <option value="stock_count">Physical Stock Count (CEO/Manager)</option>}
                </select>
              </label>
              <div className="grid grid-cols-2 gap-3">
                <label className="space-y-1">
                  <span className="font-medium">
                    {form.txType === 'stock_count' ? 'Counted Qty' : form.txType === 'adjustment' ? 'Qty (+/-)' : 'Quantity'}
                  </span>
                  <input
                    type="number"
                    required
                    step="0.01"
                    value={form.quantity}
                    onChange={(e) => setForm((f) => ({ ...f, quantity: e.target.value }))}
                    className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm tabular-nums"
                  />
                </label>
                <label className="space-y-1">
                  <span className="font-medium">Unit Cost (GHS)</span>
                  <input
                    type="number"
                    min={0}
                    step="0.01"
                    placeholder="Optional"
                    value={form.unitCost}
                    onChange={(e) => setForm((f) => ({ ...f, unitCost: e.target.value }))}
                    className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm tabular-nums"
                  />
                </label>
              </div>
              <label className="block space-y-1">
                <span className="font-medium">Reference / Waybill / Batch</span>
                <input
                  value={form.referenceLabel}
                  onChange={(e) => setForm((f) => ({ ...f, referenceLabel: e.target.value }))}
                  placeholder="Optional reference"
                  className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm"
                />
              </label>
              <label className="block space-y-1">
                <span className="font-medium">Reason / Notes</span>
                <input
                  value={form.reason}
                  onChange={(e) => setForm((f) => ({ ...f, reason: e.target.value }))}
                  placeholder="Optional note"
                  className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm"
                />
              </label>
            </div>
            <div className="flex justify-end gap-2 border-t border-border pt-3">
              <button
                type="button"
                onClick={() => setTxOpen(false)}
                className="rounded-lg border border-border px-3.5 py-2 text-xs font-medium hover:bg-muted cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="inline-flex items-center gap-1.5 rounded-lg bg-sky-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-sky-700 disabled:opacity-60 cursor-pointer"
              >
                <ClipboardCheck className="h-3.5 w-3.5" />
                {saving ? 'Recording...' : 'Record Movement'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
