import React, { useEffect, useMemo, useState } from 'react';
import {
  Check,
  ChevronDown,
  ChevronRight,
  Lock,
  Minus,
  RotateCcw,
  Save,
  Search,
  ShieldCheck,
  SlidersHorizontal,
  Table2,
  UserCheck,
} from 'lucide-react';
import {
  ACTION_PERMISSIONS,
  FALLBACK_ROLE_PERMISSIONS,
  PERMISSION_SECTIONS,
  getSectionPermissionState,
  hasItemPermission,
  hasRolePermission,
  type PermissionKey,
  type PermissionSectionDef,
} from '../lib/permissions';
import type { RolePermissionConfig, UserRoleCode } from '../types/ggap';

export const ACCESS_ROLE_LIST: { code: UserRoleCode; label: string }[] = [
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

interface DetailedPermissionMatrixProps {
  matrix: RolePermissionConfig;
  onChange: React.Dispatch<React.SetStateAction<RolePermissionConfig>>;
  onSave: () => void | Promise<void>;
  saving: boolean;
  sections?: PermissionSectionDef[];
  title?: string;
  subtitle?: string;
  saveLabel?: string;
  extraToolbar?: React.ReactNode;
}

export function DetailedPermissionMatrix({
  matrix,
  onChange,
  onSave,
  saving,
  sections = PERMISSION_SECTIONS,
  title = 'Detailed Role & Item Permissions',
  subtitle = 'Grant or restrict individual pages under each section — for example, allow a role only Invoices under Sales or only Daily Closing under Finance.',
  saveLabel = 'Save Permissions',
  extraToolbar,
}: DetailedPermissionMatrixProps) {
  const [viewMode, setViewMode] = useState<'detailed' | 'overview'>('detailed');
  const [selectedRole, setSelectedRole] = useState<UserRoleCode>('cashier');
  const [search, setSearch] = useState('');
  const [expandedSections, setExpandedSections] = useState<Record<string, boolean>>(() =>
    Object.fromEntries(sections.map((s) => [s.id, true]))
  );

  // Keep newly appearing industry sections expanded when switching business units
  useEffect(() => {
    setExpandedSections((prev) => {
      const next: Record<string, boolean> = {};
      for (const s of sections) {
        next[s.id] = Object.prototype.hasOwnProperty.call(prev, s.id) ? prev[s.id] : true;
      }
      return next;
    });
  }, [sections]);

  const isCeoRole = selectedRole === 'ceo';

  const { totalConfigurableItems, totalAllItems } = useMemo(() => {
    let all = 0;
    let editable = 0;
    for (const sec of sections) {
      all += sec.items.length;
      editable += sec.items.filter((it) => !it.lockMode).length;
    }
    return { totalConfigurableItems: editable, totalAllItems: all };
  }, [sections]);

  const filteredSections = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return sections;
    return sections
      .map((sec) => {
        const sectionMatches =
          sec.label.toLowerCase().includes(q) || sec.description.toLowerCase().includes(q);
        if (sectionMatches) return sec;
        const items = sec.items.filter(
          (it) =>
            it.label.toLowerCase().includes(q) ||
            it.description.toLowerCase().includes(q) ||
            it.key.toLowerCase().includes(q)
        );
        return items.length > 0 ? { ...sec, items } : null;
      })
      .filter((s): s is PermissionSectionDef => Boolean(s));
  }, [search, sections]);

  function countEnabledItemsForRole(role: UserRoleCode): number {
    if (role === 'ceo') return totalConfigurableItems;
    let count = 0;
    for (const sec of sections) {
      for (const it of sec.items) {
        if (it.lockMode) continue;
        if (hasItemPermission(role, matrix, it.key, it.parentKey)) count += 1;
      }
    }
    return count;
  }

  function hasCustomItemsForRole(role: UserRoleCode): boolean {
    if (role === 'ceo') return false;
    return sections.some(
      (sec) => getSectionPermissionState(role, matrix, sec).state === 'some'
    );
  }

  function setRoleSection(role: UserRoleCode, section: PermissionSectionDef, enabled: boolean) {
    if (role === 'ceo') return;
    const editableItems = section.items.filter((it) => !it.lockMode);
    if (editableItems.length === 0) return;

    onChange((prev) => {
      const cur = prev[role] || {};
      const nextItems: Record<string, boolean> = { ...(cur.items || {}) };
      for (const it of editableItems) {
        nextItems[it.key] = enabled;
      }
      const nextRole: NonNullable<RolePermissionConfig[string]> = {
        ...cur,
        items: nextItems,
      };
      const allSameParent = sections
        .flatMap((s) => s.items)
        .filter((it) => !it.lockMode && it.parentKey === section.parentKey);
      if (allSameParent.length > 0) {
        const allEnabled = allSameParent.every((it) =>
          typeof nextItems[it.key] === 'boolean'
            ? nextItems[it.key]
            : hasRolePermission(role, prev, it.parentKey)
        );
        nextRole[section.parentKey] = allEnabled;
      }
      return { ...prev, [role]: nextRole };
    });
  }

  function toggleSingleItem(role: UserRoleCode, section: PermissionSectionDef, itemKey: string) {
    if (role === 'ceo') return;
    const itemDef = section.items.find((it) => it.key === itemKey);
    if (!itemDef || itemDef.lockMode) return;

    onChange((prev) => {
      const cur = prev[role] || {};
      const nextItems: Record<string, boolean> = { ...(cur.items || {}) };

      // Materialize editable sibling items in this section so flipping the parent flag never affects them
      for (const it of section.items) {
        if (it.lockMode) continue;
        if (typeof nextItems[it.key] !== 'boolean') {
          nextItems[it.key] = hasItemPermission(role, prev, it.key, it.parentKey);
        }
      }
      nextItems[itemKey] = !nextItems[itemKey];

      const nextRole: NonNullable<RolePermissionConfig[string]> = {
        ...cur,
        items: nextItems,
      };

      const siblings = sections
        .flatMap((s) => s.items)
        .filter((it) => !it.lockMode && it.parentKey === itemDef.parentKey);
      if (siblings.length > 0) {
        const allEnabled = siblings.every((it) =>
          typeof nextItems[it.key] === 'boolean'
            ? nextItems[it.key]
            : hasRolePermission(role, prev, it.parentKey)
        );
        nextRole[itemDef.parentKey] = allEnabled;
      }

      return { ...prev, [role]: nextRole };
    });
  }

  function toggleActionPerm(role: UserRoleCode, key: PermissionKey) {
    if (role === 'ceo') return;
    onChange((prev) => {
      const cur = prev[role] || {};
      const currentVal = hasRolePermission(role, prev, key);
      return {
        ...prev,
        [role]: {
          ...cur,
          [key]: !currentVal,
        },
      };
    });
  }

  function resetRoleToDefault(role: UserRoleCode) {
    if (role === 'ceo') return;
    const def = FALLBACK_ROLE_PERMISSIONS[role];
    if (!def) return;
    onChange((prev) => ({
      ...prev,
      [role]: {
        sales: Boolean(def.sales),
        operations: Boolean(def.operations),
        inventory: Boolean(def.inventory),
        finance: Boolean(def.finance),
        hr: Boolean(def.hr),
        reports: Boolean(def.reports),
        settings: Boolean(def.settings),
        suppliersPay: Boolean(def.suppliersPay),
        audit: Boolean(def.audit),
        deleteRecords: Boolean(def.deleteRecords),
        items: {},
      },
    }));
  }

  function setAllExpanded(open: boolean) {
    setExpandedSections(Object.fromEntries(sections.map((s) => [s.id, open])));
  }

  function jumpToRoleSection(role: UserRoleCode, sectionId: string) {
    setSelectedRole(role);
    setViewMode('detailed');
    setSearch('');
    setExpandedSections((prev) => ({ ...prev, [sectionId]: true }));
  }

  const selectedRoleLabel =
    ACCESS_ROLE_LIST.find((r) => r.code === selectedRole)?.label || selectedRole;

  return (
    <div className="space-y-4">
      {/* Header bar */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-foreground">{title}</h2>
          <p className="mt-0.5 text-xs text-muted-foreground max-w-2xl">{subtitle}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-md border border-border bg-muted/40 p-0.5 text-xs">
            <button
              type="button"
              onClick={() => setViewMode('detailed')}
              className={`inline-flex items-center gap-1.5 rounded px-2.5 py-1.5 font-medium transition cursor-pointer ${
                viewMode === 'detailed'
                  ? 'bg-background text-foreground shadow-xs'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              <SlidersHorizontal className="size-3.5" />
              Per-Item Editor
            </button>
            <button
              type="button"
              onClick={() => setViewMode('overview')}
              className={`inline-flex items-center gap-1.5 rounded px-2.5 py-1.5 font-medium transition cursor-pointer ${
                viewMode === 'overview'
                  ? 'bg-background text-foreground shadow-xs'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              <Table2 className="size-3.5" />
              Compare All Roles
            </button>
          </div>
          {extraToolbar}
          <button
            type="button"
            disabled={saving}
            onClick={() => void onSave()}
            className="inline-flex h-9 items-center gap-1.5 rounded-md bg-primary px-4 text-xs font-semibold text-primary-foreground hover:opacity-90 disabled:opacity-50 cursor-pointer"
          >
            <Save className="size-3.5" />
            {saving ? 'Saving...' : saveLabel}
          </button>
        </div>
      </div>

      {viewMode === 'overview' ? (
        <div className="rounded-xl border border-border bg-card overflow-x-auto">
          <table className="w-full min-w-[900px] text-xs">
            <thead>
              <tr className="border-b border-border bg-muted/40 text-left uppercase tracking-wider text-muted-foreground">
                <th className="px-3 py-3 sticky left-0 bg-muted/40 font-semibold text-foreground z-10">
                  Role
                </th>
                {sections.map((sec) => (
                  <th key={sec.id} className="px-2 py-3 text-center whitespace-nowrap font-medium">
                    <span className="block max-w-[110px] truncate mx-auto" title={sec.label}>
                      {sec.label.split(' ')[0]}
                    </span>
                    <div className="text-[10px] font-normal normal-case text-muted-foreground">
                      {sec.items.length} {sec.items.length === 1 ? 'page' : 'pages'}
                    </div>
                  </th>
                ))}
                {ACTION_PERMISSIONS.map((act) => (
                  <th key={act.key} className="px-2 py-3 text-center whitespace-nowrap font-medium">
                    {act.label.replace(' / Archive Records', '').replace('Run ', '')}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {ACCESS_ROLE_LIST.map((r) => (
                <tr key={r.code} className="hover:bg-muted/20">
                  <td className="px-3 py-2.5 font-medium whitespace-nowrap sticky left-0 bg-card z-10">
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedRole(r.code);
                        setViewMode('detailed');
                      }}
                      className="text-left hover:underline cursor-pointer flex items-center gap-1.5"
                    >
                      {r.label}
                      {r.code === 'ceo' && <Lock className="size-3 text-muted-foreground" />}
                    </button>
                  </td>
                  {sections.map((sec) => {
                    const { state, enabledCount, totalCount, lockedCount } = getSectionPermissionState(
                      r.code,
                      matrix,
                      sec
                    );
                    const badgeClass =
                      state === 'all'
                        ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-600/25'
                        : state === 'some'
                        ? 'bg-amber-500/15 text-amber-800 dark:text-amber-300 border-amber-600/30'
                        : 'bg-muted/60 text-muted-foreground border-border';
                    return (
                      <td key={sec.id} className="px-2 py-2.5 text-center">
                        <button
                          type="button"
                          onClick={() => jumpToRoleSection(r.code, sec.id)}
                          title={`Edit ${sec.label} items for ${r.label}`}
                          className={`inline-flex items-center justify-center rounded border px-2 py-0.5 text-[11px] font-semibold tabular-nums transition hover:opacity-80 cursor-pointer ${badgeClass}`}
                        >
                          {totalCount === 0
                            ? `${lockedCount} fixed`
                            : state === 'all'
                            ? `All (${totalCount})`
                            : state === 'some'
                            ? `${enabledCount}/${totalCount}`
                            : 'Off'}
                        </button>
                      </td>
                    );
                  })}
                  {ACTION_PERMISSIONS.map((act) => {
                    const checked =
                      r.code === 'ceo' ? true : hasRolePermission(r.code, matrix, act.key);
                    return (
                      <td key={act.key} className="px-2 py-2.5 text-center">
                        <input
                          type="checkbox"
                          checked={checked}
                          disabled={r.code === 'ceo'}
                          aria-label={`${r.label} - ${act.label}`}
                          onChange={() => toggleActionPerm(r.code, act.key)}
                          className="size-4 accent-primary cursor-pointer disabled:cursor-not-allowed disabled:opacity-60"
                        />
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
          <div className="border-t border-border bg-muted/20 px-4 py-2.5 text-[11px] text-muted-foreground">
            Click any section badge above to configure individual pages inside that section for the selected role. Fixed pages (CEO Only / Always On) are shown inside each section.
          </div>
        </div>
      ) : (
        <div className="grid gap-4 lg:grid-cols-[240px_1fr]">
          {/* Role selector column */}
          <div className="rounded-xl border border-border bg-card p-2.5 space-y-1 self-start">
            <div className="px-2 py-1.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
              Staff Roles
            </div>
            {ACCESS_ROLE_LIST.map((r) => {
              const active = r.code === selectedRole;
              const enabled = countEnabledItemsForRole(r.code);
              const partial = hasCustomItemsForRole(r.code);
              return (
                <button
                  key={r.code}
                  type="button"
                  onClick={() => setSelectedRole(r.code)}
                  className={`flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left text-xs transition cursor-pointer ${
                    active
                      ? 'bg-primary text-primary-foreground font-semibold'
                      : 'text-foreground hover:bg-muted/60 font-medium'
                  }`}
                >
                  <span className="truncate flex items-center gap-1.5">
                    {r.code === 'ceo' && (
                      <Lock
                        className={`size-3 shrink-0 ${
                          active ? 'text-primary-foreground/80' : 'text-muted-foreground'
                        }`}
                      />
                    )}
                    <span className="truncate">{r.label}</span>
                  </span>
                  <span
                    className={`shrink-0 rounded px-1.5 py-0.5 text-[10px] font-semibold tabular-nums ${
                      active
                        ? 'bg-primary-foreground/20 text-primary-foreground'
                        : partial
                        ? 'bg-amber-500/15 text-amber-800 dark:text-amber-300'
                        : 'bg-muted text-muted-foreground'
                    }`}
                  >
                    {enabled}/{totalConfigurableItems}
                  </span>
                </button>
              );
            })}
          </div>

          {/* Right side: sections & individual items */}
          <div className="space-y-3 min-w-0">
            {/* Toolbar */}
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-card px-4 py-3">
              <div className="flex items-center gap-2">
                <ShieldCheck className="size-4 text-primary shrink-0" />
                <div>
                  <div className="text-sm font-semibold text-foreground">{selectedRoleLabel}</div>
                  <div className="text-[11px] text-muted-foreground">
                    {isCeoRole
                      ? `CEO / Administrator always has full access to all ${totalAllItems} pages in this business unit.`
                      : `${countEnabledItemsForRole(selectedRole)} of ${totalConfigurableItems} configurable pages enabled (${totalAllItems} total including fixed rules)`}
                  </div>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <div className="relative">
                  <Search className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
                  <input
                    type="text"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Filter pages..."
                    className="h-8 w-44 rounded-md border border-input bg-background pl-8 pr-2.5 text-xs focus:outline-none focus:ring-2 focus:ring-primary/40"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => setAllExpanded(true)}
                  className="h-8 rounded-md border border-border px-2.5 text-[11px] font-medium text-muted-foreground hover:bg-muted hover:text-foreground cursor-pointer"
                >
                  Expand all
                </button>
                <button
                  type="button"
                  onClick={() => setAllExpanded(false)}
                  className="h-8 rounded-md border border-border px-2.5 text-[11px] font-medium text-muted-foreground hover:bg-muted hover:text-foreground cursor-pointer"
                >
                  Collapse all
                </button>
                {!isCeoRole && (
                  <button
                    type="button"
                    onClick={() => resetRoleToDefault(selectedRole)}
                    className="inline-flex h-8 items-center gap-1 rounded-md border border-border px-2.5 text-[11px] font-medium text-muted-foreground hover:bg-muted hover:text-foreground cursor-pointer"
                  >
                    <RotateCcw className="size-3" />
                    Reset role
                  </button>
                )}
              </div>
            </div>

            {/* Sections list */}
            {filteredSections.length === 0 ? (
              <div className="rounded-xl border border-border bg-card p-6 text-center text-xs text-muted-foreground">
                No pages match &ldquo;{search}&rdquo;.
              </div>
            ) : (
              filteredSections.map((section) => {
                const { state, enabledCount, totalCount, lockedCount } = getSectionPermissionState(
                  selectedRole,
                  matrix,
                  section
                );
                const isOpen = Boolean(search.trim()) || Boolean(expandedSections[section.id]);
                const sectionToggleDisabled = isCeoRole || totalCount === 0;

                return (
                  <div
                    key={section.id}
                    className="rounded-xl border border-border bg-card overflow-hidden"
                  >
                    {/* Section header */}
                    <div className="flex flex-wrap items-center justify-between gap-2 bg-muted/30 px-4 py-2.5 border-b border-border/60">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <button
                          type="button"
                          disabled={sectionToggleDisabled}
                          onClick={() =>
                            setRoleSection(selectedRole, section, state !== 'all')
                          }
                          aria-label={`Toggle all items in ${section.label}`}
                          className={`flex size-4.5 shrink-0 items-center justify-center rounded border transition ${
                            state === 'all'
                              ? 'border-primary bg-primary text-primary-foreground'
                              : state === 'some'
                              ? 'border-amber-600 bg-amber-500 text-white'
                              : 'border-input bg-background'
                          } ${sectionToggleDisabled ? 'opacity-60 cursor-not-allowed' : 'cursor-pointer'}`}
                        >
                          {state === 'all' && <Check className="size-3 stroke-[3]" />}
                          {state === 'some' && <Minus className="size-3 stroke-[3]" />}
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setExpandedSections((prev) => ({
                              ...prev,
                              [section.id]: !isOpen,
                            }))
                          }
                          className="flex items-center gap-1.5 text-left min-w-0 cursor-pointer"
                        >
                          {isOpen ? (
                            <ChevronDown className="size-4 text-muted-foreground shrink-0" />
                          ) : (
                            <ChevronRight className="size-4 text-muted-foreground shrink-0" />
                          )}
                          <span className="text-xs font-semibold text-foreground truncate">
                            {section.label}
                          </span>
                        </button>
                      </div>

                      <div className="flex items-center gap-2">
                        {lockedCount > 0 && (
                          <span className="rounded bg-muted px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground">
                            {lockedCount} fixed
                          </span>
                        )}
                        <span
                          className={`rounded px-2 py-0.5 text-[11px] font-semibold tabular-nums ${
                            totalCount === 0
                              ? 'bg-muted text-muted-foreground'
                              : state === 'all'
                              ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                              : state === 'some'
                              ? 'bg-amber-500/15 text-amber-800 dark:text-amber-300'
                              : 'bg-muted text-muted-foreground'
                          }`}
                        >
                          {totalCount === 0
                            ? `${section.items.length} fixed`
                            : `${enabledCount} / ${totalCount} enabled`}
                        </span>
                        {!isCeoRole && totalCount > 0 && (
                          <div className="hidden sm:flex items-center gap-1 text-[11px]">
                            <button
                              type="button"
                              onClick={() => setRoleSection(selectedRole, section, true)}
                              className="rounded px-1.5 py-0.5 text-muted-foreground hover:bg-muted hover:text-foreground cursor-pointer"
                            >
                              All
                            </button>
                            <span className="text-border">·</span>
                            <button
                              type="button"
                              onClick={() => setRoleSection(selectedRole, section, false)}
                              className="rounded px-1.5 py-0.5 text-muted-foreground hover:bg-muted hover:text-foreground cursor-pointer"
                            >
                              None
                            </button>
                          </div>
                        )}
                      </div>
                    </div>

                    {/* Items grid */}
                    {isOpen && (
                      <div className="grid gap-2 p-3 sm:grid-cols-2">
                        {section.items.map((item) => {
                          const isLockedCeo = item.lockMode === 'ceo_only';
                          const isAlwaysOpen = item.lockMode === 'always_open';
                          const isLocked = Boolean(item.lockMode);
                          const checked = hasItemPermission(
                            selectedRole,
                            matrix,
                            item.key,
                            item.parentKey
                          );

                          if (isLocked) {
                            return (
                              <div
                                key={item.key}
                                className={`flex items-start gap-2.5 rounded-lg border px-3 py-2.5 text-xs ${
                                  isAlwaysOpen
                                    ? 'border-emerald-600/25 bg-emerald-500/5'
                                    : 'border-amber-600/25 bg-amber-500/5'
                                }`}
                              >
                                <div
                                  className={`mt-0.5 flex size-4 shrink-0 items-center justify-center rounded ${
                                    isAlwaysOpen
                                      ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                                      : 'bg-amber-500/15 text-amber-800 dark:text-amber-300'
                                  }`}
                                >
                                  {isAlwaysOpen ? (
                                    <UserCheck className="size-3" />
                                  ) : (
                                    <Lock className="size-3" />
                                  )}
                                </div>
                                <div className="min-w-0 flex-1">
                                  <div className="flex flex-wrap items-center justify-between gap-1">
                                    <span className="font-medium text-foreground leading-tight">
                                      {item.label}
                                    </span>
                                    <span
                                      className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                                        isAlwaysOpen
                                          ? 'bg-emerald-500/15 text-emerald-800 dark:text-emerald-300'
                                          : 'bg-amber-500/15 text-amber-800 dark:text-amber-300'
                                      }`}
                                    >
                                      {isAlwaysOpen ? 'Always On' : 'CEO Only'}
                                    </span>
                                  </div>
                                  <div className="mt-0.5 text-[11px] text-muted-foreground leading-snug">
                                    {item.description}
                                    {isLockedCeo && ' (Locked to Administrator / CEO)'}
                                    {isAlwaysOpen && ' (Available to every signed-in staff member)'}
                                  </div>
                                </div>
                              </div>
                            );
                          }

                          return (
                            <label
                              key={item.key}
                              className={`flex items-start gap-2.5 rounded-lg border px-3 py-2.5 text-xs transition ${
                                checked
                                  ? 'border-primary/40 bg-primary/5'
                                  : 'border-border/70 bg-background hover:bg-muted/30'
                              } ${isCeoRole ? 'cursor-not-allowed opacity-80' : 'cursor-pointer'}`}
                            >
                              <input
                                type="checkbox"
                                checked={checked}
                                disabled={isCeoRole}
                                onChange={() =>
                                  toggleSingleItem(selectedRole, section, item.key)
                                }
                                className="mt-0.5 size-4 shrink-0 accent-primary cursor-pointer disabled:cursor-not-allowed"
                              />
                              <div className="min-w-0">
                                <div className="font-medium text-foreground leading-tight">
                                  {item.label}
                                </div>
                                <div className="mt-0.5 text-[11px] text-muted-foreground leading-snug">
                                  {item.description}
                                </div>
                              </div>
                            </label>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })
            )}

            {/* Special action permissions */}
            <div className="rounded-xl border border-border bg-card overflow-hidden">
              <div className="bg-muted/30 px-4 py-2.5 border-b border-border/60">
                <div className="text-xs font-semibold text-foreground">
                  Special Action Permissions
                </div>
                <div className="text-[11px] text-muted-foreground">
                  Sensitive actions controlled separately from page visibility.
                </div>
              </div>
              <div className="grid gap-2 p-3 sm:grid-cols-3">
                {ACTION_PERMISSIONS.map((act) => {
                  const checked = isCeoRole
                    ? true
                    : hasRolePermission(selectedRole, matrix, act.key);
                  return (
                    <label
                      key={act.key}
                      className={`flex items-start gap-2.5 rounded-lg border px-3 py-2.5 text-xs transition ${
                        checked
                          ? 'border-primary/40 bg-primary/5'
                          : 'border-border/70 bg-background hover:bg-muted/30'
                      } ${isCeoRole ? 'cursor-not-allowed opacity-80' : 'cursor-pointer'}`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        disabled={isCeoRole}
                        onChange={() => toggleActionPerm(selectedRole, act.key)}
                        className="mt-0.5 size-4 shrink-0 accent-primary cursor-pointer disabled:cursor-not-allowed"
                      />
                      <div className="min-w-0">
                        <div className="font-medium text-foreground leading-tight">
                          {act.label}
                        </div>
                        <div className="mt-0.5 text-[11px] text-muted-foreground leading-snug">
                          {act.description}
                        </div>
                      </div>
                    </label>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
