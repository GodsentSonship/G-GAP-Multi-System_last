import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  BarChart3,
  Boxes,
  CalendarClock,
  CheckCircle2,
  ClipboardList,
  Clock,
  Download,
  Droplets,
  Factory,
  FlaskConical,
  HardDrive,
  Plus,
  Printer,
  RefreshCw,
  Search,
  Truck,
  Wallet,
  Wrench,
  X,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { api } from '../lib/api';
import { formatMoney } from '../lib/format';
import { WATER_EQUIPMENT_TYPES } from '../lib/sachetWaterConfig';
import type { WaterMaintenanceLog } from '../types/ggap';

type MaintenanceStatus = 'open' | 'in_progress' | 'resolved';
type MaintenanceType = 'scheduled_service' | 'fault_report' | 'repair';

const ENTRY_TYPE_LABELS: Record<MaintenanceType, string> = {
  scheduled_service: 'Scheduled Service',
  fault_report: 'Fault Report',
  repair: 'Repair',
};

const STATUS_META: Record<MaintenanceStatus, { label: string; className: string }> = {
  open: {
    label: 'Open',
    className:
      'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-500/15 dark:text-rose-300 dark:border-rose-500/30',
  },
  in_progress: {
    label: 'In Progress',
    className:
      'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-500/15 dark:text-amber-300 dark:border-amber-500/30',
  },
  resolved: {
    label: 'Resolved',
    className:
      'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-500/15 dark:text-emerald-300 dark:border-emerald-500/30',
  },
};

function todayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

function daysUntil(isoDate?: string): number | null {
  if (!isoDate) return null;
  const target = new Date(`${isoDate.slice(0, 10)}T00:00:00`).getTime();
  if (Number.isNaN(target)) return null;
  const today = new Date(`${todayIso()}T00:00:00`).getTime();
  return Math.round((target - today) / 86400000);
}

function formatDuration(mins: number): string {
  if (!mins || mins <= 0) return '0m';
  if (mins < 60) return `${mins}m`;
  const hrs = Math.floor(mins / 60);
  const rem = mins % 60;
  return rem ? `${hrs}h ${rem}m` : `${hrs}h`;
}

function escapeCsvCell(value: unknown): string {
  const s = value === null || value === undefined ? '' : String(value);
  if (/[",\n\r]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

function downloadCsv(filename: string, headers: string[], rows: Array<Array<unknown>>) {
  const lines = [headers.map(escapeCsvCell).join(','), ...rows.map((r) => r.map(escapeCsvCell).join(','))];
  const blob = new Blob([lines.join('\r\n')], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

// ---------------------------------------------------------------------------
// Machine Maintenance Page
// ---------------------------------------------------------------------------

export function WaterMaintenancePage() {
  const { activeBusiness, workspace, refreshWorkspace, toast, navigate } = useApp();
  const businessId = activeBusiness?.id || '';

  const logs = useMemo(
    () =>
      (workspace?.waterMaintenanceLogs || [])
        .filter((m) => m.businessId === businessId)
        .sort((a, b) => (b.serviceDate || b.createdAt).localeCompare(a.serviceDate || a.createdAt)),
    [workspace?.waterMaintenanceLogs, businessId]
  );

  const assets = useMemo(
    () =>
      (workspace?.assets || []).filter(
        (a) => a.businessId === businessId && a.status !== 'disposed' && a.status !== 'written_off'
      ),
    [workspace?.assets, businessId]
  );

  const assetById = useMemo(() => new Map(assets.map((a) => [a.id, a])), [assets]);

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | MaintenanceStatus>('all');
  const [typeFilter, setTypeFilter] = useState<'all' | MaintenanceType>('all');

  // Create modal state
  const [showCreate, setShowCreate] = useState(false);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({
    assetId: '',
    equipmentName: WATER_EQUIPMENT_TYPES[0] as string,
    entryType: 'fault_report' as MaintenanceType,
    status: 'open' as MaintenanceStatus,
    serviceDate: todayIso(),
    nextServiceDate: '',
    issueSummary: '',
    sparePartsUsed: '',
    maintenanceCost: '',
    downtimeMins: '',
  });

  // Edit / Resolve modal state
  const [editingLog, setEditingLog] = useState<WaterMaintenanceLog | null>(null);
  const [editForm, setEditForm] = useState({
    equipmentName: '',
    issueSummary: '',
    sparePartsUsed: '',
    maintenanceCost: '',
    downtimeMins: '',
    nextServiceDate: '',
    status: 'open' as MaintenanceStatus,
  });

  const kpis = useMemo(() => {
    const open = logs.filter((l) => l.status === 'open').length;
    const inProgress = logs.filter((l) => l.status === 'in_progress').length;
    const resolved = logs.filter((l) => l.status === 'resolved').length;
    const totalCost = logs.reduce((s, l) => s + Number(l.maintenanceCost || 0), 0);
    const totalDowntime = logs.reduce((s, l) => s + Number(l.downtimeMins || 0), 0);
    return { total: logs.length, open, inProgress, resolved, totalCost, totalDowntime };
  }, [logs]);

  const upcomingServices = useMemo(() => {
    const items: Array<{
      id: string;
      name: string;
      source: 'asset' | 'log';
      nextDate: string;
      days: number;
      detail?: string;
    }> = [];

    const seenAssets = new Set<string>();
    for (const a of assets) {
      const d = daysUntil(a.nextServiceDate);
      if (a.nextServiceDate && d !== null && d <= 30) {
        seenAssets.add(a.id);
        items.push({
          id: `asset-${a.id}`,
          name: a.name,
          source: 'asset',
          nextDate: a.nextServiceDate.slice(0, 10),
          days: d,
          detail: a.assetTag ? `Asset ${a.assetTag}` : a.location,
        });
      }
    }

    const latestByEquip = new Map<string, WaterMaintenanceLog>();
    for (const log of logs) {
      if (!log.nextServiceDate) continue;
      if (log.assetId && seenAssets.has(log.assetId)) continue;
      const key = log.equipmentName.toLowerCase();
      if (!latestByEquip.has(key)) {
        latestByEquip.set(key, log);
      }
    }
    for (const log of latestByEquip.values()) {
      const d = daysUntil(log.nextServiceDate);
      if (log.nextServiceDate && d !== null && d <= 30) {
        items.push({
          id: `log-${log.id}`,
          name: log.equipmentName,
          source: 'log',
          nextDate: log.nextServiceDate.slice(0, 10),
          days: d,
          detail: log.issueSummary,
        });
      }
    }

    return items.sort((a, b) => a.days - b.days);
  }, [assets, logs]);

  const filteredLogs = useMemo(() => {
    const q = search.trim().toLowerCase();
    return logs.filter((l) => {
      if (statusFilter !== 'all' && l.status !== statusFilter) return false;
      if (typeFilter !== 'all' && l.entryType !== typeFilter) return false;
      if (!q) return true;
      return (
        l.equipmentName.toLowerCase().includes(q) ||
        l.issueSummary.toLowerCase().includes(q) ||
        (l.sparePartsUsed || '').toLowerCase().includes(q) ||
        l.reportedBy.toLowerCase().includes(q)
      );
    });
  }, [logs, search, statusFilter, typeFilter]);

  function openCreateModal(presetEquipment?: string) {
    setForm({
      assetId: '',
      equipmentName: presetEquipment || (WATER_EQUIPMENT_TYPES[0] as string),
      entryType: 'fault_report',
      status: 'open',
      serviceDate: todayIso(),
      nextServiceDate: '',
      issueSummary: '',
      sparePartsUsed: '',
      maintenanceCost: '',
      downtimeMins: '',
    });
    setShowCreate(true);
  }

  function handleSelectAsset(assetId: string) {
    const asset = assetById.get(assetId);
    setForm((prev) => ({
      ...prev,
      assetId,
      equipmentName: asset ? asset.name : prev.equipmentName,
    }));
  }

  async function handleCreateSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!businessId) return;
    if (!form.equipmentName.trim() || !form.issueSummary.trim()) {
      toast('Equipment name and issue/service summary are required.', 'error');
      return;
    }
    setSaving(true);
    try {
      await api.createWaterMaintenance({
        businessId,
        assetId: form.assetId || undefined,
        equipmentName: form.equipmentName.trim(),
        entryType: form.entryType,
        status: form.status,
        serviceDate: form.serviceDate,
        nextServiceDate: form.nextServiceDate || undefined,
        issueSummary: form.issueSummary.trim(),
        sparePartsUsed: form.sparePartsUsed.trim() || undefined,
        maintenanceCost: Number(form.maintenanceCost || 0),
        downtimeMins: Number(form.downtimeMins || 0),
      });
      await refreshWorkspace();
      setShowCreate(false);
      toast(
        form.assetId
          ? 'Maintenance log saved and synced to Fixed Assets history.'
          : 'Maintenance log saved.'
      );
    } catch (err) {
      toast((err as Error).message || 'Could not save maintenance log.', 'error');
    } finally {
      setSaving(false);
    }
  }

  function openEditModal(log: WaterMaintenanceLog) {
    setEditingLog(log);
    setEditForm({
      equipmentName: log.equipmentName,
      issueSummary: log.issueSummary,
      sparePartsUsed: log.sparePartsUsed || '',
      maintenanceCost: log.maintenanceCost ? String(log.maintenanceCost) : '',
      downtimeMins: log.downtimeMins ? String(log.downtimeMins) : '',
      nextServiceDate: log.nextServiceDate ? log.nextServiceDate.slice(0, 10) : '',
      status: log.status,
    });
  }

  async function handleEditSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!editingLog) return;
    if (!editForm.equipmentName.trim() || !editForm.issueSummary.trim()) {
      toast('Equipment name and summary are required.', 'error');
      return;
    }
    setSaving(true);
    try {
      await api.updateWaterMaintenance(editingLog.id, {
        equipmentName: editForm.equipmentName.trim(),
        issueSummary: editForm.issueSummary.trim(),
        sparePartsUsed: editForm.sparePartsUsed.trim(),
        maintenanceCost: Number(editForm.maintenanceCost || 0),
        downtimeMins: Number(editForm.downtimeMins || 0),
        nextServiceDate: editForm.nextServiceDate || '',
        status: editForm.status,
      });
      await refreshWorkspace();
      setEditingLog(null);
      toast('Maintenance record updated.');
    } catch (err) {
      toast((err as Error).message || 'Could not update maintenance log.', 'error');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-xs font-medium text-sky-700 dark:text-sky-400">
            <Wrench className="size-3.5" />
            <span>Sachet Water Production &amp; Distribution</span>
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-foreground">Machine Maintenance</h1>
          <p className="text-sm text-muted-foreground">
            Track faults, repairs, downtime, spare parts, and scheduled servicing. Link entries to Fixed Assets for unified history.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 print:hidden">
          <button
            type="button"
            onClick={() => navigate('/finance/assets')}
            className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-card px-3 py-2 text-xs font-medium text-foreground hover:bg-muted cursor-pointer"
          >
            <HardDrive className="size-3.5 text-sky-600 dark:text-sky-400" />
            Fixed Assets ({assets.length})
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-card px-3 py-2 text-xs font-medium text-foreground hover:bg-muted cursor-pointer"
          >
            <Printer className="size-3.5" />
            Print Log
          </button>
          <button
            type="button"
            onClick={() => openCreateModal()}
            className="inline-flex items-center gap-1.5 rounded-lg bg-sky-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-sky-700 cursor-pointer"
          >
            <Plus className="size-3.5" />
            Log Fault / Service
          </button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        <div className="rounded-xl border border-border bg-card p-4">
          <div className="flex items-center justify-between text-xs text-muted-foreground">
            <span>Total Logs</span>
            <ClipboardList className="size-4 text-sky-600 dark:text-sky-400" />
          </div>
          <p className="mt-2 text-2xl font-bold tabular-nums text-foreground">{kpis.total}</p>
        </div>
        <div className="rounded-xl border border-border bg-card p-4">
          <div className="flex items-center justify-between text-xs text-muted-foreground">
            <span>Open Issues</span>
            <AlertTriangle className="size-4 text-rose-600 dark:text-rose-400" />
          </div>
          <p className="mt-2 text-2xl font-bold tabular-nums text-rose-700 dark:text-rose-400">
            {kpis.open}
          </p>
        </div>
        <div className="rounded-xl border border-border bg-card p-4">
          <div className="flex items-center justify-between text-xs text-muted-foreground">
            <span>In Progress</span>
            <Wrench className="size-4 text-amber-600 dark:text-amber-400" />
          </div>
          <p className="mt-2 text-2xl font-bold tabular-nums text-amber-700 dark:text-amber-400">
            {kpis.inProgress}
          </p>
        </div>
        <div className="rounded-xl border border-border bg-card p-4">
          <div className="flex items-center justify-between text-xs text-muted-foreground">
            <span>Total Repair Cost</span>
            <Wallet className="size-4 text-sky-600 dark:text-sky-400" />
          </div>
          <p className="mt-2 text-xl font-bold tabular-nums text-foreground">
            {formatMoney(kpis.totalCost)}
          </p>
        </div>
        <div className="rounded-xl border border-border bg-card p-4 col-span-2 sm:col-span-1">
          <div className="flex items-center justify-between text-xs text-muted-foreground">
            <span>Total Downtime</span>
            <Clock className="size-4 text-indigo-600 dark:text-indigo-400" />
          </div>
          <p className="mt-2 text-xl font-bold tabular-nums text-foreground">
            {formatDuration(kpis.totalDowntime)}
          </p>
          <p className="text-[11px] tabular-nums text-muted-foreground">{kpis.totalDowntime} min</p>
        </div>
      </div>

      {/* Upcoming Scheduled Service Reminders */}
      {upcomingServices.length > 0 && (
        <div className="rounded-xl border border-sky-200 bg-sky-50/70 p-4 dark:border-sky-500/30 dark:bg-sky-950/30">
          <div className="mb-3 flex items-center gap-2">
            <CalendarClock className="size-4 text-sky-700 dark:text-sky-400" />
            <h2 className="text-sm font-semibold text-sky-950 dark:text-sky-100">
              Upcoming &amp; Overdue Scheduled Services
            </h2>
            <span className="ml-auto text-xs tabular-nums text-sky-700 dark:text-sky-300">
              {upcomingServices.length} due within 30 days
            </span>
          </div>
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {upcomingServices.map((item) => {
              const overdue = item.days < 0;
              const dueSoon = item.days >= 0 && item.days <= 7;
              return (
                <div
                  key={item.id}
                  className="flex items-start justify-between gap-3 rounded-lg border border-sky-200/80 bg-card p-3 dark:border-sky-500/20"
                >
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-foreground">{item.name}</p>
                    <p className="truncate text-xs text-muted-foreground">
                      {item.detail || (item.source === 'asset' ? 'Linked Fixed Asset' : 'Service Schedule')}
                    </p>
                  </div>
                  <div className="shrink-0 text-right">
                    <p className="text-xs font-medium tabular-nums text-foreground">{item.nextDate}</p>
                    <p
                      className={`text-[11px] font-semibold ${
                        overdue
                          ? 'text-rose-600 dark:text-rose-400'
                          : dueSoon
                          ? 'text-amber-600 dark:text-amber-400'
                          : 'text-sky-700 dark:text-sky-400'
                      }`}
                    >
                      {overdue
                        ? `${Math.abs(item.days)}d overdue`
                        : item.days === 0
                        ? 'Due today'
                        : `In ${item.days}d`}
                    </p>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Quick Equipment Selector */}
      <div className="rounded-xl border border-border bg-card p-4 print:hidden">
        <div className="mb-2.5 flex items-center justify-between">
          <h2 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            Plant Equipment Quick Log
          </h2>
          <span className="text-xs text-muted-foreground">Click to log fault or service</span>
        </div>
        <div className="flex flex-wrap gap-2">
          {WATER_EQUIPMENT_TYPES.map((eq) => (
            <button
              key={eq}
              type="button"
              onClick={() => openCreateModal(eq)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-background px-3 py-1.5 text-xs font-medium text-foreground hover:border-sky-400 hover:bg-sky-50 dark:hover:bg-sky-950/40 cursor-pointer"
            >
              <Plus className="size-3 text-sky-600 dark:text-sky-400" />
              {eq}
            </button>
          ))}
        </div>
      </div>

      {/* Filters & Log Table */}
      <div className="rounded-xl border border-border bg-card overflow-hidden">
        <div className="flex flex-col gap-3 border-b border-border p-4 sm:flex-row sm:items-center sm:justify-between print:hidden">
          <div className="relative flex-1 max-w-sm">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search equipment, issue, parts, or reporter..."
              className="w-full rounded-lg border border-border bg-background py-2 pl-9 pr-3 text-xs text-foreground placeholder:text-muted-foreground focus:border-sky-500 focus:outline-none"
            />
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as 'all' | MaintenanceStatus)}
              className="rounded-lg border border-border bg-background px-3 py-2 text-xs text-foreground focus:border-sky-500 focus:outline-none"
            >
              <option value="all">All Statuses</option>
              <option value="open">Open</option>
              <option value="in_progress">In Progress</option>
              <option value="resolved">Resolved</option>
            </select>
            <select
              value={typeFilter}
              onChange={(e) => setTypeFilter(e.target.value as 'all' | MaintenanceType)}
              className="rounded-lg border border-border bg-background px-3 py-2 text-xs text-foreground focus:border-sky-500 focus:outline-none"
            >
              <option value="all">All Entry Types</option>
              <option value="fault_report">Fault Report</option>
              <option value="repair">Repair</option>
              <option value="scheduled_service">Scheduled Service</option>
            </select>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-border bg-muted/40 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
              <tr>
                <th className="px-4 py-3">Date</th>
                <th className="px-4 py-3">Equipment</th>
                <th className="px-4 py-3">Type</th>
                <th className="px-4 py-3">Issue / Service Summary</th>
                <th className="px-4 py-3 text-right">Cost</th>
                <th className="px-4 py-3 text-right">Downtime</th>
                <th className="px-4 py-3">Next Service</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right print:hidden">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {filteredLogs.length === 0 ? (
                <tr>
                  <td colSpan={9} className="px-4 py-12 text-center text-sm text-muted-foreground">
                    {logs.length === 0
                      ? 'No maintenance records logged yet. Click "Log Fault / Service" to record your first entry.'
                      : 'No maintenance records match the current filters.'}
                  </td>
                </tr>
              ) : (
                filteredLogs.map((log) => {
                  const statusMeta = STATUS_META[log.status] || STATUS_META.open;
                  const linkedAsset = log.assetId ? assetById.get(log.assetId) : undefined;
                  return (
                    <tr key={log.id} className="hover:bg-muted/20 transition-colors">
                      <td className="px-4 py-3 whitespace-nowrap tabular-nums text-foreground">
                        {log.serviceDate?.slice(0, 10) || log.createdAt.slice(0, 10)}
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-medium text-foreground">{log.equipmentName}</div>
                        {linkedAsset && (
                          <div className="inline-flex items-center gap-1 text-[11px] text-sky-700 dark:text-sky-400">
                            <HardDrive className="size-3" />
                            <span>{linkedAsset.assetTag || 'Linked Asset'}</span>
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap text-muted-foreground">
                        {ENTRY_TYPE_LABELS[log.entryType] || log.entryType}
                      </td>
                      <td className="px-4 py-3 max-w-xs">
                        <p className="text-foreground">{log.issueSummary}</p>
                        {log.sparePartsUsed && (
                          <p className="mt-0.5 text-[11px] text-muted-foreground">
                            Parts: {log.sparePartsUsed}
                          </p>
                        )}
                        <p className="mt-0.5 text-[11px] text-muted-foreground">
                          By {log.reportedBy}
                          {log.resolvedBy ? ` · Resolved by ${log.resolvedBy}` : ''}
                        </p>
                      </td>
                      <td className="px-4 py-3 text-right whitespace-nowrap tabular-nums font-medium text-foreground">
                        {formatMoney(log.maintenanceCost)}
                      </td>
                      <td className="px-4 py-3 text-right whitespace-nowrap tabular-nums text-foreground">
                        {formatDuration(log.downtimeMins)}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap tabular-nums text-muted-foreground">
                        {log.nextServiceDate ? log.nextServiceDate.slice(0, 10) : '—'}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <span
                          className={`inline-flex items-center rounded-md border px-2 py-0.5 text-[11px] font-medium ${statusMeta.className}`}
                        >
                          {statusMeta.label}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right whitespace-nowrap print:hidden">
                        <button
                          type="button"
                          onClick={() => openEditModal(log)}
                          className="rounded-md border border-border px-2.5 py-1 text-[11px] font-medium text-foreground hover:bg-muted cursor-pointer"
                        >
                          {log.status === 'resolved' ? 'Edit' : 'Update'}
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Create Modal */}
      {showCreate && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs">
          <div className="w-full max-w-lg rounded-2xl border border-border bg-card shadow-xl overflow-hidden">
            <div className="flex items-center justify-between border-b border-border px-5 py-4">
              <div className="flex items-center gap-2">
                <Wrench className="size-4 text-sky-600 dark:text-sky-400" />
                <h2 className="text-base font-semibold text-foreground">Log Fault / Service</h2>
              </div>
              <button
                type="button"
                onClick={() => setShowCreate(false)}
                className="rounded-lg p-1 text-muted-foreground hover:bg-muted cursor-pointer"
              >
                <X className="size-4" />
              </button>
            </div>
            <form onSubmit={handleCreateSubmit} className="space-y-4 p-5 max-h-[80vh] overflow-y-auto">
              <div>
                <label className="mb-1 block text-xs font-medium text-foreground">
                  Link to Fixed Asset (optional)
                </label>
                <select
                  value={form.assetId}
                  onChange={(e) => handleSelectAsset(e.target.value)}
                  className="w-full rounded-lg border border-border bg-background px-3 py-2 text-xs text-foreground focus:border-sky-500 focus:outline-none"
                >
                  <option value="">No linked asset (standalone log)</option>
                  {assets.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name} {a.assetTag ? `(${a.assetTag})` : ''}
                    </option>
                  ))}
                </select>
                {form.assetId && (
                  <p className="mt-1 text-[11px] text-sky-700 dark:text-sky-400">
                    This entry will also be recorded inside the linked Fixed Asset&apos;s maintenance history.
                  </p>
                )}
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-medium text-foreground">
                    Equipment Name *
                  </label>
                  <input
                    type="text"
                    required
                    value={form.equipmentName}
                    onChange={(e) => setForm((p) => ({ ...p, equipmentName: e.target.value }))}
                    placeholder="e.g. Sachet Machine #1"
                    className="w-full rounded-lg border border-border bg-background px-3 py-2 text-xs text-foreground focus:border-sky-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-foreground">Entry Type</label>
                  <select
                    value={form.entryType}
                    onChange={(e) =>
                      setForm((p) => ({ ...p, entryType: e.target.value as MaintenanceType }))
                    }
                    className="w-full rounded-lg border border-border bg-background px-3 py-2 text-xs text-foreground focus:border-sky-500 focus:outline-none"
                  >
                    <option value="fault_report">Fault Report</option>
                    <option value="repair">Repair</option>
                    <option value="scheduled_service">Scheduled Service</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-foreground">
                  Issue / Service Summary *
                </label>
                <textarea
                  required
                  rows={3}
                  value={form.issueSummary}
                  onChange={(e) => setForm((p) => ({ ...p, issueSummary: e.target.value }))}
                  placeholder="Describe the fault, repair carried out, or routine service checks..."
                  className="w-full rounded-lg border border-border bg-background px-3 py-2 text-xs text-foreground focus:border-sky-500 focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-foreground">
                  Spare Parts Used (optional)
                </label>
                <input
                  type="text"
                  value={form.sparePartsUsed}
                  onChange={(e) => setForm((p) => ({ ...p, sparePartsUsed: e.target.value }))}
                  placeholder="e.g. UV bulb 55W, heating element, bearing"
                  className="w-full rounded-lg border border-border bg-background px-3 py-2 text-xs text-foreground focus:border-sky-500 focus:outline-none"
                />
              </div>

              <div className="grid gap-3 sm:grid-cols-3">
                <div>
                  <label className="mb-1 block text-xs font-medium text-foreground">
                    Cost (GH₵)
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={form.maintenanceCost}
                    onChange={(e) => setForm((p) => ({ ...p, maintenanceCost: e.target.value }))}
                    placeholder="0.00"
                    className="w-full rounded-lg border border-border bg-background px-3 py-2 text-xs tabular-nums text-foreground focus:border-sky-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-foreground">
                    Downtime (mins)
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="1"
                    value={form.downtimeMins}
                    onChange={(e) => setForm((p) => ({ ...p, downtimeMins: e.target.value }))}
                    placeholder="0"
                    className="w-full rounded-lg border border-border bg-background px-3 py-2 text-xs tabular-nums text-foreground focus:border-sky-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-foreground">Status</label>
                  <select
                    value={form.status}
                    onChange={(e) =>
                      setForm((p) => ({ ...p, status: e.target.value as MaintenanceStatus }))
                    }
                    className="w-full rounded-lg border border-border bg-background px-3 py-2 text-xs text-foreground focus:border-sky-500 focus:outline-none"
                  >
                    <option value="open">Open</option>
                    <option value="in_progress">In Progress</option>
                    <option value="resolved">Resolved</option>
                  </select>
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-medium text-foreground">
                    Service Date
                  </label>
                  <input
                    type="date"
                    value={form.serviceDate}
                    onChange={(e) => setForm((p) => ({ ...p, serviceDate: e.target.value }))}
                    className="w-full rounded-lg border border-border bg-background px-3 py-2 text-xs tabular-nums text-foreground focus:border-sky-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-foreground">
                    Next Service Date (optional)
                  </label>
                  <input
                    type="date"
                    value={form.nextServiceDate}
                    onChange={(e) => setForm((p) => ({ ...p, nextServiceDate: e.target.value }))}
                    className="w-full rounded-lg border border-border bg-background px-3 py-2 text-xs tabular-nums text-foreground focus:border-sky-500 focus:outline-none"
                  />
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-border">
                <button
                  type="button"
                  onClick={() => setShowCreate(false)}
                  className="rounded-lg border border-border px-3.5 py-2 text-xs font-medium text-foreground hover:bg-muted cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="rounded-lg bg-sky-600 px-4 py-2 text-xs font-semibold text-white hover:bg-sky-700 disabled:opacity-60 cursor-pointer"
                >
                  {saving ? 'Saving...' : 'Save Log'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Update / Resolve Modal */}
      {editingLog && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs">
          <div className="w-full max-w-lg rounded-2xl border border-border bg-card shadow-xl overflow-hidden">
            <div className="flex items-center justify-between border-b border-border px-5 py-4">
              <div className="flex items-center gap-2">
                <CheckCircle2 className="size-4 text-sky-600 dark:text-sky-400" />
                <h2 className="text-base font-semibold text-foreground">Update Maintenance Log</h2>
              </div>
              <button
                type="button"
                onClick={() => setEditingLog(null)}
                className="rounded-lg p-1 text-muted-foreground hover:bg-muted cursor-pointer"
              >
                <X className="size-4" />
              </button>
            </div>
            <form onSubmit={handleEditSubmit} className="space-y-4 p-5">
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-medium text-foreground">
                    Equipment Name
                  </label>
                  <input
                    type="text"
                    required
                    value={editForm.equipmentName}
                    onChange={(e) => setEditForm((p) => ({ ...p, equipmentName: e.target.value }))}
                    className="w-full rounded-lg border border-border bg-background px-3 py-2 text-xs text-foreground focus:border-sky-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-foreground">Status</label>
                  <select
                    value={editForm.status}
                    onChange={(e) =>
                      setEditForm((p) => ({ ...p, status: e.target.value as MaintenanceStatus }))
                    }
                    className="w-full rounded-lg border border-border bg-background px-3 py-2 text-xs text-foreground focus:border-sky-500 focus:outline-none"
                  >
                    <option value="open">Open</option>
                    <option value="in_progress">In Progress</option>
                    <option value="resolved">Resolved</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-foreground">
                  Issue / Service Summary
                </label>
                <textarea
                  required
                  rows={3}
                  value={editForm.issueSummary}
                  onChange={(e) => setEditForm((p) => ({ ...p, issueSummary: e.target.value }))}
                  className="w-full rounded-lg border border-border bg-background px-3 py-2 text-xs text-foreground focus:border-sky-500 focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-foreground">
                  Spare Parts Used
                </label>
                <input
                  type="text"
                  value={editForm.sparePartsUsed}
                  onChange={(e) => setEditForm((p) => ({ ...p, sparePartsUsed: e.target.value }))}
                  className="w-full rounded-lg border border-border bg-background px-3 py-2 text-xs text-foreground focus:border-sky-500 focus:outline-none"
                />
              </div>

              <div className="grid gap-3 sm:grid-cols-3">
                <div>
                  <label className="mb-1 block text-xs font-medium text-foreground">
                    Cost (GH₵)
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={editForm.maintenanceCost}
                    onChange={(e) =>
                      setEditForm((p) => ({ ...p, maintenanceCost: e.target.value }))
                    }
                    className="w-full rounded-lg border border-border bg-background px-3 py-2 text-xs tabular-nums text-foreground focus:border-sky-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-foreground">
                    Downtime (mins)
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="1"
                    value={editForm.downtimeMins}
                    onChange={(e) => setEditForm((p) => ({ ...p, downtimeMins: e.target.value }))}
                    className="w-full rounded-lg border border-border bg-background px-3 py-2 text-xs tabular-nums text-foreground focus:border-sky-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-foreground">
                    Next Service
                  </label>
                  <input
                    type="date"
                    value={editForm.nextServiceDate}
                    onChange={(e) =>
                      setEditForm((p) => ({ ...p, nextServiceDate: e.target.value }))
                    }
                    className="w-full rounded-lg border border-border bg-background px-3 py-2 text-xs tabular-nums text-foreground focus:border-sky-500 focus:outline-none"
                  />
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-border">
                <button
                  type="button"
                  onClick={() => setEditingLog(null)}
                  className="rounded-lg border border-border px-3.5 py-2 text-xs font-medium text-foreground hover:bg-muted cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="rounded-lg bg-sky-600 px-4 py-2 text-xs font-semibold text-white hover:bg-sky-700 disabled:opacity-60 cursor-pointer"
                >
                  {saving ? 'Updating...' : 'Save Changes'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Sachet Water Reports & Analytics Page
// ---------------------------------------------------------------------------

type WaterReportData = Awaited<ReturnType<typeof api.getWaterReports>>;
type ReportTab = 'production' | 'financial' | 'expenses' | 'inventory' | 'distribution' | 'qc';

function getPresetRange(preset: 'today' | 'week' | 'month' | 'quarter' | 'year'): [string, string] {
  const now = new Date();
  const fmt = (d: Date) => d.toISOString().slice(0, 10);
  const to = fmt(now);
  if (preset === 'today') return [to, to];
  if (preset === 'week') {
    const start = new Date(now);
    const day = start.getDay();
    const diff = day === 0 ? 6 : day - 1;
    start.setDate(start.getDate() - diff);
    return [fmt(start), to];
  }
  if (preset === 'month') {
    const start = new Date(now.getFullYear(), now.getMonth(), 1);
    return [fmt(start), to];
  }
  if (preset === 'quarter') {
    const qStartMonth = Math.floor(now.getMonth() / 3) * 3;
    const start = new Date(now.getFullYear(), qStartMonth, 1);
    return [fmt(start), to];
  }
  const start = new Date(now.getFullYear(), 0, 1);
  return [fmt(start), to];
}

export function WaterReportsPage() {
  const { activeBusiness, toast } = useApp();
  const businessId = activeBusiness?.id || '';

  const [initialFrom, initialTo] = getPresetRange('month');
  const [fromDate, setFromDate] = useState(initialFrom);
  const [toDate, setToDate] = useState(initialTo);
  const [activePreset, setActivePreset] = useState<string>('month');
  const [tab, setTab] = useState<ReportTab>('production');

  const [report, setReport] = useState<WaterReportData | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const loadReports = useCallback(async () => {
    if (!businessId) return;
    setLoading(true);
    setError('');
    try {
      const data = await api.getWaterReports(businessId, fromDate, toDate);
      setReport(data);
    } catch (err) {
      setError((err as Error).message || 'Failed to load sachet water reports.');
    } finally {
      setLoading(false);
    }
  }, [businessId, fromDate, toDate]);

  useEffect(() => {
    loadReports();
  }, [loadReports]);

  function applyPreset(preset: 'today' | 'week' | 'month' | 'quarter' | 'year') {
    const [f, t] = getPresetRange(preset);
    setActivePreset(preset);
    setFromDate(f);
    setToDate(t);
  }

  function handleExportCsv() {
    if (!report) return;
    const stamp = `${report.fromDate}_to_${report.toDate}`;
    if (tab === 'production') {
      downloadCsv(
        `water-production-report-${stamp}.csv`,
        [
          'Batch Number',
          'Date',
          'Product',
          'Shift',
          'Planned Bags',
          'Actual Bags',
          'Approved Bags',
          'Damaged Bags',
          'Total Cost (GHS)',
          'Cost Per Bag (GHS)',
          'Status',
        ],
        report.production.rows.map((r) => [
          r.batchNumber,
          r.productionDate,
          r.productName,
          r.shift,
          r.plannedBags,
          r.actualBags,
          r.approvedBags,
          r.damagedBags,
          r.totalBatchCost.toFixed(2),
          r.costPerBag.toFixed(2),
          r.status,
        ])
      );
      toast('Production report exported to CSV.');
      return;
    }
    if (tab === 'financial') {
      const f = report.financial;
      downloadCsv(
        `water-financial-pnl-${stamp}.csv`,
        ['Metric', 'Amount (GHS)'],
        [
          ['Total Revenue', f.totalRevenue.toFixed(2)],
          ['Cash Received', f.cashReceived.toFixed(2)],
          ['Mobile Money Received', f.momoReceived.toFixed(2)],
          ['Bank Received', f.bankReceived.toFixed(2)],
          ['Credit Sales', f.creditSales.toFixed(2)],
          ['Total Receivables', f.totalReceivables.toFixed(2)],
          ['Production Cost', f.productionCost.toFixed(2)],
          ['Gross Profit', f.grossProfit.toFixed(2)],
          ['Operating Expenses', f.operatingExpenses.toFixed(2)],
          ['Net Operating Profit', f.netOperatingProfit.toFixed(2)],
        ]
      );
      toast('Financial P&L report exported to CSV.');
      return;
    }
    if (tab === 'expenses') {
      downloadCsv(
        `water-expenses-breakdown-${stamp}.csv`,
        ['Category', 'Amount (GHS)'],
        report.financial.expensesByCategory.map((e) => [e.category, e.amount.toFixed(2)])
      );
      toast('Expenses breakdown exported to CSV.');
      return;
    }
    if (tab === 'inventory') {
      downloadCsv(
        `water-inventory-valuation-${stamp}.csv`,
        ['SKU', 'Item Name', 'Unit', 'Qty On Hand', 'Reorder Level', 'Unit Cost (GHS)', 'Total Value (GHS)'],
        report.inventory.rawItems.map((i) => [
          i.sku,
          i.name,
          i.unit,
          i.quantityOnHand,
          i.reorderLevel,
          i.unitCost.toFixed(2),
          i.totalValue.toFixed(2),
        ])
      );
      toast('Inventory valuation exported to CSV.');
      return;
    }
    if (tab === 'distribution') {
      downloadCsv(
        `water-driver-performance-${stamp}.csv`,
        ['Driver', 'Trips', 'Dispatched Bags', 'Delivered Bags', 'Returned Bags', 'Delivery Expenses (GHS)'],
        report.distribution.drivers.map((d) => [
          d.driverName,
          d.trips,
          d.dispatchedBags,
          d.deliveredBags,
          d.returnedBags,
          d.expenses.toFixed(2),
        ])
      );
      toast('Distribution report exported to CSV.');
      return;
    }
    downloadCsv(
      `water-maintenance-report-${stamp}.csv`,
      ['Date', 'Equipment', 'Type', 'Summary', 'Spare Parts', 'Cost (GHS)', 'Downtime (mins)', 'Status'],
      report.qualityAndMaintenance.maintenanceRows.map((m) => [
        m.serviceDate,
        m.equipmentName,
        m.entryType,
        m.issueSummary,
        m.sparePartsUsed || '',
        m.maintenanceCost.toFixed(2),
        m.downtimeMins,
        m.status,
      ])
    );
    toast('QC & Maintenance report exported to CSV.');
  }

  const tabs: Array<{ id: ReportTab; label: string; icon: React.ComponentType<{ className?: string }> }> = [
    { id: 'production', label: 'Production', icon: Factory },
    { id: 'financial', label: 'Financial & P&L', icon: BarChart3 },
    { id: 'expenses', label: 'Expenses', icon: Wallet },
    { id: 'inventory', label: 'Inventory', icon: Boxes },
    { id: 'distribution', label: 'Distribution', icon: Truck },
    { id: 'qc', label: 'QC & Maintenance', icon: FlaskConical },
  ];

  const grossMarginPct =
    report && report.financial.totalRevenue > 0
      ? (report.financial.grossProfit / report.financial.totalRevenue) * 100
      : 0;
  const netMarginPct =
    report && report.financial.totalRevenue > 0
      ? (report.financial.netOperatingProfit / report.financial.totalRevenue) * 100
      : 0;
  const totalExpenses = report?.financial.operatingExpenses || 0;
  const qcPassRate =
    report && report.qualityAndMaintenance.qcTotal > 0
      ? (report.qualityAndMaintenance.qcPassed / report.qualityAndMaintenance.qcTotal) * 100
      : 0;
  const deliveryRate =
    report && report.distribution.dispatchedBags > 0
      ? (report.distribution.deliveredBags / report.distribution.dispatchedBags) * 100
      : 0;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-xs font-medium text-sky-700 dark:text-sky-400">
            <Droplets className="size-3.5" />
            <span>Sachet Water Production &amp; Distribution</span>
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-foreground">
            Water Reports &amp; Analytics
          </h1>
          <p className="text-sm text-muted-foreground">
            Live database reports covering production efficiency, P&amp;L, expenses, inventory valuation, distribution, and quality control.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 print:hidden">
          <button
            type="button"
            onClick={loadReports}
            disabled={loading}
            className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-card px-3 py-2 text-xs font-medium text-foreground hover:bg-muted disabled:opacity-60 cursor-pointer"
          >
            <RefreshCw className={`size-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
          <button
            type="button"
            onClick={handleExportCsv}
            disabled={!report}
            className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-card px-3 py-2 text-xs font-medium text-foreground hover:bg-muted disabled:opacity-60 cursor-pointer"
          >
            <Download className="size-3.5 text-sky-600 dark:text-sky-400" />
            Export CSV
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 rounded-lg bg-sky-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-sky-700 cursor-pointer"
          >
            <Printer className="size-3.5" />
            Print Report
          </button>
        </div>
      </div>

      {/* Date Range Controls */}
      <div className="flex flex-col gap-3 rounded-xl border border-border bg-card p-4 lg:flex-row lg:items-center lg:justify-between print:hidden">
        <div className="flex flex-wrap items-center gap-1.5">
          {(
            [
              { key: 'today', label: 'Today' },
              { key: 'week', label: 'This Week' },
              { key: 'month', label: 'This Month' },
              { key: 'quarter', label: 'This Quarter' },
              { key: 'year', label: 'This Year' },
            ] as const
          ).map((p) => (
            <button
              key={p.key}
              type="button"
              onClick={() => applyPreset(p.key)}
              className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                activePreset === p.key
                  ? 'bg-sky-600 text-white'
                  : 'border border-border bg-background text-foreground hover:bg-muted'
              }`}
            >
              {p.label}
            </button>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="text-muted-foreground">From</span>
          <input
            type="date"
            value={fromDate}
            onChange={(e) => {
              setActivePreset('custom');
              setFromDate(e.target.value);
            }}
            className="rounded-lg border border-border bg-background px-2.5 py-1.5 text-xs tabular-nums text-foreground focus:border-sky-500 focus:outline-none"
          />
          <span className="text-muted-foreground">To</span>
          <input
            type="date"
            value={toDate}
            onChange={(e) => {
              setActivePreset('custom');
              setToDate(e.target.value);
            }}
            className="rounded-lg border border-border bg-background px-2.5 py-1.5 text-xs tabular-nums text-foreground focus:border-sky-500 focus:outline-none"
          />
        </div>
      </div>

      {/* Print period indicator */}
      <div className="hidden print:block text-xs text-muted-foreground">
        Period: {fromDate} to {toDate} · Business: {activeBusiness?.name}
      </div>

      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700 dark:border-rose-500/30 dark:bg-rose-950/30 dark:text-rose-300">
          {error}
        </div>
      )}

      {loading && !report && (
        <div className="rounded-xl border border-border bg-card p-12 text-center text-sm text-muted-foreground">
          Loading sachet water analytics...
        </div>
      )}

      {report && (
        <>
          {/* Executive KPI Strip */}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
            <div className="rounded-xl border border-border bg-card p-4">
              <p className="text-[11px] font-medium text-muted-foreground">Total Revenue</p>
              <p className="mt-1.5 text-lg font-bold tabular-nums text-foreground">
                {formatMoney(report.financial.totalRevenue)}
              </p>
            </div>
            <div className="rounded-xl border border-border bg-card p-4">
              <p className="text-[11px] font-medium text-muted-foreground">Gross Profit</p>
              <p className="mt-1.5 text-lg font-bold tabular-nums text-sky-700 dark:text-sky-400">
                {formatMoney(report.financial.grossProfit)}
              </p>
              <p className="text-[11px] tabular-nums text-muted-foreground">
                {grossMarginPct.toFixed(1)}% margin
              </p>
            </div>
            <div className="rounded-xl border border-border bg-card p-4">
              <p className="text-[11px] font-medium text-muted-foreground">Net Operating Profit</p>
              <p
                className={`mt-1.5 text-lg font-bold tabular-nums ${
                  report.financial.netOperatingProfit >= 0
                    ? 'text-emerald-700 dark:text-emerald-400'
                    : 'text-rose-700 dark:text-rose-400'
                }`}
              >
                {formatMoney(report.financial.netOperatingProfit)}
              </p>
              <p className="text-[11px] tabular-nums text-muted-foreground">
                {netMarginPct.toFixed(1)}% margin
              </p>
            </div>
            <div className="rounded-xl border border-border bg-card p-4">
              <p className="text-[11px] font-medium text-muted-foreground">Approved Bags</p>
              <p className="mt-1.5 text-lg font-bold tabular-nums text-foreground">
                {report.production.approvedBags.toLocaleString()}
              </p>
              <p className="text-[11px] tabular-nums text-muted-foreground">
                {report.production.batchCount} batches
              </p>
            </div>
            <div className="rounded-xl border border-border bg-card p-4">
              <p className="text-[11px] font-medium text-muted-foreground">Efficiency</p>
              <p className="mt-1.5 text-lg font-bold tabular-nums text-foreground">
                {report.production.efficiencyPct.toFixed(1)}%
              </p>
              <p className="text-[11px] tabular-nums text-muted-foreground">
                Avg {formatMoney(report.production.avgCostPerBag)}/bag
              </p>
            </div>
            <div className="rounded-xl border border-border bg-card p-4">
              <p className="text-[11px] font-medium text-muted-foreground">Receivables</p>
              <p className="mt-1.5 text-lg font-bold tabular-nums text-amber-700 dark:text-amber-400">
                {formatMoney(report.financial.totalReceivables)}
              </p>
            </div>
          </div>

          {/* Tabs */}
          <div className="flex flex-wrap gap-1.5 border-b border-border pb-2 print:hidden">
            {tabs.map((t) => {
              const Icon = t.icon;
              const active = tab === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setTab(t.id)}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-medium transition-colors cursor-pointer ${
                    active
                      ? 'bg-sky-600 text-white'
                      : 'text-muted-foreground hover:bg-muted hover:text-foreground'
                  }`}
                >
                  <Icon className="size-3.5" />
                  {t.label}
                </button>
              );
            })}
          </div>

          {/* Tab: Production */}
          {tab === 'production' && (
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                <div className="rounded-xl border border-border bg-card p-4">
                  <p className="text-xs text-muted-foreground">Planned vs Actual Bags</p>
                  <p className="mt-1 text-base font-bold tabular-nums text-foreground">
                    {report.production.actualBags.toLocaleString()} /{' '}
                    {report.production.plannedBags.toLocaleString()}
                  </p>
                </div>
                <div className="rounded-xl border border-border bg-card p-4">
                  <p className="text-xs text-muted-foreground">Damaged / Rejected</p>
                  <p className="mt-1 text-base font-bold tabular-nums text-rose-700 dark:text-rose-400">
                    {report.production.damagedBags.toLocaleString()} bags ·{' '}
                    {report.production.rejectedSachets.toLocaleString()} sachets
                  </p>
                </div>
                <div className="rounded-xl border border-border bg-card p-4">
                  <p className="text-xs text-muted-foreground">Machine Downtime</p>
                  <p className="mt-1 text-base font-bold tabular-nums text-foreground">
                    {formatDuration(report.production.downtimeMins)}
                  </p>
                </div>
                <div className="rounded-xl border border-border bg-card p-4">
                  <p className="text-xs text-muted-foreground">Total Production Cost</p>
                  <p className="mt-1 text-base font-bold tabular-nums text-foreground">
                    {formatMoney(report.production.productionCost)}
                  </p>
                </div>
              </div>

              <div className="rounded-xl border border-border bg-card overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-border bg-muted/40 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                      <tr>
                        <th className="px-4 py-3">Batch #</th>
                        <th className="px-4 py-3">Date</th>
                        <th className="px-4 py-3">Product</th>
                        <th className="px-4 py-3">Shift</th>
                        <th className="px-4 py-3 text-right">Planned</th>
                        <th className="px-4 py-3 text-right">Actual</th>
                        <th className="px-4 py-3 text-right">Approved</th>
                        <th className="px-4 py-3 text-right">Damaged</th>
                        <th className="px-4 py-3 text-right">Batch Cost</th>
                        <th className="px-4 py-3 text-right">Cost / Bag</th>
                        <th className="px-4 py-3">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border">
                      {report.production.rows.length === 0 ? (
                        <tr>
                          <td colSpan={11} className="px-4 py-10 text-center text-sm text-muted-foreground">
                            No production batches recorded in this date range.
                          </td>
                        </tr>
                      ) : (
                        report.production.rows.map((row) => (
                          <tr key={row.id} className="hover:bg-muted/20">
                            <td className="px-4 py-3 font-medium tabular-nums text-foreground">
                              {row.batchNumber}
                            </td>
                            <td className="px-4 py-3 whitespace-nowrap tabular-nums text-muted-foreground">
                              {row.productionDate?.slice(0, 10)}
                            </td>
                            <td className="px-4 py-3 text-foreground">{row.productName}</td>
                            <td className="px-4 py-3 text-muted-foreground">{row.shift}</td>
                            <td className="px-4 py-3 text-right tabular-nums text-muted-foreground">
                              {row.plannedBags.toLocaleString()}
                            </td>
                            <td className="px-4 py-3 text-right tabular-nums text-foreground">
                              {row.actualBags.toLocaleString()}
                            </td>
                            <td className="px-4 py-3 text-right tabular-nums font-medium text-emerald-700 dark:text-emerald-400">
                              {row.approvedBags.toLocaleString()}
                            </td>
                            <td className="px-4 py-3 text-right tabular-nums text-rose-600 dark:text-rose-400">
                              {row.damagedBags.toLocaleString()}
                            </td>
                            <td className="px-4 py-3 text-right tabular-nums text-foreground">
                              {formatMoney(row.totalBatchCost)}
                            </td>
                            <td className="px-4 py-3 text-right tabular-nums text-muted-foreground">
                              {formatMoney(row.costPerBag)}
                            </td>
                            <td className="px-4 py-3 capitalize text-foreground">
                              {row.status.replace(/_/g, ' ')}
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* Tab: Financial & P&L */}
          {tab === 'financial' && (
            <div className="grid gap-4 lg:grid-cols-2">
              <div className="rounded-xl border border-border bg-card p-5 space-y-4">
                <h2 className="text-sm font-semibold text-foreground">Profit &amp; Loss Statement</h2>
                <div className="divide-y divide-border text-sm">
                  <div className="flex items-center justify-between py-2.5">
                    <span className="text-muted-foreground">Total Revenue (Sales Invoices)</span>
                    <span className="font-semibold tabular-nums text-foreground">
                      {formatMoney(report.financial.totalRevenue)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between py-2.5">
                    <span className="text-muted-foreground">Less: Production Cost</span>
                    <span className="tabular-nums text-rose-600 dark:text-rose-400">
                      -{formatMoney(report.financial.productionCost)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between py-2.5 bg-sky-50/60 dark:bg-sky-950/20 px-2 rounded">
                    <span className="font-semibold text-foreground">Gross Profit</span>
                    <span className="font-bold tabular-nums text-sky-700 dark:text-sky-400">
                      {formatMoney(report.financial.grossProfit)} ({grossMarginPct.toFixed(1)}%)
                    </span>
                  </div>
                  <div className="flex items-center justify-between py-2.5">
                    <span className="text-muted-foreground">Less: Operating Expenses</span>
                    <span className="tabular-nums text-rose-600 dark:text-rose-400">
                      -{formatMoney(report.financial.operatingExpenses)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between py-3 px-2 rounded bg-muted/40">
                    <span className="font-bold text-foreground">Net Operating Profit</span>
                    <span
                      className={`text-base font-bold tabular-nums ${
                        report.financial.netOperatingProfit >= 0
                          ? 'text-emerald-700 dark:text-emerald-400'
                          : 'text-rose-700 dark:text-rose-400'
                      }`}
                    >
                      {formatMoney(report.financial.netOperatingProfit)} ({netMarginPct.toFixed(1)}%)
                    </span>
                  </div>
                </div>
              </div>

              <div className="rounded-xl border border-border bg-card p-5 space-y-4">
                <h2 className="text-sm font-semibold text-foreground">Collections &amp; Credit Breakdown</h2>
                <div className="space-y-3">
                  {[
                    { label: 'Cash Received', value: report.financial.cashReceived, bar: 'bg-emerald-500' },
                    { label: 'Mobile Money Received', value: report.financial.momoReceived, bar: 'bg-amber-500' },
                    { label: 'Bank Transfers Received', value: report.financial.bankReceived, bar: 'bg-sky-600' },
                    { label: 'Credit Sales (Unpaid Portion)', value: report.financial.creditSales, bar: 'bg-rose-500' },
                  ].map((row) => {
                    const totalChannels =
                      report.financial.cashReceived +
                      report.financial.momoReceived +
                      report.financial.bankReceived +
                      report.financial.creditSales;
                    const pct = totalChannels > 0 ? Math.min(100, (row.value / totalChannels) * 100) : 0;
                    return (
                      <div key={row.label} className="space-y-1">
                        <div className="flex items-center justify-between text-xs">
                          <span className="text-muted-foreground">{row.label}</span>
                          <span className="font-medium tabular-nums text-foreground">
                            {formatMoney(row.value)} ({pct.toFixed(0)}%)
                          </span>
                        </div>
                        <div className="h-2 w-full rounded-full bg-muted overflow-hidden">
                          <div className={`h-full rounded-full ${row.bar}`} style={{ width: `${pct}%` }} />
                        </div>
                      </div>
                    );
                  })}
                </div>
                <div className="flex items-center justify-between border-t border-border pt-3 text-sm">
                  <span className="text-muted-foreground">Total Outstanding Receivables (All Time)</span>
                  <span className="font-bold tabular-nums text-amber-700 dark:text-amber-400">
                    {formatMoney(report.financial.totalReceivables)}
                  </span>
                </div>
              </div>
            </div>
          )}

          {/* Tab: Expenses */}
          {tab === 'expenses' && (
            <div className="rounded-xl border border-border bg-card overflow-hidden">
              <div className="flex items-center justify-between border-b border-border px-4 py-3">
                <h2 className="text-sm font-semibold text-foreground">Expenses by Category</h2>
                <span className="text-xs font-semibold tabular-nums text-foreground">
                  Total: {formatMoney(totalExpenses)}
                </span>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-border bg-muted/40 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                    <tr>
                      <th className="px-4 py-3">Category</th>
                      <th className="px-4 py-3 w-1/2">Share</th>
                      <th className="px-4 py-3 text-right">% of Total</th>
                      <th className="px-4 py-3 text-right">Amount</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {report.financial.expensesByCategory.length === 0 ? (
                      <tr>
                        <td colSpan={4} className="px-4 py-10 text-center text-sm text-muted-foreground">
                          No operating expenses recorded in this period.
                        </td>
                      </tr>
                    ) : (
                      report.financial.expensesByCategory
                        .slice()
                        .sort((a, b) => b.amount - a.amount)
                        .map((cat) => {
                          const pct = totalExpenses > 0 ? (cat.amount / totalExpenses) * 100 : 0;
                          return (
                            <tr key={cat.category} className="hover:bg-muted/20">
                              <td className="px-4 py-3 font-medium text-foreground">{cat.category}</td>
                              <td className="px-4 py-3">
                                <div className="h-2 w-full rounded-full bg-muted overflow-hidden">
                                  <div
                                    className="h-full rounded-full bg-sky-600"
                                    style={{ width: `${Math.min(100, pct)}%` }}
                                  />
                                </div>
                              </td>
                              <td className="px-4 py-3 text-right tabular-nums text-muted-foreground">
                                {pct.toFixed(1)}%
                              </td>
                              <td className="px-4 py-3 text-right tabular-nums font-medium text-foreground">
                                {formatMoney(cat.amount)}
                              </td>
                            </tr>
                          );
                        })
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* Tab: Inventory */}
          {tab === 'inventory' && (
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                <div className="rounded-xl border border-border bg-card p-4">
                  <p className="text-xs text-muted-foreground">Raw Material SKUs</p>
                  <p className="mt-1 text-lg font-bold tabular-nums text-foreground">
                    {report.inventory.rawMaterialCount}
                  </p>
                </div>
                <div className="rounded-xl border border-border bg-card p-4">
                  <p className="text-xs text-muted-foreground">Raw Materials Value</p>
                  <p className="mt-1 text-lg font-bold tabular-nums text-sky-700 dark:text-sky-400">
                    {formatMoney(report.inventory.rawMaterialsValue)}
                  </p>
                </div>
                <div className="rounded-xl border border-border bg-card p-4">
                  <p className="text-xs text-muted-foreground">Finished Goods Bags</p>
                  <p className="mt-1 text-lg font-bold tabular-nums text-foreground">
                    {report.inventory.finishedGoodsBags.toLocaleString()}
                  </p>
                </div>
                <div className="rounded-xl border border-border bg-card p-4">
                  <p className="text-xs text-muted-foreground">Finished Goods Value</p>
                  <p className="mt-1 text-lg font-bold tabular-nums text-emerald-700 dark:text-emerald-400">
                    {formatMoney(report.inventory.finishedGoodsValue)}
                  </p>
                </div>
              </div>

              {/* Raw Materials Table */}
              <div className="rounded-xl border border-border bg-card overflow-hidden">
                <div className="flex items-center justify-between border-b border-border px-4 py-3">
                  <h2 className="text-sm font-semibold text-foreground">Raw Materials Valuation</h2>
                  <span className="text-xs text-muted-foreground tabular-nums">
                    {report.inventory.ledgerMovements} ledger movements in period
                  </span>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-border bg-muted/40 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                      <tr>
                        <th className="px-4 py-3">SKU</th>
                        <th className="px-4 py-3">Item</th>
                        <th className="px-4 py-3">Unit</th>
                        <th className="px-4 py-3 text-right">Qty On Hand</th>
                        <th className="px-4 py-3 text-right">Reorder Level</th>
                        <th className="px-4 py-3 text-right">Unit Cost</th>
                        <th className="px-4 py-3 text-right">Total Value</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border">
                      {report.inventory.rawItems.length === 0 ? (
                        <tr>
                          <td colSpan={7} className="px-4 py-8 text-center text-sm text-muted-foreground">
                            No raw material items tracked yet.
                          </td>
                        </tr>
                      ) : (
                        report.inventory.rawItems.map((item) => {
                          const low = item.reorderLevel > 0 && item.quantityOnHand <= item.reorderLevel;
                          return (
                            <tr key={item.id} className="hover:bg-muted/20">
                              <td className="px-4 py-3 tabular-nums text-muted-foreground">
                                {item.sku || '—'}
                              </td>
                              <td className="px-4 py-3 font-medium text-foreground">
                                {item.name}
                                {low && (
                                  <span className="ml-2 rounded border border-amber-300 bg-amber-50 px-1.5 py-0.5 text-[10px] font-semibold text-amber-700 dark:border-amber-500/30 dark:bg-amber-500/15 dark:text-amber-300">
                                    Low
                                  </span>
                                )}
                              </td>
                              <td className="px-4 py-3 text-muted-foreground">{item.unit}</td>
                              <td className="px-4 py-3 text-right tabular-nums text-foreground">
                                {item.quantityOnHand.toLocaleString()}
                              </td>
                              <td className="px-4 py-3 text-right tabular-nums text-muted-foreground">
                                {item.reorderLevel.toLocaleString()}
                              </td>
                              <td className="px-4 py-3 text-right tabular-nums text-muted-foreground">
                                {formatMoney(item.unitCost)}
                              </td>
                              <td className="px-4 py-3 text-right tabular-nums font-medium text-foreground">
                                {formatMoney(item.totalValue)}
                              </td>
                            </tr>
                          );
                        })
                      )}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Finished Goods Balance Table */}
              <div className="rounded-xl border border-border bg-card overflow-hidden">
                <div className="border-b border-border px-4 py-3">
                  <h2 className="text-sm font-semibold text-foreground">Finished Goods Closing Balances</h2>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-border bg-muted/40 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                      <tr>
                        <th className="px-4 py-3">Product</th>
                        <th className="px-4 py-3 text-right">Opening</th>
                        <th className="px-4 py-3 text-right">Approved In</th>
                        <th className="px-4 py-3 text-right">Returns In</th>
                        <th className="px-4 py-3 text-right">Sold</th>
                        <th className="px-4 py-3 text-right">Dispatched</th>
                        <th className="px-4 py-3 text-right">Damaged</th>
                        <th className="px-4 py-3 text-right">Closing Bags</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border">
                      {report.inventory.finishedItems.length === 0 ? (
                        <tr>
                          <td colSpan={8} className="px-4 py-8 text-center text-sm text-muted-foreground">
                            No finished goods balances yet.
                          </td>
                        </tr>
                      ) : (
                        report.inventory.finishedItems.map((fg) => (
                          <tr key={fg.id} className="hover:bg-muted/20">
                            <td className="px-4 py-3 font-medium text-foreground">{fg.productName}</td>
                            <td className="px-4 py-3 text-right tabular-nums text-muted-foreground">
                              {fg.openingBags.toLocaleString()}
                            </td>
                            <td className="px-4 py-3 text-right tabular-nums text-emerald-700 dark:text-emerald-400">
                              +{fg.approvedProductionBags.toLocaleString()}
                            </td>
                            <td className="px-4 py-3 text-right tabular-nums text-sky-700 dark:text-sky-400">
                              +{fg.saleableReturnsBags.toLocaleString()}
                            </td>
                            <td className="px-4 py-3 text-right tabular-nums text-foreground">
                              {fg.bagsSold.toLocaleString()}
                            </td>
                            <td className="px-4 py-3 text-right tabular-nums text-muted-foreground">
                              {fg.bagsDispatched.toLocaleString()}
                            </td>
                            <td className="px-4 py-3 text-right tabular-nums text-rose-600 dark:text-rose-400">
                              {fg.damagedBags.toLocaleString()}
                            </td>
                            <td className="px-4 py-3 text-right tabular-nums font-bold text-foreground">
                              {fg.closingBags.toLocaleString()}
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* Tab: Distribution */}
          {tab === 'distribution' && (
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
                <div className="rounded-xl border border-border bg-card p-4">
                  <p className="text-xs text-muted-foreground">Total Deliveries</p>
                  <p className="mt-1 text-lg font-bold tabular-nums text-foreground">
                    {report.distribution.totalDeliveries}
                  </p>
                </div>
                <div className="rounded-xl border border-border bg-card p-4">
                  <p className="text-xs text-muted-foreground">Dispatched Bags</p>
                  <p className="mt-1 text-lg font-bold tabular-nums text-foreground">
                    {report.distribution.dispatchedBags.toLocaleString()}
                  </p>
                </div>
                <div className="rounded-xl border border-border bg-card p-4">
                  <p className="text-xs text-muted-foreground">Delivered Bags</p>
                  <p className="mt-1 text-lg font-bold tabular-nums text-emerald-700 dark:text-emerald-400">
                    {report.distribution.deliveredBags.toLocaleString()}
                  </p>
                  <p className="text-[11px] tabular-nums text-muted-foreground">
                    {deliveryRate.toFixed(1)}% success
                  </p>
                </div>
                <div className="rounded-xl border border-border bg-card p-4">
                  <p className="text-xs text-muted-foreground">Returned Bags</p>
                  <p className="mt-1 text-lg font-bold tabular-nums text-rose-600 dark:text-rose-400">
                    {report.distribution.returnedBags.toLocaleString()}
                  </p>
                </div>
                <div className="rounded-xl border border-border bg-card p-4 col-span-2 sm:col-span-1">
                  <p className="text-xs text-muted-foreground">Delivery Expenses</p>
                  <p className="mt-1 text-lg font-bold tabular-nums text-foreground">
                    {formatMoney(report.distribution.deliveryExpenses)}
                  </p>
                </div>
              </div>

              <div className="rounded-xl border border-border bg-card overflow-hidden">
                <div className="border-b border-border px-4 py-3">
                  <h2 className="text-sm font-semibold text-foreground">Driver Performance</h2>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-border bg-muted/40 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                      <tr>
                        <th className="px-4 py-3">Driver</th>
                        <th className="px-4 py-3 text-right">Trips</th>
                        <th className="px-4 py-3 text-right">Dispatched</th>
                        <th className="px-4 py-3 text-right">Delivered</th>
                        <th className="px-4 py-3 text-right">Returned</th>
                        <th className="px-4 py-3 text-right">Success Rate</th>
                        <th className="px-4 py-3 text-right">Expenses</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border">
                      {report.distribution.drivers.length === 0 ? (
                        <tr>
                          <td colSpan={7} className="px-4 py-10 text-center text-sm text-muted-foreground">
                            No delivery trips recorded in this date range.
                          </td>
                        </tr>
                      ) : (
                        report.distribution.drivers.map((d) => {
                          const rate =
                            d.dispatchedBags > 0 ? (d.deliveredBags / d.dispatchedBags) * 100 : 0;
                          return (
                            <tr key={d.driverName} className="hover:bg-muted/20">
                              <td className="px-4 py-3 font-medium text-foreground">{d.driverName}</td>
                              <td className="px-4 py-3 text-right tabular-nums text-foreground">
                                {d.trips}
                              </td>
                              <td className="px-4 py-3 text-right tabular-nums text-muted-foreground">
                                {d.dispatchedBags.toLocaleString()}
                              </td>
                              <td className="px-4 py-3 text-right tabular-nums font-medium text-emerald-700 dark:text-emerald-400">
                                {d.deliveredBags.toLocaleString()}
                              </td>
                              <td className="px-4 py-3 text-right tabular-nums text-rose-600 dark:text-rose-400">
                                {d.returnedBags.toLocaleString()}
                              </td>
                              <td className="px-4 py-3 text-right tabular-nums text-foreground">
                                {rate.toFixed(1)}%
                              </td>
                              <td className="px-4 py-3 text-right tabular-nums text-foreground">
                                {formatMoney(d.expenses)}
                              </td>
                            </tr>
                          );
                        })
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* Tab: QC & Maintenance */}
          {tab === 'qc' && (
            <div className="space-y-4">
              <div className="grid gap-4 lg:grid-cols-2">
                <div className="rounded-xl border border-border bg-card p-5 space-y-3">
                  <div className="flex items-center gap-2">
                    <FlaskConical className="size-4 text-sky-600 dark:text-sky-400" />
                    <h2 className="text-sm font-semibold text-foreground">Quality Control Summary</h2>
                  </div>
                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                    <div>
                      <p className="text-[11px] text-muted-foreground">Total Checks</p>
                      <p className="text-lg font-bold tabular-nums text-foreground">
                        {report.qualityAndMaintenance.qcTotal}
                      </p>
                    </div>
                    <div>
                      <p className="text-[11px] text-muted-foreground">Passed</p>
                      <p className="text-lg font-bold tabular-nums text-emerald-700 dark:text-emerald-400">
                        {report.qualityAndMaintenance.qcPassed}
                      </p>
                    </div>
                    <div>
                      <p className="text-[11px] text-muted-foreground">Failed</p>
                      <p className="text-lg font-bold tabular-nums text-rose-600 dark:text-rose-400">
                        {report.qualityAndMaintenance.qcFailed}
                      </p>
                    </div>
                    <div>
                      <p className="text-[11px] text-muted-foreground">Pass Rate</p>
                      <p className="text-lg font-bold tabular-nums text-sky-700 dark:text-sky-400">
                        {qcPassRate.toFixed(1)}%
                      </p>
                    </div>
                  </div>
                </div>

                <div className="rounded-xl border border-border bg-card p-5 space-y-3">
                  <div className="flex items-center gap-2">
                    <Wrench className="size-4 text-sky-600 dark:text-sky-400" />
                    <h2 className="text-sm font-semibold text-foreground">Maintenance Summary</h2>
                  </div>
                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                    <div>
                      <p className="text-[11px] text-muted-foreground">Total Logs</p>
                      <p className="text-lg font-bold tabular-nums text-foreground">
                        {report.qualityAndMaintenance.maintenanceCount}
                      </p>
                    </div>
                    <div>
                      <p className="text-[11px] text-muted-foreground">Open</p>
                      <p className="text-lg font-bold tabular-nums text-rose-600 dark:text-rose-400">
                        {report.qualityAndMaintenance.maintenanceOpen}
                      </p>
                    </div>
                    <div>
                      <p className="text-[11px] text-muted-foreground">Cost</p>
                      <p className="text-base font-bold tabular-nums text-foreground">
                        {formatMoney(report.qualityAndMaintenance.maintenanceCost)}
                      </p>
                    </div>
                    <div>
                      <p className="text-[11px] text-muted-foreground">Downtime</p>
                      <p className="text-base font-bold tabular-nums text-foreground">
                        {formatDuration(report.qualityAndMaintenance.maintenanceDowntimeMins)}
                      </p>
                    </div>
                  </div>
                </div>
              </div>

              <div className="rounded-xl border border-border bg-card overflow-hidden">
                <div className="border-b border-border px-4 py-3">
                  <h2 className="text-sm font-semibold text-foreground">Maintenance Logs in Period</h2>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-border bg-muted/40 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                      <tr>
                        <th className="px-4 py-3">Date</th>
                        <th className="px-4 py-3">Equipment</th>
                        <th className="px-4 py-3">Type</th>
                        <th className="px-4 py-3">Summary</th>
                        <th className="px-4 py-3 text-right">Cost</th>
                        <th className="px-4 py-3 text-right">Downtime</th>
                        <th className="px-4 py-3">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border">
                      {report.qualityAndMaintenance.maintenanceRows.length === 0 ? (
                        <tr>
                          <td colSpan={7} className="px-4 py-10 text-center text-sm text-muted-foreground">
                            No maintenance logs recorded in this date range.
                          </td>
                        </tr>
                      ) : (
                        report.qualityAndMaintenance.maintenanceRows.map((m) => (
                          <tr key={m.id} className="hover:bg-muted/20">
                            <td className="px-4 py-3 whitespace-nowrap tabular-nums text-muted-foreground">
                              {m.serviceDate?.slice(0, 10)}
                            </td>
                            <td className="px-4 py-3 font-medium text-foreground">{m.equipmentName}</td>
                            <td className="px-4 py-3 whitespace-nowrap text-muted-foreground">
                              {ENTRY_TYPE_LABELS[m.entryType] || m.entryType}
                            </td>
                            <td className="px-4 py-3 text-foreground">{m.issueSummary}</td>
                            <td className="px-4 py-3 text-right tabular-nums text-foreground">
                              {formatMoney(m.maintenanceCost)}
                            </td>
                            <td className="px-4 py-3 text-right tabular-nums text-muted-foreground">
                              {formatDuration(m.downtimeMins)}
                            </td>
                            <td className="px-4 py-3 whitespace-nowrap capitalize text-foreground">
                              {m.status.replace(/_/g, ' ')}
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
