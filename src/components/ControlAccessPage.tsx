import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Archive,
  CheckCircle2,
  Lock,
  Shield,
  ShieldCheck,
  UserCheck,
  UserX,
  Users,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { api } from '../lib/api';
import { formatDate, formatMoney } from '../lib/format';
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
  const { workspace, refreshWorkspace, navigate, toast } = useApp();
  const [matrix, setMatrix] = useState<RolePermissionConfig>({});
  const [savingMatrix, setSavingMatrix] = useState(false);
  const [updatingUserId, setUpdatingUserId] = useState<string | null>(null);
  const [tab, setTab] = useState<'users' | 'matrix' | 'alerts'>('users');

  const isCeo = workspace?.user.role === 'ceo';

  useEffect(() => {
    if (workspace?.rolePermissions) {
      setMatrix(workspace.rolePermissions);
    }
  }, [workspace?.rolePermissions]);

  const nowMs = Date.now();
  const pendingReceipts = useMemo(
    () => (workspace?.supplierPayments || []).filter((p) => !p.inventoryReceived),
    [workspace?.supplierPayments]
  );
  const overdueReceipts = useMemo(
    () => pendingReceipts.filter((p) => nowMs >= new Date(p.receiveAlertAt).getTime()),
    [pendingReceipts, nowMs]
  );
  const archivedCount = (workspace?.archivedJournalEntries || []).length;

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

  const activeUsers = workspace.users.filter((u) => u.active).length;

  async function saveMatrix() {
    setSavingMatrix(true);
    try {
      await api.saveAccessControl(matrix);
      await refreshWorkspace();
      toast('Role & module permissions saved.');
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

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Control Access Dashboard</h1>
          <p className="text-sm text-muted-foreground">
            CEO &amp; Administrator governance centre for user accounts, module permissions, and inventory control alerts.
          </p>
        </div>
        <button
          type="button"
          onClick={() => navigate('/finance/audit')}
          className="inline-flex min-h-[38px] items-center gap-1.5 rounded-md border border-border bg-card px-3.5 text-xs font-medium hover:bg-secondary cursor-pointer"
        >
          <ShieldCheck className="size-3.5" />
          Run Account Audit
        </button>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-lg border border-border bg-card p-4 space-y-1">
          <div className="flex items-center justify-between text-xs text-muted-foreground">
            <span>Total Accounts</span>
            <Users className="size-4 text-primary" />
          </div>
          <p className="text-2xl font-bold tabular-nums">{workspace.users.length}</p>
          <p className="text-xs text-muted-foreground">{activeUsers} active · {workspace.users.length - activeUsers} suspended</p>
        </div>

        <div className="rounded-lg border border-border bg-card p-4 space-y-1">
          <div className="flex items-center justify-between text-xs text-muted-foreground">
            <span>Managed Businesses</span>
            <Shield className="size-4 text-primary" />
          </div>
          <p className="text-2xl font-bold tabular-nums">{workspace.businesses.length}</p>
          <p className="text-xs text-muted-foreground">{workspace.branches.length} branches · {workspace.departments.length} departments</p>
        </div>

        <div className="rounded-lg border border-border bg-card p-4 space-y-1">
          <div className="flex items-center justify-between text-xs text-muted-foreground">
            <span>12h Stock Alerts</span>
            <AlertTriangle className={`size-4 ${overdueReceipts.length > 0 ? 'text-destructive' : 'text-emerald-600'}`} />
          </div>
          <p className={`text-2xl font-bold tabular-nums ${overdueReceipts.length > 0 ? 'text-destructive' : ''}`}>
            {overdueReceipts.length}
          </p>
          <p className="text-xs text-muted-foreground">{pendingReceipts.length} total pending supplier receipts</p>
        </div>

        <div className="rounded-lg border border-border bg-card p-4 space-y-1">
          <div className="flex items-center justify-between text-xs text-muted-foreground">
            <span>Archived Journals</span>
            <Archive className="size-4 text-muted-foreground" />
          </div>
          <p className="text-2xl font-bold tabular-nums">{archivedCount}</p>
          <p className="text-xs text-muted-foreground">30-day retention before auto-purge</p>
        </div>
      </div>

      <div className="flex flex-wrap gap-2 border-b border-border pb-3">
        <button
          type="button"
          onClick={() => setTab('users')}
          className={`rounded-md px-3.5 py-2 text-xs font-semibold cursor-pointer ${
            tab === 'users' ? 'bg-primary text-primary-foreground' : 'border border-border bg-card text-foreground hover:bg-secondary'
          }`}
        >
          User Accounts ({workspace.users.length})
        </button>
        <button
          type="button"
          onClick={() => setTab('matrix')}
          className={`rounded-md px-3.5 py-2 text-xs font-semibold cursor-pointer ${
            tab === 'matrix' ? 'bg-primary text-primary-foreground' : 'border border-border bg-card text-foreground hover:bg-secondary'
          }`}
        >
          Role &amp; Module Permissions
        </button>
        <button
          type="button"
          onClick={() => setTab('alerts')}
          className={`rounded-md px-3.5 py-2 text-xs font-semibold cursor-pointer ${
            tab === 'alerts' ? 'bg-primary text-primary-foreground' : 'border border-border bg-card text-foreground hover:bg-secondary'
          }`}
        >
          Supplier Inventory Alerts ({pendingReceipts.length})
        </button>
      </div>

      {tab === 'users' && (
        <div className="rounded-lg border border-border bg-card overflow-x-auto">
          <table className="w-full text-sm">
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
              {workspace.users.map((u) => {
                const isSelf = u.id === workspace.user.id;
                const busy = updatingUserId === u.id;
                return (
                  <tr key={u.id} className="hover:bg-muted/20">
                    <td className="px-4 py-3">
                      <div className="font-medium">{u.fullName}</div>
                      <div className="text-xs text-muted-foreground">{u.email} · {u.phone || '—'}</div>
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
                        onChange={(e) => void updateUser(u.id, { businessId: e.target.value || null })}
                        className="h-9 rounded-md border border-input bg-background px-2 text-xs disabled:opacity-60"
                      >
                        <option value="">All Businesses (Global)</option>
                        {workspace.businesses.map((b) => (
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
                        {u.active ? <UserCheck className="size-3" /> : <UserX className="size-3" />}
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
              })}
            </tbody>
          </table>
        </div>
      )}

      {tab === 'matrix' && (
        <DetailedPermissionMatrix
          matrix={matrix}
          onChange={setMatrix}
          onSave={saveMatrix}
          saving={savingMatrix}
        />
      )}

      {tab === 'alerts' && (
        <div className="rounded-lg border border-border bg-card p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold">Paid Supplier Materials Pending Inventory Receipt</h2>
              <p className="text-xs text-muted-foreground">
                G&apos;GAP automatically alerts the CEO 12 hours after a supplier payout is recorded until the material is received into Inventory.
              </p>
            </div>
            <button
              type="button"
              onClick={() => navigate('/inventory/stock')}
              className="rounded-md bg-primary px-3 py-1.5 text-xs font-medium text-primary-foreground cursor-pointer"
            >
              Open Inventory Receiving
            </button>
          </div>
          {pendingReceipts.length === 0 ? (
            <div className="flex items-center gap-2 rounded-lg border border-emerald-600/20 bg-emerald-500/10 p-4 text-xs text-emerald-800 dark:text-emerald-300">
              <CheckCircle2 className="size-4" />
              All paid supplier purchases have been received into inventory.
            </div>
          ) : (
            <div className="divide-y divide-border rounded-md border border-border">
              {pendingReceipts.map((sp) => {
                const isOverdue = nowMs >= new Date(sp.receiveAlertAt).getTime();
                const hoursLeft = Math.max(0, Math.ceil((new Date(sp.receiveAlertAt).getTime() - nowMs) / 3600000));
                return (
                  <div key={sp.id} className="flex flex-wrap items-center justify-between gap-3 p-3.5 text-sm">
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
                        onClick={() => navigate('/inventory/stock')}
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
    </div>
  );
}
