import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  Edit3,
  MessageSquare,
  Plus,
  Printer,
  RefreshCw,
  RotateCcw,
  Search,
  Send,
  Settings2,
  ShieldCheck,
  Users,
  X,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { api } from '../lib/api';
import { exportCsv, formatDate, formatDateTime, formatMoney } from '../lib/format';
import {
  DEBTOR_AGEING_BUCKETS,
  DEBTOR_ARRANGEMENT_LABELS,
  DEBTOR_FOLLOW_UP_LABELS,
  DEBTOR_MESSAGE_VARIABLES,
  findUnresolvedPlaceholders,
  renderDebtorMessageTemplate,
  type ComputedDebtorRecord,
  type DebtorReportPeriod,
} from '../lib/debtorClassification';
import type {
  DebtorArrangementStatus,
  DebtorCommunicationLog,
  DebtorCustomerPartyType,
  DebtorFollowUpStatus,
  DebtorGroupConfig,
  DebtorReminderSettings,
} from '../types/ggap';
import { ConfirmDialog } from './UiPrimitives';

export type DebtorCentreMode = 'classification' | 'communication' | 'reports';

interface OverviewData {
  businessId: string;
  businessName: string;
  businessPhone: string;
  currency: string;
  canManage: boolean;
  smsReady: boolean;
  smsProvider: string;
  smsSenderId: string;
  whatsappReady: boolean;
  settings: DebtorReminderSettings;
  groups: DebtorGroupConfig[];
  records: ComputedDebtorRecord[];
  groupSummary: Array<{ key: string; name: string; count: number; totalBalance: number }>;
  ageingSummary: Array<{ key: string; label: string; shortLabel: string; count: number; totalBalance: number }>;
  totalOutstanding: number;
  commLogs: DebtorCommunicationLog[];
}

function groupBadgeClass(key: string): string {
  switch (key) {
    case 'friendly':
      return 'bg-emerald-500/12 text-emerald-800 dark:text-emerald-300 border-emerald-500/25';
    case 'promised':
      return 'bg-sky-500/12 text-sky-800 dark:text-sky-300 border-sky-500/25';
    case 'overdue':
      return 'bg-amber-500/12 text-amber-800 dark:text-amber-300 border-amber-500/25';
    case 'long_outstanding':
      return 'bg-orange-500/12 text-orange-800 dark:text-orange-300 border-orange-500/25';
    case 'critical':
      return 'bg-destructive/12 text-destructive border-destructive/30';
    case 'installment':
      return 'bg-indigo-500/12 text-indigo-800 dark:text-indigo-300 border-indigo-500/25';
    case 'corporate':
      return 'bg-primary/12 text-primary border-primary/25';
    default:
      return 'bg-muted text-foreground border-border';
  }
}

export function DebtorCommunicationCentre({
  mode,
  searchTerm,
}: {
  mode: DebtorCentreMode;
  searchTerm?: string;
}) {
  const { activeBusiness, workspace, refreshTick, refreshWorkspace, toast } = useApp();
  const bizId = activeBusiness?.id || '';
  const currency = activeBusiness?.currency || 'GHS';
  const bizMoneyAccounts = useMemo(
    () => (workspace?.moneyAccounts || []).filter((m) => m.businessId === bizId),
    [workspace?.moneyAccounts, bizId]
  );

  const [data, setData] = useState<OverviewData | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  // Shared filters
  const [groupFilter, setGroupFilter] = useState<string>('all');
  const [ageFilter, setAgeFilter] = useState<string>('all');
  const [localSearch, setLocalSearch] = useState('');
  const effectiveSearch = (localSearch || searchTerm || '').trim().toLowerCase();

  // Classification edit modal
  const [editRec, setEditRec] = useState<ComputedDebtorRecord | null>(null);
  const [editForm, setEditForm] = useState({
    manualGroupKey: '' as string,
    customerPartyType: 'individual' as DebtorCustomerPartyType,
    arrangementStatus: 'none' as DebtorArrangementStatus,
    agreedInstallmentAmount: '',
    nextInstallmentDueDate: '',
    promisedPaymentDate: '',
    followUpStatus: 'pending_reminder' as DebtorFollowUpStatus,
    missedPromisesCount: '0',
    ignoredRemindersCount: '0',
    notes: '',
  });
  const [savingEdit, setSavingEdit] = useState(false);

  // Groups & template manager modal
  const [showGroupManager, setShowGroupManager] = useState(false);
  const [editingGroup, setEditingGroup] = useState<DebtorGroupConfig | null>(null);
  const [creatingGroup, setCreatingGroup] = useState(false);
  const [groupForm, setGroupForm] = useState({
    name: '',
    description: '',
    messageTemplate: '',
    minDaysOverdue: '',
  });
  const [savingGroup, setSavingGroup] = useState(false);

  // Reminder settings
  const [showSettings, setShowSettings] = useState(false);
  const [settingsForm, setSettingsForm] = useState({
    duplicateCooldownHours: '24',
    longOutstandingDays: '60',
    criticalMissedPromisesThreshold: '2',
    autoRemindersEnabled: false,
  });
  const [savingSettings, setSavingSettings] = useState(false);

  // Communication Centre state
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [channel, setChannel] = useState<'sms' | 'whatsapp'>('sms');
  const [customMessages, setCustomMessages] = useState<Record<string, string>>({});
  const [activePreviewId, setActivePreviewId] = useState<string>('');
  const [confirmSendOpen, setConfirmSendOpen] = useState(false);
  const [sending, setSending] = useState(false);
  const [resendingId, setResendingId] = useState<string | null>(null);

  // Reports state
  const [reportPeriod, setReportPeriod] = useState<DebtorReportPeriod>('monthly');
  const [reportData, setReportData] = useState<Awaited<ReturnType<typeof api.getDebtorCentreReports>> | null>(null);
  const [loadingReport, setLoadingReport] = useState(false);

  const loadOverview = useCallback(async () => {
    if (!bizId) return;
    setLoading(true);
    setError('');
    try {
      const res = await api.getDebtorCentreOverview(bizId);
      setData(res);
      setSettingsForm({
        duplicateCooldownHours: String(res.settings.duplicateCooldownHours ?? 24),
        longOutstandingDays: String(res.settings.longOutstandingDays ?? 60),
        criticalMissedPromisesThreshold: String(res.settings.criticalMissedPromisesThreshold ?? 2),
        autoRemindersEnabled: Boolean(res.settings.autoRemindersEnabled),
      });
    } catch (err) {
      setError((err as Error).message || 'Failed to load Debtor Classification Centre.');
    } finally {
      setLoading(false);
    }
  }, [bizId]);

  const loadReport = useCallback(async () => {
    if (!bizId || !data?.canManage) return;
    setLoadingReport(true);
    try {
      const res = await api.getDebtorCentreReports({ businessId: bizId, period: reportPeriod });
      setReportData(res);
    } catch (err) {
      toast((err as Error).message, 'error');
    } finally {
      setLoadingReport(false);
    }
  }, [bizId, data?.canManage, reportPeriod, toast]);

  useEffect(() => {
    void loadOverview();
  }, [loadOverview, refreshTick]);

  useEffect(() => {
    if (mode === 'reports' && data?.canManage) {
      void loadReport();
    }
  }, [mode, data?.canManage, loadReport]);

  const filteredRecords = useMemo(() => {
    if (!data) return [];
    return data.records.filter((r) => {
      if (groupFilter !== 'all' && r.groupKey !== groupFilter) return false;
      if (ageFilter !== 'all' && r.ageingBucket !== ageFilter) return false;
      if (!effectiveSearch) return true;
      const hay = `${r.customerName} ${r.phone} ${r.customerId} ${r.invoiceNumbers.join(' ')} ${r.groupName}`.toLowerCase();
      return hay.includes(effectiveSearch);
    });
  }, [data, groupFilter, ageFilter, effectiveSearch]);

  const selectedRecords = useMemo(
    () => (data?.records || []).filter((r) => selectedIds.has(r.customerId)),
    [data?.records, selectedIds]
  );

  function getMessageFor(rec: ComputedDebtorRecord): string {
    if (Object.prototype.hasOwnProperty.call(customMessages, rec.customerId)) {
      return customMessages[rec.customerId];
    }
    return renderDebtorMessageTemplate(
      rec.assignedTemplate,
      rec,
      activeBusiness || undefined,
      bizMoneyAccounts
    );
  }

  const unresolvedInSelection = useMemo(() => {
    const map: Array<{ name: string; tokens: string[] }> = [];
    for (const r of selectedRecords) {
      const msg = getMessageFor(r);
      const tokens = findUnresolvedPlaceholders(msg);
      if (tokens.length > 0) map.push({ name: r.customerName, tokens });
    }
    return map;
  }, [selectedRecords, customMessages, activeBusiness, bizMoneyAccounts]);

  const missingPhoneInSelection = useMemo(
    () => selectedRecords.filter((r) => !r.phone),
    [selectedRecords]
  );

  function openEditModal(rec: ComputedDebtorRecord) {
    setEditRec(rec);
    setEditForm({
      manualGroupKey: rec.autoClassified ? '' : rec.groupKey,
      customerPartyType: rec.partyType,
      arrangementStatus: rec.arrangementStatus,
      agreedInstallmentAmount: rec.agreedInstallmentAmount ? String(rec.agreedInstallmentAmount) : '',
      nextInstallmentDueDate: rec.nextInstallmentDueDate || '',
      promisedPaymentDate: rec.promisedPaymentDate || '',
      followUpStatus: rec.followUpStatus,
      missedPromisesCount: String(rec.missedPromisesCount || 0),
      ignoredRemindersCount: String(rec.ignoredRemindersCount || 0),
      notes: rec.notes || '',
    });
  }

  async function saveClassification(e: React.FormEvent) {
    e.preventDefault();
    if (!editRec || !bizId) return;
    setSavingEdit(true);
    try {
      await api.updateDebtorProfile(editRec.customerId, {
        businessId: bizId,
        manualGroupKey: editForm.manualGroupKey || null,
        autoClassified: !editForm.manualGroupKey,
        customerPartyType: editForm.customerPartyType,
        arrangementStatus: editForm.arrangementStatus,
        agreedInstallmentAmount: editForm.agreedInstallmentAmount
          ? Number(editForm.agreedInstallmentAmount)
          : null,
        nextInstallmentDueDate: editForm.nextInstallmentDueDate,
        promisedPaymentDate: editForm.promisedPaymentDate,
        followUpStatus: editForm.followUpStatus,
        missedPromisesCount: Number(editForm.missedPromisesCount || 0),
        ignoredRemindersCount: Number(editForm.ignoredRemindersCount || 0),
        notes: editForm.notes,
      });
      toast(`Updated debtor classification for ${editRec.customerName}.`);
      setEditRec(null);
      await loadOverview();
      await refreshWorkspace();
    } catch (err) {
      toast((err as Error).message, 'error');
    } finally {
      setSavingEdit(false);
    }
  }

  async function saveGroup(e: React.FormEvent) {
    e.preventDefault();
    if (!bizId) return;
    setSavingGroup(true);
    try {
      if (creatingGroup) {
        await api.createDebtorGroup({
          businessId: bizId,
          name: groupForm.name.trim(),
          description: groupForm.description.trim(),
          messageTemplate: groupForm.messageTemplate.trim(),
          minDaysOverdue: groupForm.minDaysOverdue ? Number(groupForm.minDaysOverdue) : undefined,
        });
        toast('Custom debtor group created.');
      } else if (editingGroup) {
        await api.updateDebtorGroup(editingGroup.key, {
          businessId: bizId,
          name: groupForm.name.trim(),
          description: groupForm.description.trim(),
          messageTemplate: groupForm.messageTemplate.trim(),
          minDaysOverdue: groupForm.minDaysOverdue ? Number(groupForm.minDaysOverdue) : null,
        });
        toast(`Updated template for ${groupForm.name}.`);
      }
      setEditingGroup(null);
      setCreatingGroup(false);
      await loadOverview();
    } catch (err) {
      toast((err as Error).message, 'error');
    } finally {
      setSavingGroup(false);
    }
  }

  async function saveSettings(e: React.FormEvent) {
    e.preventDefault();
    if (!bizId) return;
    setSavingSettings(true);
    try {
      await api.updateDebtorReminderSettings({
        businessId: bizId,
        duplicateCooldownHours: Number(settingsForm.duplicateCooldownHours || 24),
        longOutstandingDays: Number(settingsForm.longOutstandingDays || 60),
        criticalMissedPromisesThreshold: Number(settingsForm.criticalMissedPromisesThreshold || 2),
        autoRemindersEnabled: settingsForm.autoRemindersEnabled,
      });
      toast('Debtor reminder settings saved.');
      setShowSettings(false);
      await loadOverview();
    } catch (err) {
      toast((err as Error).message, 'error');
    } finally {
      setSavingSettings(false);
    }
  }

  function toggleSelect(customerId: string) {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(customerId)) next.delete(customerId);
      else next.add(customerId);
      return next;
    });
    setActivePreviewId(customerId);
  }

  function selectAllFiltered() {
    const ids = filteredRecords.map((r) => r.customerId);
    setSelectedIds(new Set(ids));
    if (ids[0] && !activePreviewId) setActivePreviewId(ids[0]);
  }

  function selectGroup(groupKey: string) {
    const ids = (data?.records || []).filter((r) => r.groupKey === groupKey).map((r) => r.customerId);
    setSelectedIds(new Set(ids));
    setGroupFilter(groupKey);
    if (ids[0]) setActivePreviewId(ids[0]);
  }

  async function executeSend() {
    if (!bizId || selectedRecords.length === 0) return;
    setSending(true);
    try {
      const recipients = selectedRecords.map((r) => ({
        customerId: r.customerId,
        message: getMessageFor(r),
      }));
      const res = await api.sendDebtorReminders({
        businessId: bizId,
        channel,
        recipients,
      });
      const summary = `Sent ${res.sent} · Failed ${res.failed}${
        res.blockedDuplicates > 0 ? ` · ${res.blockedDuplicates} duplicate(s) blocked` : ''
      }${res.blockedInvalid > 0 ? ` · ${res.blockedInvalid} blocked` : ''}`;
      toast(summary, res.failed > 0 && res.sent === 0 ? 'error' : 'success');
      setConfirmSendOpen(false);
      setSelectedIds(new Set());
      await loadOverview();
    } catch (err) {
      toast((err as Error).message, 'error');
    } finally {
      setSending(false);
    }
  }

  async function handleResend(log: DebtorCommunicationLog) {
    setResendingId(log.id);
    try {
      const retry = await api.resendDebtorCommLog(log.id);
      if (retry.status === 'sent') {
        toast(`Resent message to ${retry.customerName}.`);
      } else {
        toast(`Retry failed: ${retry.detail}`, 'error');
      }
      await loadOverview();
    } catch (err) {
      toast((err as Error).message, 'error');
    } finally {
      setResendingId(null);
    }
  }

  if (loading && !data) {
    return (
      <div className="rounded-xl border border-border bg-card p-8 text-center text-sm text-muted-foreground">
        Loading Debtor Classification &amp; Communication Centre...
      </div>
    );
  }

  if (error && !data) {
    return (
      <div className="rounded-xl border border-destructive/30 bg-destructive/5 p-6 text-sm text-destructive flex items-center justify-between gap-3">
        <span>{error}</span>
        <button
          type="button"
          onClick={() => void loadOverview()}
          className="rounded-md border border-border bg-card px-3 py-1.5 text-xs font-medium text-foreground cursor-pointer"
        >
          Retry
        </button>
      </div>
    );
  }

  if (!data) return null;

  const previewRec =
    data.records.find((r) => r.customerId === activePreviewId) || selectedRecords[0] || filteredRecords[0] || null;

  /* ==========================================================================
     MODE 1: DEBTOR CLASSIFICATION & GROUPS
     ========================================================================== */
  if (mode === 'classification') {
    return (
      <div className="space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold">Debtor Classification &amp; Ageing Management</h2>
            <p className="text-xs text-muted-foreground">
              Built directly from existing customer, invoice, and payment records — zero duplicate accounts. Customer type, debtor group, and payment arrangement are tracked separately.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void loadOverview()}
              className="inline-flex h-9 items-center gap-1.5 rounded-md border border-border bg-card px-3 text-xs font-medium hover:bg-secondary cursor-pointer"
            >
              <RefreshCw className="size-3.5" /> Refresh
            </button>
            {data.canManage && (
              <>
                <button
                  type="button"
                  onClick={() => setShowSettings(true)}
                  className="inline-flex h-9 items-center gap-1.5 rounded-md border border-border bg-card px-3 text-xs font-medium hover:bg-secondary cursor-pointer"
                >
                  <Settings2 className="size-3.5" /> Rules &amp; Settings
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setShowGroupManager((v) => !v);
                    setCreatingGroup(false);
                    setEditingGroup(null);
                  }}
                  className="inline-flex h-9 items-center gap-1.5 rounded-md bg-primary px-3.5 text-xs font-semibold text-primary-foreground hover:opacity-90 cursor-pointer"
                >
                  <Users className="size-3.5" />
                  {showGroupManager ? 'Hide Groups & Templates' : 'Groups & Templates'}
                </button>
              </>
            )}
          </div>
        </div>

        {/* 7 Debtor Group Summary Cards */}
        <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-7">
          {data.groupSummary.map((gs) => {
            const active = groupFilter === gs.key;
            return (
              <button
                key={gs.key}
                type="button"
                onClick={() => setGroupFilter(active ? 'all' : gs.key)}
                className={`rounded-lg border p-3 text-left transition cursor-pointer ${
                  active
                    ? 'border-primary bg-primary/5 ring-1 ring-primary'
                    : 'border-border bg-card hover:bg-muted/40'
                }`}
              >
                <div className="text-[11px] font-medium text-muted-foreground line-clamp-1">{gs.name}</div>
                <div className="mt-1 text-base font-bold tabular-nums">
                  {formatMoney(gs.totalBalance, currency)}
                </div>
                <div className="text-[11px] text-muted-foreground">{gs.count} debtor(s)</div>
              </button>
            );
          })}
        </div>

        {/* 5-Bucket Ageing Strip */}
        <div className="grid gap-2.5 sm:grid-cols-5">
          {data.ageingSummary.map((ab) => {
            const active = ageFilter === ab.key;
            return (
              <button
                key={ab.key}
                type="button"
                onClick={() => setAgeFilter(active ? 'all' : ab.key)}
                className={`rounded-lg border px-3 py-2.5 text-left transition cursor-pointer ${
                  active ? 'border-primary bg-primary/5' : 'border-border bg-card hover:bg-muted/40'
                }`}
              >
                <div className="text-[11px] text-muted-foreground">{ab.label}</div>
                <div className="mt-0.5 text-sm font-bold tabular-nums">{formatMoney(ab.totalBalance, currency)}</div>
                <div className="text-[10px] text-muted-foreground">{ab.count} customer(s)</div>
              </button>
            );
          })}
        </div>

        {/* Admin Groups & Templates Manager */}
        {showGroupManager && data.canManage && (
          <div className="rounded-xl border border-border bg-card p-4 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-semibold">Debtor Groups &amp; Message Templates ({data.groups.length})</h3>
                <p className="text-xs text-muted-foreground">
                  Click any group to edit its wording or rules. Available variables: {DEBTOR_MESSAGE_VARIABLES.slice(0, 6).join(', ')} and more.
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setCreatingGroup(true);
                  setEditingGroup(null);
                  setGroupForm({
                    name: '',
                    description: '',
                    messageTemplate: `Dear [Customer Name], this is a reminder of your outstanding balance of GH₵[Amount] with ${data.businessName}. Thank you.`,
                    minDaysOverdue: '',
                  });
                }}
                className="inline-flex h-8 items-center gap-1 rounded-md bg-primary px-3 text-xs font-semibold text-primary-foreground cursor-pointer"
              >
                <Plus className="size-3.5" /> New Group
              </button>
            </div>

            {(creatingGroup || editingGroup) && (
              <form onSubmit={(e) => void saveGroup(e)} className="rounded-lg border border-primary/30 bg-primary/[0.03] p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold">
                    {creatingGroup ? 'Create Custom Debtor Group' : `Edit Group: ${editingGroup?.name}`}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setCreatingGroup(false);
                      setEditingGroup(null);
                    }}
                    className="p-1 text-muted-foreground hover:text-foreground cursor-pointer"
                  >
                    <X className="size-4" />
                  </button>
                </div>
                <div className="grid gap-3 sm:grid-cols-2">
                  <label className="block space-y-1 text-xs">
                    <span className="font-medium">Group Name *</span>
                    <input
                      required
                      value={groupForm.name}
                      onChange={(e) => setGroupForm((f) => ({ ...f, name: e.target.value }))}
                      className="h-9 w-full rounded-md border border-input bg-background px-3 text-xs"
                    />
                  </label>
                  <label className="block space-y-1 text-xs">
                    <span className="font-medium">Min Days Overdue (optional)</span>
                    <input
                      type="number"
                      min="0"
                      value={groupForm.minDaysOverdue}
                      onChange={(e) => setGroupForm((f) => ({ ...f, minDaysOverdue: e.target.value }))}
                      placeholder="e.g. 61"
                      className="h-9 w-full rounded-md border border-input bg-background px-3 text-xs"
                    />
                  </label>
                </div>
                <label className="block space-y-1 text-xs">
                  <span className="font-medium">Description</span>
                  <input
                    value={groupForm.description}
                    onChange={(e) => setGroupForm((f) => ({ ...f, description: e.target.value }))}
                    className="h-9 w-full rounded-md border border-input bg-background px-3 text-xs"
                  />
                </label>
                <div className="space-y-1.5 text-xs">
                  <span className="font-medium block">Message Template *</span>
                  <div className="flex flex-wrap gap-1">
                    {DEBTOR_MESSAGE_VARIABLES.map((v) => (
                      <button
                        key={v}
                        type="button"
                        onClick={() =>
                          setGroupForm((f) => ({ ...f, messageTemplate: `${f.messageTemplate}${f.messageTemplate ? ' ' : ''}${v}` }))
                        }
                        className="rounded border border-border bg-card px-1.5 py-0.5 font-mono text-[10px] hover:bg-secondary cursor-pointer"
                      >
                        {v}
                      </button>
                    ))}
                  </div>
                  <textarea
                    required
                    rows={3}
                    value={groupForm.messageTemplate}
                    onChange={(e) => setGroupForm((f) => ({ ...f, messageTemplate: e.target.value }))}
                    className="w-full rounded-md border border-input bg-background px-3 py-2 text-xs"
                  />
                </div>
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setCreatingGroup(false);
                      setEditingGroup(null);
                    }}
                    className="h-8 rounded-md border border-border px-3 text-xs cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={savingGroup}
                    className="h-8 rounded-md bg-primary px-3.5 text-xs font-semibold text-primary-foreground cursor-pointer disabled:opacity-50"
                  >
                    {savingGroup ? 'Saving...' : 'Save Template'}
                  </button>
                </div>
              </form>
            )}

            <div className="grid gap-2.5 md:grid-cols-2">
              {data.groups.map((g) => (
                <div key={g.key} className="rounded-lg border border-border bg-background p-3 space-y-1.5 text-xs">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="font-semibold">{g.name}</div>
                      <div className="text-[11px] text-muted-foreground">{g.description}</div>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setCreatingGroup(false);
                        setEditingGroup(g);
                        setGroupForm({
                          name: g.name,
                          description: g.description,
                          messageTemplate: g.messageTemplate,
                          minDaysOverdue: g.minDaysOverdue !== undefined ? String(g.minDaysOverdue) : '',
                        });
                      }}
                      className="inline-flex h-7 shrink-0 items-center gap-1 rounded border border-border px-2 text-[11px] hover:bg-secondary cursor-pointer"
                    >
                      <Edit3 className="size-3" /> Edit
                    </button>
                  </div>
                  <p className="rounded bg-muted/50 px-2 py-1.5 text-[11px] text-muted-foreground">
                    {g.messageTemplate}
                  </p>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Search & Filter Row */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative flex-1 min-w-[200px] max-w-sm">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
            <input
              value={localSearch}
              onChange={(e) => setLocalSearch(e.target.value)}
              placeholder="Search name, phone, customer ID, invoice..."
              className="h-9 w-full rounded-md border border-input bg-card pl-8 pr-3 text-xs"
            />
          </div>
          <select
            value={groupFilter}
            onChange={(e) => setGroupFilter(e.target.value)}
            className="h-9 rounded-md border border-input bg-card px-2.5 text-xs"
          >
            <option value="all">All 7+ Debtor Groups</option>
            {data.groups.map((g) => (
              <option key={g.key} value={g.key}>
                {g.name}
              </option>
            ))}
          </select>
          <select
            value={ageFilter}
            onChange={(e) => setAgeFilter(e.target.value)}
            className="h-9 rounded-md border border-input bg-card px-2.5 text-xs"
          >
            <option value="all">All Ageing Buckets</option>
            {DEBTOR_AGEING_BUCKETS.map((b) => (
              <option key={b.key} value={b.key}>
                {b.label}
              </option>
            ))}
          </select>
        </div>

        {/* Classification Table */}
        <div className="rounded-xl border border-border bg-card overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-muted/50 text-muted-foreground">
              <tr>
                <th className="px-3 py-2.5 text-left font-medium">Debtor &amp; Customer Type</th>
                <th className="px-3 py-2.5 text-left font-medium">Classification Group</th>
                <th className="px-3 py-2.5 text-left font-medium">Arrangement / Follow-up</th>
                <th className="px-3 py-2.5 text-right font-medium">Original / Paid</th>
                <th className="px-3 py-2.5 text-right font-medium">Outstanding</th>
                <th className="px-3 py-2.5 text-left font-medium">Due &amp; Ageing</th>
                <th className="px-3 py-2.5 text-left font-medium">Last Reminder</th>
                {data.canManage && <th className="px-3 py-2.5 text-right font-medium">Action</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {filteredRecords.length === 0 ? (
                <tr>
                  <td colSpan={data.canManage ? 8 : 7} className="px-4 py-8 text-center text-muted-foreground">
                    No active debtors match the selected filters.
                  </td>
                </tr>
              ) : (
                filteredRecords.map((rec) => (
                  <tr key={rec.customerId} className="hover:bg-muted/30 align-top">
                    <td className="px-3 py-2.5">
                      <div className="font-semibold text-foreground">{rec.customerName}</div>
                      <div className="text-[11px] text-muted-foreground">{rec.phone || 'No phone on file'}</div>
                      <div className="mt-1 inline-flex items-center gap-1 rounded border border-border bg-muted/40 px-1.5 py-0.5 text-[10px]">
                        {rec.partyType === 'organization' ? 'Corporate / Institutional' : 'Individual'}
                      </div>
                    </td>
                    <td className="px-3 py-2.5">
                      <span className={`inline-flex rounded border px-2 py-0.5 text-[10px] font-semibold ${groupBadgeClass(rec.groupKey)}`}>
                        {rec.groupName}
                      </span>
                      <div className="mt-1 text-[10px] text-muted-foreground">
                        {rec.autoClassified ? 'Auto-classified' : 'Manual override'} · {rec.classificationReason}
                      </div>
                    </td>
                    <td className="px-3 py-2.5 space-y-1">
                      <div className="font-medium text-foreground">{DEBTOR_ARRANGEMENT_LABELS[rec.arrangementStatus]}</div>
                      <div className="text-[10px] text-muted-foreground">
                        Status: <strong className="text-foreground">{DEBTOR_FOLLOW_UP_LABELS[rec.followUpStatus]}</strong>
                      </div>
                      {rec.promisedPaymentDate && (
                        <div className="text-[10px] text-sky-700 dark:text-sky-400">
                          Promise: {formatDate(rec.promisedPaymentDate)}
                        </div>
                      )}
                      {rec.agreedInstallmentAmount && (
                        <div className="text-[10px] text-indigo-700 dark:text-indigo-400">
                          Installment: {formatMoney(rec.agreedInstallmentAmount, currency)}
                          {rec.nextInstallmentDueDate ? ` due ${formatDate(rec.nextInstallmentDueDate)}` : ''}
                        </div>
                      )}
                    </td>
                    <td className="px-3 py-2.5 text-right tabular-nums whitespace-nowrap">
                      <div>{formatMoney(rec.originalInvoiceAmount, currency)}</div>
                      <div className="text-[10px] text-emerald-700 dark:text-emerald-400">
                        Paid: {formatMoney(rec.amountPaid, currency)}
                      </div>
                      {rec.lastPaymentDate && (
                        <div className="text-[10px] text-muted-foreground">Last: {formatDate(rec.lastPaymentDate)}</div>
                      )}
                    </td>
                    <td className="px-3 py-2.5 text-right tabular-nums whitespace-nowrap">
                      <div className="font-bold text-destructive">{formatMoney(rec.outstandingBalance, currency)}</div>
                      <div className="text-[10px] text-muted-foreground">{rec.openInvoiceCount} invoice(s)</div>
                    </td>
                    <td className="px-3 py-2.5 whitespace-nowrap">
                      <div>Due {formatDate(rec.paymentDueDate)}</div>
                      <div className="text-[10px] font-semibold text-foreground">{rec.ageingLabel}</div>
                      <div className="text-[10px] text-muted-foreground">{rec.daysOutstanding} day(s)</div>
                    </td>
                    <td className="px-3 py-2.5 whitespace-nowrap">
                      {rec.lastReminderDate ? (
                        <>
                          <div>{formatDateTime(rec.lastReminderDate)}</div>
                          <div className="text-[10px] text-muted-foreground capitalize">
                            {rec.reminderCount} sent · {rec.lastReminderStatus.replace('_', ' ')}
                          </div>
                        </>
                      ) : (
                        <span className="text-muted-foreground">Never sent</span>
                      )}
                    </td>
                    {data.canManage && (
                      <td className="px-3 py-2.5 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => openEditModal(rec)}
                          className="inline-flex h-7 items-center gap-1 rounded border border-border bg-background px-2.5 text-[11px] font-medium hover:bg-secondary cursor-pointer"
                        >
                          <Edit3 className="size-3" /> Classify
                        </button>
                      </td>
                    )}
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* Edit Classification Modal */}
        {editRec && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
            <form
              onSubmit={(e) => void saveClassification(e)}
              className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-xl border border-border bg-card p-5 shadow-xl space-y-4 text-xs"
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h3 className="text-base font-semibold">Classify Debtor: {editRec.customerName}</h3>
                  <p className="text-muted-foreground">
                    Outstanding Balance: <strong>{formatMoney(editRec.outstandingBalance, currency)}</strong> · {editRec.daysOutstanding} day(s)
                  </p>
                </div>
                <button type="button" onClick={() => setEditRec(null)} className="p-1 text-muted-foreground cursor-pointer">
                  <X className="size-4" />
                </button>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <label className="block space-y-1">
                  <span className="font-medium">Primary Debtor Group</span>
                  <select
                    value={editForm.manualGroupKey}
                    onChange={(e) => setEditForm((f) => ({ ...f, manualGroupKey: e.target.value }))}
                    className="h-9 w-full rounded-md border border-input bg-background px-2.5 text-xs"
                  >
                    <option value="">Automatic (based on rules)</option>
                    {data.groups.map((g) => (
                      <option key={g.key} value={g.key}>
                        {g.name}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="block space-y-1">
                  <span className="font-medium">Customer Type (separate)</span>
                  <select
                    value={editForm.customerPartyType}
                    onChange={(e) =>
                      setEditForm((f) => ({ ...f, customerPartyType: e.target.value as DebtorCustomerPartyType }))
                    }
                    className="h-9 w-full rounded-md border border-input bg-background px-2.5 text-xs"
                  >
                    <option value="individual">Individual</option>
                    <option value="organization">Corporate / Institutional</option>
                  </select>
                </label>

                <label className="block space-y-1">
                  <span className="font-medium">Payment Arrangement (separate)</span>
                  <select
                    value={editForm.arrangementStatus}
                    onChange={(e) =>
                      setEditForm((f) => ({ ...f, arrangementStatus: e.target.value as DebtorArrangementStatus }))
                    }
                    className="h-9 w-full rounded-md border border-input bg-background px-2.5 text-xs"
                  >
                    {Object.entries(DEBTOR_ARRANGEMENT_LABELS).map(([k, lbl]) => (
                      <option key={k} value={k}>
                        {lbl}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="block space-y-1">
                  <span className="font-medium">Follow-up Status</span>
                  <select
                    value={editForm.followUpStatus}
                    onChange={(e) =>
                      setEditForm((f) => ({ ...f, followUpStatus: e.target.value as DebtorFollowUpStatus }))
                    }
                    className="h-9 w-full rounded-md border border-input bg-background px-2.5 text-xs"
                  >
                    {Object.entries(DEBTOR_FOLLOW_UP_LABELS).map(([k, lbl]) => (
                      <option key={k} value={k}>
                        {lbl}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="block space-y-1">
                  <span className="font-medium">Promised Payment Date</span>
                  <input
                    type="date"
                    value={editForm.promisedPaymentDate}
                    onChange={(e) => setEditForm((f) => ({ ...f, promisedPaymentDate: e.target.value }))}
                    className="h-9 w-full rounded-md border border-input bg-background px-2.5 text-xs"
                  />
                </label>

                <label className="block space-y-1">
                  <span className="font-medium">Agreed Installment ({currency})</span>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={editForm.agreedInstallmentAmount}
                    onChange={(e) => setEditForm((f) => ({ ...f, agreedInstallmentAmount: e.target.value }))}
                    className="h-9 w-full rounded-md border border-input bg-background px-2.5 text-xs"
                  />
                </label>

                <label className="block space-y-1">
                  <span className="font-medium">Next Installment Due Date</span>
                  <input
                    type="date"
                    value={editForm.nextInstallmentDueDate}
                    onChange={(e) => setEditForm((f) => ({ ...f, nextInstallmentDueDate: e.target.value }))}
                    className="h-9 w-full rounded-md border border-input bg-background px-2.5 text-xs"
                  />
                </label>

                <div className="grid grid-cols-2 gap-2">
                  <label className="block space-y-1">
                    <span className="font-medium">Missed Promises</span>
                    <input
                      type="number"
                      min="0"
                      value={editForm.missedPromisesCount}
                      onChange={(e) => setEditForm((f) => ({ ...f, missedPromisesCount: e.target.value }))}
                      className="h-9 w-full rounded-md border border-input bg-background px-2.5 text-xs"
                    />
                  </label>
                  <label className="block space-y-1">
                    <span className="font-medium">Ignored Reminders</span>
                    <input
                      type="number"
                      min="0"
                      value={editForm.ignoredRemindersCount}
                      onChange={(e) => setEditForm((f) => ({ ...f, ignoredRemindersCount: e.target.value }))}
                      className="h-9 w-full rounded-md border border-input bg-background px-2.5 text-xs"
                    />
                  </label>
                </div>
              </div>

              <label className="block space-y-1">
                <span className="font-medium">Management Notes</span>
                <textarea
                  rows={2}
                  value={editForm.notes}
                  onChange={(e) => setEditForm((f) => ({ ...f, notes: e.target.value }))}
                  className="w-full rounded-md border border-input bg-background px-3 py-2 text-xs"
                />
              </label>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEditRec(null)}
                  className="h-9 rounded-md border border-border px-3.5 text-xs cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingEdit}
                  className="h-9 rounded-md bg-primary px-4 text-xs font-semibold text-primary-foreground cursor-pointer disabled:opacity-50"
                >
                  {savingEdit ? 'Saving...' : 'Save Classification'}
                </button>
              </div>
            </form>
          </div>
        )}

        {/* Reminder Settings Modal */}
        {showSettings && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
            <form
              onSubmit={(e) => void saveSettings(e)}
              className="w-full max-w-md rounded-xl border border-border bg-card p-5 shadow-xl space-y-4 text-xs"
            >
              <div className="flex items-center justify-between">
                <h3 className="text-base font-semibold">Classification &amp; Reminder Rules</h3>
                <button type="button" onClick={() => setShowSettings(false)} className="p-1 text-muted-foreground cursor-pointer">
                  <X className="size-4" />
                </button>
              </div>
              <label className="block space-y-1">
                <span className="font-medium">Duplicate-send prevention cooldown (hours)</span>
                <input
                  type="number"
                  min="1"
                  max="168"
                  value={settingsForm.duplicateCooldownHours}
                  onChange={(e) => setSettingsForm((f) => ({ ...f, duplicateCooldownHours: e.target.value }))}
                  className="h-9 w-full rounded-md border border-input bg-background px-3 text-xs"
                />
              </label>
              <label className="block space-y-1">
                <span className="font-medium">Long-Outstanding threshold (days past due)</span>
                <input
                  type="number"
                  min="15"
                  max="365"
                  value={settingsForm.longOutstandingDays}
                  onChange={(e) => setSettingsForm((f) => ({ ...f, longOutstandingDays: e.target.value }))}
                  className="h-9 w-full rounded-md border border-input bg-background px-3 text-xs"
                />
              </label>
              <label className="block space-y-1">
                <span className="font-medium">Critical review threshold (missed promises)</span>
                <input
                  type="number"
                  min="1"
                  max="10"
                  value={settingsForm.criticalMissedPromisesThreshold}
                  onChange={(e) =>
                    setSettingsForm((f) => ({ ...f, criticalMissedPromisesThreshold: e.target.value }))
                  }
                  className="h-9 w-full rounded-md border border-input bg-background px-3 text-xs"
                />
                <span className="text-[11px] text-muted-foreground">
                  Debtors are never auto-classified as Critical based on debt age alone.
                </span>
              </label>
              <label className="flex items-center gap-2 rounded-lg border border-border p-3 cursor-pointer">
                <input
                  type="checkbox"
                  checked={settingsForm.autoRemindersEnabled}
                  onChange={(e) => setSettingsForm((f) => ({ ...f, autoRemindersEnabled: e.target.checked }))}
                />
                <span>Explicitly allow scheduled automatic reminders (existing SMS scheduler)</span>
              </label>
              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setShowSettings(false)} className="h-9 rounded-md border border-border px-3 text-xs cursor-pointer">
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingSettings}
                  className="h-9 rounded-md bg-primary px-4 text-xs font-semibold text-primary-foreground cursor-pointer disabled:opacity-50"
                >
                  {savingSettings ? 'Saving...' : 'Save Settings'}
                </button>
              </div>
            </form>
          </div>
        )}
      </div>
    );
  }

  /* ==========================================================================
     MODE 2: AUTOMATED COMMUNICATION CENTRE
     ========================================================================== */
  if (mode === 'communication') {
    const channelReady = channel === 'sms' ? data.smsReady : data.whatsappReady;
    return (
      <div className="space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold">Debtor Communication Centre</h2>
            <p className="text-xs text-muted-foreground">
              Select debtors individually or by group, preview &amp; edit messages loaded from templates, and approve before sending via Arkesel SMS.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className={`inline-flex items-center gap-1 rounded-md border px-2.5 py-1 font-medium ${data.smsReady ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-800 dark:text-emerald-300' : 'border-amber-500/30 bg-amber-500/10 text-amber-800 dark:text-amber-300'}`}>
              <ShieldCheck className="size-3.5" />
              SMS ({data.smsProvider}): {data.smsReady ? `Ready (${data.smsSenderId})` : 'Needs activation'}
            </span>
            {data.whatsappReady && (
              <span className="inline-flex items-center gap-1 rounded-md border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1 font-medium text-emerald-800 dark:text-emerald-300">
                <CheckCircle2 className="size-3.5" /> WhatsApp Ready
              </span>
            )}
          </div>
        </div>

        {/* Group Filter Chips with quick Select Group */}
        <div className="flex flex-wrap gap-1.5">
          <button
            type="button"
            onClick={() => setGroupFilter('all')}
            className={`rounded-md border px-2.5 py-1 text-xs font-medium cursor-pointer ${
              groupFilter === 'all' ? 'border-primary bg-primary text-primary-foreground' : 'border-border bg-card hover:bg-secondary'
            }`}
          >
            All ({data.records.length})
          </button>
          {data.groupSummary.map((gs) => (
            <button
              key={gs.key}
              type="button"
              onClick={() => selectGroup(gs.key)}
              className={`rounded-md border px-2.5 py-1 text-xs font-medium cursor-pointer ${
                groupFilter === gs.key ? 'border-primary bg-primary text-primary-foreground' : 'border-border bg-card hover:bg-secondary'
              }`}
            >
              {gs.name} ({gs.count} · {formatMoney(gs.totalBalance, currency)})
            </button>
          ))}
        </div>

        <div className="grid gap-4 lg:grid-cols-5">
          {/* Left: Debtor Picker */}
          <div className="lg:col-span-3 space-y-2.5">
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative flex-1 min-w-[180px]">
                <Search className="pointer-events-none absolute left-3 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
                <input
                  value={localSearch}
                  onChange={(e) => setLocalSearch(e.target.value)}
                  placeholder="Search name, phone, customer ID..."
                  className="h-9 w-full rounded-md border border-input bg-card pl-8 pr-3 text-xs"
                />
              </div>
              <button
                type="button"
                onClick={selectAllFiltered}
                className="h-9 rounded-md border border-border bg-card px-3 text-xs font-medium hover:bg-secondary cursor-pointer"
              >
                Select All ({filteredRecords.length})
              </button>
              {selectedIds.size > 0 && (
                <button
                  type="button"
                  onClick={() => setSelectedIds(new Set())}
                  className="h-9 rounded-md border border-border bg-card px-3 text-xs text-muted-foreground hover:text-foreground cursor-pointer"
                >
                  Clear ({selectedIds.size})
                </button>
              )}
            </div>

            <div className="rounded-xl border border-border bg-card max-h-[420px] overflow-y-auto divide-y divide-border">
              {filteredRecords.length === 0 ? (
                <div className="p-6 text-center text-xs text-muted-foreground">No debtors match this filter.</div>
              ) : (
                filteredRecords.map((rec) => {
                  const checked = selectedIds.has(rec.customerId);
                  return (
                    <div
                      key={rec.customerId}
                      onClick={() => setActivePreviewId(rec.customerId)}
                      className={`flex items-start gap-3 p-3 text-xs cursor-pointer transition ${
                        checked ? 'bg-primary/5' : activePreviewId === rec.customerId ? 'bg-muted/40' : 'hover:bg-muted/20'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={(e) => {
                          e.stopPropagation();
                          toggleSelect(rec.customerId);
                        }}
                        className="mt-0.5 size-4 cursor-pointer"
                      />
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-semibold text-foreground">{rec.customerName}</span>
                          <span className="font-bold tabular-nums text-destructive">
                            {formatMoney(rec.outstandingBalance, currency)}
                          </span>
                        </div>
                        <div className="text-[11px] text-muted-foreground flex flex-wrap gap-x-2">
                          <span>{rec.phone || 'No phone'}</span>
                          <span>·</span>
                          <span>{rec.groupName}</span>
                          <span>·</span>
                          <span>{rec.daysOutstanding}d ({rec.ageingLabel})</span>
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>

          {/* Right: Live Preview & Editor */}
          <div className="lg:col-span-2 rounded-xl border border-border bg-card p-4 space-y-3 h-fit">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-semibold">Message Preview &amp; Send</h3>
              <select
                value={channel}
                onChange={(e) => setChannel(e.target.value as 'sms' | 'whatsapp')}
                className="h-8 rounded-md border border-input bg-background px-2 text-xs"
              >
                <option value="sms">Arkesel SMS</option>
                <option value="whatsapp" disabled={!data.whatsappReady}>
                  WhatsApp {data.whatsappReady ? '' : '(Not configured)'}
                </option>
              </select>
            </div>

            {previewRec ? (
              <div className="space-y-2 text-xs">
                <div className="rounded-lg bg-muted/40 px-3 py-2 space-y-0.5">
                  <div className="font-semibold">{previewRec.customerName}</div>
                  <div className="text-[11px] text-muted-foreground">
                    {previewRec.groupName} · {previewRec.phone || 'No phone number'} · {formatMoney(previewRec.outstandingBalance, currency)}
                  </div>
                </div>
                <textarea
                  rows={6}
                  value={getMessageFor(previewRec)}
                  onChange={(e) =>
                    setCustomMessages((prev) => ({ ...prev, [previewRec.customerId]: e.target.value }))
                  }
                  disabled={!data.canManage}
                  className="w-full rounded-md border border-input bg-background p-2.5 text-xs leading-relaxed"
                />
                {Object.prototype.hasOwnProperty.call(customMessages, previewRec.customerId) && (
                  <button
                    type="button"
                    onClick={() =>
                      setCustomMessages((prev) => {
                        const copy = { ...prev };
                        delete copy[previewRec.customerId];
                        return copy;
                      })
                    }
                    className="text-[11px] text-primary hover:underline cursor-pointer"
                  >
                    Reset to group template
                  </button>
                )}
                {(() => {
                  const missing = findUnresolvedPlaceholders(getMessageFor(previewRec));
                  if (missing.length === 0) return null;
                  return (
                    <div className="rounded-md border border-destructive/40 bg-destructive/10 px-2.5 py-2 text-[11px] text-destructive">
                      Unresolved placeholder(s): {missing.join(', ')}. Fill in before sending.
                    </div>
                  );
                })()}
              </div>
            ) : (
              <p className="text-xs text-muted-foreground">Select a debtor on the left to preview and edit their reminder.</p>
            )}

            {unresolvedInSelection.length > 0 && (
              <div className="rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-[11px] text-destructive flex items-start gap-2">
                <AlertTriangle className="size-4 shrink-0 mt-0.5" />
                <span>
                  {unresolvedInSelection.length} selected message(s) contain unresolved placeholders and will be blocked from sending.
                </span>
              </div>
            )}

            {missingPhoneInSelection.length > 0 && (
              <div className="rounded-md border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-[11px] text-amber-800 dark:text-amber-300">
                {missingPhoneInSelection.length} selected debtor(s) have no telephone number on file and will be skipped/logged as failed.
              </div>
            )}

            <button
              type="button"
              disabled={!data.canManage || !channelReady || selectedRecords.length === 0 || unresolvedInSelection.length > 0}
              onClick={() => setConfirmSendOpen(true)}
              className="w-full inline-flex h-10 items-center justify-center gap-2 rounded-md bg-primary px-4 text-xs font-semibold text-primary-foreground hover:opacity-90 disabled:opacity-50 cursor-pointer"
            >
              <Send className="size-3.5" />
              Approve &amp; Send to {selectedRecords.length} Selected Debtor(s)
            </button>
            {!data.canManage && (
              <p className="text-[11px] text-muted-foreground text-center">
                Only authorised administrators can approve and send reminders.
              </p>
            )}
          </div>
        </div>

        {/* Communication History */}
        <div className="rounded-xl border border-border bg-card overflow-x-auto">
          <div className="flex items-center justify-between px-4 py-3 border-b border-border">
            <h3 className="text-sm font-semibold">Communication History ({data.commLogs.length})</h3>
            <span className="text-[11px] text-muted-foreground">
              Duplicate cooldown: {data.settings.duplicateCooldownHours}h
            </span>
          </div>
          <table className="w-full text-xs">
            <thead className="bg-muted/50 text-muted-foreground">
              <tr>
                <th className="px-3 py-2 text-left font-medium">Date &amp; Time</th>
                <th className="px-3 py-2 text-left font-medium">Customer</th>
                <th className="px-3 py-2 text-left font-medium">Group / Channel</th>
                <th className="px-3 py-2 text-right font-medium">Balance</th>
                <th className="px-3 py-2 text-left font-medium">Status</th>
                <th className="px-3 py-2 text-left font-medium">Message / Detail</th>
                {data.canManage && <th className="px-3 py-2 text-right font-medium">Action</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {data.commLogs.length === 0 ? (
                <tr>
                  <td colSpan={data.canManage ? 7 : 6} className="px-4 py-6 text-center text-muted-foreground">
                    No reminders logged yet from the Communication Centre.
                  </td>
                </tr>
              ) : (
                data.commLogs.map((log) => (
                  <tr key={log.id} className="align-top">
                    <td className="px-3 py-2 whitespace-nowrap text-muted-foreground">{formatDateTime(log.sentAt)}</td>
                    <td className="px-3 py-2">
                      <div className="font-medium">{log.customerName}</div>
                      <div className="text-[10px] text-muted-foreground">{log.phone || 'No phone'}</div>
                    </td>
                    <td className="px-3 py-2">
                      <div>{log.debtorGroupName}</div>
                      <div className="text-[10px] uppercase text-muted-foreground">{log.channel} · {log.sentBy}</div>
                    </td>
                    <td className="px-3 py-2 text-right tabular-nums whitespace-nowrap">
                      {formatMoney(log.outstandingBalanceAtSend, currency)}
                    </td>
                    <td className="px-3 py-2 whitespace-nowrap">
                      <span
                        className={`inline-flex rounded px-1.5 py-0.5 text-[10px] font-semibold capitalize ${
                          log.status === 'sent'
                            ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                            : log.status === 'duplicate_blocked'
                              ? 'bg-amber-500/15 text-amber-800 dark:text-amber-300'
                              : 'bg-destructive/15 text-destructive'
                        }`}
                      >
                        {log.status.replace('_', ' ')} ({log.deliveryStatus})
                      </span>
                    </td>
                    <td className="px-3 py-2 max-w-[300px]">
                      <div className="line-clamp-2 text-[11px]">{log.message}</div>
                      <div className="text-[10px] text-muted-foreground">{log.detail}</div>
                    </td>
                    {data.canManage && (
                      <td className="px-3 py-2 text-right whitespace-nowrap">
                        {log.status === 'failed' && log.phone && (
                          <button
                            type="button"
                            disabled={resendingId === log.id}
                            onClick={() => void handleResend(log)}
                            className="inline-flex h-7 items-center gap-1 rounded border border-border px-2 text-[11px] font-medium hover:bg-secondary cursor-pointer disabled:opacity-50"
                          >
                            <RotateCcw className="size-3" />
                            {resendingId === log.id ? 'Sending...' : 'Resend'}
                          </button>
                        )}
                      </td>
                    )}
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        <ConfirmDialog
          open={confirmSendOpen}
          title={`Approve & Send ${channel.toUpperCase()} Reminders`}
          message={`Send reminders to ${selectedRecords.length} selected debtor(s)? Duplicate messages sent within the last ${data.settings.duplicateCooldownHours} hour(s) will be automatically blocked.`}
          confirmLabel={sending ? 'Sending...' : 'Confirm & Send'}
          tone="primary"
          busy={sending}
          onConfirm={() => void executeSend()}
          onCancel={() => !sending && setConfirmSendOpen(false)}
        />
      </div>
    );
  }

  /* ==========================================================================
     MODE 3: DEBTOR REPORTS (ALL 11 REQUIRED REPORTS)
     ========================================================================== */
  if (!data.canManage) {
    return (
      <div className="rounded-xl border border-border bg-card p-6 text-sm text-muted-foreground">
        Only authorised administrators can access debtor recovery reports.
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold">Debtor Recovery &amp; Classification Reports</h2>
          <p className="text-xs text-muted-foreground">
            {reportData?.range.label || 'Loading period...'} · Printable &amp; CSV export ready.
          </p>
        </div>
        <div className="no-print flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-lg border border-border bg-card p-0.5">
            {(
              [
                ['daily', 'Daily'],
                ['weekly', 'Weekly'],
                ['monthly', 'Monthly'],
                ['quarterly', 'Quarterly'],
                ['annual', 'Annual'],
                ['all', 'All'],
              ] as const
            ).map(([k, lbl]) => (
              <button
                key={k}
                type="button"
                onClick={() => setReportPeriod(k)}
                className={`rounded-md px-2.5 py-1 text-xs font-medium cursor-pointer ${
                  reportPeriod === k ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:text-foreground'
                }`}
              >
                {lbl}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex h-8 items-center gap-1 rounded-md border border-border bg-card px-2.5 text-xs font-medium hover:bg-secondary cursor-pointer"
          >
            <Printer className="size-3.5" /> Print
          </button>
          {reportData && (
            <button
              type="button"
              onClick={() =>
                exportCsv(
                  `debtor-report-${reportPeriod}`,
                  ['Customer', 'Phone', 'Type', 'Group', 'Ageing', 'Days', 'Original', 'Paid', 'Outstanding', 'Status'],
                  reportData.byCustomer.map((c) => [
                    c.customerName,
                    c.phone,
                    c.partyType,
                    c.groupName,
                    c.ageingLabel,
                    c.daysOutstanding,
                    c.originalAmount,
                    c.amountPaid,
                    c.outstandingBalance,
                    c.followUpStatus,
                  ])
                )
              }
              className="inline-flex h-8 items-center gap-1 rounded-md bg-primary px-2.5 text-xs font-semibold text-primary-foreground cursor-pointer"
            >
              <Download className="size-3.5" /> Export CSV
            </button>
          )}
        </div>
      </div>

      {loadingReport || !reportData ? (
        <div className="rounded-xl border border-border bg-card p-6 text-center text-xs text-muted-foreground">
          Generating debtor reports...
        </div>
      ) : (
        <div className="space-y-4">
          {/* Summary KPIs (Reports 1, 4, 5, 6, 7 + Recovery & SMS) */}
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-xl border border-border bg-card p-4">
              <div className="text-[11px] text-muted-foreground">Total Outstanding Debt</div>
              <div className="mt-1 text-lg font-bold tabular-nums text-destructive">{formatMoney(reportData.summary.totalOutstanding, currency)}</div>
              <div className="text-[10px] text-muted-foreground">{reportData.summary.debtorCount} debtor(s)</div>
            </div>
            <div className="rounded-xl border border-border bg-card p-4">
              <div className="text-[11px] text-muted-foreground">Total Overdue Debt</div>
              <div className="mt-1 text-lg font-bold tabular-nums text-amber-600">{formatMoney(reportData.summary.totalOverdue, currency)}</div>
            </div>
            <div className="rounded-xl border border-border bg-card p-4">
              <div className="text-[11px] text-muted-foreground">Long-Outstanding Debt</div>
              <div className="mt-1 text-lg font-bold tabular-nums text-orange-600">{formatMoney(reportData.summary.totalLongOutstanding, currency)}</div>
            </div>
            <div className="rounded-xl border border-border bg-card p-4">
              <div className="text-[11px] text-muted-foreground">Installment / Corporate</div>
              <div className="mt-1 text-sm font-bold tabular-nums">
                {formatMoney(reportData.summary.totalInstallment, currency)} / {formatMoney(reportData.summary.totalCorporate, currency)}
              </div>
              <div className="text-[10px] text-emerald-700 dark:text-emerald-400">
                Recovered ({reportPeriod}): {formatMoney(reportData.summary.recoveredInPeriod, currency)}
              </div>
            </div>
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            {/* By Group */}
            <div className="rounded-xl border border-border bg-card p-4 space-y-2">
              <h3 className="text-sm font-semibold">Debt by Debtor Group</h3>
              <div className="divide-y divide-border text-xs">
                {reportData.byGroup.map((g) => (
                  <div key={g.key} className="flex items-center justify-between py-1.5">
                    <span>{g.name} ({g.count})</span>
                    <strong className="tabular-nums">{formatMoney(g.totalBalance, currency)}</strong>
                  </div>
                ))}
              </div>
            </div>

            {/* Ageing Analysis */}
            <div className="rounded-xl border border-border bg-card p-4 space-y-2">
              <h3 className="text-sm font-semibold">Debtor Ageing Analysis</h3>
              <div className="divide-y divide-border text-xs">
                {reportData.ageingAnalysis.map((a) => (
                  <div key={a.key} className="flex items-center justify-between py-1.5">
                    <span>{a.label} ({a.count})</span>
                    <strong className="tabular-nums">{formatMoney(a.totalBalance, currency)}</strong>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* By Business Unit */}
          <div className="rounded-xl border border-border bg-card overflow-x-auto">
            <div className="px-4 py-2.5 border-b border-border text-sm font-semibold">Outstanding Debts by Business Unit</div>
            <table className="w-full text-xs">
              <thead className="bg-muted/50 text-muted-foreground">
                <tr>
                  <th className="px-3 py-2 text-left font-medium">Business Unit</th>
                  <th className="px-3 py-2 text-right font-medium">Debtors</th>
                  <th className="px-3 py-2 text-right font-medium">Overdue</th>
                  <th className="px-3 py-2 text-right font-medium">Total Outstanding</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {reportData.byBusiness.map((b) => (
                  <tr key={b.businessId}>
                    <td className="px-3 py-2 font-medium">{b.businessName}</td>
                    <td className="px-3 py-2 text-right tabular-nums">{b.debtorCount}</td>
                    <td className="px-3 py-2 text-right tabular-nums text-amber-600">{formatMoney(b.overdueBalance, b.currency)}</td>
                    <td className="px-3 py-2 text-right tabular-nums font-bold">{formatMoney(b.totalOutstanding, b.currency)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Payment Recovery History */}
          <div className="rounded-xl border border-border bg-card overflow-x-auto">
            <div className="px-4 py-2.5 border-b border-border text-sm font-semibold">
              Payment Recovery History ({reportData.recoveryHistory.length})
            </div>
            <table className="w-full text-xs">
              <thead className="bg-muted/50 text-muted-foreground">
                <tr>
                  <th className="px-3 py-2 text-left font-medium">Date</th>
                  <th className="px-3 py-2 text-left font-medium">Receipt</th>
                  <th className="px-3 py-2 text-left font-medium">Customer</th>
                  <th className="px-3 py-2 text-left font-medium">Method</th>
                  <th className="px-3 py-2 text-right font-medium">Amount</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {reportData.recoveryHistory.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-4 py-4 text-center text-muted-foreground">No payments recorded in this period.</td>
                  </tr>
                ) : (
                  reportData.recoveryHistory.slice(0, 50).map((p) => (
                    <tr key={p.id}>
                      <td className="px-3 py-2 whitespace-nowrap">{formatDate(p.date)}</td>
                      <td className="px-3 py-2 font-mono">{p.receiptNumber}</td>
                      <td className="px-3 py-2">{p.customerName}</td>
                      <td className="px-3 py-2 capitalize">{p.method.replace('_', ' ')}</td>
                      <td className="px-3 py-2 text-right tabular-nums font-semibold text-emerald-700 dark:text-emerald-400">
                        {formatMoney(p.amount, currency)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          {/* SMS History Summary */}
          <div className="rounded-xl border border-border bg-card overflow-x-auto">
            <div className="px-4 py-2.5 border-b border-border flex items-center justify-between text-sm font-semibold">
              <span>Communication History ({reportData.smsHistory.length})</span>
              <span className="text-xs font-normal text-muted-foreground">
                {reportData.summary.smsSentInPeriod} sent · {reportData.summary.smsFailedInPeriod} failed
              </span>
            </div>
            <table className="w-full text-xs">
              <thead className="bg-muted/50 text-muted-foreground">
                <tr>
                  <th className="px-3 py-2 text-left font-medium">Date</th>
                  <th className="px-3 py-2 text-left font-medium">Customer</th>
                  <th className="px-3 py-2 text-left font-medium">Group</th>
                  <th className="px-3 py-2 text-left font-medium">Status</th>
                  <th className="px-3 py-2 text-left font-medium">Message</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {reportData.smsHistory.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-4 py-4 text-center text-muted-foreground">No SMS reminders sent in this period.</td>
                  </tr>
                ) : (
                  reportData.smsHistory.slice(0, 50).map((l) => (
                    <tr key={l.id}>
                      <td className="px-3 py-2 whitespace-nowrap">{formatDateTime(l.sentAt)}</td>
                      <td className="px-3 py-2">{l.customerName}</td>
                      <td className="px-3 py-2">{l.debtorGroupName}</td>
                      <td className="px-3 py-2 capitalize">{l.status.replace('_', ' ')}</td>
                      <td className="px-3 py-2 max-w-[320px] truncate">{l.message}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
