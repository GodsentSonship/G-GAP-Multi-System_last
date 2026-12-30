import React, { useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  Building,
  CalendarClock,
  Camera,
  Car,
  Cpu,
  Download,
  HardDrive,
  LayoutGrid,
  List,
  Monitor,
  Package,
  Pencil,
  Plus,
  Printer,
  ShieldCheck,
  Trash2,
  UserCheck,
  Wrench,
  X,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { api } from '../lib/api';
import {
  ASSET_CATEGORY_LABELS,
  ASSET_CONDITION_LABELS,
  ASSET_STATUS_LABELS,
  DEPRECIATION_METHOD_LABELS,
  buildAssetDepreciationSchedule,
  computeAssetValuation,
  daysUntilDate,
} from '../lib/assets';
import { exportCsv, formatDate, formatMoney } from '../lib/format';
import { hasRolePermission, resolveRolePermissionsForBusiness } from '../lib/permissions';
import { downloadFinancialReportPdf, type ReportPdfRow } from '../lib/receiptPdf';
import type {
  AssetCondition,
  AssetDepreciationMethod,
  AssetMaintenanceLog,
  AssetStatus,
  FixedAsset,
  FixedAssetCategory,
} from '../types/ggap';
import { ConfirmDialog, EmptyState, StatusLabel } from './UiPrimitives';

function CategoryIcon({ category, className = 'size-5' }: { category: FixedAssetCategory; className?: string }) {
  switch (category) {
    case 'machinery_equipment':
      return <HardDrive className={className} />;
    case 'computers_it':
      return <Monitor className={className} />;
    case 'office_electronics':
      return <Cpu className={className} />;
    case 'vehicles':
      return <Car className={className} />;
    case 'buildings_land':
      return <Building className={className} />;
    case 'tools_instruments':
      return <Wrench className={className} />;
    default:
      return <Package className={className} />;
  }
}

interface AssetFormState {
  mode: 'create' | 'edit';
  id?: string;
  assetTag: string;
  name: string;
  category: FixedAssetCategory;
  brandModel: string;
  serialNumber: string;
  description: string;
  purchaseDate: string;
  purchaseCost: string;
  salvageValue: string;
  usefulLifeYears: string;
  depreciationMethod: AssetDepreciationMethod;
  location: string;
  branchId: string;
  custodianEmployeeId: string;
  custodianName: string;
  supplierVendor: string;
  warrantyExpiry: string;
  insurancePolicy: string;
  insuranceExpiry: string;
  nextServiceDate: string;
  condition: AssetCondition;
  status: AssetStatus;
  disposalDate: string;
  disposalAmount: string;
  disposalNotes: string;
  photoDataUrl: string;
  notes: string;
  deductFromAccount: boolean;
  moneyAccountId: string;
  postToLedger: boolean;
}

interface MaintenanceFormState {
  date: string;
  type: AssetMaintenanceLog['type'];
  summary: string;
  cost: string;
  vendor: string;
  nextServiceDate: string;
  recordExpense: boolean;
  moneyAccountId: string;
  newStatus: string;
  newCondition: string;
}

export function AssetRegisterPage() {
  const { workspace, activeBusiness, user, refreshWorkspace, toast } = useApp();
  const bizId = activeBusiness?.id || '';
  const currency = activeBusiness?.currency || 'GHS';
  const effectiveRolePermissions = resolveRolePermissionsForBusiness(
    workspace?.rolePermissions,
    workspace?.businessRolePermissions,
    bizId
  );
  const canDelete = hasRolePermission(user?.role, effectiveRolePermissions, 'deleteRecords');

  const assets = useMemo(
    () => (workspace?.assets || []).filter((a) => a.businessId === bizId),
    [workspace?.assets, bizId]
  );
  const branches = useMemo(
    () => (workspace?.branches || []).filter((b) => b.businessId === bizId),
    [workspace?.branches, bizId]
  );
  const employees = useMemo(
    () => (workspace?.employees || []).filter((e) => e.businessId === bizId && e.status === 'active'),
    [workspace?.employees, bizId]
  );
  const accounts = useMemo(
    () => (workspace?.moneyAccounts || []).filter((m) => m.businessId === bizId),
    [workspace?.moneyAccounts, bizId]
  );

  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<'all' | FixedAssetCategory>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | AssetStatus>('all');
  const [viewMode, setViewMode] = useState<'table' | 'cards'>('table');

  const [modal, setModal] = useState<AssetFormState | null>(null);
  const [inspectedAssetId, setInspectedAssetId] = useState<string | null>(null);
  const [inspectorTab, setInspectorTab] = useState<'overview' | 'schedule' | 'maintenance'>('overview');
  const [tagAsset, setTagAsset] = useState<FixedAsset | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<FixedAsset | null>(null);
  const [busy, setBusy] = useState(false);

  const [maintForm, setMaintForm] = useState<MaintenanceFormState>({
    date: new Date().toISOString().slice(0, 10),
    type: 'routine_service',
    summary: '',
    cost: '0',
    vendor: '',
    nextServiceDate: '',
    recordExpense: false,
    moneyAccountId: accounts[0]?.id || '',
    newStatus: '',
    newCondition: '',
  });

  const enrichedAssets = useMemo(
    () =>
      assets.map((asset) => ({
        asset,
        val: computeAssetValuation(asset),
        warrantyDays: daysUntilDate(asset.warrantyExpiry),
        serviceDays: daysUntilDate(asset.nextServiceDate),
      })),
    [assets]
  );

  const metrics = useMemo(() => {
    let grossCostActive = 0;
    let totalNbv = 0;
    let totalAccumDepr = 0;
    let monthlyBurn = 0;
    let maintenanceTotal = 0;
    let activeCount = 0;
    let maintenanceCount = 0;
    let disposedCount = 0;
    let alertsCount = 0;

    for (const item of enrichedAssets) {
      const { asset, val, warrantyDays, serviceDays } = item;
      maintenanceTotal += val.maintenanceTotal;
      if (asset.status === 'disposed' || asset.status === 'written_off') {
        disposedCount += 1;
      } else {
        if (asset.status === 'maintenance') maintenanceCount += 1;
        else activeCount += 1;
        grossCostActive += val.purchaseCost;
        totalNbv += val.netBookValue;
        totalAccumDepr += val.accumulatedDepr;
        monthlyBurn += val.monthlyDepr;
        if ((serviceDays !== null && serviceDays <= 30) || (warrantyDays !== null && warrantyDays <= 30)) {
          alertsCount += 1;
        }
      }
    }
    const retainedPct =
      grossCostActive > 0 ? Math.round((totalNbv / grossCostActive) * 100) : 0;

    return {
      grossCostActive,
      totalNbv,
      totalAccumDepr,
      monthlyBurn,
      maintenanceTotal,
      activeCount,
      maintenanceCount,
      disposedCount,
      alertsCount,
      retainedPct,
    };
  }, [enrichedAssets]);

  const categoryChartData = useMemo(() => {
    const map = new Map<string, { category: string; cost: number; nbv: number }>();
    for (const { asset, val } of enrichedAssets) {
      if (asset.status === 'disposed' || asset.status === 'written_off') continue;
      const label = ASSET_CATEGORY_LABELS[asset.category] || asset.category;
      const cur = map.get(label) || { category: label, cost: 0, nbv: 0 };
      cur.cost = Math.round((cur.cost + val.purchaseCost) * 100) / 100;
      cur.nbv = Math.round((cur.nbv + val.netBookValue) * 100) / 100;
      map.set(label, cur);
    }
    return Array.from(map.values()).sort((a, b) => b.cost - a.cost);
  }, [enrichedAssets]);

  const attentionList = useMemo(
    () =>
      enrichedAssets
        .filter(({ asset, serviceDays, warrantyDays }) => {
          if (asset.status === 'disposed' || asset.status === 'written_off') return false;
          if (asset.status === 'maintenance' || asset.condition === 'needs_repair') return true;
          if (serviceDays !== null && serviceDays <= 30) return true;
          if (warrantyDays !== null && warrantyDays <= 30) return true;
          return false;
        })
        .slice(0, 5),
    [enrichedAssets]
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return enrichedAssets.filter(({ asset }) => {
      if (categoryFilter !== 'all' && asset.category !== categoryFilter) return false;
      if (statusFilter !== 'all' && asset.status !== statusFilter) return false;
      if (!q) return true;
      return `${asset.assetTag} ${asset.name} ${asset.brandModel || ''} ${asset.serialNumber || ''} ${asset.location} ${asset.custodianName || ''} ${asset.supplierVendor || ''}`
        .toLowerCase()
        .includes(q);
    });
  }, [enrichedAssets, categoryFilter, statusFilter, search]);

  const inspectedEntry = useMemo(
    () => enrichedAssets.find((e) => e.asset.id === inspectedAssetId) || null,
    [enrichedAssets, inspectedAssetId]
  );

  function openCreateModal() {
    const today = new Date().toISOString().slice(0, 10);
    setModal({
      mode: 'create',
      assetTag: '',
      name: '',
      category: 'machinery_equipment',
      brandModel: '',
      serialNumber: '',
      description: '',
      purchaseDate: today,
      purchaseCost: '',
      salvageValue: '0',
      usefulLifeYears: '5',
      depreciationMethod: 'straight_line',
      location: branches[0]?.name || 'Head Office',
      branchId: branches[0]?.id || '',
      custodianEmployeeId: '',
      custodianName: '',
      supplierVendor: '',
      warrantyExpiry: '',
      insurancePolicy: '',
      insuranceExpiry: '',
      nextServiceDate: '',
      condition: 'excellent',
      status: 'active',
      disposalDate: '',
      disposalAmount: '',
      disposalNotes: '',
      photoDataUrl: '',
      notes: '',
      deductFromAccount: false,
      moneyAccountId: accounts[0]?.id || '',
      postToLedger: true,
    });
  }

  function openEditModal(asset: FixedAsset) {
    setModal({
      mode: 'edit',
      id: asset.id,
      assetTag: asset.assetTag,
      name: asset.name,
      category: asset.category,
      brandModel: asset.brandModel || '',
      serialNumber: asset.serialNumber || '',
      description: asset.description || '',
      purchaseDate: asset.purchaseDate,
      purchaseCost: String(asset.purchaseCost),
      salvageValue: String(asset.salvageValue ?? 0),
      usefulLifeYears: String(asset.usefulLifeYears ?? 5),
      depreciationMethod: asset.depreciationMethod,
      location: asset.location,
      branchId: asset.branchId || '',
      custodianEmployeeId: asset.custodianEmployeeId || '',
      custodianName: asset.custodianName || '',
      supplierVendor: asset.supplierVendor || '',
      warrantyExpiry: asset.warrantyExpiry || '',
      insurancePolicy: asset.insurancePolicy || '',
      insuranceExpiry: asset.insuranceExpiry || '',
      nextServiceDate: asset.nextServiceDate || '',
      condition: asset.condition,
      status: asset.status,
      disposalDate: asset.disposalDate || '',
      disposalAmount: asset.disposalAmount !== undefined ? String(asset.disposalAmount) : '',
      disposalNotes: asset.disposalNotes || '',
      photoDataUrl: asset.photoDataUrl || '',
      notes: asset.notes || '',
      deductFromAccount: false,
      moneyAccountId: asset.moneyAccountId || accounts[0]?.id || '',
      postToLedger: false,
    });
  }

  function handlePhotoUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file || !modal) return;
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
      toast('Asset photo must be a PNG, JPG, or WebP image.', 'error');
      return;
    }
    if (file.size > 1_500_000) {
      toast('Image file must be under 1.5 MB.', 'error');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      setModal((prev) => (prev ? { ...prev, photoDataUrl: result } : prev));
    };
    reader.readAsDataURL(file);
  }

  async function handleSaveAsset(e: React.FormEvent) {
    e.preventDefault();
    if (!modal) return;
    setBusy(true);
    try {
      const payload: Record<string, unknown> = {
        businessId: bizId,
        assetTag: modal.assetTag.trim(),
        name: modal.name.trim(),
        category: modal.category,
        brandModel: modal.brandModel.trim(),
        serialNumber: modal.serialNumber.trim(),
        description: modal.description.trim(),
        purchaseDate: modal.purchaseDate,
        purchaseCost: Number(modal.purchaseCost || 0),
        salvageValue: Number(modal.salvageValue || 0),
        usefulLifeYears: Number(modal.usefulLifeYears || 0),
        depreciationMethod: modal.depreciationMethod,
        location: modal.location.trim() || 'Head Office',
        branchId: modal.branchId,
        custodianEmployeeId: modal.custodianEmployeeId,
        custodianName: modal.custodianName.trim(),
        supplierVendor: modal.supplierVendor.trim(),
        warrantyExpiry: modal.warrantyExpiry,
        insurancePolicy: modal.insurancePolicy.trim(),
        insuranceExpiry: modal.insuranceExpiry,
        nextServiceDate: modal.nextServiceDate,
        condition: modal.condition,
        status: modal.status,
        disposalDate: modal.disposalDate,
        disposalAmount: modal.disposalAmount === '' ? '' : Number(modal.disposalAmount),
        disposalNotes: modal.disposalNotes.trim(),
        photoDataUrl: modal.photoDataUrl,
        notes: modal.notes.trim(),
      };

      if (modal.mode === 'create') {
        payload.deductFromAccount = modal.deductFromAccount;
        payload.moneyAccountId = modal.moneyAccountId;
        payload.postToLedger = modal.postToLedger;
        const created = await api.createAsset(payload);
        await refreshWorkspace();
        setModal(null);
        setInspectedAssetId(created.id);
        toast(`Fixed asset ${created.assetTag} recorded.`);
      } else if (modal.id) {
        await api.updateAsset(modal.id, payload);
        await refreshWorkspace();
        setModal(null);
        toast('Fixed asset updated.');
      }
    } catch (err) {
      toast((err as Error).message, 'error');
    } finally {
      setBusy(false);
    }
  }

  async function handleLogMaintenance(e: React.FormEvent) {
    e.preventDefault();
    if (!inspectedEntry) return;
    setBusy(true);
    try {
      await api.addAssetMaintenance(inspectedEntry.asset.id, {
        date: maintForm.date,
        type: maintForm.type,
        summary: maintForm.summary.trim(),
        cost: Number(maintForm.cost || 0),
        vendor: maintForm.vendor.trim(),
        nextServiceDate: maintForm.nextServiceDate,
        recordExpense: maintForm.recordExpense,
        moneyAccountId: maintForm.moneyAccountId,
        newStatus: maintForm.newStatus || undefined,
        newCondition: maintForm.newCondition || undefined,
      });
      setMaintForm({
        date: new Date().toISOString().slice(0, 10),
        type: 'routine_service',
        summary: '',
        cost: '0',
        vendor: '',
        nextServiceDate: '',
        recordExpense: false,
        moneyAccountId: accounts[0]?.id || '',
        newStatus: '',
        newCondition: '',
      });
      await refreshWorkspace();
      toast('Service log added to asset record.');
    } catch (err) {
      toast((err as Error).message, 'error');
    } finally {
      setBusy(false);
    }
  }

  async function handleConfirmDelete() {
    if (!deleteTarget) return;
    setBusy(true);
    try {
      await api.deleteAsset(deleteTarget.id);
      if (inspectedAssetId === deleteTarget.id) setInspectedAssetId(null);
      setDeleteTarget(null);
      await refreshWorkspace();
      toast('Asset deleted from register.');
    } catch (err) {
      toast((err as Error).message, 'error');
    } finally {
      setBusy(false);
    }
  }

  function exportAssetsCsv() {
    const headers = [
      'Asset Tag',
      'Asset Name',
      'Category',
      'Custodian',
      'Location',
      'Purchased',
      `Cost (${currency})`,
      `Accum. Depr. (${currency})`,
      `Net Book Value (${currency})`,
      'Condition',
      'Status',
    ];
    const rows = filtered.map(({ asset, val }) => [
      asset.assetTag,
      asset.name,
      ASSET_CATEGORY_LABELS[asset.category],
      asset.custodianName || 'Unassigned',
      asset.location,
      asset.purchaseDate,
      val.purchaseCost.toFixed(2),
      val.accumulatedDepr.toFixed(2),
      val.netBookValue.toFixed(2),
      ASSET_CONDITION_LABELS[asset.condition],
      ASSET_STATUS_LABELS[asset.status],
    ]);
    exportCsv(`fixed-assets-${activeBusiness?.name || 'ggap'}.csv`, headers, rows);
  }

  function exportAssetsPdf() {
    const headers = ['Tag', 'Asset Name', 'Category', 'Custodian', 'Cost', 'Accum. Depr.', 'Net Book Value'];
    let sumCost = 0;
    let sumDepr = 0;
    let sumNbv = 0;
    const rows: ReportPdfRow[] = filtered.map(({ asset, val }) => {
      sumCost += val.purchaseCost;
      sumDepr += val.accumulatedDepr;
      sumNbv += val.netBookValue;
      return {
        cells: [
          asset.assetTag,
          asset.name,
          ASSET_CATEGORY_LABELS[asset.category],
          asset.custodianName || asset.location,
          formatMoney(val.purchaseCost, currency),
          formatMoney(val.accumulatedDepr, currency),
          formatMoney(val.netBookValue, currency),
        ],
      };
    });
    if (rows.length > 0) {
      rows.push({
        cells: [
          `TOTALS (${rows.length})`,
          '',
          '',
          '',
          formatMoney(sumCost, currency),
          formatMoney(sumDepr, currency),
          formatMoney(sumNbv, currency),
        ],
        isTotal: true,
      });
    }
    void downloadFinancialReportPdf({
      business: activeBusiness || undefined,
      reportTitle: 'Fixed Assets & Depreciation Schedule',
      periodLabel: `As of ${new Date().toISOString().slice(0, 10)}`,
      headers,
      rows,
      filenameSlug: 'fixed-assets-register',
    });
  }

  // Live preview valuation inside create/edit form
  const modalPreview = useMemo(() => {
    if (!modal) return null;
    return computeAssetValuation({
      purchaseDate: modal.purchaseDate,
      purchaseCost: Number(modal.purchaseCost || 0),
      salvageValue: Number(modal.salvageValue || 0),
      usefulLifeYears: Number(modal.usefulLifeYears || 0),
      depreciationMethod: modal.depreciationMethod,
      status: modal.status,
      disposalDate: modal.disposalDate,
      maintenanceLogs: [],
    });
  }, [modal]);

  const scheduleRows = useMemo(
    () => (inspectedEntry ? buildAssetDepreciationSchedule(inspectedEntry.asset) : []),
    [inspectedEntry]
  );

  return (
    <div className="space-y-6">
      {/* Top Bar */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-foreground">
            Fixed Assets Register
          </h1>
          <p className="text-sm text-muted-foreground">
            Acquire, track, depreciate, and maintain machinery, IT hardware, vehicles, and equipment for {activeBusiness?.name}.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={exportAssetsCsv}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-border bg-card px-3 text-xs font-medium hover:bg-secondary cursor-pointer whitespace-nowrap shrink-0"
          >
            <Download className="size-3.5" />
            CSV
          </button>
          <button
            type="button"
            onClick={exportAssetsPdf}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-border bg-card px-3 text-xs font-medium hover:bg-secondary cursor-pointer whitespace-nowrap shrink-0"
          >
            <Download className="size-3.5" />
            Schedule PDF
          </button>
          <button
            type="button"
            onClick={openCreateModal}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-primary px-4 text-xs font-medium text-primary-foreground hover:opacity-90 cursor-pointer whitespace-nowrap shrink-0"
          >
            <Plus className="size-4" />
            Record Asset
          </button>
        </div>
      </div>

      {/* 4-Card KPI Strip */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border border-border bg-card p-4 space-y-1">
          <div className="text-xs font-medium text-muted-foreground">Acquisition Cost (Active)</div>
          <div className="text-2xl font-semibold tabular-nums text-foreground">
            {formatMoney(metrics.grossCostActive, currency)}
          </div>
          <div className="text-xs text-muted-foreground tabular-nums">
            {metrics.activeCount + metrics.maintenanceCount} active · {metrics.disposedCount} retired
          </div>
        </div>
        <div className="rounded-xl border border-border bg-card p-4 space-y-1">
          <div className="text-xs font-medium text-muted-foreground">Current Net Book Value</div>
          <div className="text-2xl font-semibold tabular-nums text-primary">
            {formatMoney(metrics.totalNbv, currency)}
          </div>
          <div className="text-xs text-muted-foreground tabular-nums">
            {metrics.retainedPct}% of acquisition value retained
          </div>
        </div>
        <div className="rounded-xl border border-border bg-card p-4 space-y-1">
          <div className="text-xs font-medium text-muted-foreground">Accumulated Depreciation</div>
          <div className="text-2xl font-semibold tabular-nums text-foreground">
            {formatMoney(metrics.totalAccumDepr, currency)}
          </div>
          <div className="text-xs text-muted-foreground tabular-nums">
            Monthly run-rate: {formatMoney(metrics.monthlyBurn, currency)}
          </div>
        </div>
        <div className="rounded-xl border border-border bg-card p-4 space-y-1">
          <div className="text-xs font-medium text-muted-foreground">Service &amp; Warranty Alerts</div>
          <div
            className={`text-2xl font-semibold tabular-nums ${
              metrics.alertsCount > 0 ? 'text-amber-600' : 'text-emerald-700'
            }`}
          >
            {metrics.alertsCount}
          </div>
          <div className="text-xs text-muted-foreground tabular-nums">
            Logged maintenance: {formatMoney(metrics.maintenanceTotal, currency)}
          </div>
        </div>
      </div>

      {/* Analytics + Attention Row */}
      {assets.length > 0 && (
        <div className="grid gap-5 lg:grid-cols-3">
          <div className="min-w-0 lg:col-span-2 rounded-xl border border-border bg-card p-5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-semibold">Acquisition Cost vs Net Book Value</h2>
                <p className="text-xs text-muted-foreground">Active portfolio carrying value grouped by category</p>
              </div>
            </div>
            {categoryChartData.length === 0 ? (
              <p className="text-xs text-muted-foreground py-12 text-center">No active depreciable categories.</p>
            ) : (
              <div className="h-56 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={categoryChartData}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e4e4e7" />
                    <XAxis
                      dataKey="category"
                      tick={{ fontSize: 10 }}
                      tickFormatter={(v: string) => (v.length > 18 ? `${v.slice(0, 16)}…` : v)}
                    />
                    <YAxis tick={{ fontSize: 11 }} />
                    <Tooltip formatter={(v) => formatMoney(Number(v ?? 0), currency)} />
                    <Bar dataKey="cost" name="Acquisition Cost" fill="#64748b" radius={[4, 4, 0, 0]} />
                    <Bar dataKey="nbv" name="Net Book Value" fill="#7c185c" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </div>

          <div className="min-w-0 rounded-xl border border-border bg-card p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold">Maintenance &amp; Expiry Watch</h2>
              <span className="text-xs text-muted-foreground tabular-nums">{attentionList.length} due</span>
            </div>
            {attentionList.length === 0 ? (
              <div className="py-10 text-center space-y-1.5">
                <ShieldCheck className="mx-auto size-7 text-emerald-600/70" />
                <p className="text-xs font-medium text-foreground">All assets up to date</p>
                <p className="text-xs text-muted-foreground">
                  No upcoming services, repairs, or expiring warranties in the next 30 days.
                </p>
              </div>
            ) : (
              <div className="divide-y divide-border">
                {attentionList.map(({ asset, serviceDays, warrantyDays }) => {
                  const reason =
                    asset.status === 'maintenance'
                      ? 'Currently under maintenance'
                      : asset.condition === 'needs_repair'
                        ? 'Condition flagged: Needs repair'
                        : serviceDays !== null && serviceDays <= 30
                          ? serviceDays < 0
                            ? `Service overdue by ${Math.abs(serviceDays)}d`
                            : `Service due in ${serviceDays}d`
                          : warrantyDays !== null && warrantyDays <= 30
                            ? warrantyDays < 0
                              ? 'Warranty expired'
                              : `Warranty ends in ${warrantyDays}d`
                            : 'Review recommended';
                  return (
                    <button
                      key={asset.id}
                      type="button"
                      onClick={() => {
                        setInspectedAssetId(asset.id);
                        setInspectorTab('maintenance');
                      }}
                      className="w-full py-2.5 text-left hover:bg-muted/30 transition-colors cursor-pointer"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-foreground truncate">{asset.name}</span>
                        <span className="font-mono text-[11px] text-muted-foreground shrink-0">{asset.assetTag}</span>
                      </div>
                      <div className="mt-0.5 text-xs text-amber-700 dark:text-amber-400">{reason}</div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Toolbar: Search, Category, Segmented Status Tabs, View Toggle */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap flex-1 items-center gap-2.5 min-w-0">
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search tag, asset name, serial, custodian, or location..."
            aria-label="Search fixed assets"
            className="h-9 w-full sm:max-w-xs rounded-lg border border-input bg-card px-3 text-xs"
          />
          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value as 'all' | FixedAssetCategory)}
            aria-label="Filter by asset category"
            className="h-9 rounded-lg border border-input bg-card px-3 text-xs"
          >
            <option value="all">All Categories</option>
            {(Object.keys(ASSET_CATEGORY_LABELS) as FixedAssetCategory[]).map((cat) => (
              <option key={cat} value={cat}>
                {ASSET_CATEGORY_LABELS[cat]}
              </option>
            ))}
          </select>
          <div className="flex items-center gap-1 rounded-lg bg-muted p-1">
            {(
              [
                { key: 'all', label: 'All' },
                { key: 'active', label: 'Active' },
                { key: 'maintenance', label: 'Maintenance' },
                { key: 'disposed', label: 'Disposed' },
              ] as const
            ).map((s) => (
              <button
                key={s.key}
                type="button"
                onClick={() => setStatusFilter(s.key)}
                className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                  statusFilter === s.key
                    ? 'bg-card text-foreground shadow-xs'
                    : 'text-muted-foreground hover:text-foreground'
                }`}
              >
                {s.label}
              </button>
            ))}
          </div>
        </div>

        <div className="flex items-center gap-1 rounded-lg bg-muted p-1 shrink-0">
          <button
            type="button"
            onClick={() => setViewMode('table')}
            className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-medium cursor-pointer whitespace-nowrap shrink-0 ${
              viewMode === 'table' ? 'bg-card text-foreground shadow-xs' : 'text-muted-foreground hover:text-foreground'
            }`}
          >
            <List className="size-3.5" />
            Table
          </button>
          <button
            type="button"
            onClick={() => setViewMode('cards')}
            className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-medium cursor-pointer whitespace-nowrap shrink-0 ${
              viewMode === 'cards' ? 'bg-card text-foreground shadow-xs' : 'text-muted-foreground hover:text-foreground'
            }`}
          >
            <LayoutGrid className="size-3.5" />
            Cards
          </button>
        </div>
      </div>

      {/* Empty State vs Register Content */}
      {filtered.length === 0 ? (
        <EmptyState
          icon={HardDrive}
          title={assets.length === 0 ? 'No fixed assets recorded yet' : 'No matching assets found'}
          description={
            assets.length === 0
              ? 'Record printing presses, computers, vehicles, furniture, and equipment to automatically track depreciation, custodians, and maintenance logs.'
              : 'Adjust your search term, category filter, or status tab to see assets.'
          }
          actionLabel={assets.length === 0 ? 'Record First Asset' : undefined}
          onAction={assets.length === 0 ? openCreateModal : undefined}
        />
      ) : viewMode === 'table' ? (
        <div className="rounded-xl border border-border bg-card overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-muted/50 text-xs text-muted-foreground">
              <tr>
                <th className="px-4 py-3 text-left font-medium">Asset</th>
                <th className="px-4 py-3 text-left font-medium">Category &amp; Custodian</th>
                <th className="px-4 py-3 text-left font-medium">Purchased</th>
                <th className="px-4 py-3 text-right font-medium">Cost</th>
                <th className="px-4 py-3 text-right font-medium">Accum. Depr.</th>
                <th className="px-4 py-3 text-right font-medium">Net Book Value</th>
                <th className="px-4 py-3 text-left font-medium">Status</th>
                <th className="px-4 py-3 text-right font-medium">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {filtered.map(({ asset, val }) => (
                <tr
                  key={asset.id}
                  onClick={() => {
                    setInspectedAssetId(asset.id);
                    setInspectorTab('overview');
                  }}
                  className="hover:bg-muted/30 transition-colors cursor-pointer"
                >
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-3">
                      {asset.photoDataUrl ? (
                        <img
                          src={asset.photoDataUrl}
                          alt={asset.name}
                          referrerPolicy="no-referrer"
                          className="size-9 rounded-lg object-cover border border-border shrink-0"
                        />
                      ) : (
                        <div className="flex size-9 items-center justify-center rounded-lg bg-muted text-muted-foreground shrink-0">
                          <CategoryIcon category={asset.category} className="size-4" />
                        </div>
                      )}
                      <div className="min-w-0">
                        <div className="font-medium text-foreground truncate">{asset.name}</div>
                        <div className="text-xs text-muted-foreground font-mono">
                          {asset.assetTag}
                          {asset.brandModel ? ` · ${asset.brandModel}` : ''}
                        </div>
                      </div>
                    </div>
                  </td>
                  <td className="px-4 py-3 text-xs">
                    <div className="font-medium text-foreground">{ASSET_CATEGORY_LABELS[asset.category]}</div>
                    <div className="text-muted-foreground">
                      {asset.custodianName || 'Unassigned'} · {asset.location}
                    </div>
                  </td>
                  <td className="px-4 py-3 text-xs text-muted-foreground tabular-nums whitespace-nowrap">
                    {formatDate(asset.purchaseDate)}
                  </td>
                  <td className="px-4 py-3 text-right text-xs tabular-nums whitespace-nowrap">
                    {formatMoney(val.purchaseCost, currency)}
                  </td>
                  <td className="px-4 py-3 text-right text-xs text-muted-foreground tabular-nums whitespace-nowrap">
                    <div>{formatMoney(val.accumulatedDepr, currency)}</div>
                    {val.monthlyDepr > 0 && (
                      <div className="text-[11px]">{formatMoney(val.monthlyDepr, currency)}/mo</div>
                    )}
                  </td>
                  <td className="px-4 py-3 text-right text-xs font-semibold tabular-nums whitespace-nowrap">
                    <div className="text-foreground">{formatMoney(val.netBookValue, currency)}</div>
                    <div className="text-[11px] font-normal text-muted-foreground">
                      {val.depreciatedPct}% depreciated
                    </div>
                  </td>
                  <td className="px-4 py-3">
                    <StatusLabel
                      status={asset.status}
                      label={ASSET_STATUS_LABELS[asset.status]}
                    />
                  </td>
                  <td className="px-4 py-3 text-right" onClick={(e) => e.stopPropagation()}>
                    <div className="inline-flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => openEditModal(asset)}
                        title="Edit asset"
                        className="rounded-md p-1.5 text-muted-foreground hover:bg-secondary hover:text-foreground cursor-pointer"
                      >
                        <Pencil className="size-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setInspectedAssetId(asset.id);
                          setInspectorTab('maintenance');
                        }}
                        title="Log maintenance"
                        className="rounded-md p-1.5 text-muted-foreground hover:bg-secondary hover:text-foreground cursor-pointer"
                      >
                        <Wrench className="size-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setTagAsset(asset)}
                        title="Print asset tag"
                        className="rounded-md p-1.5 text-muted-foreground hover:bg-secondary hover:text-foreground cursor-pointer"
                      >
                        <Printer className="size-3.5" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {filtered.map(({ asset, val }) => (
            <div
              key={asset.id}
              onClick={() => {
                setInspectedAssetId(asset.id);
                setInspectorTab('overview');
              }}
              className="rounded-xl border border-border bg-card p-5 space-y-3 hover:border-primary/40 transition-colors cursor-pointer"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  {asset.photoDataUrl ? (
                    <img
                      src={asset.photoDataUrl}
                      alt={asset.name}
                      referrerPolicy="no-referrer"
                      className="size-11 rounded-lg object-cover border border-border shrink-0"
                    />
                  ) : (
                    <div className="flex size-11 items-center justify-center rounded-lg bg-muted text-muted-foreground shrink-0">
                      <CategoryIcon category={asset.category} className="size-5" />
                    </div>
                  )}
                  <div className="min-w-0">
                    <h3 className="text-sm font-semibold text-foreground truncate">{asset.name}</h3>
                    <p className="text-xs text-muted-foreground truncate">
                      {asset.assetTag} · {ASSET_CATEGORY_LABELS[asset.category]}
                    </p>
                  </div>
                </div>
                <StatusLabel status={asset.status} label={ASSET_STATUS_LABELS[asset.status]} />
              </div>

              <div className="grid grid-cols-2 gap-3 border-t border-border pt-3 text-xs">
                <div>
                  <div className="text-muted-foreground">Acquisition Cost</div>
                  <div className="font-semibold tabular-nums mt-0.5">{formatMoney(val.purchaseCost, currency)}</div>
                </div>
                <div className="text-right">
                  <div className="text-muted-foreground">Net Book Value</div>
                  <div className="font-semibold tabular-nums text-primary mt-0.5">{formatMoney(val.netBookValue, currency)}</div>
                </div>
              </div>

              <div className="space-y-1">
                <div className="flex items-center justify-between text-[11px] text-muted-foreground tabular-nums">
                  <span>{DEPRECIATION_METHOD_LABELS[asset.depreciationMethod]}</span>
                  <span>{val.depreciatedPct}% depreciated</span>
                </div>
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
                  <div
                    className="h-full bg-primary transition-all"
                    style={{ width: `${Math.min(100, val.depreciatedPct)}%` }}
                  />
                </div>
              </div>

              <div className="flex items-center justify-between border-t border-border pt-2.5 text-xs text-muted-foreground">
                <span className="truncate">
                  {asset.custodianName || 'Unassigned'} · {asset.location}
                </span>
                <div className="flex items-center gap-1 shrink-0" onClick={(e) => e.stopPropagation()}>
                  <button
                    type="button"
                    onClick={() => openEditModal(asset)}
                    className="rounded px-2 py-1 text-xs font-medium text-foreground hover:bg-secondary cursor-pointer"
                  >
                    Edit
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Slide-Over Asset Inspector Drawer */}
      {inspectedEntry && (
        <div
          className="fixed inset-0 z-40 flex justify-end bg-black/50"
          onClick={() => setInspectedAssetId(null)}
        >
          <div
            className="flex h-full w-full max-w-2xl flex-col bg-card text-card-foreground shadow-2xl border-l border-border"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Drawer Header */}
            <div className="flex flex-wrap items-start justify-between gap-3 border-b border-border px-4 sm:px-6 py-4">
              <div className="min-w-0 flex-1 space-y-1">
                <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground font-mono">
                  <span>{inspectedEntry.asset.assetTag}</span>
                  <span aria-hidden="true">·</span>
                  <span>{ASSET_CATEGORY_LABELS[inspectedEntry.asset.category]}</span>
                  <span aria-hidden="true">·</span>
                  <StatusLabel
                    status={inspectedEntry.asset.status}
                    label={ASSET_STATUS_LABELS[inspectedEntry.asset.status]}
                  />
                </div>
                <h2 className="text-lg font-semibold text-foreground truncate">
                  {inspectedEntry.asset.name}
                </h2>
              </div>
              <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => setTagAsset(inspectedEntry.asset)}
                  className="inline-flex h-8 items-center gap-1 rounded-md border border-border px-2.5 text-xs font-medium hover:bg-secondary cursor-pointer whitespace-nowrap"
                >
                  <Printer className="size-3.5" />
                  Asset Tag
                </button>
                <button
                  type="button"
                  onClick={() => openEditModal(inspectedEntry.asset)}
                  className="inline-flex h-8 items-center gap-1 rounded-md border border-border px-2.5 text-xs font-medium hover:bg-secondary cursor-pointer whitespace-nowrap"
                >
                  <Pencil className="size-3.5" />
                  Edit
                </button>
                {canDelete && (
                  <button
                    type="button"
                    onClick={() => setDeleteTarget(inspectedEntry.asset)}
                    className="inline-flex h-8 items-center gap-1 rounded-md border border-destructive/30 px-2.5 text-xs font-medium text-destructive hover:bg-destructive/10 cursor-pointer whitespace-nowrap"
                  >
                    <Trash2 className="size-3.5" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setInspectedAssetId(null)}
                  aria-label="Close inspector"
                  className="rounded-md p-1.5 text-muted-foreground hover:bg-secondary cursor-pointer"
                >
                  <X className="size-4" />
                </button>
              </div>
            </div>

            {/* Tabs */}
            <div className="flex items-center gap-1 border-b border-border px-6 py-2 bg-muted/20">
              {(
                [
                  { id: 'overview', label: 'Overview & Valuation' },
                  { id: 'schedule', label: 'Depreciation Schedule' },
                  {
                    id: 'maintenance',
                    label: `Maintenance (${inspectedEntry.asset.maintenanceLogs?.length || 0})`,
                  },
                ] as const
              ).map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setInspectorTab(t.id)}
                  className={`rounded-md px-3 py-1.5 text-xs font-medium cursor-pointer whitespace-nowrap shrink-0 ${
                    inspectorTab === t.id
                      ? 'bg-primary text-primary-foreground'
                      : 'text-muted-foreground hover:text-foreground hover:bg-secondary'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>

            {/* Drawer Body */}
            <div className="flex-1 overflow-y-auto p-6 space-y-6">
              {inspectorTab === 'overview' && (
                <>
                  <div className="flex flex-wrap items-center gap-4">
                    {inspectedEntry.asset.photoDataUrl ? (
                      <img
                        src={inspectedEntry.asset.photoDataUrl}
                        alt={inspectedEntry.asset.name}
                        referrerPolicy="no-referrer"
                        className="size-24 rounded-xl object-cover border border-border shrink-0"
                      />
                    ) : (
                      <div className="flex size-24 items-center justify-center rounded-xl bg-muted text-muted-foreground shrink-0">
                        <CategoryIcon category={inspectedEntry.asset.category} className="size-9" />
                      </div>
                    )}
                    <div className="grid flex-1 grid-cols-2 gap-3 text-xs sm:grid-cols-4">
                      <div>
                        <div className="text-muted-foreground">Purchase Cost</div>
                        <div className="mt-0.5 text-sm font-semibold tabular-nums">
                          {formatMoney(inspectedEntry.val.purchaseCost, currency)}
                        </div>
                      </div>
                      <div>
                        <div className="text-muted-foreground">Accum. Depr.</div>
                        <div className="mt-0.5 text-sm font-semibold tabular-nums">
                          {formatMoney(inspectedEntry.val.accumulatedDepr, currency)}
                        </div>
                      </div>
                      <div>
                        <div className="text-muted-foreground">Net Book Value</div>
                        <div className="mt-0.5 text-sm font-semibold tabular-nums text-primary">
                          {formatMoney(inspectedEntry.val.netBookValue, currency)}
                        </div>
                      </div>
                      <div>
                        <div className="text-muted-foreground">Monthly Depr.</div>
                        <div className="mt-0.5 text-sm font-semibold tabular-nums">
                          {formatMoney(inspectedEntry.val.monthlyDepr, currency)}
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Lifecycle meter */}
                  <div className="space-y-1.5 border-t border-border pt-4">
                    <div className="flex justify-between text-xs text-muted-foreground tabular-nums">
                      <span>
                        {DEPRECIATION_METHOD_LABELS[inspectedEntry.asset.depreciationMethod]} ·{' '}
                        {inspectedEntry.asset.usefulLifeYears} yrs life
                      </span>
                      <span>
                        {inspectedEntry.val.monthsElapsed} of {inspectedEntry.val.totalMonths} months elapsed (
                        {inspectedEntry.val.depreciatedPct}%)
                      </span>
                    </div>
                    <div className="h-2 w-full overflow-hidden rounded-full bg-muted">
                      <div
                        className="h-full bg-primary"
                        style={{ width: `${Math.min(100, inspectedEntry.val.depreciatedPct)}%` }}
                      />
                    </div>
                  </div>

                  {/* Key Metadata Grid */}
                  <dl className="grid grid-cols-2 gap-x-6 gap-y-3 border-t border-border pt-4 text-xs">
                    <div>
                      <dt className="text-muted-foreground">Brand / Model</dt>
                      <dd className="font-medium mt-0.5">{inspectedEntry.asset.brandModel || '—'}</dd>
                    </div>
                    <div>
                      <dt className="text-muted-foreground">Serial Number</dt>
                      <dd className="font-mono mt-0.5">{inspectedEntry.asset.serialNumber || '—'}</dd>
                    </div>
                    <div>
                      <dt className="text-muted-foreground">Custodian</dt>
                      <dd className="font-medium mt-0.5 inline-flex items-center gap-1">
                        <UserCheck className="size-3.5 text-muted-foreground" />
                        {inspectedEntry.asset.custodianName || 'Unassigned'}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-muted-foreground">Location / Branch</dt>
                      <dd className="font-medium mt-0.5">{inspectedEntry.asset.location}</dd>
                    </div>
                    <div>
                      <dt className="text-muted-foreground">Purchase Date</dt>
                      <dd className="font-medium mt-0.5 tabular-nums">{formatDate(inspectedEntry.asset.purchaseDate)}</dd>
                    </div>
                    <div>
                      <dt className="text-muted-foreground">Supplier / Vendor</dt>
                      <dd className="font-medium mt-0.5">{inspectedEntry.asset.supplierVendor || '—'}</dd>
                    </div>
                    <div>
                      <dt className="text-muted-foreground">Condition</dt>
                      <dd className="font-medium mt-0.5">{ASSET_CONDITION_LABELS[inspectedEntry.asset.condition]}</dd>
                    </div>
                    <div>
                      <dt className="text-muted-foreground">Salvage Value</dt>
                      <dd className="font-medium mt-0.5 tabular-nums">{formatMoney(inspectedEntry.val.salvageValue, currency)}</dd>
                    </div>
                    <div>
                      <dt className="text-muted-foreground">Next Service Date</dt>
                      <dd className="font-medium mt-0.5 inline-flex items-center gap-1 tabular-nums">
                        <CalendarClock className="size-3.5 text-muted-foreground" />
                        {inspectedEntry.asset.nextServiceDate ? formatDate(inspectedEntry.asset.nextServiceDate) : '—'}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-muted-foreground">Warranty Expiry</dt>
                      <dd className="font-medium mt-0.5 tabular-nums">
                        {inspectedEntry.asset.warrantyExpiry ? formatDate(inspectedEntry.asset.warrantyExpiry) : '—'}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-muted-foreground">Insurance Policy</dt>
                      <dd className="font-medium mt-0.5">
                        {inspectedEntry.asset.insurancePolicy || '—'}
                        {inspectedEntry.asset.insuranceExpiry
                          ? ` (Exp ${formatDate(inspectedEntry.asset.insuranceExpiry)})`
                          : ''}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-muted-foreground">Total Service Spend</dt>
                      <dd className="font-semibold mt-0.5 tabular-nums">
                        {formatMoney(inspectedEntry.val.maintenanceTotal, currency)}
                      </dd>
                    </div>
                  </dl>

                  {inspectedEntry.asset.description && (
                    <div className="border-t border-border pt-4 space-y-1 text-xs">
                      <div className="font-medium text-muted-foreground">Description</div>
                      <p className="text-foreground leading-relaxed">{inspectedEntry.asset.description}</p>
                    </div>
                  )}

                  {inspectedEntry.asset.notes && (
                    <div className="border-t border-border pt-4 space-y-1 text-xs">
                      <div className="font-medium text-muted-foreground">Notes</div>
                      <p className="text-foreground leading-relaxed">{inspectedEntry.asset.notes}</p>
                    </div>
                  )}

                  {(inspectedEntry.asset.status === 'disposed' || inspectedEntry.asset.status === 'written_off') && (
                    <div className="border-t border-border pt-4 space-y-1 text-xs text-destructive">
                      <div className="font-semibold">Disposal / Write-Off Summary</div>
                      <div>
                        Date: {formatDate(inspectedEntry.asset.disposalDate)} · Proceeds:{' '}
                        {formatMoney(inspectedEntry.asset.disposalAmount || 0, currency)}
                      </div>
                      {inspectedEntry.asset.disposalNotes && <div>{inspectedEntry.asset.disposalNotes}</div>}
                    </div>
                  )}
                </>
              )}

              {inspectorTab === 'schedule' && (
                <div className="space-y-4">
                  <div className="text-xs text-muted-foreground">
                    Projected depreciation table using{' '}
                    <strong className="text-foreground">
                      {DEPRECIATION_METHOD_LABELS[inspectedEntry.asset.depreciationMethod]}
                    </strong>{' '}
                    over {inspectedEntry.asset.usefulLifeYears} years with salvage value{' '}
                    <strong className="text-foreground tabular-nums">
                      {formatMoney(inspectedEntry.val.salvageValue, currency)}
                    </strong>
                    .
                  </div>
                  {scheduleRows.length === 0 ? (
                    <p className="text-xs text-muted-foreground py-8 text-center">
                      This asset is marked as non-depreciable or has zero depreciable base.
                    </p>
                  ) : (
                    <div className="overflow-x-auto rounded-lg border border-border">
                      <table className="w-full text-xs">
                        <thead className="bg-muted/50 text-muted-foreground">
                          <tr>
                            <th className="px-3 py-2 text-left font-medium">Year</th>
                            <th className="px-3 py-2 text-right font-medium">Opening NBV</th>
                            <th className="px-3 py-2 text-right font-medium">Annual Depr.</th>
                            <th className="px-3 py-2 text-right font-medium">Accum. Depr.</th>
                            <th className="px-3 py-2 text-right font-medium">Closing NBV</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-border tabular-nums">
                          {scheduleRows.map((row) => (
                            <tr key={row.yearNumber}>
                              <td className="px-3 py-2 font-medium">{row.yearLabel}</td>
                              <td className="px-3 py-2 text-right">{formatMoney(row.openingNbv, currency)}</td>
                              <td className="px-3 py-2 text-right text-amber-700">{formatMoney(row.annualDepr, currency)}</td>
                              <td className="px-3 py-2 text-right text-muted-foreground">{formatMoney(row.accumulatedDepr, currency)}</td>
                              <td className="px-3 py-2 text-right font-semibold">{formatMoney(row.closingNbv, currency)}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              )}

              {inspectorTab === 'maintenance' && (
                <div className="space-y-6">
                  <form onSubmit={handleLogMaintenance} className="space-y-3 border-b border-border pb-5">
                    <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                      Log Service, Repair or Inspection
                    </h3>
                    <div className="grid gap-3 sm:grid-cols-3">
                      <label className="block space-y-1 text-xs font-medium">
                        <span>Service Date</span>
                        <input
                          type="date"
                          required
                          value={maintForm.date}
                          onChange={(e) => setMaintForm({ ...maintForm, date: e.target.value })}
                          className="h-9 w-full rounded-md border border-input bg-background px-2.5 text-xs"
                        />
                      </label>
                      <label className="block space-y-1 text-xs font-medium">
                        <span>Event Type</span>
                        <select
                          value={maintForm.type}
                          onChange={(e) =>
                            setMaintForm({ ...maintForm, type: e.target.value as AssetMaintenanceLog['type'] })
                          }
                          className="h-9 w-full rounded-md border border-input bg-background px-2.5 text-xs"
                        >
                          <option value="routine_service">Routine Service</option>
                          <option value="repair">Repair</option>
                          <option value="inspection">Inspection</option>
                          <option value="upgrade">Upgrade / Parts</option>
                        </select>
                      </label>
                      <label className="block space-y-1 text-xs font-medium">
                        <span>Cost ({currency})</span>
                        <input
                          type="number"
                          min="0"
                          step="0.01"
                          value={maintForm.cost}
                          onChange={(e) => setMaintForm({ ...maintForm, cost: e.target.value })}
                          className="h-9 w-full rounded-md border border-input bg-background px-2.5 text-xs tabular-nums"
                        />
                      </label>
                    </div>
                    <input
                      required
                      placeholder="Work done (e.g. Replaced printhead dampers & cleaned encoder strip) *"
                      value={maintForm.summary}
                      onChange={(e) => setMaintForm({ ...maintForm, summary: e.target.value })}
                      className="h-9 w-full rounded-md border border-input bg-background px-3 text-xs"
                    />
                    <div className="grid gap-3 sm:grid-cols-3">
                      <input
                        placeholder="Technician / Vendor"
                        value={maintForm.vendor}
                        onChange={(e) => setMaintForm({ ...maintForm, vendor: e.target.value })}
                        className="h-9 rounded-md border border-input bg-background px-3 text-xs"
                      />
                      <label className="block space-y-1 text-xs">
                        <span className="text-muted-foreground">Next Service Due</span>
                        <input
                          type="date"
                          value={maintForm.nextServiceDate}
                          onChange={(e) => setMaintForm({ ...maintForm, nextServiceDate: e.target.value })}
                          className="h-9 w-full rounded-md border border-input bg-background px-2.5 text-xs"
                        />
                      </label>
                      <select
                        value={maintForm.newStatus}
                        onChange={(e) => setMaintForm({ ...maintForm, newStatus: e.target.value })}
                        className="h-9 self-end rounded-md border border-input bg-background px-2.5 text-xs"
                      >
                        <option value="">Keep current status</option>
                        <option value="active">Mark Active in Service</option>
                        <option value="maintenance">Mark Under Maintenance</option>
                      </select>
                    </div>
                    {Number(maintForm.cost || 0) > 0 && (
                      <div className="flex flex-wrap items-center gap-3 text-xs">
                        <label className="inline-flex items-center gap-2 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={maintForm.recordExpense}
                            onChange={(e) => setMaintForm({ ...maintForm, recordExpense: e.target.checked })}
                          />
                          <span>Record as Expense (6300) &amp; deduct from account</span>
                        </label>
                        {maintForm.recordExpense && accounts.length > 0 && (
                          <select
                            value={maintForm.moneyAccountId}
                            onChange={(e) => setMaintForm({ ...maintForm, moneyAccountId: e.target.value })}
                            className="h-8 rounded-md border border-input bg-background px-2 text-xs"
                          >
                            {accounts.map((a) => (
                              <option key={a.id} value={a.id}>
                                {a.name} ({formatMoney(a.balance, currency)})
                              </option>
                            ))}
                          </select>
                        )}
                      </div>
                    )}
                    <div className="flex justify-end">
                      <button
                        type="submit"
                        disabled={busy}
                        className="h-9 rounded-md bg-primary px-4 text-xs font-medium text-primary-foreground hover:opacity-90 cursor-pointer"
                      >
                        {busy ? 'Saving...' : 'Add Maintenance Log'}
                      </button>
                    </div>
                  </form>

                  <div className="space-y-2">
                    <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                      Service History
                    </h3>
                    {(inspectedEntry.asset.maintenanceLogs || []).length === 0 ? (
                      <p className="text-xs text-muted-foreground py-6 text-center">
                        No maintenance logs recorded for this asset yet.
                      </p>
                    ) : (
                      <div className="divide-y divide-border">
                        {(inspectedEntry.asset.maintenanceLogs || []).map((log) => (
                          <div key={log.id} className="py-3 space-y-1 text-xs">
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-semibold text-foreground capitalize">
                                {log.type.replace(/_/g, ' ')} · {formatDate(log.date)}
                              </span>
                              <span className="font-semibold tabular-nums">
                                {log.cost > 0 ? formatMoney(log.cost, currency) : 'No cost'}
                              </span>
                            </div>
                            <p className="text-foreground">{log.summary}</p>
                            <div className="text-muted-foreground">
                              {log.vendor ? `${log.vendor} · ` : ''}Recorded by {log.recordedBy}
                              {log.nextServiceDate ? ` · Next due ${formatDate(log.nextServiceDate)}` : ''}
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Create / Edit Modal */}
      {modal && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
          onClick={() => !busy && setModal(null)}
        >
          <form
            onSubmit={handleSaveAsset}
            onClick={(e) => e.stopPropagation()}
            className="flex max-h-[90vh] w-full max-w-2xl flex-col rounded-xl border border-border bg-card text-card-foreground shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-border px-6 py-4">
              <div>
                <h2 className="text-base font-semibold">
                  {modal.mode === 'create' ? 'Record New Fixed Asset' : `Edit ${modal.assetTag}`}
                </h2>
                <p className="text-xs text-muted-foreground">
                  Depreciation and Balance Sheet valuation update automatically from these details.
                </p>
              </div>
              <button
                type="button"
                disabled={busy}
                onClick={() => setModal(null)}
                aria-label="Close modal"
                className="rounded-md p-1.5 text-muted-foreground hover:bg-secondary cursor-pointer"
              >
                <X className="size-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-6 space-y-5">
              {/* Identity + Photo */}
              <div className="grid gap-4 sm:grid-cols-3">
                <div className="sm:col-span-2 grid gap-3 sm:grid-cols-2">
                  <label className="block space-y-1 text-xs font-medium sm:col-span-2">
                    <span>Asset Name *</span>
                    <input
                      required
                      placeholder="e.g. Mimaki JV150 Large-Format Printer"
                      value={modal.name}
                      onChange={(e) => setModal({ ...modal, name: e.target.value })}
                      className="h-9 w-full rounded-md border border-input bg-background px-3 text-xs"
                    />
                  </label>
                  <label className="block space-y-1 text-xs font-medium">
                    <span>Asset Tag (blank = auto)</span>
                    <input
                      placeholder="e.g. AST-2026-0001"
                      value={modal.assetTag}
                      onChange={(e) => setModal({ ...modal, assetTag: e.target.value })}
                      className="h-9 w-full rounded-md border border-input bg-background px-3 text-xs font-mono"
                    />
                  </label>
                  <label className="block space-y-1 text-xs font-medium">
                    <span>Category *</span>
                    <select
                      value={modal.category}
                      onChange={(e) =>
                        setModal({ ...modal, category: e.target.value as FixedAssetCategory })
                      }
                      className="h-9 w-full rounded-md border border-input bg-background px-2.5 text-xs"
                    >
                      {(Object.keys(ASSET_CATEGORY_LABELS) as FixedAssetCategory[]).map((cat) => (
                        <option key={cat} value={cat}>
                          {ASSET_CATEGORY_LABELS[cat]}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>

                <div className="space-y-1.5">
                  <div className="text-xs font-medium">Asset Photo (Optional)</div>
                  <div className="flex items-center gap-3">
                    {modal.photoDataUrl ? (
                      <img
                        src={modal.photoDataUrl}
                        alt="Asset preview"
                        className="size-16 rounded-lg object-cover border border-border shrink-0"
                      />
                    ) : (
                      <div className="flex size-16 items-center justify-center rounded-lg border border-dashed border-border bg-muted/40 text-muted-foreground shrink-0">
                        <Camera className="size-5" />
                      </div>
                    )}
                    <div className="space-y-1.5 text-xs">
                      <label className="inline-flex h-8 cursor-pointer items-center rounded-md border border-border bg-background px-2.5 text-xs font-medium hover:bg-secondary">
                        <span>Upload Photo</span>
                        <input
                          type="file"
                          accept="image/png,image/jpeg,image/webp"
                          onChange={handlePhotoUpload}
                          className="hidden"
                        />
                      </label>
                      {modal.photoDataUrl && (
                        <button
                          type="button"
                          onClick={() => setModal({ ...modal, photoDataUrl: '' })}
                          className="block text-[11px] text-destructive hover:underline cursor-pointer"
                        >
                          Remove photo
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-3">
                <label className="block space-y-1 text-xs font-medium">
                  <span>Brand / Model</span>
                  <input
                    placeholder="e.g. HP ProBook 450 G9"
                    value={modal.brandModel}
                    onChange={(e) => setModal({ ...modal, brandModel: e.target.value })}
                    className="h-9 w-full rounded-md border border-input bg-background px-3 text-xs"
                  />
                </label>
                <label className="block space-y-1 text-xs font-medium">
                  <span>Serial / Chassis #</span>
                  <input
                    placeholder="Serial number"
                    value={modal.serialNumber}
                    onChange={(e) => setModal({ ...modal, serialNumber: e.target.value })}
                    className="h-9 w-full rounded-md border border-input bg-background px-3 text-xs font-mono"
                  />
                </label>
                <label className="block space-y-1 text-xs font-medium">
                  <span>Supplier / Vendor</span>
                  <input
                    placeholder="Vendor bought from"
                    value={modal.supplierVendor}
                    onChange={(e) => setModal({ ...modal, supplierVendor: e.target.value })}
                    className="h-9 w-full rounded-md border border-input bg-background px-3 text-xs"
                  />
                </label>
              </div>

              {/* Financial & Depreciation */}
              <div className="border-t border-border pt-4 space-y-3">
                <div className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  Acquisition &amp; Depreciation
                </div>
                <div className="grid gap-3 sm:grid-cols-5">
                  <label className="block space-y-1 text-xs font-medium">
                    <span>Purchase Date *</span>
                    <input
                      type="date"
                      required
                      value={modal.purchaseDate}
                      onChange={(e) => setModal({ ...modal, purchaseDate: e.target.value })}
                      className="h-9 w-full rounded-md border border-input bg-background px-2.5 text-xs"
                    />
                  </label>
                  <label className="block space-y-1 text-xs font-medium">
                    <span>Cost ({currency}) *</span>
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      required
                      value={modal.purchaseCost}
                      onChange={(e) => setModal({ ...modal, purchaseCost: e.target.value })}
                      className="h-9 w-full rounded-md border border-input bg-background px-2.5 text-xs tabular-nums"
                    />
                  </label>
                  <label className="block space-y-1 text-xs font-medium">
                    <span>Salvage ({currency})</span>
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      value={modal.salvageValue}
                      onChange={(e) => setModal({ ...modal, salvageValue: e.target.value })}
                      className="h-9 w-full rounded-md border border-input bg-background px-2.5 text-xs tabular-nums"
                    />
                  </label>
                  <label className="block space-y-1 text-xs font-medium">
                    <span>Life (Years)</span>
                    <input
                      type="number"
                      min="0"
                      max="100"
                      step="0.5"
                      value={modal.usefulLifeYears}
                      onChange={(e) => setModal({ ...modal, usefulLifeYears: e.target.value })}
                      className="h-9 w-full rounded-md border border-input bg-background px-2.5 text-xs tabular-nums"
                    />
                  </label>
                  <label className="block space-y-1 text-xs font-medium">
                    <span>Method</span>
                    <select
                      value={modal.depreciationMethod}
                      onChange={(e) =>
                        setModal({
                          ...modal,
                          depreciationMethod: e.target.value as AssetDepreciationMethod,
                        })
                      }
                      className="h-9 w-full rounded-md border border-input bg-background px-2 text-xs"
                    >
                      <option value="straight_line">Straight-Line</option>
                      <option value="declining_balance">Declining (2x)</option>
                      <option value="none">None</option>
                    </select>
                  </label>
                </div>

                {modalPreview && Number(modal.purchaseCost || 0) > 0 && (
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-muted/40 px-3.5 py-2 text-xs text-muted-foreground tabular-nums">
                    <span>
                      Est. Monthly Depr.:{' '}
                      <strong className="text-foreground">{formatMoney(modalPreview.monthlyDepr, currency)}</strong>
                    </span>
                    <span>
                      Annual Depr.:{' '}
                      <strong className="text-foreground">{formatMoney(modalPreview.annualDepr, currency)}</strong>
                    </span>
                    <span>
                      Current NBV:{' '}
                      <strong className="text-primary">{formatMoney(modalPreview.netBookValue, currency)}</strong>
                    </span>
                  </div>
                )}
              </div>

              {/* Assignment & Compliance */}
              <div className="border-t border-border pt-4 space-y-3">
                <div className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  Assignment, Condition &amp; Compliance
                </div>
                <div className="grid gap-3 sm:grid-cols-3">
                  <label className="block space-y-1 text-xs font-medium">
                    <span>Custodian (Staff)</span>
                    <select
                      value={modal.custodianEmployeeId}
                      onChange={(e) => {
                        const emp = employees.find((x) => x.id === e.target.value);
                        setModal({
                          ...modal,
                          custodianEmployeeId: e.target.value,
                          custodianName: emp ? emp.fullName : modal.custodianName,
                        });
                      }}
                      className="h-9 w-full rounded-md border border-input bg-background px-2.5 text-xs"
                    >
                      <option value="">— Custom / Unassigned —</option>
                      {employees.map((emp) => (
                        <option key={emp.id} value={emp.id}>
                          {emp.fullName} ({emp.jobTitle})
                        </option>
                      ))}
                    </select>
                  </label>
                  {!modal.custodianEmployeeId && (
                    <label className="block space-y-1 text-xs font-medium">
                      <span>Custodian Name</span>
                      <input
                        placeholder="Person or department"
                        value={modal.custodianName}
                        onChange={(e) => setModal({ ...modal, custodianName: e.target.value })}
                        className="h-9 w-full rounded-md border border-input bg-background px-3 text-xs"
                      />
                    </label>
                  )}
                  <label className="block space-y-1 text-xs font-medium">
                    <span>Physical Location</span>
                    <input
                      placeholder="e.g. Press Room Bay 2"
                      value={modal.location}
                      onChange={(e) => setModal({ ...modal, location: e.target.value })}
                      className="h-9 w-full rounded-md border border-input bg-background px-3 text-xs"
                    />
                  </label>
                  <label className="block space-y-1 text-xs font-medium">
                    <span>Condition</span>
                    <select
                      value={modal.condition}
                      onChange={(e) => setModal({ ...modal, condition: e.target.value as AssetCondition })}
                      className="h-9 w-full rounded-md border border-input bg-background px-2.5 text-xs"
                    >
                      {(Object.keys(ASSET_CONDITION_LABELS) as AssetCondition[]).map((c) => (
                        <option key={c} value={c}>
                          {ASSET_CONDITION_LABELS[c]}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="block space-y-1 text-xs font-medium">
                    <span>Status</span>
                    <select
                      value={modal.status}
                      onChange={(e) => setModal({ ...modal, status: e.target.value as AssetStatus })}
                      className="h-9 w-full rounded-md border border-input bg-background px-2.5 text-xs"
                    >
                      {(Object.keys(ASSET_STATUS_LABELS) as AssetStatus[]).map((st) => (
                        <option key={st} value={st}>
                          {ASSET_STATUS_LABELS[st]}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="block space-y-1 text-xs font-medium">
                    <span>Next Service Due</span>
                    <input
                      type="date"
                      value={modal.nextServiceDate}
                      onChange={(e) => setModal({ ...modal, nextServiceDate: e.target.value })}
                      className="h-9 w-full rounded-md border border-input bg-background px-2.5 text-xs"
                    />
                  </label>
                  <label className="block space-y-1 text-xs font-medium">
                    <span>Warranty Expiry</span>
                    <input
                      type="date"
                      value={modal.warrantyExpiry}
                      onChange={(e) => setModal({ ...modal, warrantyExpiry: e.target.value })}
                      className="h-9 w-full rounded-md border border-input bg-background px-2.5 text-xs"
                    />
                  </label>
                </div>

                {(modal.status === 'disposed' || modal.status === 'written_off') && (
                  <div className="grid gap-3 sm:grid-cols-3 rounded-lg border border-destructive/30 bg-destructive/5 p-3">
                    <label className="block space-y-1 text-xs font-medium">
                      <span>Disposal Date</span>
                      <input
                        type="date"
                        value={modal.disposalDate}
                        onChange={(e) => setModal({ ...modal, disposalDate: e.target.value })}
                        className="h-9 w-full rounded-md border border-input bg-background px-2.5 text-xs"
                      />
                    </label>
                    <label className="block space-y-1 text-xs font-medium">
                      <span>Disposal Proceeds ({currency})</span>
                      <input
                        type="number"
                        min="0"
                        step="0.01"
                        value={modal.disposalAmount}
                        onChange={(e) => setModal({ ...modal, disposalAmount: e.target.value })}
                        className="h-9 w-full rounded-md border border-input bg-background px-2.5 text-xs tabular-nums"
                      />
                    </label>
                    <label className="block space-y-1 text-xs font-medium">
                      <span>Disposal Reason / Notes</span>
                      <input
                        placeholder="Sold / Scrapped / Damaged"
                        value={modal.disposalNotes}
                        onChange={(e) => setModal({ ...modal, disposalNotes: e.target.value })}
                        className="h-9 w-full rounded-md border border-input bg-background px-2.5 text-xs"
                      />
                    </label>
                  </div>
                )}

                {modal.mode === 'create' && (
                  <div className="space-y-2 border-t border-border pt-3 text-xs">
                    <div className="flex flex-wrap items-center gap-3">
                      <label className="inline-flex items-center gap-2 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={modal.deductFromAccount}
                          onChange={(e) =>
                            setModal({ ...modal, deductFromAccount: e.target.checked })
                          }
                        />
                        <span>Deduct acquisition cost from Cash / MoMo / Bank account</span>
                      </label>
                      {modal.deductFromAccount && accounts.length > 0 && (
                        <select
                          value={modal.moneyAccountId}
                          onChange={(e) => setModal({ ...modal, moneyAccountId: e.target.value })}
                          className="h-8 rounded-md border border-input bg-background px-2 text-xs"
                        >
                          {accounts.map((a) => (
                            <option key={a.id} value={a.id}>
                              {a.name} ({formatMoney(a.balance, currency)})
                            </option>
                          ))}
                        </select>
                      )}
                    </div>
                    <label className="inline-flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={modal.postToLedger}
                        onChange={(e) => setModal({ ...modal, postToLedger: e.target.checked })}
                      />
                      <span>Post double-entry journal voucher (DR 1500 Machinery &amp; equipment)</span>
                    </label>
                  </div>
                )}

                <label className="block space-y-1 text-xs font-medium">
                  <span>Notes</span>
                  <textarea
                    rows={2}
                    placeholder="Additional operational or maintenance remarks..."
                    value={modal.notes}
                    onChange={(e) => setModal({ ...modal, notes: e.target.value })}
                    className="w-full rounded-md border border-input bg-background p-2.5 text-xs"
                  />
                </label>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 border-t border-border px-6 py-3.5">
              <button
                type="button"
                disabled={busy}
                onClick={() => setModal(null)}
                className="h-9 rounded-lg border border-border px-4 text-xs font-medium hover:bg-secondary cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={busy}
                className="h-9 rounded-lg bg-primary px-5 text-xs font-medium text-primary-foreground hover:opacity-90 cursor-pointer disabled:opacity-50"
              >
                {busy ? 'Saving...' : modal.mode === 'create' ? 'Save Fixed Asset' : 'Update Asset'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Printable Asset Tag Modal */}
      {tagAsset && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
          onClick={() => setTagAsset(null)}
        >
          <div
            className="max-h-[90vh] w-full max-w-sm overflow-y-auto rounded-xl border border-border bg-white text-slate-900 p-5 sm:p-6 shadow-2xl space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="border-b border-slate-200 pb-3 flex items-center justify-between">
              <div>
                <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                  {activeBusiness?.name || "G'GAP Property"}
                </div>
                <div className="text-lg font-bold font-mono tracking-tight">{tagAsset.assetTag}</div>
              </div>
              <button
                type="button"
                onClick={() => setTagAsset(null)}
                aria-label="Close asset tag"
                className="rounded-md p-1 text-slate-400 hover:bg-slate-100 print:hidden cursor-pointer"
              >
                <X className="size-4" />
              </button>
            </div>

            <div className="space-y-1.5 text-xs">
              <div className="text-sm font-semibold">{tagAsset.name}</div>
              <div className="text-slate-600">
                {ASSET_CATEGORY_LABELS[tagAsset.category]} · {tagAsset.location}
              </div>
              <div className="grid grid-cols-2 gap-2 pt-2 text-[11px] text-slate-600">
                <div>
                  <span className="block text-slate-400">Serial Number</span>
                  <span className="font-mono font-medium text-slate-900">{tagAsset.serialNumber || 'N/A'}</span>
                </div>
                <div>
                  <span className="block text-slate-400">Purchased</span>
                  <span className="font-medium text-slate-900">{formatDate(tagAsset.purchaseDate)}</span>
                </div>
                <div className="col-span-2">
                  <span className="block text-slate-400">Custodian</span>
                  <span className="font-medium text-slate-900">{tagAsset.custodianName || 'General Inventory'}</span>
                </div>
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-slate-200 print:hidden">
              <button
                type="button"
                onClick={() => setTagAsset(null)}
                className="h-8 rounded-md border border-slate-300 px-3 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Close
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex h-8 items-center gap-1.5 rounded-md bg-slate-900 px-3.5 text-xs font-medium text-white hover:bg-slate-800 cursor-pointer"
              >
                <Printer className="size-3.5" />
                Print Tag
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Delete Confirm */}
      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete Fixed Asset"
        message={
          deleteTarget
            ? `Permanently delete ${deleteTarget.assetTag} (${deleteTarget.name}) from the Fixed Assets Register? Recorded cash balances and journal entries will not be altered.`
            : ''
        }
        confirmLabel="Delete Asset"
        busy={busy}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => void handleConfirmDelete()}
      />
    </div>
  );
}
