import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Copy,
  KeyRound,
  Mail,
  RotateCcw,
  Save,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { api, type SafeUser } from '../lib/api';
import { ROLE_LABELS, formatDateTime } from '../lib/format';
import type { RolePermissionConfig, UserRoleCode } from '../types/ggap';
import { ConfirmDialog } from './UiPrimitives';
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
  { code: 'staff', label: 'Staff' },
];

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'U';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

function ModalDialog({
  title,
  subtitle,
  onClose,
  children,
  maxWidth = 'max-w-md',
}: {
  title: string;
  subtitle?: string;
  onClose: () => void;
  children: React.ReactNode;
  maxWidth?: string;
}) {
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
      role="dialog"
      aria-modal="true"
      aria-label={title}
      onClick={onClose}
    >
      <div
        className={`w-full ${maxWidth} max-h-[90vh] overflow-y-auto rounded-xl border border-border bg-card p-6 shadow-xl`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-4 flex items-start justify-between gap-3 border-b border-border pb-3">
          <div>
            <h2 className="text-lg font-semibold text-foreground">{title}</h2>
            {subtitle && <p className="mt-0.5 text-xs text-muted-foreground">{subtitle}</p>}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="rounded-md p-1 text-muted-foreground hover:bg-muted hover:text-foreground cursor-pointer"
          >
            <X className="size-4" />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

export function PeopleAccessPage() {
  const { workspace, user: currentUser, refreshWorkspace, toast } = useApp();
  const isCeo = currentUser?.role === 'ceo';
  const users = workspace?.users || [];
  const businesses = workspace?.businesses || [];
  const employees = workspace?.employees || [];
  const auditLogs = workspace?.auditLogs || [];
  const emailLogs = workspace?.emailNotifications || [];
  const emailConfigured = Boolean(workspace?.emailProviderConfigured);
  const [testEmailTo, setTestEmailTo] = useState(currentUser?.email || '');
  const [sendingTestEmail, setSendingTestEmail] = useState(false);
  const [retryingEmailId, setRetryingEmailId] = useState<string | null>(null);

  const [tab, setTab] = useState<'members' | 'matrix' | 'reset' | 'recovery'>('members');

  // Add person modal
  const [addOpen, setAddOpen] = useState(false);
  const [addForm, setAddForm] = useState({
    fullName: '',
    email: '',
    phone: '',
    role: 'staff' as UserRoleCode,
    businessId: '',
    password: '',
    linkEmployeeId: '',
  });
  const [adding, setAdding] = useState(false);

  // One-time temporary password display dialog
  const [issuedCreds, setIssuedCreds] = useState<{
    fullName: string;
    email: string;
    temporaryPassword: string;
  } | null>(null);
  const [copiedPass, setCopiedPass] = useState(false);

  // Transfer / role modal
  const [editingUser, setEditingUser] = useState<SafeUser | null>(null);
  const [transferForm, setTransferForm] = useState({
    role: 'staff' as UserRoleCode,
    businessId: '',
    phone: '',
  });
  const [savingTransfer, setSavingTransfer] = useState(false);

  // Confirm deactivate / activate / delete
  const [confirmToggle, setConfirmToggle] = useState<SafeUser | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<SafeUser | null>(null);
  const [busyAction, setBusyAction] = useState(false);

  // Permission matrix state
  const [matrix, setMatrix] = useState<RolePermissionConfig>({});
  const [savingMatrix, setSavingMatrix] = useState(false);

  useEffect(() => {
    if (workspace?.rolePermissions) {
      setMatrix(workspace.rolePermissions);
    }
  }, [workspace?.rolePermissions]);

  // System reset state
  const [resetScope, setResetScope] = useState<
    'sales' | 'payroll' | 'recruitment' | 'all_transactions'
  >('sales');
  const [resetPhrase, setResetPhrase] = useState('');
  const [resetPassword, setResetPassword] = useState('');
  const [resettingSystem, setResettingSystem] = useState(false);

  // Recovery phone quick update
  const [recoveryPhone, setRecoveryPhone] = useState(currentUser?.phone || '');
  const [savingRecoveryPhone, setSavingRecoveryPhone] = useState(false);

  useEffect(() => {
    if (currentUser?.phone !== undefined) setRecoveryPhone(currentUser.phone);
  }, [currentUser?.phone]);

  const unlinkedEmployees = useMemo(
    () => employees.filter((e) => !e.userId),
    [employees]
  );

  const recoveryEvents = useMemo(
    () =>
      auditLogs
        .filter((l) =>
          /password|access|added team member|deleted user|reset system/i.test(l.action)
        )
        .slice(0, 12),
    [auditLogs]
  );

  function findLinkedEmployee(u: SafeUser) {
    return (
      employees.find((e) => e.userId === u.id) ||
      employees.find((e) => e.email && e.email.toLowerCase() === u.email.toLowerCase()) ||
      employees.find((e) => e.fullName.trim().toUpperCase() === u.fullName.trim().toUpperCase())
    );
  }

  function getRoleBadges(u: SafeUser, empBizName?: string): string[] {
    const label = u.role === 'staff' ? 'Staff' : ROLE_LABELS[u.role] || u.role;
    const assignedBiz = u.businessId
      ? businesses.find((b) => b.id === u.businessId)?.name
      : undefined;
    if (u.role === 'ceo') {
      const list = [`${label} · Global`];
      if (empBizName) list.push(`Employee · ${empBizName}`);
      return list;
    }
    const badges: string[] = [];
    if (!assignedBiz) {
      badges.push(`${label} · Global`);
      if (empBizName) badges.push(`${label} · ${empBizName}`);
    } else {
      badges.push(`${label} · ${assignedBiz}`);
    }
    return badges;
  }

  async function handleCopyTemp(text: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedPass(true);
      toast('Temporary password copied.');
      window.setTimeout(() => setCopiedPass(false), 2000);
    } catch {
      toast('Copy failed — select and copy manually.', 'error');
    }
  }

  async function handleAddPerson(e: React.FormEvent) {
    e.preventDefault();
    setAdding(true);
    try {
      const res = await api.createUser({
        fullName: addForm.fullName.trim(),
        email: addForm.email.trim(),
        phone: addForm.phone.trim(),
        role: addForm.role,
        businessId: addForm.businessId || null,
        password: addForm.password.trim() || undefined,
        linkEmployeeId: addForm.linkEmployeeId || null,
      });
      await refreshWorkspace();
      setAddOpen(false);
      setAddForm({
        fullName: '',
        email: '',
        phone: '',
        role: 'staff',
        businessId: '',
        password: '',
        linkEmployeeId: '',
      });
      toast(
        res.smsSent
          ? `${res.user.fullName} added — login SMS sent with email, temp password & app link.`
          : `${res.user.fullName} added. ${res.smsDetail ? `SMS: ${res.smsDetail}` : ''}`
      );
      if (res.temporaryPassword) {
        setIssuedCreds({
          fullName: res.user.fullName,
          email: res.user.email,
          temporaryPassword: res.temporaryPassword,
        });
      }
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Failed to add person.', 'error');
    } finally {
      setAdding(false);
    }
  }

  function openTransferModal(u: SafeUser) {
    setEditingUser(u);
    setTransferForm({
      role: u.role,
      businessId: u.businessId || '',
      phone: u.phone || '',
    });
  }

  async function handleSaveTransfer(e: React.FormEvent) {
    e.preventDefault();
    if (!editingUser) return;
    setSavingTransfer(true);
    try {
      await api.updateUserAccess(editingUser.id, {
        role: transferForm.role,
        businessId: transferForm.businessId || null,
        phone: transferForm.phone.trim(),
      });
      await refreshWorkspace();
      toast(`Updated role & business scope for ${editingUser.fullName}.`);
      setEditingUser(null);
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Failed to update access.', 'error');
    } finally {
      setSavingTransfer(false);
    }
  }

  async function handleConfirmToggle() {
    if (!confirmToggle) return;
    setBusyAction(true);
    try {
      await api.updateUserAccess(confirmToggle.id, { active: !confirmToggle.active });
      await refreshWorkspace();
      toast(
        confirmToggle.active
          ? `${confirmToggle.fullName} deactivated.`
          : `${confirmToggle.fullName} activated.`
      );
      setConfirmToggle(null);
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Failed to update account status.', 'error');
    } finally {
      setBusyAction(false);
    }
  }

  async function handleConfirmDelete() {
    if (!confirmDelete) return;
    setBusyAction(true);
    try {
      await api.deleteUser(confirmDelete.id);
      await refreshWorkspace();
      toast(`${confirmDelete.fullName} removed.`);
      setConfirmDelete(null);
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Failed to delete user.', 'error');
    } finally {
      setBusyAction(false);
    }
  }

  async function handleIssueTempPassword(u: SafeUser) {
    try {
      const res = await api.resetUserPassword(u.id);
      await refreshWorkspace();
      setIssuedCreds({
        fullName: u.fullName,
        email: res.email,
        temporaryPassword: res.temporaryPassword,
      });
      toast(`Temporary password issued for ${u.fullName}.`);
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Failed to reset password.', 'error');
    }
  }

  async function handleSaveMatrix() {
    setSavingMatrix(true);
    try {
      await api.saveAccessControl(matrix);
      await refreshWorkspace();
      toast('Permission matrix saved.');
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Failed to save permission matrix.', 'error');
    } finally {
      setSavingMatrix(false);
    }
  }

  async function handleSystemReset(e: React.FormEvent) {
    e.preventDefault();
    setResettingSystem(true);
    try {
      const res = await api.resetSystemData({
        scope: resetScope,
        confirmPhrase: resetPhrase.trim(),
        password: resetPassword,
      });
      await refreshWorkspace();
      toast(`Cleared: ${res.cleared.join(', ')}`);
      setResetPhrase('');
      setResetPassword('');
    } catch (err) {
      toast(err instanceof Error ? err.message : 'System reset failed.', 'error');
    } finally {
      setResettingSystem(false);
    }
  }

  async function handleSaveRecoveryPhone(e: React.FormEvent) {
    e.preventDefault();
    setSavingRecoveryPhone(true);
    try {
      await api.updateProfile({ phone: recoveryPhone.trim() });
      await refreshWorkspace();
      toast('Administrator recovery phone updated.');
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Failed to update recovery phone.', 'error');
    } finally {
      setSavingRecoveryPhone(false);
    }
  }

  if (!isCeo) {
    return (
      <div className="mx-auto max-w-lg rounded-xl border border-border bg-card p-8 text-center">
        <ShieldCheck className="mx-auto size-8 text-muted-foreground" />
        <h1 className="mt-3 text-lg font-semibold text-foreground">Administrator access required</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Only the CEO / Administrator can manage team members, role permissions, system resets, and
          account recovery.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Header matching screenshot */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-foreground">People &amp; Access</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Add team members, scope them to a business, and control what each role can do.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setAddOpen(true)}
          className="inline-flex h-10 items-center justify-center rounded-md bg-primary px-5 text-sm font-semibold text-primary-foreground shadow-xs transition hover:opacity-90 cursor-pointer"
        >
          Add person
        </button>
      </div>

      {/* Segmented tabs matching screenshot */}
      <div className="inline-flex flex-wrap items-center gap-1 rounded-lg bg-muted/80 p-1">
        {(
          [
            { id: 'members', label: 'Team members' },
            { id: 'matrix', label: 'Permission matrix' },
            { id: 'reset', label: 'Reset system' },
            { id: 'recovery', label: 'Admin recovery' },
          ] as const
        ).map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setTab(item.id)}
            className={`rounded-md px-3.5 py-1.5 text-sm font-medium transition cursor-pointer ${
              tab === item.id
                ? 'bg-card text-foreground shadow-xs'
                : 'text-muted-foreground hover:text-foreground'
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {/* TAB 1: Team members */}
      {tab === 'members' && (
        <div className="overflow-x-auto rounded-xl border border-border bg-card shadow-xs">
          <table className="w-full min-w-[780px] border-collapse text-sm">
            <thead>
              <tr className="border-b border-border text-left text-[13px] font-medium text-muted-foreground">
                <th className="px-6 py-4 font-medium">Name</th>
                <th className="px-4 py-4 font-medium">Email</th>
                <th className="px-4 py-4 font-medium">Roles</th>
                <th className="px-4 py-4 font-medium">Status</th>
                <th className="px-6 py-4 text-right font-medium">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/80">
              {users.map((u) => {
                const isSelf = currentUser?.id === u.id;
                const linkedEmp = findLinkedEmployee(u);
                const empBiz = linkedEmp
                  ? businesses.find((b) => b.id === linkedEmp.businessId)?.name
                  : u.businessId
                    ? businesses.find((b) => b.id === u.businessId)?.name
                    : businesses[0]?.name;
                const subLine = [linkedEmp?.staffNumber, empBiz].filter(Boolean).join(' · ');
                const badges = getRoleBadges(u, empBiz);

                return (
                  <tr key={u.id} className="align-middle">
                    <td className="px-6 py-5">
                      <div className="flex items-start gap-3">
                        {u.avatarUrl ? (
                          <img
                            src={u.avatarUrl}
                            alt={u.fullName}
                            className="size-9 shrink-0 rounded-full border border-border object-cover"
                          />
                        ) : (
                          <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-primary/15 text-xs font-bold text-primary">
                            {getInitials(u.fullName)}
                          </span>
                        )}
                        <div className="min-w-0">
                          <p className="font-semibold uppercase leading-snug tracking-wide text-foreground">
                            {u.fullName}
                          </p>
                          {subLine && (
                            <p className="mt-1 text-xs text-muted-foreground">{subLine}</p>
                          )}
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-5 text-sm text-foreground">{u.email}</td>
                    <td className="px-4 py-5">
                      <div className="flex flex-col items-start gap-1.5">
                        {badges.map((b) => (
                          <span
                            key={b}
                            className="inline-block rounded-md bg-primary/10 px-2.5 py-1 text-xs font-medium text-foreground"
                          >
                            {b}
                          </span>
                        ))}
                      </div>
                    </td>
                    <td className="px-4 py-5">
                      <span
                        className={`inline-block rounded-md px-3 py-1 text-xs font-semibold lowercase ${
                          u.active
                            ? 'bg-primary text-primary-foreground'
                            : 'bg-muted text-muted-foreground'
                        }`}
                      >
                        {u.active ? 'active' : 'inactive'}
                      </span>
                    </td>
                    <td className="px-6 py-5 text-right">
                      <div className="inline-flex flex-col items-end gap-2">
                        <div className="inline-flex items-center gap-5 text-xs font-semibold">
                          {u.role === 'ceo' && !linkedEmp && businesses[0] && (
                            <button
                              type="button"
                              onClick={async () => {
                                try {
                                  const targetBizId = u.businessId || businesses[0].id;
                                  await api.enrollCeoEmployee(targetBizId, { userId: u.id });
                                  await refreshWorkspace();
                                  toast(`${u.fullName} enrolled as an employee on payroll.`, 'success');
                                } catch (err) {
                                  toast(err instanceof Error ? err.message : 'Failed to enroll CEO.', 'error');
                                }
                              }}
                              className="cursor-pointer text-primary transition hover:opacity-80"
                            >
                              Enroll on payroll
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => {
                              if (isSelf && u.active) {
                                toast('You cannot deactivate your own active CEO account.', 'error');
                                return;
                              }
                              setConfirmToggle(u);
                            }}
                            className={`cursor-pointer transition ${
                              isSelf && u.active
                                ? 'text-foreground/70 hover:text-foreground'
                                : 'text-foreground hover:text-primary'
                            }`}
                          >
                            {u.active ? 'Deactivate' : 'Activate'}
                          </button>
                          {!isSelf && (
                            <button
                              type="button"
                              onClick={() => openTransferModal(u)}
                              className="cursor-pointer text-foreground transition hover:text-primary"
                            >
                              Transfer / role
                            </button>
                          )}
                        </div>
                        {!isSelf && (
                          <button
                            type="button"
                            onClick={() => setConfirmDelete(u)}
                            className="inline-flex items-center gap-2 rounded-md border border-border bg-card px-3.5 py-1.5 text-xs font-medium text-red-600 shadow-2xs transition hover:border-red-300 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-950/30 cursor-pointer"
                          >
                            <Trash2 className="size-3.5" />
                            Delete
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* TAB 2: Permission matrix */}
      {tab === 'matrix' && (
        <div className="rounded-xl border border-border bg-card p-5 shadow-xs">
          <DetailedPermissionMatrix
            matrix={matrix}
            onChange={setMatrix}
            onSave={handleSaveMatrix}
            saving={savingMatrix}
            title="Role permission matrix"
            subtitle="Control access down to individual items inside each section. CEO always keeps full access."
          />
        </div>
      )}

      {/* TAB 3: Reset system */}
      {tab === 'reset' && (
        <div className="max-w-2xl rounded-xl border border-red-200 bg-card p-6 shadow-xs dark:border-red-900/50 space-y-4">
          <div className="flex items-start gap-3">
            <AlertTriangle className="mt-0.5 size-5 shrink-0 text-red-600 dark:text-red-400" />
            <div>
              <h2 className="text-base font-semibold text-foreground">Reset operational data</h2>
              <p className="mt-1 text-xs text-muted-foreground">
                Clears selected transactional records so you can start a fresh period or wipe test
                entries. User accounts, businesses, branches, and role permissions are always kept.
              </p>
            </div>
          </div>

          <form onSubmit={handleSystemReset} className="space-y-4 border-t border-border pt-4">
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-foreground">
                Data scope to clear
              </label>
              <select
                value={resetScope}
                onChange={(e) =>
                  setResetScope(
                    e.target.value as 'sales' | 'payroll' | 'recruitment' | 'all_transactions'
                  )
                }
                className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
              >
                <option value="sales">
                  Sales &amp; finance transactions (quotations, invoices, payments, expenses)
                </option>
                <option value="payroll">
                  Payroll history (payroll runs, staff loans, savings entries, leave, resignations)
                </option>
                <option value="recruitment">
                  Applications &amp; email logs (job applications, apprenticeship applications)
                </option>
                <option value="all_transactions">All of the above transactional records</option>
              </select>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-foreground">
                  Type <span className="font-mono text-red-600">RESET</span> to confirm
                </label>
                <input
                  type="text"
                  required
                  placeholder="RESET"
                  value={resetPhrase}
                  onChange={(e) => setResetPhrase(e.target.value)}
                  className="h-10 w-full rounded-md border border-input bg-background px-3 font-mono text-sm"
                />
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-foreground">
                  Your CEO password
                </label>
                <input
                  type="password"
                  required
                  placeholder="Enter password"
                  value={resetPassword}
                  onChange={(e) => setResetPassword(e.target.value)}
                  className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={resettingSystem || resetPhrase.trim().toUpperCase() !== 'RESET'}
              className="inline-flex h-10 items-center gap-2 rounded-md bg-red-600 px-5 text-sm font-semibold text-white transition hover:bg-red-700 disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer"
            >
              <RotateCcw className="size-4" />
              {resettingSystem ? 'Clearing records...' : 'Reset selected data'}
            </button>
          </form>
        </div>
      )}

      {/* TAB 4: Admin recovery + Applicant Email Notification Log */}
      {tab === 'recovery' && (
        <div className="space-y-5">
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
            {/* CEO SMS recovery contact */}
            <div className="rounded-xl border border-border bg-card p-6 shadow-xs space-y-4">
              <div>
                <h2 className="text-base font-semibold text-foreground">
                  Administrator SMS recovery contact
                </h2>
                <p className="mt-1 text-xs text-muted-foreground">
                  Used when requesting a 6-digit SMS verification code on Forgot Password or{' '}
                  <span className="font-mono">/recover</span>.
                </p>
              </div>
              <form onSubmit={handleSaveRecoveryPhone} className="space-y-3">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-muted-foreground">
                    Administrator email
                  </label>
                  <input
                    type="email"
                    disabled
                    value={currentUser?.email || ''}
                    className="h-10 w-full rounded-md border border-border bg-muted/50 px-3 text-sm text-muted-foreground"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-foreground">
                    Registered recovery phone number
                  </label>
                  <div className="flex gap-2">
                    <input
                      type="tel"
                      required
                      value={recoveryPhone}
                      onChange={(e) => setRecoveryPhone(e.target.value)}
                      placeholder="e.g. 055 000 0000"
                      className="h-10 flex-1 rounded-md border border-input bg-background px-3 text-sm"
                    />
                    <button
                      type="submit"
                      disabled={savingRecoveryPhone}
                      className="h-10 rounded-md bg-primary px-4 text-xs font-semibold text-primary-foreground hover:opacity-90 disabled:opacity-50 cursor-pointer"
                    >
                      {savingRecoveryPhone ? 'Saving...' : 'Save'}
                    </button>
                  </div>
                </div>
              </form>
            </div>

            {/* Staff password recovery desk */}
            <div className="rounded-xl border border-border bg-card p-6 shadow-xs space-y-3">
              <div>
                <h2 className="text-base font-semibold text-foreground">
                  Issue one-time temporary password
                </h2>
                <p className="mt-1 text-xs text-muted-foreground">
                  Reset a locked-out team member&apos;s password immediately. The generated code is
                  shown once so you can share it securely.
                </p>
              </div>
              <div className="divide-y divide-border/80">
                {users.map((u) => (
                  <div
                    key={u.id}
                    className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-xs"
                  >
                    <div className="min-w-0">
                      <p className="truncate font-semibold uppercase text-foreground">
                        {u.fullName}
                      </p>
                      <p className="truncate text-muted-foreground">{u.email}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => void handleIssueTempPassword(u)}
                      className="inline-flex items-center gap-1.5 rounded-md border border-border px-2.5 py-1.5 text-xs font-medium text-foreground hover:bg-muted cursor-pointer"
                    >
                      <KeyRound className="size-3.5" />
                      Issue temp password
                    </button>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Applicant progress email status & log */}
          <div className="rounded-xl border border-border bg-card p-6 shadow-xs space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="flex items-start gap-2.5">
                <Mail className="mt-0.5 size-5 text-primary" />
                <div>
                  <h2 className="text-base font-semibold text-foreground">
                    Transactional email delivery log (Resend)
                  </h2>
                  <p className="text-xs text-muted-foreground">
                    Automatic emails sent via Resend for password resets, administrator registration,
                    staff invitations, payment receipts, and job / apprenticeship application progress.
                    Sensitive codes and temporary passwords are never stored in this log.
                  </p>
                </div>
              </div>
              <span
                className={`inline-block rounded-md px-2.5 py-1 text-xs font-medium ${
                  emailConfigured
                    ? 'bg-primary text-primary-foreground'
                    : 'bg-amber-500/15 text-amber-800 dark:text-amber-300'
                }`}
              >
                {emailConfigured
                  ? 'Live via RESEND'
                  : 'Queued (set RESEND_API_KEY & EMAIL_FROM in environment secrets)'}
              </span>
            </div>

            {isCeo && (
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  const target = testEmailTo.trim() || currentUser?.email || '';
                  if (!target) return;
                  setSendingTestEmail(true);
                  try {
                    const log = await api.sendTestEmail(target);
                    await refreshWorkspace();
                    if (log?.status === 'sent') {
                      toast(`Test email delivered to ${target} via Resend.`);
                    } else if (log?.status === 'queued_no_provider') {
                      toast('Test email logged. Configure RESEND_API_KEY & EMAIL_FROM for live delivery.');
                    } else {
                      toast(log?.detail || 'Test email delivery failed.');
                    }
                  } catch (err) {
                    toast(err instanceof Error ? err.message : 'Unable to send test email.');
                  } finally {
                    setSendingTestEmail(false);
                  }
                }}
                className="flex flex-wrap items-center gap-2 rounded-lg border border-border bg-muted/30 p-3"
              >
                <input
                  type="email"
                  value={testEmailTo}
                  onChange={(e) => setTestEmailTo(e.target.value)}
                  placeholder="recipient@example.com"
                  required
                  className="w-full sm:min-w-[220px] flex-1 rounded-md border border-border bg-background px-3 py-1.5 text-xs text-foreground focus:outline-none focus:ring-2 focus:ring-primary/30"
                />
                <button
                  type="submit"
                  disabled={sendingTestEmail}
                  className="rounded-md bg-primary px-3 py-1.5 text-xs font-medium text-primary-foreground hover:opacity-90 disabled:opacity-50 cursor-pointer"
                >
                  {sendingTestEmail ? 'Sending…' : 'Send test email'}
                </button>
              </form>
            )}

            {emailLogs.length === 0 ? (
              <p className="py-4 text-xs text-muted-foreground">
                No transactional emails have been recorded yet.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[740px] border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-border text-left text-muted-foreground">
                      <th className="py-2 pr-3">Recipient</th>
                      <th className="py-2 px-3">Type</th>
                      <th className="py-2 px-3">Subject</th>
                      <th className="py-2 px-3">Delivery</th>
                      <th className="py-2 px-3 text-right">Time</th>
                      {isCeo && <th className="py-2 pl-3 text-right">Action</th>}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/70">
                    {emailLogs.slice(0, 30).map((log) => (
                      <tr key={log.id}>
                        <td className="py-2.5 pr-3">
                          <div className="font-medium text-foreground">{log.applicantName}</div>
                          <div className="text-[11px] text-muted-foreground">{log.to}</div>
                        </td>
                        <td className="py-2.5 px-3 capitalize text-foreground">
                          <span className="inline-block rounded bg-muted px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
                            {log.scope}
                          </span>
                          <div className="mt-0.5 text-[11px] text-muted-foreground">
                            {log.stage.replace(/_/g, ' ')}
                          </div>
                        </td>
                        <td className="py-2.5 px-3 text-foreground">
                          <div>{log.subject}</div>
                          {log.detail && (
                            <div className="mt-0.5 max-w-[260px] truncate text-[11px] text-muted-foreground" title={log.detail}>
                              {log.detail}
                            </div>
                          )}
                        </td>
                        <td className="py-2.5 px-3">
                          <span
                            title={log.detail}
                            className={`inline-block rounded-md px-2 py-0.5 text-[11px] font-medium ${
                              log.status === 'sent'
                                ? 'bg-emerald-600 text-white'
                                : log.status === 'failed'
                                  ? 'bg-destructive/15 text-destructive'
                                  : 'bg-muted text-foreground'
                            }`}
                          >
                            {log.status === 'queued_no_provider' ? 'logged' : log.status}
                          </span>
                          {typeof log.attempts === 'number' && log.attempts > 0 && (
                            <div className="mt-0.5 text-[10px] text-muted-foreground">
                              {log.attempts} {log.attempts === 1 ? 'attempt' : 'attempts'}
                            </div>
                          )}
                        </td>
                        <td className="py-2.5 px-3 text-right text-muted-foreground">
                          {formatDateTime(log.lastAttemptAt || log.createdAt)}
                        </td>
                        {isCeo && (
                          <td className="py-2.5 pl-3 text-right">
                            {log.retryable && log.status !== 'sent' ? (
                              <button
                                type="button"
                                disabled={retryingEmailId === log.id}
                                onClick={async () => {
                                  setRetryingEmailId(log.id);
                                  try {
                                    const updated = await api.retryEmailNotification(log.id);
                                    await refreshWorkspace();
                                    toast(
                                      updated.status === 'sent'
                                        ? `Delivered to ${updated.to} via Resend.`
                                        : updated.detail || 'Retry completed.'
                                    );
                                  } catch (err) {
                                    toast(err instanceof Error ? err.message : 'Retry failed.');
                                  } finally {
                                    setRetryingEmailId(null);
                                  }
                                }}
                                className="inline-flex items-center gap-1 rounded border border-border px-2 py-1 text-[11px] font-medium text-foreground hover:bg-muted disabled:opacity-50 cursor-pointer"
                              >
                                <RotateCcw className="size-3" />
                                {retryingEmailId === log.id ? 'Retrying…' : 'Retry'}
                              </button>
                            ) : (
                              <span className="text-[11px] text-muted-foreground">—</span>
                            )}
                          </td>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Recent access & recovery audit trail */}
          {recoveryEvents.length > 0 && (
            <div className="rounded-xl border border-border bg-card p-6 shadow-xs space-y-3">
              <h2 className="text-sm font-semibold text-foreground">
                Recent access &amp; password recovery activity
              </h2>
              <div className="divide-y divide-border/70 text-xs">
                {recoveryEvents.map((ev) => (
                  <div key={ev.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                    <span>
                      <strong className="text-foreground">{ev.userName}</strong>{' '}
                      <span className="text-muted-foreground">{ev.action}</span>{' '}
                      <span className="font-medium text-foreground">{ev.entity}</span>
                      {ev.detail ? ` · ${ev.detail}` : ''}
                    </span>
                    <span className="text-muted-foreground">{formatDateTime(ev.createdAt)}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Add person modal */}
      {addOpen && (
        <ModalDialog
          title="Add person"
          subtitle="Create a team member login, assign their role, and scope them to a business."
          onClose={() => setAddOpen(false)}
          maxWidth="max-w-lg"
        >
          <form onSubmit={handleAddPerson} className="space-y-3.5">
            <div>
              <label className="mb-1 block text-xs font-semibold text-foreground">Full name</label>
              <input
                type="text"
                required
                placeholder="e.g. AMA MENSAH"
                value={addForm.fullName}
                onChange={(e) => setAddForm((p) => ({ ...p, fullName: e.target.value }))}
                className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
              />
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-semibold text-foreground">Email</label>
                <input
                  type="email"
                  required
                  placeholder="name@company.com"
                  value={addForm.email}
                  onChange={(e) => setAddForm((p) => ({ ...p, email: e.target.value }))}
                  className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-foreground">
                  Phone (for SMS reset)
                </label>
                <input
                  type="tel"
                  placeholder="024 000 0000"
                  value={addForm.phone}
                  onChange={(e) => setAddForm((p) => ({ ...p, phone: e.target.value }))}
                  className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
                />
              </div>
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-semibold text-foreground">Role</label>
                <select
                  value={addForm.role}
                  onChange={(e) =>
                    setAddForm((p) => ({ ...p, role: e.target.value as UserRoleCode }))
                  }
                  className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
                >
                  {ROLE_LIST.map((r) => (
                    <option key={r.code} value={r.code}>
                      {r.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-foreground">
                  Business scope
                </label>
                <select
                  value={addForm.businessId}
                  onChange={(e) => setAddForm((p) => ({ ...p, businessId: e.target.value }))}
                  className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
                >
                  <option value="">Global (all businesses)</option>
                  {businesses.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            {unlinkedEmployees.length > 0 && (
              <div>
                <label className="mb-1 block text-xs font-semibold text-foreground">
                  Link to existing employee record (optional)
                </label>
                <select
                  value={addForm.linkEmployeeId}
                  onChange={(e) => {
                    const id = e.target.value;
                    const emp = unlinkedEmployees.find((x) => x.id === id);
                    setAddForm((p) => ({
                      ...p,
                      linkEmployeeId: id,
                      fullName: emp && !p.fullName ? emp.fullName : p.fullName,
                      phone: emp && !p.phone ? emp.phone : p.phone,
                      email: emp && !p.email ? emp.email : p.email,
                      businessId: emp && !p.businessId ? emp.businessId : p.businessId,
                    }));
                  }}
                  className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
                >
                  <option value="">Do not link right now</option>
                  {unlinkedEmployees.map((emp) => (
                    <option key={emp.id} value={emp.id}>
                      {emp.fullName} ({emp.staffNumber})
                    </option>
                  ))}
                </select>
              </div>
            )}
            <div>
              <label className="mb-1 block text-xs font-semibold text-foreground">
                Initial password (optional)
              </label>
              <input
                type="password"
                minLength={8}
                placeholder="Leave blank to auto-generate a secure one-time password"
                value={addForm.password}
                onChange={(e) => setAddForm((p) => ({ ...p, password: e.target.value }))}
                className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setAddOpen(false)}
                className="rounded-md border border-border px-4 py-2 text-xs font-medium hover:bg-muted cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={adding}
                className="rounded-md bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground hover:opacity-90 disabled:opacity-50 cursor-pointer"
              >
                {adding ? 'Adding...' : 'Add person'}
              </button>
            </div>
          </form>
        </ModalDialog>
      )}

      {/* Transfer / role modal */}
      {editingUser && (
        <ModalDialog
          title="Transfer / change role"
          subtitle={`${editingUser.fullName} · ${editingUser.email}`}
          onClose={() => setEditingUser(null)}
        >
          <form onSubmit={handleSaveTransfer} className="space-y-4">
            <div>
              <label className="mb-1 block text-xs font-semibold text-foreground">Role</label>
              <select
                value={transferForm.role}
                onChange={(e) =>
                  setTransferForm((p) => ({ ...p, role: e.target.value as UserRoleCode }))
                }
                className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
              >
                {ROLE_LIST.map((r) => (
                  <option key={r.code} value={r.code}>
                    {r.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-foreground">
                Business assignment
              </label>
              <select
                value={transferForm.businessId}
                onChange={(e) => setTransferForm((p) => ({ ...p, businessId: e.target.value }))}
                className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
              >
                <option value="">Global (all businesses)</option>
                {businesses.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-foreground">
                Phone number
              </label>
              <input
                type="tel"
                value={transferForm.phone}
                onChange={(e) => setTransferForm((p) => ({ ...p, phone: e.target.value }))}
                className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
              />
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3">
              <button
                type="button"
                onClick={() => {
                  const target = editingUser;
                  setEditingUser(null);
                  void handleIssueTempPassword(target);
                }}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-primary underline cursor-pointer"
              >
                <KeyRound className="size-3.5" />
                Reset password
              </button>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setEditingUser(null)}
                  className="rounded-md border border-border px-3.5 py-2 text-xs font-medium hover:bg-muted cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingTransfer}
                  className="rounded-md bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground hover:opacity-90 disabled:opacity-50 cursor-pointer"
                >
                  {savingTransfer ? 'Saving...' : 'Save changes'}
                </button>
              </div>
            </div>
          </form>
        </ModalDialog>
      )}

      {/* One-time temporary password display */}
      {issuedCreds && (
        <ModalDialog
          title="Temporary password generated"
          subtitle="Share this one-time password securely — it will not be shown again."
          onClose={() => setIssuedCreds(null)}
          maxWidth="max-w-sm"
        >
          <div className="space-y-3 text-sm">
            <div className="rounded-lg border border-border bg-muted/40 p-3 space-y-1.5">
              <p className="text-xs text-muted-foreground">Account</p>
              <p className="font-semibold text-foreground">{issuedCreds.fullName}</p>
              <p className="text-xs text-muted-foreground">{issuedCreds.email}</p>
            </div>
            <div className="flex items-center justify-between gap-2 rounded-lg border border-primary/30 bg-primary/5 px-3 py-2.5">
              <code className="font-mono text-sm font-bold text-primary">
                {issuedCreds.temporaryPassword}
              </code>
              <button
                type="button"
                onClick={() => void handleCopyTemp(issuedCreds.temporaryPassword)}
                className="inline-flex items-center gap-1 rounded-md border border-border bg-card px-2.5 py-1 text-xs font-medium hover:bg-muted cursor-pointer"
              >
                {copiedPass ? <Check className="size-3.5 text-emerald-600" /> : <Copy className="size-3.5" />}
                {copiedPass ? 'Copied' : 'Copy'}
              </button>
            </div>
            <div className="flex justify-end pt-1">
              <button
                type="button"
                onClick={() => setIssuedCreds(null)}
                className="rounded-md bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground cursor-pointer"
              >
                Done
              </button>
            </div>
          </div>
        </ModalDialog>
      )}

      <ConfirmDialog
        open={Boolean(confirmToggle)}
        title={confirmToggle?.active ? 'Deactivate user account?' : 'Activate user account?'}
        message={
          confirmToggle?.active
            ? `Deactivate ${confirmToggle.fullName}? They will lose portal access until reactivated.`
            : `Restore portal login access for ${confirmToggle?.fullName}?`
        }
        confirmLabel={confirmToggle?.active ? 'Deactivate' : 'Activate'}
        tone={confirmToggle?.active ? 'danger' : 'primary'}
        busy={busyAction}
        onCancel={() => setConfirmToggle(null)}
        onConfirm={() => void handleConfirmToggle()}
      />

      <ConfirmDialog
        open={Boolean(confirmDelete)}
        title="Delete user account?"
        message={
          confirmDelete
            ? `Permanently delete login access for ${confirmDelete.fullName} (${confirmDelete.email})? Linked payroll employee records will be kept.`
            : ''
        }
        confirmLabel="Delete"
        tone="danger"
        busy={busyAction}
        onCancel={() => setConfirmDelete(null)}
        onConfirm={() => void handleConfirmDelete()}
      />
    </div>
  );
}
