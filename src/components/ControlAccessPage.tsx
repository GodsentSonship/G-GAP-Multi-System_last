import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Archive,
  Building2,
  CheckCircle2,
  Copy,
  ExternalLink,
  Layers,
  Lock,
  ShieldCheck,
  UserCheck,
  UserX,
  Users,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { api } from '../lib/api';
import { INDUSTRY_LABELS, formatDate, formatMoney } from '../lib/format';
import {
  cloneRolePermissions,
  getPermissionSectionsForIndustry,
  resolveRolePermissionsForBusiness,
} from '../lib/permissions';
import type { RolePermissionConfig, UserRoleCode } from '../types/ggap';
import { DetailedPermissionMatrix } from './DetailedPermissionMatrix';

const ROLE_LIST: { code: UserRoleCode; label: string }[] = [
  { code: 'ceo', label: 'CEO / Administrator' },
  { code: 'business_manager', label: 'Business Manager' },
  { code: 'branch_manager', label: 'Branch Manager' },
  { code: 'accountant', label: 'Accountant' },
  { code: 'account_officer', label: 'Account Officer' },
  { code: 'hr_manager', label: 'HR Manager' },
  { code: 'sales_officer', label: 'Sales Officer' },
  { code: 'cashier', label: 'Cashier' },
  { code: 'supervisor', label: 'Supervisor' },
  { code: 'staff', label: 'Staff / Operator' },
];

export function ControlAccessPage() {
  const { workspace, activeBusiness, setActiveBusinessId, refreshWorkspace, navigate, toast } =
    useApp();
  const [selectedBusinessId, setSelectedBusinessId] = useState<string>('');
  const [matrix, setMatrix] = useState<RolePermissionConfig>({});
  const [dirty, setDirty] = useState(false);
  const [savingMatrix, setSavingMatrix] = useState(false);
  const [updatingUserId, setUpdatingUserId] = useState<string | null>(null);
  const [showGlobalUsers, setShowGlobalUsers] = useState(true);
  const [tab, setTab] = useState<'matrix' | 'modules' | 'users' | 'alerts'>('matrix');

  const isCeo = workspace?.user.role === 'ceo';
  const businesses = workspace?.businesses || [];

  // Default to active business or first managed business unit
  useEffect(() => {
    if (businesses.length === 0) return;
    if (selectedBusinessId && businesses.some((b) => b.id === selectedBusinessId)) return;
    const preferred =
      activeBusiness && businesses.some((b) => b.id === activeBusiness.id)
        ? activeBusiness.id
        : businesses[0].id;
    setSelectedBusinessId(preferred);
  }, [businesses, activeBusiness, selectedBusinessId]);

  const selectedBusiness = useMemo(
    () => businesses.find((b) => b.id === selectedBusinessId) || null,
    [businesses, selectedBusinessId]
  );

  const byBusinessMap = workspace?.businessRolePermissions || {};
  const hasCustomRulesForSelected = Boolean(
    selectedBusiness &&
      Object.prototype.hasOwnProperty.call(byBusinessMap, selectedBusiness.id) &&
      byBusinessMap[selectedBusiness.id]
  );

  // Load this specific business unit's isolated matrix whenever business selection or saved data changes
  useEffect(() => {
    if (!workspace || !selectedBusiness) return;
    const resolved = resolveRolePermissionsForBusiness(
      workspace.rolePermissions,
      workspace.businessRolePermissions,
      selectedBusiness.id
    );
    setMatrix(cloneRolePermissions(resolved));
    setDirty(false);
  }, [workspace?.rolePermissions, workspace?.businessRolePermissions, selectedBusiness?.id]);

  const businessSections = useMemo(
    () => getPermissionSectionsForIndustry(selectedBusiness?.industry),
    [selectedBusiness?.industry]
  );

  const moduleCounts = useMemo(() => {
    let totalPages = 0;
    let editablePages = 0;
    let ceoOnlyPages = 0;
    let alwaysOpenPages = 0;
    for (const sec of businessSections) {
      totalPages += sec.items.length;
      for (const it of sec.items) {
        if (it.lockMode === 'ceo_only') ceoOnlyPages += 1;
        else if (it.lockMode === 'always_open') alwaysOpenPages += 1;
        else editablePages += 1;
      }
    }
    return { totalPages, editablePages, ceoOnlyPages, alwaysOpenPages };
  }, [businessSections]);

  const nowMs = Date.now();

  const businessUsers = useMemo(
    () =>
      (workspace?.users || []).filter(
        (u) => selectedBusiness && u.businessId === selectedBusiness.id
      ),
    [workspace?.users, selectedBusiness]
  );

  const globalUsers = useMemo(
    () => (workspace?.users || []).filter((u) => !u.businessId),
    [workspace?.users]
  );

  const displayedUsers = useMemo(
    () => (showGlobalUsers ? [...businessUsers, ...globalUsers] : businessUsers),
    [showGlobalUsers, businessUsers, globalUsers]
  );

  const businessBranches = useMemo(
    () =>
      (workspace?.branches || []).filter(
        (b) => selectedBusiness && b.businessId === selectedBusiness.id
      ),
    [workspace?.branches, selectedBusiness]
  );

  const businessDepartments = useMemo(
    () =>
      (workspace?.departments || []).filter(
        (d) => selectedBusiness && d.businessId === selectedBusiness.id
      ),
    [workspace?.departments, selectedBusiness]
  );

  const pendingReceipts = useMemo(
    () =>
      (workspace?.supplierPayments || []).filter(
        (p) => !p.inventoryReceived && (!selectedBusiness || p.businessId === selectedBusiness.id)
      ),
    [workspace?.supplierPayments, selectedBusiness]
  );

  const overdueReceipts = useMemo(
    () => pendingReceipts.filter((p) => nowMs >= new Date(p.receiveAlertAt).getTime()),
    [pendingReceipts, nowMs]
  );

  const businessArchivedJournals = useMemo(
    () =>
      (workspace?.archivedJournalEntries || []).filter(
        (j) => selectedBusiness && j.businessId === selectedBusiness.id
      ).length,
    [workspace?.archivedJournalEntries, selectedBusiness]
  );

  const otherBusinesses = useMemo(
    () => businesses.filter((b) => selectedBusiness && b.id !== selectedBusiness.id),
    [businesses, selectedBusiness]
  );

  if (!workspace) return null;

  if (!isCeo) {
    return (
      <div className="mx-auto max-w-lg py-16">
        <div className="rounded-xl border border-destructive/30 bg-card p-8 text-center space-y-3">
          <div className="mx-auto flex size-12 items-center justify-center rounded-lg bg-destructive/10 text-destructive">
            <Lock className="size-6" />
          </div>
          <h1 className="text-lg font-semibold">Administrator / CEO Access Required</h1>
          <p className="text-sm text-muted-foreground">
            The Control Access Dashboard is strictly restricted to the Chief Executive Officer / System Administrator.
          </p>
          <button
            type="button"
            onClick={() => navigate('/dashboard')}
            className="min-h-[40px] rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground cursor-pointer"
          >
            Return to Dashboard
          </button>
        </div>
      </div>
    );
  }

  function handleSelectBusiness(bizId: string) {
    setSelectedBusinessId(bizId);
    setActiveBusinessId(bizId);
  }

  function handleMatrixChange(updater: React.SetStateAction<RolePermissionConfig>) {
    setDirty(true);
    setMatrix(updater);
  }

  function copyRulesFromBusiness(sourceBizId: string) {
    if (!sourceBizId) return;
    const sourceBiz = businesses.find((b) => b.id === sourceBizId);
    if (!sourceBiz) return;
    const sourceRules = resolveRolePermissionsForBusiness(
      workspace?.rolePermissions,
      workspace?.businessRolePermissions,
      sourceBiz.id
    );
    setMatrix(cloneRolePermissions(sourceRules));
    setDirty(true);
    toast(`Copied rules from ${sourceBiz.name}. Save to apply separately.`);
  }

  async function saveMatrix() {
    if (!selectedBusiness) return;
    setSavingMatrix(true);
    try {
      await api.saveAccessControl(matrix, selectedBusiness.id);
      await refreshWorkspace();
      setDirty(false);
      toast(`Saved separate permissions for ${selectedBusiness.name}.`);
    } catch (err) {
      toast((err as Error).message, 'error');
    } finally {
      setSavingMatrix(false);
    }
  }

  async function updateUser(id: string, patch: Record<string, unknown>) {
    setUpdatingUserId(id);
    try {
      await api.updateUserAccess(id, patch);
      await refreshWorkspace();
      toast('User access updated.');
    } catch (err) {
      toast((err as Error).message, 'error');
    } finally {
      setUpdatingUserId(null);
    }
  }

  function openModuleRoute(route: string) {
    if (!selectedBusiness) return;
    setActiveBusinessId(selectedBusiness.id);
    const resolved =
      route === '/businesses/settings' ? `/businesses/${selectedBusiness.id}/settings` : route;
    navigate(resolved);
  }

  const isPrintingSelected = selectedBusiness?.industry === 'printing_press';

  return (
    <div className="space-y-6">
      {/* Page header */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Control Access Dashboard</h1>
          <p className="text-sm text-muted-foreground">
            Manage every module, page, user, and alert separately for each business unit. Changes saved for one business never affect another.
          </p>
        </div>
        {selectedBusiness && (
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => openModuleRoute(`/businesses/${selectedBusiness.id}`)}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-md border border-border bg-card px-3.5 text-xs font-medium hover:bg-secondary cursor-pointer"
            >
              <ExternalLink className="size-3.5" />
              Open {selectedBusiness.tradingName || selectedBusiness.name}
            </button>
            <button
              type="button"
              onClick={() =>
                openModuleRoute(isPrintingSelected ? '/accounting/audit' : '/finance/audit')
              }
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-md border border-border bg-card px-3.5 text-xs font-medium hover:bg-secondary cursor-pointer"
            >
              <ShieldCheck className="size-3.5" />
              Run Account Audit
            </button>
          </div>
        )}
      </div>

      {/* Business Unit Selector (strictly separated per business) */}
      <div className="space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            Select Business Unit ({businesses.length})
          </span>
          <span className="text-xs text-muted-foreground">
            Each card below keeps its own independent role and page permissions.
          </span>
        </div>
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {businesses.map((biz) => {
            const isSelected = biz.id === selectedBusiness?.id;
            const hasCustom = Boolean(
              Object.prototype.hasOwnProperty.call(byBusinessMap, biz.id) && byBusinessMap[biz.id]
            );
            const assignedCount = (workspace.users || []).filter((u) => u.businessId === biz.id).length;
            const bizSections = getPermissionSectionsForIndustry(biz.industry);
            const bizPageCount = bizSections.reduce((sum, s) => sum + s.items.length, 0);
            const bizPendingAlerts = (workspace.supplierPayments || []).filter(
              (p) => p.businessId === biz.id && !p.inventoryReceived
            ).length;

            return (
              <button
                key={biz.id}
                type="button"
                onClick={() => handleSelectBusiness(biz.id)}
                className={`flex flex-col gap-2 rounded-xl border p-4 text-left transition cursor-pointer ${
                  isSelected
                    ? 'border-primary bg-primary/5 ring-1 ring-primary/30'
                    : 'border-border bg-card hover:bg-muted/30'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div
                      className={`flex size-9 shrink-0 items-center justify-center rounded-lg border ${
                        isSelected
                          ? 'border-primary/30 bg-primary text-primary-foreground'
                          : 'border-border bg-muted/50 text-foreground'
                      }`}
                    >
                      <Building2 className="size-4" />
                    </div>
                    <div className="min-w-0">
                      <div className="font-semibold text-sm text-foreground truncate">
                        {biz.name}
                      </div>
                      <div className="text-xs text-muted-foreground truncate">
                        {INDUSTRY_LABELS[biz.industry] || biz.industry}
                      </div>
                    </div>
                  </div>
                  <span
                    className={`shrink-0 rounded px-2 py-0.5 text-[10px] font-semibold ${
                      hasCustom
                        ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                        : 'bg-muted text-muted-foreground'
                    }`}
                  >
                    {hasCustom ? 'Separate Rules' : 'Default Rules'}
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-muted-foreground pt-1 border-t border-border/60">
                  <span className="tabular-nums">{bizSections.length} sections</span>
                  <span className="tabular-nums">{bizPageCount} pages</span>
                  <span className="tabular-nums">{assignedCount} staff</span>
                  {bizPendingAlerts > 0 && (
                    <span className="font-semibold text-amber-700 dark:text-amber-300 tabular-nums">
                      {bizPendingAlerts} alert{bizPendingAlerts === 1 ? '' : 's'}
                    </span>
                  )}
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {!selectedBusiness ? (
        <div className="rounded-xl border border-border bg-card p-8 text-center text-sm text-muted-foreground">
          No business units found yet. Create a business unit first to manage access control.
        </div>
      ) : (
        <>
          {/* Selected business KPIs */}
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-lg border border-border bg-card p-4 space-y-1">
              <div className="flex items-center justify-between text-xs text-muted-foreground">
                <span>Assigned Accounts</span>
                <Users className="size-4 text-primary" />
              </div>
              <p className="text-2xl font-bold tabular-nums">{businessUsers.length}</p>
              <p className="text-xs text-muted-foreground">
                +{globalUsers.length} global/CEO account{globalUsers.length === 1 ? '' : 's'}
              </p>
            </div>

            <div className="rounded-lg border border-border bg-card p-4 space-y-1">
              <div className="flex items-center justify-between text-xs text-muted-foreground">
                <span>Modules &amp; Pages</span>
                <Layers className="size-4 text-primary" />
              </div>
              <p className="text-2xl font-bold tabular-nums">{moduleCounts.totalPages}</p>
              <p className="text-xs text-muted-foreground">
                {businessSections.length} sections · {moduleCounts.editablePages} configurable
              </p>
            </div>

            <div className="rounded-lg border border-border bg-card p-4 space-y-1">
              <div className="flex items-center justify-between text-xs text-muted-foreground">
                <span>12h Stock Alerts</span>
                <AlertTriangle
                  className={`size-4 ${overdueReceipts.length > 0 ? 'text-destructive' : 'text-emerald-600'}`}
                />
              </div>
              <p
                className={`text-2xl font-bold tabular-nums ${
                  overdueReceipts.length > 0 ? 'text-destructive' : ''
                }`}
              >
                {overdueReceipts.length}
              </p>
              <p className="text-xs text-muted-foreground">
                {pendingReceipts.length} pending supplier receipt{pendingReceipts.length === 1 ? '' : 's'}
              </p>
            </div>

            <div className="rounded-lg border border-border bg-card p-4 space-y-1">
              <div className="flex items-center justify-between text-xs text-muted-foreground">
                <span>Structure &amp; Archives</span>
                <Archive className="size-4 text-muted-foreground" />
              </div>
              <p className="text-2xl font-bold tabular-nums">
                {businessBranches.length} / {businessDepartments.length}
              </p>
              <p className="text-xs text-muted-foreground">
                branches / depts · {businessArchivedJournals} archived journal{businessArchivedJournals === 1 ? '' : 's'}
              </p>
            </div>
          </div>

          {/* Active business isolation status bar */}
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-muted/30 px-4 py-2.5 text-xs">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-semibold text-foreground">{selectedBusiness.name}</span>
              <span className="text-muted-foreground">·</span>
              <span className="text-muted-foreground">
                {INDUSTRY_LABELS[selectedBusiness.industry] || selectedBusiness.industry}
              </span>
              <span
                className={`rounded px-2 py-0.5 text-[10px] font-semibold ${
                  hasCustomRulesForSelected
                    ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                    : 'bg-amber-500/15 text-amber-800 dark:text-amber-300'
                }`}
              >
                {hasCustomRulesForSelected
                  ? 'Independent rules saved for this business'
                  : 'Currently using default rules — save below to lock separate rules'}
              </span>
              {dirty && (
                <span className="rounded bg-primary/15 px-2 py-0.5 text-[10px] font-semibold text-primary">
                  Unsaved changes
                </span>
              )}
            </div>
            <div className="text-[11px] text-muted-foreground">
              {moduleCounts.ceoOnlyPages} CEO-only · {moduleCounts.alwaysOpenPages} always-on self-service
            </div>
          </div>

          {/* Tabs */}
          <div className="flex flex-wrap gap-2 border-b border-border pb-3">
            <button
              type="button"
              onClick={() => setTab('matrix')}
              className={`rounded-md px-3.5 py-2 text-xs font-semibold cursor-pointer ${
                tab === 'matrix'
                  ? 'bg-primary text-primary-foreground'
                  : 'border border-border bg-card text-foreground hover:bg-secondary'
              }`}
            >
              Role &amp; Module Permissions
            </button>
            <button
              type="button"
              onClick={() => setTab('modules')}
              className={`rounded-md px-3.5 py-2 text-xs font-semibold cursor-pointer ${
                tab === 'modules'
                  ? 'bg-primary text-primary-foreground'
                  : 'border border-border bg-card text-foreground hover:bg-secondary'
              }`}
            >
              All System Modules ({moduleCounts.totalPages})
            </button>
            <button
              type="button"
              onClick={() => setTab('users')}
              className={`rounded-md px-3.5 py-2 text-xs font-semibold cursor-pointer ${
                tab === 'users'
                  ? 'bg-primary text-primary-foreground'
                  : 'border border-border bg-card text-foreground hover:bg-secondary'
              }`}
            >
              User Accounts ({businessUsers.length})
            </button>
            <button
              type="button"
              onClick={() => setTab('alerts')}
              className={`rounded-md px-3.5 py-2 text-xs font-semibold cursor-pointer ${
                tab === 'alerts'
                  ? 'bg-primary text-primary-foreground'
                  : 'border border-border bg-card text-foreground hover:bg-secondary'
              }`}
            >
              Supplier Alerts ({pendingReceipts.length})
            </button>
          </div>

          {tab === 'matrix' && (
            <DetailedPermissionMatrix
              matrix={matrix}
              onChange={handleMatrixChange}
              onSave={saveMatrix}
              saving={savingMatrix}
              sections={businessSections}
              title={`Permissions for ${selectedBusiness.name}`}
              subtitle={`Every module and page belonging to ${selectedBusiness.name} (${INDUSTRY_LABELS[selectedBusiness.industry] || selectedBusiness.industry}). Saving stores a completely separate matrix for this business unit.`}
              saveLabel={`Save for ${selectedBusiness.tradingName || selectedBusiness.name}`}
              extraToolbar={
                otherBusinesses.length > 0 ? (
                  <div className="inline-flex items-center gap-1.5 rounded-md border border-border bg-card px-2 h-9">
                    <Copy className="size-3.5 text-muted-foreground shrink-0" />
                    <select
                      aria-label="Copy rules from another business"
                      value=""
                      onChange={(e) => {
                        if (e.target.value) copyRulesFromBusiness(e.target.value);
                      }}
                      className="bg-transparent text-xs text-foreground focus:outline-none cursor-pointer max-w-[170px]"
                    >
                      <option value="">Copy rules from...</option>
                      {otherBusinesses.map((other) => (
                        <option key={other.id} value={other.id}>
                          {other.name}
                        </option>
                      ))}
                    </select>
                  </div>
                ) : undefined
              }
            />
          )}

          {tab === 'modules' && (
            <div className="space-y-4">
              <div className="text-xs text-muted-foreground">
                Complete directory of all {businessSections.length} sections and {moduleCounts.totalPages} pages available under{' '}
                <span className="font-semibold text-foreground">{selectedBusiness.name}</span>. Click any page to open it directly inside this business unit.
              </div>
              <div className="grid gap-4 lg:grid-cols-2">
                {businessSections.map((sec) => (
                  <div
                    key={sec.id}
                    className="rounded-xl border border-border bg-card overflow-hidden flex flex-col"
                  >
                    <div className="flex items-start justify-between gap-2 bg-muted/30 px-4 py-3 border-b border-border/60">
                      <div>
                        <h3 className="text-sm font-semibold text-foreground">{sec.label}</h3>
                        <p className="mt-0.5 text-[11px] text-muted-foreground">{sec.description}</p>
                      </div>
                      <span className="shrink-0 rounded bg-background border border-border px-2 py-0.5 text-[10px] font-semibold tabular-nums">
                        {sec.items.length} {sec.items.length === 1 ? 'page' : 'pages'}
                      </span>
                    </div>
                    <div className="divide-y divide-border/60">
                      {sec.items.map((item) => (
                        <button
                          key={item.key}
                          type="button"
                          onClick={() => openModuleRoute(item.key)}
                          className="flex w-full items-center justify-between gap-3 px-4 py-2.5 text-left text-xs hover:bg-muted/30 transition cursor-pointer"
                        >
                          <div className="min-w-0">
                            <div className="font-medium text-foreground truncate">{item.label}</div>
                            <div className="text-[11px] text-muted-foreground truncate">
                              {item.description}
                            </div>
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            {item.lockMode === 'ceo_only' && (
                              <span className="rounded bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-amber-800 dark:text-amber-300">
                                CEO Only
                              </span>
                            )}
                            {item.lockMode === 'always_open' && (
                              <span className="rounded bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-800 dark:text-emerald-300">
                                Always On
                              </span>
                            )}
                            <ExternalLink className="size-3.5 text-muted-foreground" />
                          </div>
                        </button>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {tab === 'users' && (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs text-muted-foreground">
                  Showing staff assigned to <span className="font-semibold text-foreground">{selectedBusiness.name}</span>.
                </p>
                <label className="inline-flex items-center gap-2 text-xs text-muted-foreground cursor-pointer">
                  <input
                    type="checkbox"
                    checked={showGlobalUsers}
                    onChange={(e) => setShowGlobalUsers(e.target.checked)}
                    className="size-4 accent-primary cursor-pointer"
                  />
                  Include global / all-business accounts ({globalUsers.length})
                </label>
              </div>
              <div className="rounded-lg border border-border bg-card overflow-x-auto">
                <table className="w-full min-w-[680px] text-sm">
                  <thead>
                    <tr className="border-b border-border bg-muted/40 text-left text-xs uppercase tracking-wider text-muted-foreground">
                      <th className="px-4 py-3">User</th>
                      <th className="px-4 py-3">Role</th>
                      <th className="px-4 py-3">Assigned Business</th>
                      <th className="px-4 py-3">Status</th>
                      <th className="px-4 py-3 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {displayedUsers.length === 0 ? (
                      <tr>
                        <td
                          colSpan={5}
                          className="px-4 py-8 text-center text-xs text-muted-foreground"
                        >
                          No user accounts are assigned specifically to {selectedBusiness.name} yet.
                        </td>
                      </tr>
                    ) : (
                      displayedUsers.map((u) => {
                        const isSelf = u.id === workspace.user.id;
                        const busy = updatingUserId === u.id;
                        return (
                          <tr key={u.id} className="hover:bg-muted/20">
                            <td className="px-4 py-3">
                              <div className="font-medium flex items-center gap-1.5">
                                {u.fullName}
                                {!u.businessId && (
                                  <span className="rounded bg-muted px-1.5 py-0.5 text-[10px] font-semibold text-muted-foreground">
                                    Global
                                  </span>
                                )}
                              </div>
                              <div className="text-xs text-muted-foreground">
                                {u.email} · {u.phone || '—'}
                              </div>
                            </td>
                            <td className="px-4 py-3">
                              <select
                                disabled={isSelf || busy}
                                value={u.role}
                                onChange={(e) => void updateUser(u.id, { role: e.target.value })}
                                className="h-9 rounded-md border border-input bg-background px-2 text-xs disabled:opacity-60"
                              >
                                {ROLE_LIST.map((r) => (
                                  <option key={r.code} value={r.code}>
                                    {r.label}
                                  </option>
                                ))}
                              </select>
                            </td>
                            <td className="px-4 py-3">
                              <select
                                disabled={u.role === 'ceo' || busy}
                                value={u.businessId || ''}
                                onChange={(e) =>
                                  void updateUser(u.id, { businessId: e.target.value || null })
                                }
                                className="h-9 rounded-md border border-input bg-background px-2 text-xs disabled:opacity-60"
                              >
                                <option value="">All Businesses (Global)</option>
                                {businesses.map((b) => (
                                  <option key={b.id} value={b.id}>
                                    {b.name}
                                  </option>
                                ))}
                              </select>
                            </td>
                            <td className="px-4 py-3">
                              <span
                                className={`inline-flex items-center gap-1 rounded px-2 py-0.5 text-xs font-medium ${
                                  u.active
                                    ? 'bg-emerald-500/15 text-emerald-800 dark:text-emerald-300'
                                    : 'bg-destructive/15 text-destructive'
                                }`}
                              >
                                {u.active ? (
                                  <UserCheck className="size-3" />
                                ) : (
                                  <UserX className="size-3" />
                                )}
                                {u.active ? 'Active' : 'Suspended'}
                              </span>
                            </td>
                            <td className="px-4 py-3 text-right">
                              {!isSelf ? (
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={() => void updateUser(u.id, { active: !u.active })}
                                  className={`rounded-md border px-3 py-1.5 text-xs font-medium cursor-pointer disabled:opacity-50 ${
                                    u.active
                                      ? 'border-destructive/40 text-destructive hover:bg-destructive/10'
                                      : 'border-emerald-600/40 text-emerald-700 hover:bg-emerald-500/10'
                                  }`}
                                >
                                  {u.active ? 'Suspend' : 'Activate'}
                                </button>
                              ) : (
                                <span className="text-xs text-muted-foreground">Current CEO</span>
                              )}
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

          {tab === 'alerts' && (
            <div className="rounded-lg border border-border bg-card p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm font-semibold">
                    Paid Supplier Materials Pending Receipt — {selectedBusiness.name}
                  </h2>
                  <p className="text-xs text-muted-foreground">
                    Alerts trigger 12 hours after a supplier payout in this business unit until materials are received into Inventory.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => openModuleRoute('/inventory/stock')}
                  className="rounded-md bg-primary px-3 py-1.5 text-xs font-medium text-primary-foreground cursor-pointer"
                >
                  Open Inventory Receiving
                </button>
              </div>
              {pendingReceipts.length === 0 ? (
                <div className="flex items-center gap-2 rounded-lg border border-emerald-600/20 bg-emerald-500/10 p-4 text-xs text-emerald-800 dark:text-emerald-300">
                  <CheckCircle2 className="size-4" />
                  All paid supplier purchases for {selectedBusiness.name} have been received into inventory.
                </div>
              ) : (
                <div className="divide-y divide-border rounded-md border border-border">
                  {pendingReceipts.map((sp) => {
                    const isOverdue = nowMs >= new Date(sp.receiveAlertAt).getTime();
                    const hoursLeft = Math.max(
                      0,
                      Math.ceil((new Date(sp.receiveAlertAt).getTime() - nowMs) / 3600000)
                    );
                    return (
                      <div
                        key={sp.id}
                        className="flex flex-wrap items-center justify-between gap-3 p-3.5 text-sm"
                      >
                        <div>
                          <div className="font-medium flex items-center gap-2">
                            {sp.supplierName}
                            <span
                              className={`rounded px-2 py-0.5 text-[11px] font-semibold ${
                                isOverdue
                                  ? 'bg-destructive/15 text-destructive'
                                  : 'bg-amber-500/15 text-amber-800 dark:text-amber-300'
                              }`}
                            >
                              {isOverdue ? 'OVERDUE (>12h)' : `Alert in ${hoursLeft}h`}
                            </span>
                          </div>
                          <div className="text-xs text-muted-foreground">
                            {sp.itemsExpected} · Paid {formatDate(sp.paymentDate)} · Ref {sp.reference}
                          </div>
                        </div>
                        <div className="flex items-center gap-3">
                          <span className="font-semibold tabular-nums">{formatMoney(sp.amount)}</span>
                          <button
                            type="button"
                            onClick={() => openModuleRoute('/inventory/stock')}
                            className="rounded-md border border-border px-2.5 py-1 text-xs font-medium hover:bg-secondary cursor-pointer"
                          >
                            Receive
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
}
