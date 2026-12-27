import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownRight,
  ArrowUpRight,
  CheckCircle2,
  FlaskConical,
  Package,
  Plus,
  Save,
  Settings,
  X,
  XCircle,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { api } from '../lib/api';
import { formatDateTime, formatMoney } from '../lib/format';
import { buildDefaultWaterSettings, canSetWaterSellingPrice } from '../lib/sachetWaterConfig';
import type { WaterInventoryTxType, WaterQualityRecord } from '../types/ggap';

const FG_TX_LABELS: Partial<Record<WaterInventoryTxType, string>> = {
  opening: 'Opening Stock',
  production_approved: 'Approved Production',
  sale_deduction: 'Bags Sold',
  return_restock: 'Saleable Return',
  damaged: 'Damaged Bags',
  adjustment: 'Authorised Adjustment',
};

const STAGE_LABELS: Record<WaterQualityRecord['sampleStage'], string> = {
  raw_water: 'Raw Water',
  treated_water: 'Treated Water',
  finished_batch: 'Finished Batch',
  uv_filter_check: 'UV / Filter Check',
  sanitation: 'Sanitation',
};

function canReviewQc(role?: string) {
  return role === 'ceo' || role === 'business_manager' || role === 'supervisor';
}

export function WaterFinishedGoodsPage() {
  const { activeBusiness, workspace, refreshWorkspace, toast, user, navigate } = useApp();
  const businessId = activeBusiness?.id || '';
  const canAdjust = canSetWaterSellingPrice(user?.role);

  const products = useMemo(
    () => (workspace?.waterProducts || []).filter((p) => p.businessId === businessId),
    [workspace?.waterProducts, businessId]
  );
  const balances = useMemo(
    () => (workspace?.waterFinishedGoods || []).filter((f) => f.businessId === businessId),
    [workspace?.waterFinishedGoods, businessId]
  );
  const ledger = useMemo(
    () =>
      (workspace?.waterInventoryTransactions || [])
        .filter((t) => t.businessId === businessId && t.itemKind === 'finished_goods')
        .sort((a, b) => b.recordedAt.localeCompare(a.recordedAt)),
    [workspace?.waterInventoryTransactions, businessId]
  );

  const [adjOpen, setAdjOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [adjForm, setAdjForm] = useState({
    productId: '',
    txType: 'opening' as 'opening' | 'damaged' | 'adjustment',
    quantity: '',
    reason: '',
  });

  function openAdj(productId?: string) {
    setAdjForm({
      productId: productId || products[0]?.id || '',
      txType: 'opening',
      quantity: '',
      reason: '',
    });
    setAdjOpen(true);
  }

  async function submitAdj(e: React.FormEvent) {
    e.preventDefault();
    if (!businessId || !adjForm.productId) return;
    setSaving(true);
    try {
      await api.adjustWaterFinishedGoods({
        businessId,
        productId: adjForm.productId,
        txType: adjForm.txType,
        quantity: Number(adjForm.quantity || 0),
        reason: adjForm.reason,
      });
      toast('Finished goods inventory updated.');
      setAdjOpen(false);
      await refreshWorkspace();
    } catch (err) {
      toast((err as Error).message || 'Could not adjust finished goods.', 'error');
    } finally {
      setSaving(false);
    }
  }

  if (!activeBusiness) {
    return (
      <div className="rounded-xl border border-border bg-card p-6 text-sm text-muted-foreground">
        Select a Sachet Water business unit to view finished goods.
      </div>
    );
  }

  const totalClosing = balances.reduce((s, f) => s + Number(f.closingBags || 0), 0);
  const totalApproved = balances.reduce((s, f) => s + Number(f.approvedProductionBags || 0), 0);
  const totalSold = balances.reduce((s, f) => s + Number(f.bagsSold || 0), 0);
  const totalDamaged = balances.reduce((s, f) => s + Number(f.damagedBags || 0), 0);
  const totalValue = balances.reduce(
    (s, f) => s + Number(f.closingBags || 0) * Number(f.avgUnitCost || 0),
    0
  );

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="flex items-center gap-2 text-xl font-bold text-foreground">
            <Package className="h-5 w-5 text-sky-600 dark:text-sky-400" />
            Finished Products Inventory
          </h1>
          <p className="text-xs text-muted-foreground">
            Closing Stock = Opening + Approved Production + Saleable Returns − Sales − Damaged +
            Authorised Adjustments.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => navigate('/water/production')}
            className="rounded-lg border border-border bg-card px-3 py-2 text-xs font-medium hover:bg-muted cursor-pointer"
          >
            Production Batches
          </button>
          {canAdjust && products.length > 0 && (
            <button
              type="button"
              onClick={() => openAdj()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-sky-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-sky-700 cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5" />
              Opening / Adjust Stock
            </button>
          )}
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
        <div className="rounded-lg border border-border bg-card p-3.5">
          <div className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">Available Stock</div>
          <div className="mt-1 text-lg font-bold tabular-nums text-emerald-700 dark:text-emerald-400">
            {totalClosing.toLocaleString()} bags
          </div>
        </div>
        <div className="rounded-lg border border-border bg-card p-3.5">
          <div className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">Approved Received</div>
          <div className="mt-1 text-lg font-bold tabular-nums text-sky-700 dark:text-sky-300">
            {totalApproved.toLocaleString()}
          </div>
        </div>
        <div className="rounded-lg border border-border bg-card p-3.5">
          <div className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">Bags Sold</div>
          <div className="mt-1 text-lg font-bold tabular-nums">{totalSold.toLocaleString()}</div>
        </div>
        <div className="rounded-lg border border-border bg-card p-3.5">
          <div className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">Damaged Bags</div>
          <div className="mt-1 text-lg font-bold tabular-nums text-rose-600 dark:text-rose-400">
            {totalDamaged.toLocaleString()}
          </div>
        </div>
        <div className="rounded-lg border border-border bg-card p-3.5">
          <div className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">Stock Value (Cost)</div>
          <div className="mt-1 text-lg font-bold tabular-nums">{formatMoney(totalValue)}</div>
        </div>
      </div>

      <div className="rounded-xl border border-border bg-card overflow-hidden">
        <div className="border-b border-border px-4 py-3">
          <h2 className="text-sm font-bold text-foreground">Finished Goods Balance by Product</h2>
        </div>
        {balances.length === 0 ? (
          <div className="p-8 text-center text-xs text-muted-foreground">
            No finished goods tracked yet. Configure your product in{' '}
            <button
              type="button"
              onClick={() => navigate('/water/settings')}
              className="font-semibold text-sky-700 underline dark:text-sky-300 cursor-pointer"
            >
              Water Settings
            </button>{' '}
            and approve a production batch to populate stock automatically.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-border bg-muted/40 text-muted-foreground">
                  <th className="px-4 py-2.5 font-medium">Product</th>
                  <th className="px-2.5 py-2.5 text-right font-medium">Opening</th>
                  <th className="px-2.5 py-2.5 text-right font-medium">Approved Prod.</th>
                  <th className="px-2.5 py-2.5 text-right font-medium">Returns (+)</th>
                  <th className="px-2.5 py-2.5 text-right font-medium">Sold (−)</th>
                  <th className="px-2.5 py-2.5 text-right font-medium">Damaged (−)</th>
                  <th className="px-2.5 py-2.5 text-right font-medium">Adj.</th>
                  <th className="px-2.5 py-2.5 text-right font-medium">Closing Stock</th>
                  <th className="px-2.5 py-2.5 text-right font-medium">Avg Cost</th>
                  {canAdjust && <th className="px-4 py-2.5 text-right font-medium">Action</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-border/70">
                {balances.map((f) => (
                  <tr key={f.id} className="hover:bg-muted/20">
                    <td className="px-4 py-2.5">
                      <div className="font-semibold text-foreground">{f.productName}</div>
                      <div className="text-[11px] text-muted-foreground">
                        {f.sachetSizeMl}ml · {f.sachetsPerBag} sachets/bag
                      </div>
                    </td>
                    <td className="px-2.5 py-2.5 text-right tabular-nums">{f.openingBags}</td>
                    <td className="px-2.5 py-2.5 text-right tabular-nums text-sky-700 dark:text-sky-300">
                      {f.approvedProductionBags}
                    </td>
                    <td className="px-2.5 py-2.5 text-right tabular-nums text-emerald-700 dark:text-emerald-400">
                      {f.saleableReturnsBags}
                    </td>
                    <td className="px-2.5 py-2.5 text-right tabular-nums">{f.bagsSold}</td>
                    <td className="px-2.5 py-2.5 text-right tabular-nums text-rose-600 dark:text-rose-400">
                      {f.damagedBags}
                    </td>
                    <td className="px-2.5 py-2.5 text-right tabular-nums">{f.adjustmentBags}</td>
                    <td className="px-2.5 py-2.5 text-right tabular-nums font-bold text-foreground">
                      {f.closingBags.toLocaleString()} bags
                    </td>
                    <td className="px-2.5 py-2.5 text-right tabular-nums text-muted-foreground">
                      {f.avgUnitCost > 0 ? formatMoney(f.avgUnitCost) : '—'}
                    </td>
                    {canAdjust && (
                      <td className="px-4 py-2.5 text-right">
                        <button
                          type="button"
                          onClick={() => openAdj(f.productId)}
                          className="rounded-md border border-border px-2 py-1 text-[11px] font-medium hover:bg-muted cursor-pointer"
                        >
                          Adjust
                        </button>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Finished Goods Ledger */}
      <div className="rounded-xl border border-border bg-card overflow-hidden">
        <div className="border-b border-border px-4 py-3">
          <h2 className="text-sm font-bold text-foreground">Finished Goods Movement History</h2>
        </div>
        {ledger.length === 0 ? (
          <div className="p-6 text-center text-xs text-muted-foreground">
            No finished goods stock movements yet.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-border bg-muted/40 text-muted-foreground">
                  <th className="px-4 py-2 font-medium">Date</th>
                  <th className="px-3 py-2 font-medium">Product</th>
                  <th className="px-3 py-2 font-medium">Type</th>
                  <th className="px-3 py-2 text-right font-medium">Bags</th>
                  <th className="px-3 py-2 text-right font-medium">Balance</th>
                  <th className="px-4 py-2 font-medium">By / Reference</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/70">
                {ledger.map((tx) => {
                  const pos = tx.quantityDelta >= 0;
                  return (
                    <tr key={tx.id}>
                      <td className="px-4 py-2 whitespace-nowrap text-muted-foreground">
                        {formatDateTime(tx.recordedAt)}
                      </td>
                      <td className="px-3 py-2 font-medium">{tx.itemName}</td>
                      <td className="px-3 py-2">{FG_TX_LABELS[tx.txType] || tx.txType}</td>
                      <td className={`px-3 py-2 text-right tabular-nums font-semibold ${pos ? 'text-emerald-700 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}`}>
                        <span className="inline-flex items-center gap-0.5">
                          {pos ? <ArrowUpRight className="h-3 w-3" /> : <ArrowDownRight className="h-3 w-3" />}
                          {pos ? '+' : ''}
                          {tx.quantityDelta}
                        </span>
                      </td>
                      <td className="px-3 py-2 text-right tabular-nums">{tx.balanceAfter}</td>
                      <td className="px-4 py-2 text-[11px] text-muted-foreground">
                        {tx.recordedBy}
                        {tx.referenceLabel || tx.reason
                          ? ` · ${[tx.referenceLabel, tx.reason].filter(Boolean).join(' · ')}`
                          : ''}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Adjust Modal */}
      {adjOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <form
            onSubmit={submitAdj}
            className="w-full max-w-md rounded-xl border border-border bg-card p-5 shadow-lg space-y-4"
          >
            <div className="flex items-center justify-between border-b border-border pb-3">
              <h3 className="text-sm font-bold text-foreground">Adjust Finished Goods Stock</h3>
              <button
                type="button"
                onClick={() => setAdjOpen(false)}
                className="rounded p-1 text-muted-foreground hover:bg-muted cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="space-y-3 text-xs">
              <label className="block space-y-1">
                <span className="font-medium">Product</span>
                <select
                  required
                  value={adjForm.productId}
                  onChange={(e) => setAdjForm((f) => ({ ...f, productId: e.target.value }))}
                  className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm"
                >
                  {products.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} ({p.sachetsPerBag}/bag)
                    </option>
                  ))}
                </select>
              </label>
              <label className="block space-y-1">
                <span className="font-medium">Adjustment Type</span>
                <select
                  value={adjForm.txType}
                  onChange={(e) =>
                    setAdjForm((f) => ({
                      ...f,
                      txType: e.target.value as 'opening' | 'damaged' | 'adjustment',
                    }))
                  }
                  className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm"
                >
                  <option value="opening">Set Opening Stock (bags)</option>
                  <option value="damaged">Record Damaged Bags (−)</option>
                  <option value="adjustment">Authorised Adjustment (+/− bags)</option>
                </select>
              </label>
              <label className="block space-y-1">
                <span className="font-medium">Quantity (bags)</span>
                <input
                  type="number"
                  required
                  value={adjForm.quantity}
                  onChange={(e) => setAdjForm((f) => ({ ...f, quantity: e.target.value }))}
                  className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm tabular-nums"
                />
              </label>
              <label className="block space-y-1">
                <span className="font-medium">Reason / Audit Note</span>
                <input
                  value={adjForm.reason}
                  onChange={(e) => setAdjForm((f) => ({ ...f, reason: e.target.value }))}
                  placeholder="Required for clear audit trail"
                  className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm"
                />
              </label>
            </div>
            <div className="flex justify-end gap-2 border-t border-border pt-3">
              <button
                type="button"
                onClick={() => setAdjOpen(false)}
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
                {saving ? 'Saving...' : 'Apply Adjustment'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

export function WaterQualityPage() {
  const { activeBusiness, workspace, refreshWorkspace, toast, user, navigate } = useApp();
  const businessId = activeBusiness?.id || '';
  const canReview = canReviewQc(user?.role);

  const settings = useMemo(() => {
    const found = (workspace?.waterSettings || []).find((s) => s.businessId === businessId);
    return found || buildDefaultWaterSettings(businessId);
  }, [workspace?.waterSettings, businessId]);
  const batches = useMemo(
    () => (workspace?.waterProductionBatches || []).filter((b) => b.businessId === businessId),
    [workspace?.waterProductionBatches, businessId]
  );
  const records = useMemo(
    () =>
      (workspace?.waterQualityRecords || [])
        .filter((r) => r.businessId === businessId)
        .sort((a, b) => (b.testDate || b.createdAt).localeCompare(a.testDate || a.createdAt)),
    [workspace?.waterQualityRecords, businessId]
  );

  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [warnings, setWarnings] = useState<string[]>([]);
  const [form, setForm] = useState({
    testDate: new Date().toISOString().slice(0, 10),
    batchId: '',
    sampleStage: 'treated_water' as WaterQualityRecord['sampleStage'],
    phReading: '',
    turbidityNtu: '',
    tdsMgL: '',
    microbialResult: '',
    uvCheckPassed: true,
    filterReplaced: false,
    filterDetails: '',
    sanitationCompleted: false,
    labReportName: '',
    labReportUrl: '',
    outcome: 'pending' as 'pending' | 'passed' | 'failed',
    rejectionReason: '',
    notes: '',
  });

  async function submitRecord(e: React.FormEvent) {
    e.preventDefault();
    if (!businessId) return;
    setSaving(true);
    try {
      const res = await api.createWaterQualityRecord({
        businessId,
        testDate: form.testDate,
        batchId: form.batchId || undefined,
        sampleStage: form.sampleStage,
        phReading: form.phReading === '' ? undefined : Number(form.phReading),
        turbidityNtu: form.turbidityNtu === '' ? undefined : Number(form.turbidityNtu),
        tdsMgL: form.tdsMgL === '' ? undefined : Number(form.tdsMgL),
        microbialResult: form.microbialResult,
        uvCheckPassed: form.uvCheckPassed,
        filterReplaced: form.filterReplaced,
        filterDetails: form.filterDetails,
        sanitationCompleted: form.sanitationCompleted,
        labReportName: form.labReportName,
        labReportUrl: form.labReportUrl,
        outcome: canReview ? form.outcome : 'pending',
        rejectionReason: form.rejectionReason,
        notes: form.notes,
      });
      setWarnings(res.limitWarnings || []);
      toast(
        res.limitWarnings && res.limitWarnings.length > 0
          ? `QC record saved with ${res.limitWarnings.length} limit warning(s).`
          : 'Quality control record saved.'
      );
      setOpen(false);
      await refreshWorkspace();
    } catch (err) {
      toast((err as Error).message || 'Could not save QC record.', 'error');
    } finally {
      setSaving(false);
    }
  }

  async function setOutcome(id: string, outcome: 'passed' | 'failed') {
    try {
      await api.updateWaterQualityRecord(id, { outcome });
      toast(`Inspection marked ${outcome}.`);
      await refreshWorkspace();
    } catch (err) {
      toast((err as Error).message || 'Could not update QC outcome.', 'error');
    }
  }

  const limits = settings.qcLimits;
  const hasLimits =
    limits.phMin !== undefined ||
    limits.phMax !== undefined ||
    limits.turbidityMaxNtu !== undefined ||
    limits.tdsMaxMgL !== undefined ||
    Boolean(limits.authorityReference);

  if (!activeBusiness) {
    return (
      <div className="rounded-xl border border-border bg-card p-6 text-sm text-muted-foreground">
        Select a Sachet Water business unit to view quality control records.
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="flex items-center gap-2 text-xl font-bold text-foreground">
            <FlaskConical className="h-5 w-5 text-sky-600 dark:text-sky-400" />
            Water Treatment & Quality Control
          </h1>
          <p className="text-xs text-muted-foreground">
            Water testing logs, UV & filter checks, sanitation records, and batch inspection
            approvals compared against your configured standards.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => navigate('/water/settings')}
            className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-card px-3 py-2 text-xs font-medium hover:bg-muted cursor-pointer"
          >
            <Settings className="h-3.5 w-3.5" />
            QC Limits
          </button>
          <button
            type="button"
            onClick={() => {
              setWarnings([]);
              setOpen(true);
            }}
            className="inline-flex items-center gap-1.5 rounded-lg bg-sky-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-sky-700 cursor-pointer"
          >
            <Plus className="h-3.5 w-3.5" />
            Log QC Inspection
          </button>
        </div>
      </div>

      {/* Configured QC Standards Summary */}
      <div className="rounded-xl border border-sky-200/80 bg-sky-50/50 p-3.5 text-xs dark:border-sky-900/60 dark:bg-sky-950/20">
        {hasLimits ? (
          <div className="flex flex-wrap items-center gap-x-5 gap-y-1">
            <span className="font-semibold text-sky-900 dark:text-sky-200">
              Configured Limits{limits.authorityReference ? ` (${limits.authorityReference})` : ''}:
            </span>
            {limits.phMin !== undefined || limits.phMax !== undefined ? (
              <span>
                pH: <strong>{limits.phMin ?? '—'}</strong> to <strong>{limits.phMax ?? '—'}</strong>
              </span>
            ) : null}
            {limits.turbidityMaxNtu !== undefined && (
              <span>
                Turbidity max: <strong>{limits.turbidityMaxNtu} NTU</strong>
              </span>
            )}
            {limits.tdsMaxMgL !== undefined && (
              <span>
                TDS max: <strong>{limits.tdsMaxMgL} mg/L</strong>
              </span>
            )}
            {limits.microbialStandard && (
              <span>
                Microbial: <strong>{limits.microbialStandard}</strong>
              </span>
            )}
          </div>
        ) : (
          <div className="flex flex-wrap items-center justify-between gap-2 text-muted-foreground">
            <span>
              No quality control limits configured yet. Enter your verified Ghana Standards
              Authority / FDA specification limits in Water Settings for automatic flagging.
            </span>
            <button
              type="button"
              onClick={() => navigate('/water/settings')}
              className="font-semibold text-sky-700 hover:underline dark:text-sky-300 cursor-pointer"
            >
              Configure Limits
            </button>
          </div>
        )}
      </div>

      {warnings.length > 0 && (
        <div className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-xs text-amber-900 dark:border-amber-800 dark:bg-amber-950/30 dark:text-amber-200">
          <div className="font-semibold flex items-center gap-1.5 mb-1">
            <AlertTriangle className="h-3.5 w-3.5" />
            Configured Limit Warnings from Last Entry
          </div>
          <ul className="list-disc pl-5 space-y-0.5">
            {warnings.map((w, i) => (
              <li key={i}>{w}</li>
            ))}
          </ul>
        </div>
      )}

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rounded-lg border border-border bg-card p-3.5">
          <div className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">Total Inspections</div>
          <div className="mt-1 text-lg font-bold tabular-nums">{records.length}</div>
        </div>
        <div className="rounded-lg border border-border bg-card p-3.5">
          <div className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">Passed</div>
          <div className="mt-1 text-lg font-bold tabular-nums text-emerald-700 dark:text-emerald-400">
            {records.filter((r) => r.outcome === 'passed').length}
          </div>
        </div>
        <div className="rounded-lg border border-border bg-card p-3.5">
          <div className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">Failed</div>
          <div className="mt-1 text-lg font-bold tabular-nums text-rose-600 dark:text-rose-400">
            {records.filter((r) => r.outcome === 'failed').length}
          </div>
        </div>
        <div className="rounded-lg border border-border bg-card p-3.5">
          <div className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">Pending Review</div>
          <div className="mt-1 text-lg font-bold tabular-nums text-amber-600 dark:text-amber-400">
            {records.filter((r) => r.outcome === 'pending').length}
          </div>
        </div>
      </div>

      {/* Inspection Logs Table */}
      <div className="rounded-xl border border-border bg-card overflow-hidden">
        {records.length === 0 ? (
          <div className="p-8 text-center text-xs text-muted-foreground">
            No water treatment or quality control inspections recorded yet.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-border bg-muted/40 text-muted-foreground">
                  <th className="px-4 py-2.5 font-medium">Date / Stage</th>
                  <th className="px-3 py-2.5 font-medium">Batch</th>
                  <th className="px-3 py-2.5 text-right font-medium">pH</th>
                  <th className="px-3 py-2.5 text-right font-medium">Turbidity</th>
                  <th className="px-3 py-2.5 text-right font-medium">TDS</th>
                  <th className="px-3 py-2.5 font-medium">Checks</th>
                  <th className="px-3 py-2.5 font-medium">Outcome</th>
                  <th className="px-4 py-2.5 text-right font-medium">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/70">
                {records.map((r) => (
                  <tr key={r.id} className="hover:bg-muted/20">
                    <td className="px-4 py-2.5">
                      <div className="font-semibold text-foreground">{STAGE_LABELS[r.sampleStage]}</div>
                      <div className="text-[11px] text-muted-foreground">
                        {r.testDate} · {r.inspectedBy}
                      </div>
                    </td>
                    <td className="px-3 py-2.5">{r.batchNumber || '—'}</td>
                    <td className="px-3 py-2.5 text-right tabular-nums">{r.phReading ?? '—'}</td>
                    <td className="px-3 py-2.5 text-right tabular-nums">
                      {r.turbidityNtu !== undefined ? `${r.turbidityNtu} NTU` : '—'}
                    </td>
                    <td className="px-3 py-2.5 text-right tabular-nums">
                      {r.tdsMgL !== undefined ? `${r.tdsMgL} mg/L` : '—'}
                    </td>
                    <td className="px-3 py-2.5 text-[11px] text-muted-foreground">
                      {[
                        r.uvCheckPassed !== undefined ? `UV: ${r.uvCheckPassed ? 'OK' : 'Fail'}` : null,
                        r.filterReplaced ? 'Filter changed' : null,
                        r.sanitationCompleted ? 'Sanitised' : null,
                        r.microbialResult || null,
                      ]
                        .filter(Boolean)
                        .join(' · ') || '—'}
                    </td>
                    <td className="px-3 py-2.5">
                      <span
                        className={`font-semibold capitalize ${
                          r.outcome === 'passed'
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : r.outcome === 'failed'
                              ? 'text-rose-600 dark:text-rose-400'
                              : 'text-amber-600 dark:text-amber-400'
                        }`}
                      >
                        {r.outcome}
                      </span>
                    </td>
                    <td className="px-4 py-2.5 text-right whitespace-nowrap">
                      {canReview && r.outcome === 'pending' ? (
                        <div className="inline-flex gap-1">
                          <button
                            type="button"
                            onClick={() => setOutcome(r.id, 'passed')}
                            className="inline-flex items-center gap-0.5 rounded bg-emerald-600 px-2 py-1 text-[11px] font-semibold text-white hover:bg-emerald-700 cursor-pointer"
                          >
                            <CheckCircle2 className="h-3 w-3" /> Pass
                          </button>
                          <button
                            type="button"
                            onClick={() => setOutcome(r.id, 'failed')}
                            className="inline-flex items-center gap-0.5 rounded border border-rose-300 px-2 py-1 text-[11px] font-semibold text-rose-700 hover:bg-rose-50 dark:border-rose-800 dark:text-rose-300 cursor-pointer"
                          >
                            <XCircle className="h-3 w-3" /> Fail
                          </button>
                        </div>
                      ) : (
                        <span className="text-[11px] text-muted-foreground">
                          {r.approvedBy || '—'}
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Log QC Inspection Modal */}
      {open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <form
            onSubmit={submitRecord}
            className="w-full max-w-lg rounded-xl border border-border bg-card p-5 shadow-lg space-y-4 max-h-[92vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between border-b border-border pb-3">
              <h3 className="text-sm font-bold text-foreground">Log Water Quality / Treatment Record</h3>
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="rounded p-1 text-muted-foreground hover:bg-muted cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 text-xs">
              <label className="space-y-1">
                <span className="font-medium">Test Date</span>
                <input
                  type="date"
                  required
                  value={form.testDate}
                  onChange={(e) => setForm((f) => ({ ...f, testDate: e.target.value }))}
                  className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm"
                />
              </label>
              <label className="space-y-1">
                <span className="font-medium">Sample Stage</span>
                <select
                  value={form.sampleStage}
                  onChange={(e) =>
                    setForm((f) => ({
                      ...f,
                      sampleStage: e.target.value as WaterQualityRecord['sampleStage'],
                    }))
                  }
                  className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm"
                >
                  {Object.entries(STAGE_LABELS).map(([k, v]) => (
                    <option key={k} value={k}>
                      {v}
                    </option>
                  ))}
                </select>
              </label>
              <label className="sm:col-span-2 space-y-1">
                <span className="font-medium">Linked Production Batch (Optional)</span>
                <select
                  value={form.batchId}
                  onChange={(e) => setForm((f) => ({ ...f, batchId: e.target.value }))}
                  className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm"
                >
                  <option value="">Not linked to a specific batch</option>
                  {batches.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.batchNumber} — {b.productName} ({b.productionDate})
                    </option>
                  ))}
                </select>
              </label>
              <label className="space-y-1">
                <span className="font-medium">pH Reading</span>
                <input
                  type="number"
                  step="0.01"
                  value={form.phReading}
                  onChange={(e) => setForm((f) => ({ ...f, phReading: e.target.value }))}
                  placeholder="Optional"
                  className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm tabular-nums"
                />
              </label>
              <label className="space-y-1">
                <span className="font-medium">Turbidity (NTU)</span>
                <input
                  type="number"
                  step="0.01"
                  value={form.turbidityNtu}
                  onChange={(e) => setForm((f) => ({ ...f, turbidityNtu: e.target.value }))}
                  placeholder="Optional"
                  className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm tabular-nums"
                />
              </label>
              <label className="space-y-1">
                <span className="font-medium">TDS (mg/L)</span>
                <input
                  type="number"
                  step="0.1"
                  value={form.tdsMgL}
                  onChange={(e) => setForm((f) => ({ ...f, tdsMgL: e.target.value }))}
                  placeholder="Optional"
                  className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm tabular-nums"
                />
              </label>
              <label className="space-y-1">
                <span className="font-medium">Microbial Result</span>
                <input
                  value={form.microbialResult}
                  onChange={(e) => setForm((f) => ({ ...f, microbialResult: e.target.value }))}
                  placeholder="Optional lab note"
                  className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm"
                />
              </label>
              <label className="space-y-1">
                <span className="font-medium">Filter Details</span>
                <input
                  value={form.filterDetails}
                  onChange={(e) => setForm((f) => ({ ...f, filterDetails: e.target.value }))}
                  placeholder="Optional"
                  className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm"
                />
              </label>
              {canReview && (
                <label className="space-y-1">
                  <span className="font-medium">Inspection Outcome</span>
                  <select
                    value={form.outcome}
                    onChange={(e) =>
                      setForm((f) => ({
                        ...f,
                        outcome: e.target.value as 'pending' | 'passed' | 'failed',
                      }))
                    }
                    className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm"
                  >
                    <option value="pending">Pending Review</option>
                    <option value="passed">Passed</option>
                    <option value="failed">Failed</option>
                  </select>
                </label>
              )}
              <div className="sm:col-span-2 flex flex-wrap gap-4 pt-1">
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={form.uvCheckPassed}
                    onChange={(e) => setForm((f) => ({ ...f, uvCheckPassed: e.target.checked }))}
                  />
                  UV Steriliser Check Passed
                </label>
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={form.filterReplaced}
                    onChange={(e) => setForm((f) => ({ ...f, filterReplaced: e.target.checked }))}
                  />
                  Filter Replaced
                </label>
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={form.sanitationCompleted}
                    onChange={(e) => setForm((f) => ({ ...f, sanitationCompleted: e.target.checked }))}
                  />
                  Sanitation Completed
                </label>
              </div>
              <label className="sm:col-span-2 space-y-1">
                <span className="font-medium">Notes / Lab Report Reference</span>
                <textarea
                  rows={2}
                  value={form.notes}
                  onChange={(e) => setForm((f) => ({ ...f, notes: e.target.value }))}
                  className="w-full rounded-md border border-input bg-background p-2.5 text-sm"
                />
              </label>
            </div>
            <div className="flex justify-end gap-2 border-t border-border pt-3">
              <button
                type="button"
                onClick={() => setOpen(false)}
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
                {saving ? 'Saving...' : 'Save Inspection'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
