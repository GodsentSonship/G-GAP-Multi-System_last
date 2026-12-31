import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  BadgeCent,
  Briefcase,
  Download,
  GraduationCap,
  Megaphone,
  Pencil,
  Plus,
  Printer,
  ShieldCheck,
  Trash2,
  Upload,
  Users,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { OfficialSignatureStampSection } from './OfficialStampSignatureUploader';
import { api } from '../lib/api';
import { ROLE_LABELS, formatDateTime, formatMoney } from '../lib/format';
import { compressImageToAvatarDataUrl } from '../lib/catalog';
import type { ApprenticeshipProgramme, Employee, PayrollRun, UserRoleCode, Vacancy } from '../types/ggap';
import { ConfirmDialog, EmptyState, FilterBar, StatusLabel } from './UiPrimitives';
import { PayePaymentModal } from './PayePaymentModal';
import { SsnitPaymentModal } from './SsnitPaymentModal';
import { SsnitControlCard } from './SsnitControlCard';
import { CagdPayrollSchedule } from './CagdPayrollSchedule';
import { PayslipDocument } from './PayslipDocument';
import { WebsiteEditorPanel } from './WebsiteEditorPanel';
import { AnnouncementsManagerModal } from './AnnouncementTickerBar';
import { mergeWebsiteContent } from '../lib/websiteDefaults';
import type { BoardMember, WebsiteContentConfig } from '../types/ggap';

export function EmployeesPage() {
  const { workspace, activeBusiness, refreshWorkspace, toast } = useApp();
  const bizId = activeBusiness?.id || '';
  const employees = (workspace?.employees || []).filter((e) => e.businessId === bizId);

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [showAdd, setShowAdd] = useState(false);
  const [form, setForm] = useState({
    fullName: '',
    phone: '',
    email: '',
    jobTitle: '',
    basicSalary: '500',
    allowances: '50',
    ssnitMember: true,
  });
  const [editing, setEditing] = useState<Employee | null>(null);
  const [editForm, setEditForm] = useState({
    fullName: '',
    jobTitle: '',
    phone: '',
    basicSalary: '',
    allowances: '',
    status: 'active' as 'active' | 'on_leave' | 'inactive',
    payoutMethod: 'momo' as 'momo' | 'bank',
    momoNetwork: 'MTN',
    momoNumber: '',
    clockPin: '',
  });
  const [deleteTarget, setDeleteTarget] = useState<Employee | null>(null);
  const [busy, setBusy] = useState(false);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return employees.filter((e) => {
      if (statusFilter !== 'all' && e.status !== statusFilter) return false;
      if (!q) return true;
      return (
        e.fullName.toLowerCase().includes(q) ||
        e.staffNumber.toLowerCase().includes(q) ||
        e.jobTitle.toLowerCase().includes(q) ||
        e.phone.toLowerCase().includes(q)
      );
    });
  }, [employees, search, statusFilter]);

  async function addEmp(e: React.FormEvent) {
    e.preventDefault();
    try {
      await api.createEmployee({
        businessId: bizId,
        ...form,
        basicSalary: Number(form.basicSalary || 0),
        allowances: Number(form.allowances || 0),
      });
      setShowAdd(false);
      setForm({ fullName: '', phone: '', email: '', jobTitle: '', basicSalary: '500', allowances: '50', ssnitMember: true });
      await refreshWorkspace();
      toast('Employee added to payroll.');
    } catch (err) {
      toast((err as Error).message, 'error');
    }
  }

  function startEdit(emp: Employee) {
    setEditing(emp);
    setEditForm({
      fullName: emp.fullName,
      jobTitle: emp.jobTitle,
      phone: emp.phone,
      basicSalary: String(emp.basicSalary),
      allowances: String(emp.allowances),
      status: emp.status,
      payoutMethod: emp.payoutMethod,
      momoNetwork: emp.momoNetwork || 'MTN',
      momoNumber: emp.momoNumber || emp.phone,
      clockPin: emp.clockPin || '',
    });
  }

  async function saveEdit(e: React.FormEvent) {
    e.preventDefault();
    if (!editing) return;
    setBusy(true);
    try {
      await api.updateEmployee(editing.id, {
        fullName: editForm.fullName,
        jobTitle: editForm.jobTitle,
        phone: editForm.phone,
        basicSalary: Number(editForm.basicSalary || 0),
        allowances: Number(editForm.allowances || 0),
        status: editForm.status,
        payoutMethod: editForm.payoutMethod,
        momoNetwork: editForm.momoNetwork,
        momoNumber: editForm.momoNumber,
        clockPin: editForm.clockPin.trim(),
      });
      setEditing(null);
      await refreshWorkspace();
      toast('Employee profile updated.');
    } catch (err) {
      toast((err as Error).message, 'error');
    } finally {
      setBusy(false);
    }
  }

  async function confirmDelete() {
    if (!deleteTarget) return;
    setBusy(true);
    try {
      await api.deleteEmployee(deleteTarget.id);
      setDeleteTarget(null);
      await refreshWorkspace();
      toast('Employee removed from roster.');
    } catch (err) {
      toast((err as Error).message, 'error');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Employees</h1>
          <p className="text-sm text-muted-foreground">
            Staff roster, salary structure, SSNIT membership, and MoMo payout numbers.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowAdd((v) => !v)}
          className="inline-flex min-h-[40px] items-center gap-1.5 rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Plus className="size-4" />
          Add employee
        </button>
      </div>

      {showAdd && (
        <form onSubmit={addEmp} className="rounded-xl border border-border bg-card p-5 grid gap-3 sm:grid-cols-3">
          <input
            required
            placeholder="Full name"
            value={form.fullName}
            onChange={(e) => setForm({ ...form, fullName: e.target.value })}
            className="h-10 rounded-md border border-input bg-background px-3 text-sm"
          />
          <input
            required
            placeholder="Job title"
            value={form.jobTitle}
            onChange={(e) => setForm({ ...form, jobTitle: e.target.value })}
            className="h-10 rounded-md border border-input bg-background px-3 text-sm"
          />
          <input
            required
            placeholder="Phone / MoMo"
            value={form.phone}
            onChange={(e) => setForm({ ...form, phone: e.target.value })}
            className="h-10 rounded-md border border-input bg-background px-3 text-sm"
          />
          <input
            type="number"
            placeholder="Basic salary (GHS)"
            value={form.basicSalary}
            onChange={(e) => setForm({ ...form, basicSalary: e.target.value })}
            className="h-10 rounded-md border border-input bg-background px-3 text-sm tabular-nums"
          />
          <input
            type="number"
            placeholder="Allowances (GHS)"
            value={form.allowances}
            onChange={(e) => setForm({ ...form, allowances: e.target.value })}
            className="h-10 rounded-md border border-input bg-background px-3 text-sm tabular-nums"
          />
          <button
            type="submit"
            className="h-10 rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground cursor-pointer"
          >
            Save employee
          </button>
        </form>
      )}

      {editing && (
        <form onSubmit={saveEdit} className="rounded-xl border border-primary/40 bg-card p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold">Edit Employee — {editing.fullName}</h2>
            <button
              type="button"
              onClick={() => setEditing(null)}
              className="text-xs text-muted-foreground hover:text-foreground cursor-pointer"
            >
              Cancel
            </button>
          </div>
          <div className="grid gap-3 sm:grid-cols-4">
            <label className="block space-y-1 text-xs font-medium">
              <span>Full Name</span>
              <input
                required
                value={editForm.fullName}
                onChange={(e) => setEditForm({ ...editForm, fullName: e.target.value })}
                className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
              />
            </label>
            <label className="block space-y-1 text-xs font-medium">
              <span>Job Title</span>
              <input
                required
                value={editForm.jobTitle}
                onChange={(e) => setEditForm({ ...editForm, jobTitle: e.target.value })}
                className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
              />
            </label>
            <label className="block space-y-1 text-xs font-medium">
              <span>Phone</span>
              <input
                value={editForm.phone}
                onChange={(e) => setEditForm({ ...editForm, phone: e.target.value })}
                className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
              />
            </label>
            <label className="block space-y-1 text-xs font-medium">
              <span>Employment Status</span>
              <select
                value={editForm.status}
                onChange={(e) =>
                  setEditForm({ ...editForm, status: e.target.value as 'active' | 'on_leave' | 'inactive' })
                }
                className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
              >
                <option value="active">Active</option>
                <option value="on_leave">On Leave</option>
                <option value="inactive">Inactive</option>
              </select>
            </label>
            <label className="block space-y-1 text-xs font-medium">
              <span>Basic Salary (GHS)</span>
              <input
                type="number"
                value={editForm.basicSalary}
                onChange={(e) => setEditForm({ ...editForm, basicSalary: e.target.value })}
                className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm tabular-nums"
              />
            </label>
            <label className="block space-y-1 text-xs font-medium">
              <span>Allowances (GHS)</span>
              <input
                type="number"
                value={editForm.allowances}
                onChange={(e) => setEditForm({ ...editForm, allowances: e.target.value })}
                className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm tabular-nums"
              />
            </label>
            <label className="block space-y-1 text-xs font-medium">
              <span>MoMo Number</span>
              <input
                value={editForm.momoNumber}
                onChange={(e) => setEditForm({ ...editForm, momoNumber: e.target.value })}
                className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm font-mono"
              />
            </label>
            <label className="block space-y-1 text-xs font-medium">
              <span>Clock / Badge PIN</span>
              <input
                value={editForm.clockPin}
                onChange={(e) => setEditForm({ ...editForm, clockPin: e.target.value })}
                placeholder={`Optional (e.g. 1001)`}
                className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm font-mono"
              />
            </label>
            <div className="flex items-end sm:col-span-4 justify-end">
              <button
                type="submit"
                disabled={busy}
                className="h-10 rounded-md bg-primary px-5 text-sm font-medium text-primary-foreground cursor-pointer disabled:opacity-50"
              >
                Save Changes
              </button>
            </div>
          </div>
        </form>
      )}

      <FilterBar
        search={search}
        onSearchChange={setSearch}
        searchPlaceholder="Search staff #, name, role, or phone..."
        filterValue={statusFilter}
        onFilterChange={setStatusFilter}
        filterOptions={[
          { value: 'all', label: 'All statuses' },
          { value: 'active', label: 'Active' },
          { value: 'on_leave', label: 'On leave' },
          { value: 'inactive', label: 'Inactive' },
        ]}
      />

      {filtered.length === 0 ? (
        <EmptyState
          icon={Users}
          title="No employees found"
          description="Add staff members to manage salaries, SSNIT, and monthly GRA PAYE runs."
          actionLabel="Add employee"
          onAction={() => setShowAdd(true)}
        />
      ) : (
        <div className="rounded-xl border border-border bg-card overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-muted/50 text-xs text-muted-foreground">
              <tr>
                <th className="px-4 py-3 text-left">Staff #</th>
                <th className="px-4 py-3 text-left">Name</th>
                <th className="px-4 py-3 text-left">Job Title</th>
                <th className="px-4 py-3 text-left">Payout</th>
                <th className="px-4 py-3 text-left">Status</th>
                <th className="px-4 py-3 text-right">Basic Salary</th>
                <th className="px-4 py-3 text-right">Allowances</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {filtered.map((e) => (
                <tr key={e.id}>
                  <td className="px-4 py-3 font-mono text-xs text-muted-foreground whitespace-nowrap">{e.staffNumber}</td>
                  <td className="px-4 py-3 font-semibold">{e.fullName}</td>
                  <td className="px-4 py-3">{e.jobTitle}</td>
                  <td className="px-4 py-3 text-xs text-muted-foreground">
                    {e.payoutMethod === 'momo' ? `${e.momoNetwork} (${e.momoNumber})` : `${e.bankName}`}
                  </td>
                  <td className="px-4 py-3">
                    <StatusLabel status={e.status} />
                  </td>
                  <td className="px-4 py-3 text-right tabular-nums">{formatMoney(e.basicSalary)}</td>
                  <td className="px-4 py-3 text-right tabular-nums">{formatMoney(e.allowances)}</td>
                  <td className="px-4 py-3 text-right whitespace-nowrap">
                    <div className="inline-flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => startEdit(e)}
                        aria-label={`Edit ${e.fullName}`}
                        className="rounded-md p-1.5 text-muted-foreground hover:bg-secondary hover:text-foreground cursor-pointer"
                      >
                        <Pencil className="size-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeleteTarget(e)}
                        aria-label={`Delete ${e.fullName}`}
                        className="rounded-md p-1.5 text-muted-foreground hover:bg-destructive/10 hover:text-destructive cursor-pointer"
                      >
                        <Trash2 className="size-3.5" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Remove Employee?"
        message={
          deleteTarget
            ? `Remove ${deleteTarget.fullName} (${deleteTarget.staffNumber}) from active payroll? Historical payroll runs remain intact.`
            : ''
        }
        confirmLabel="Remove Employee"
        busy={busy}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => void confirmDelete()}
      />
    </div>
  );
}

export function PayrollRunsPage() {
  const { user, workspace, activeBusiness, navigate, refreshWorkspace, toast } = useApp();
  const isCeo = user?.role === 'ceo';
  const isAdminUser = Boolean(user && ['ceo', 'business_manager', 'hr_manager'].includes(user.role));
  const bizId = activeBusiness?.id || '';
  const runs = (workspace?.payrollRuns || []).filter((r) => r.businessId === bizId);
  const [monthLabel, setMonthLabel] = useState('December 2026');
  const [running, setRunning] = useState(false);
  const [confirmDuplicate, setConfirmDuplicate] = useState(false);
  const [markPaidTarget, setMarkPaidTarget] = useState<PayrollRun | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<PayrollRun | null>(null);
  const [payeTargetRun, setPayeTargetRun] = useState<PayrollRun | null>(null);
  const [ssnitTargetRun, setSsnitTargetRun] = useState<PayrollRun | null>(null);
  const [payslipPreview, setPayslipPreview] = useState<{
    run: PayrollRun;
    item: PayrollRun['items'][number];
  } | null>(null);

  async function runPayrollInternal(force: boolean) {
    setRunning(true);
    try {
      await api.runPayroll(bizId, monthLabel, force);
      setConfirmDuplicate(false);
      await refreshWorkspace();
      toast(`Payroll run for ${monthLabel} computed. SSNIT & PAYE queued in GRA Taxes.`);
    } catch (err) {
      const msg = (err as Error).message;
      if (!force && msg.toLowerCase().includes('already been run')) {
        setConfirmDuplicate(true);
      } else {
        toast(msg, 'error');
      }
    } finally {
      setRunning(false);
    }
  }

  async function executePayroll(e: React.FormEvent) {
    e.preventDefault();
    await runPayrollInternal(false);
  }

  async function confirmMarkPaid() {
    if (!markPaidTarget) return;
    setRunning(true);
    try {
      const res = await api.updatePayrollRunStatus(markPaidTarget.id, 'paid');
      setMarkPaidTarget(null);
      await refreshWorkspace();
      if (res.smsSummary) {
        toast(`Salaries marked as Paid. ${res.smsSummary.detail}`, res.smsSummary.sent > 0 ? 'success' : 'info');
      } else {
        toast('Salaries marked as Paid and employee savings credited.');
      }
    } catch (err) {
      toast((err as Error).message, 'error');
    } finally {
      setRunning(false);
    }
  }

  async function confirmDeleteRun() {
    if (!deleteTarget) return;
    setRunning(true);
    try {
      const res = await api.deletePayrollRun(deleteTarget.id);
      const label = deleteTarget.monthLabel;
      setDeleteTarget(null);
      await refreshWorkspace();
      toast(
        res.reversedSavingsCount
          ? `Deleted payroll run for ${label} (reversed credited savings for ${res.reversedSavingsCount} staff).`
          : `Deleted payroll run for ${label}.`
      );
    } catch (err) {
      toast((err as Error).message, 'error');
    } finally {
      setRunning(false);
    }
  }

      const activeStaffInBiz = (workspace?.employees || []).filter(
        (e) => e.businessId === bizId && e.status === 'active'
      );
      const userEmailLower = (user?.email || '').trim().toLowerCase();
      const ceoEmpInBiz = activeStaffInBiz.find(
        (e) =>
          (user && e.userId === user.id) ||
          (userEmailLower && (e.email || '').trim().toLowerCase() === userEmailLower)
      );

      return (
    <>
    <div className={`space-y-6 ${payslipPreview ? 'print:hidden' : ''}`}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight flex items-center gap-2">
            <BadgeCent className="size-6 text-primary" />
            Payroll Runs
          </h1>
          <p className="text-sm text-muted-foreground">
            Automated Ghanaian SSNIT (5.5% employee / 13% employer) &amp; GRA PAYE calculations for all staff including the CEO.
          </p>
        </div>
        <form onSubmit={executePayroll} className="flex gap-2">
          <input
            value={monthLabel}
            onChange={(e) => setMonthLabel(e.target.value)}
            className="h-10 rounded-md border border-input bg-card px-3 text-sm"
          />
          <button
            type="submit"
            disabled={running}
            className="h-10 rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
          >
            {running ? 'Running...' : 'Run payroll'}
          </button>
        </form>
      </div>

      {activeBusiness && <SsnitControlCard businessId={activeBusiness.id} compact />}

      {isCeo && activeBusiness && !ceoEmpInBiz && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-card px-4 py-3 text-sm">
          <div>
            <p className="font-medium text-foreground">
              You are not yet listed on {activeBusiness.name}&apos;s payroll roster
            </p>
            <p className="text-xs text-muted-foreground">
              Add your CEO employee record here to receive basic salary, allowances, and incentives from this business.
            </p>
          </div>
          <button
            type="button"
            disabled={running}
            onClick={async () => {
              setRunning(true);
              try {
                await api.enrollCeoEmployee(bizId);
                await refreshWorkspace();
                toast(`CEO added to ${activeBusiness.name} payroll roster. Edit basic salary in Employees.`, 'success');
              } catch (err) {
                toast((err as Error).message, 'error');
              } finally {
                setRunning(false);
              }
            }}
            className="h-9 rounded-md bg-primary px-3.5 text-xs font-semibold text-primary-foreground hover:opacity-90 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
          >
            Add CEO to Payroll
          </button>
        </div>
      )}

      {isCeo && ceoEmpInBiz && Number(ceoEmpInBiz.basicSalary || 0) <= 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-500/30 bg-amber-500/5 px-4 py-3 text-sm">
          <p className="text-xs text-foreground">
            Your CEO employee record ({ceoEmpInBiz.staffNumber}) currently has Basic Salary set to{' '}
            <span className="font-semibold">GH₵0.00</span>. Set your monthly salary in Employees so payroll includes it.
          </p>
          <button
            type="button"
            onClick={() => navigate('/payroll/employees')}
            className="h-8 rounded-md border border-border bg-card px-3 text-xs font-semibold text-foreground hover:bg-muted whitespace-nowrap shrink-0 cursor-pointer"
          >
            Set CEO Salary →
          </button>
        </div>
      )}

      {runs.length === 0 ? (
        <EmptyState
          icon={BadgeCent}
          title="No payroll runs yet"
          description="Enter a pay period above and run payroll to automatically compute SSNIT & GRA PAYE."
        />
      ) : (
        <div className="space-y-4">
          {runs.map((run) => (
            <div key={run.id} className="rounded-xl border border-border bg-card overflow-hidden">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border bg-muted/40 p-4">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2.5">
                    <button
                      type="button"
                      onClick={() => navigate(`/payroll/runs/${run.id}`)}
                      className="text-base font-semibold text-primary hover:underline cursor-pointer"
                    >
                      {run.monthLabel} →
                    </button>
                    <StatusLabel status={run.status} />
                    {run.totalPaye > 0 && (
                      <span
                        className={`inline-block rounded-xs px-2 py-0.5 text-[11px] font-semibold ${
                          run.payeStatus === 'paid'
                            ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                            : run.payeStatus === 'partial'
                              ? 'bg-amber-500/20 text-amber-800 dark:text-amber-300'
                              : 'bg-muted text-muted-foreground'
                        }`}
                      >
                        {run.payeStatus === 'paid'
                          ? `PAYE Paid${run.payePaymentRef ? ` · ${run.payePaymentRef}` : ''}`
                          : run.payeStatus === 'partial'
                            ? `PAYE Partial (${formatMoney(run.payePaidAmount || 0)} / ${formatMoney(run.totalPaye)})`
                            : 'PAYE Unpaid'}
                      </span>
                    )}
                    {run.totalSsnitEmployee + run.totalSsnitEmployer > 0 && (
                      <span
                        className={`inline-block rounded-xs px-2 py-0.5 text-[11px] font-semibold ${
                          run.ssnitStatus === 'paid'
                            ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                            : 'bg-blue-500/15 text-blue-800 dark:text-blue-300'
                        }`}
                      >
                        {run.ssnitStatus === 'paid'
                          ? `SSNIT Paid${run.ssnitPaymentRef ? ` · ${run.ssnitPaymentRef}` : ''}`
                          : 'SSNIT Queued (CEO)'}
                      </span>
                    )}
                  </div>
                  <div className="text-xs text-muted-foreground">
                    {run.voucherNo ? `${run.voucherNo} · ` : ''}
                    Run date: {run.runDate} · {run.staffCount} staff · PAYE:{' '}
                    {formatMoney(run.totalPaye)} · SSNIT (18.5%):{' '}
                    {formatMoney(run.totalSsnitEmployee + run.totalSsnitEmployer)}
                    {run.salarySmsSent ? ' · SMS alerts sent' : ''}
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => navigate(`/payroll/runs/${run.id}`)}
                    className="inline-flex min-h-[36px] items-center gap-1.5 rounded-md border border-border bg-card px-3 text-xs font-medium hover:bg-secondary whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Printer className="size-3.5" />
                    Print Sheet
                  </button>
                  {isCeo && run.totalPaye > 0 && run.payeStatus !== 'paid' && (
                    <button
                      type="button"
                      onClick={() => setPayeTargetRun(run)}
                      className="inline-flex min-h-[36px] items-center gap-1.5 rounded-md bg-emerald-700 px-3 text-xs font-medium text-white hover:bg-emerald-800 whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <ShieldCheck className="size-3.5" />
                      Record PAYE Paid
                    </button>
                  )}
                  {isCeo &&
                    run.totalSsnitEmployee + run.totalSsnitEmployer > 0 &&
                    run.ssnitStatus !== 'paid' && (
                      <button
                        type="button"
                        onClick={() => setSsnitTargetRun(run)}
                        className="inline-flex min-h-[36px] items-center gap-1.5 rounded-md bg-blue-700 px-3 text-xs font-medium text-white hover:bg-blue-800 whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        <ShieldCheck className="size-3.5" />
                        Pay SSNIT (18.5%)
                      </button>
                    )}
                  {run.status !== 'paid' && (
                    <button
                      type="button"
                      onClick={() => setMarkPaidTarget(run)}
                      className="inline-flex min-h-[36px] items-center rounded-md bg-primary px-3 text-xs font-semibold text-primary-foreground hover:opacity-90 whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      Pay Salaries
                    </button>
                  )}
                  {isAdminUser && (
                    <button
                      type="button"
                      onClick={() => setDeleteTarget(run)}
                      title={`Delete ${run.monthLabel} payroll run`}
                      aria-label={`Delete ${run.monthLabel} payroll run`}
                      className="inline-flex min-h-[36px] items-center justify-center rounded-md border border-destructive/30 px-2.5 text-destructive hover:bg-destructive/10 cursor-pointer"
                    >
                      <Trash2 className="size-3.5" />
                    </button>
                  )}
                  <div className="text-right tabular-nums pl-1">
                    <div className="text-xs text-muted-foreground">Total Net Payout</div>
                    <div className="text-lg font-bold text-primary">{formatMoney(run.totalNet)}</div>
                  </div>
                </div>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="text-xs text-muted-foreground border-b border-border">
                    <tr>
                      <th className="px-4 py-2.5 text-left">Staff</th>
                      <th className="px-4 py-2.5 text-right">Gross</th>
                      <th className="px-4 py-2.5 text-right">SSNIT (5.5%)</th>
                      <th className="px-4 py-2.5 text-right">PAYE</th>
                      <th className="px-4 py-2.5 text-right">Savings</th>
                      <th className="px-4 py-2.5 text-right">Net Pay</th>
                      <th className="px-4 py-2.5 text-right">Payslip</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {run.items.map((item) => (
                      <tr key={item.employeeId}>
                        <td className="px-4 py-2.5 font-medium">
                          {item.fullName}{' '}
                          <span className="font-mono text-xs text-muted-foreground">({item.staffNumber})</span>
                          {item.onProbation && (
                            <span className="ml-2 inline-block rounded-xs bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-amber-800 dark:text-amber-300">
                              Probation · No SSNIT
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-2.5 text-right tabular-nums">{formatMoney(item.gross)}</td>
                        <td className="px-4 py-2.5 text-right tabular-nums">
                          {item.onProbation ? (
                            <span className="text-xs text-muted-foreground">Exempt (0.00)</span>
                          ) : (
                            formatMoney(item.ssnitEmployee)
                          )}
                        </td>
                        <td className="px-4 py-2.5 text-right tabular-nums">{formatMoney(item.paye)}</td>
                        <td className="px-4 py-2.5 text-right tabular-nums">
                          {formatMoney(item.employeeSavings || 0)}
                        </td>
                        <td className="px-4 py-2.5 text-right font-semibold tabular-nums text-primary">
                          {formatMoney(item.netPay)}
                        </td>
                        <td className="px-4 py-2.5 text-right">
                          <button
                            type="button"
                            onClick={() => setPayslipPreview({ run, item })}
                            className="inline-flex items-center gap-1 rounded-md border border-border bg-card px-2.5 py-1 text-xs font-medium text-foreground hover:bg-secondary cursor-pointer"
                          >
                            <Printer className="size-3" />
                            Payslip
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          ))}
        </div>
      )}

      <ConfirmDialog
        open={confirmDuplicate}
        title="Duplicate Pay Period Detected"
        tone="primary"
        message={`A payroll run for "${monthLabel}" already exists for ${activeBusiness?.name}. Generate another payroll schedule for this period anyway?`}
        confirmLabel="Re-run Payroll"
        busy={running}
        onCancel={() => setConfirmDuplicate(false)}
        onConfirm={() => void runPayrollInternal(true)}
      />

      <ConfirmDialog
        open={Boolean(markPaidTarget)}
        title="Confirm Pay Salaries & Send SMS"
        tone="primary"
        message={
          markPaidTarget
            ? `Pay salaries for ${markPaidTarget.monthLabel} (${formatMoney(markPaidTarget.totalNet)}) across ${markPaidTarget.staffCount} staff? Employee savings will be credited and each staff member will immediately receive an SMS notifying them that payment has been made onto their account with a link to view their payslip.`
            : ''
        }
        confirmLabel="Pay Salaries & Send SMS"
        busy={running}
        onCancel={() => setMarkPaidTarget(null)}
        onConfirm={() => void confirmMarkPaid()}
      />

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete Payroll Record"
        tone="danger"
        message={
          deleteTarget
            ? `Are you sure you want to permanently delete the ${deleteTarget.monthLabel} payroll record (${deleteTarget.staffCount} staff)?${deleteTarget.savingsCredited ? ' Any employee savings credited from this run will also be reversed.' : ''}`
            : ''
        }
        confirmLabel="Delete Payroll Record"
        busy={running}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => void confirmDeleteRun()}
      />

      <PayePaymentModal
        key={payeTargetRun?.id || 'closed'}
        open={Boolean(payeTargetRun)}
        businessId={bizId}
        currency={activeBusiness?.currency || 'GHS'}
        initialRun={payeTargetRun}
        onClose={() => setPayeTargetRun(null)}
      />

      <SsnitPaymentModal
        key={ssnitTargetRun?.id || 'ssnit-closed'}
        open={Boolean(ssnitTargetRun)}
        businessId={bizId}
        currency={activeBusiness?.currency || 'GHS'}
        run={ssnitTargetRun}
        onClose={() => setSsnitTargetRun(null)}
      />
    </div>

    {payslipPreview && (
      <div
        className="payslip-modal-backdrop fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
        role="dialog"
        aria-modal="true"
        aria-label={`Payslip ${payslipPreview.item.fullName}`}
        onClick={() => setPayslipPreview(null)}
      >
        <div
          className="payslip-modal-shell max-h-[92vh] w-full max-w-4xl overflow-y-auto rounded-sm border border-border bg-card p-5 shadow-xl"
          onClick={(e) => e.stopPropagation()}
        >
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3 border-b border-border pb-3 print:hidden">
            <div>
              <h2 className="text-base font-semibold text-foreground">
                Payslip · {payslipPreview.run.monthLabel}
              </h2>
              <p className="text-xs text-muted-foreground">
                {payslipPreview.item.fullName} ({payslipPreview.item.staffNumber})
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-1.5 rounded-md bg-primary px-3.5 py-1.5 text-xs font-medium text-primary-foreground hover:opacity-90 cursor-pointer"
              >
                <Printer className="size-3.5" />
                Print Payslip (A4)
              </button>
              <button
                type="button"
                onClick={() => setPayslipPreview(null)}
                className="inline-flex items-center rounded-md border border-border px-3 py-1.5 text-xs font-medium text-foreground hover:bg-muted cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
          <PayslipDocument
            run={payslipPreview.run}
            item={payslipPreview.item}
            allRuns={workspace?.payrollRuns || []}
            attendanceRecords={workspace?.attendanceRecords || []}
            business={
              workspace?.businesses.find((b) => b.id === payslipPreview.run.businessId) ||
              activeBusiness
            }
            settings={workspace?.settings}
            employee={(workspace?.employees || []).find(
              (e) => e.id === payslipPreview.item.employeeId
            )}
          />
        </div>
      </div>
    )}
    </>
  );
}

export function PayrollRunDetailPage({ runId }: { runId: string }) {
  const { user, workspace, activeBusiness, navigate, refreshWorkspace, toast } = useApp();
  const isCeo = user?.role === 'ceo';
  const isAdminUser = Boolean(user && ['ceo', 'business_manager', 'hr_manager'].includes(user.role));
  const [showPayeModal, setShowPayeModal] = useState(false);
  const [showSsnitModal, setShowSsnitModal] = useState(false);
  const [confirmPay, setConfirmPay] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [busy, setBusy] = useState(false);
  const [selectedPayslipEmpId, setSelectedPayslipEmpId] = useState<string>('');

  const run = workspace?.payrollRuns.find((r) => r.id === runId);
  const runBiz = workspace?.businesses.find((b) => b.id === run?.businessId) || activeBusiness;
  const bizEmployees = (workspace?.employees || []).filter((e) => e.businessId === run?.businessId);
  const selectedPayslipItem = run?.items.find((i) => i.employeeId === selectedPayslipEmpId) || null;

  if (!run) {
    return (
      <div className="rounded-xl border border-border bg-card p-8 text-center text-sm text-muted-foreground">
        Payroll run not found.
      </div>
    );
  }

  const totalSsnitCombined = run.totalSsnitEmployee + run.totalSsnitEmployer;

  async function handlePaySalaries() {
    if (!run) return;
    setBusy(true);
    try {
      const res = await api.updatePayrollRunStatus(run.id, 'paid');
      setConfirmPay(false);
      await refreshWorkspace();
      if (res.smsSummary) {
        toast(`Salaries paid. ${res.smsSummary.detail}`, res.smsSummary.sent > 0 ? 'success' : 'info');
      } else {
        toast('Salaries paid and employee savings credited.');
      }
    } catch (err) {
      toast((err as Error).message, 'error');
    } finally {
      setBusy(false);
    }
  }

  async function handleDelete() {
    if (!run) return;
    setBusy(true);
    try {
      await api.deletePayrollRun(run.id);
      setConfirmDelete(false);
      await refreshWorkspace();
      toast(`Deleted payroll record for ${run.monthLabel}.`);
      navigate('/payroll/runs', { replace: true });
    } catch (err) {
      toast((err as Error).message, 'error');
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
    <div className={`space-y-5 ${selectedPayslipItem ? 'print:hidden' : ''}`}>
      <div className="no-print flex flex-wrap items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => navigate('/payroll/runs')}
          className="text-sm text-muted-foreground hover:text-foreground cursor-pointer"
        >
          ← Back to payroll runs
        </button>
        <div className="flex flex-wrap items-center gap-2">
          {run.status !== 'paid' && (
            <button
              type="button"
              onClick={() => setConfirmPay(true)}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-md bg-primary px-3.5 text-xs font-semibold text-primary-foreground hover:opacity-90 cursor-pointer"
            >
              Pay Salaries &amp; SMS Staff
            </button>
          )}
          {isCeo && run.totalPaye > 0 && run.payeStatus !== 'paid' && (
            <button
              type="button"
              onClick={() => setShowPayeModal(true)}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-md bg-emerald-700 px-3 text-xs font-medium text-white hover:bg-emerald-800 cursor-pointer"
            >
              <ShieldCheck className="size-3.5" />
              Record PAYE Paid
            </button>
          )}
          {isCeo && totalSsnitCombined > 0 && run.ssnitStatus !== 'paid' && (
            <button
              type="button"
              onClick={() => setShowSsnitModal(true)}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-md bg-blue-700 px-3 text-xs font-medium text-white hover:bg-blue-800 cursor-pointer"
            >
              <ShieldCheck className="size-3.5" />
              Pay SSNIT (18.5%)
            </button>
          )}
          <select
            value={selectedPayslipEmpId}
            onChange={(e) => setSelectedPayslipEmpId(e.target.value)}
            aria-label="View staff payslip"
            className="h-[38px] rounded-md border border-border bg-card px-2.5 text-xs font-medium text-foreground cursor-pointer"
          >
            <option value="">Employee Payslip...</option>
            {run.items.map((item) => (
              <option key={item.employeeId} value={item.employeeId}>
                {item.fullName} ({item.staffNumber})
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-md border border-border bg-card px-3 text-xs font-medium hover:bg-secondary cursor-pointer"
          >
            <Printer className="size-3.5" />
            Print Official Payroll (A4 Landscape)
          </button>
          {isAdminUser && (
            <button
              type="button"
              onClick={() => setConfirmDelete(true)}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-md border border-destructive/30 px-3 text-xs font-medium text-destructive hover:bg-destructive/10 cursor-pointer"
            >
              <Trash2 className="size-3.5" />
              Delete
            </button>
          )}
        </div>
      </div>

      <CagdPayrollSchedule
        run={run}
        business={runBiz}
        settings={workspace?.settings}
        employees={bizEmployees}
      />

      <ConfirmDialog
        open={confirmPay}
        title="Confirm Pay Salaries & Send SMS"
        tone="primary"
        message={`Pay salaries for ${run.monthLabel} (${formatMoney(run.totalNet)}) across ${run.staffCount} staff? Savings will be credited and every employee will immediately receive an SMS notifying them that salary has been paid onto their account.`}
        confirmLabel="Pay Salaries & Send SMS"
        busy={busy}
        onCancel={() => setConfirmPay(false)}
        onConfirm={() => void handlePaySalaries()}
      />

      <ConfirmDialog
        open={confirmDelete}
        title="Delete Payroll Record"
        tone="danger"
        message={`Permanently delete the ${run.monthLabel} payroll record?${run.savingsCredited ? ' Credited employee savings from this run will be reversed.' : ''}`}
        confirmLabel="Delete Payroll Record"
        busy={busy}
        onCancel={() => setConfirmDelete(false)}
        onConfirm={() => void handleDelete()}
      />

      <PayePaymentModal
        key={showPayeModal ? run.id : 'detail-closed'}
        open={showPayeModal}
        businessId={run.businessId}
        currency={runBiz?.currency || 'GHS'}
        initialRun={run}
        onClose={() => setShowPayeModal(false)}
      />

      <SsnitPaymentModal
        key={showSsnitModal ? run.id : 'detail-ssnit-closed'}
        open={showSsnitModal}
        businessId={run.businessId}
        currency={runBiz?.currency || 'GHS'}
        run={run}
        onClose={() => setShowSsnitModal(false)}
      />
    </div>

    {selectedPayslipItem && (
      <div
        className="payslip-modal-backdrop fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
        role="dialog"
        aria-modal="true"
        aria-label={`Payslip ${selectedPayslipItem.fullName}`}
        onClick={() => setSelectedPayslipEmpId('')}
      >
        <div
          className="payslip-modal-shell max-h-[92vh] w-full max-w-4xl overflow-y-auto rounded-sm border border-border bg-card p-5 shadow-xl"
          onClick={(e) => e.stopPropagation()}
        >
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3 border-b border-border pb-3 print:hidden">
            <div>
              <h2 className="text-base font-semibold text-foreground">
                Payslip · {run.monthLabel}
              </h2>
              <p className="text-xs text-muted-foreground">
                {selectedPayslipItem.fullName} ({selectedPayslipItem.staffNumber})
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-1.5 rounded-md bg-primary px-3.5 py-1.5 text-xs font-medium text-primary-foreground hover:opacity-90 cursor-pointer"
              >
                <Printer className="size-3.5" />
                Print Payslip (A4)
              </button>
              <button
                type="button"
                onClick={() => setSelectedPayslipEmpId('')}
                className="inline-flex items-center rounded-md border border-border px-3 py-1.5 text-xs font-medium text-foreground hover:bg-muted cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
          <PayslipDocument
            run={run}
            item={selectedPayslipItem}
            allRuns={workspace?.payrollRuns || []}
            attendanceRecords={workspace?.attendanceRecords || []}
            business={runBiz}
            settings={workspace?.settings}
            employee={bizEmployees.find((e) => e.id === selectedPayslipItem.employeeId)}
          />
        </div>
      </div>
    )}
    </>
  );
}

export function MyPayslipPage() {
  const { workspace, activeBusiness, user } = useApp();
  const [selectedRunId, setSelectedRunId] = useState<string>('');
  const runs = workspace?.payrollRuns || [];
  const emailLower = (user?.email || '').trim().toLowerCase();
  const nameUpper = (user?.fullName || '').trim().toUpperCase();
  const myEmps = (workspace?.employees || []).filter(
    (e) =>
      user &&
      ((e.userId && e.userId === user.id) ||
        (emailLower && (e.email || '').trim().toLowerCase() === emailLower) ||
        (nameUpper && e.fullName.trim().toUpperCase() === nameUpper))
  );
  const myEmpIds = new Set(myEmps.map((e) => e.id));
  const myStaffNos = new Set(myEmps.map((e) => e.staffNumber).filter(Boolean));
  const matchingRuns = runs.filter(
    (r) =>
      (r.status === 'approved' || r.status === 'paid') &&
      r.items.some((i) => myEmpIds.has(i.employeeId) || (i.staffNumber && myStaffNos.has(i.staffNumber)))
  );
  const activeRun =
    matchingRuns.find((r) => r.id === selectedRunId) || matchingRuns[0];
  const mySlip = activeRun?.items.find(
    (i) => myEmpIds.has(i.employeeId) || (i.staffNumber && myStaffNos.has(i.staffNumber))
  );
  const myEmp =
    myEmps.find((e) => e.id === mySlip?.employeeId) ||
    myEmps.find((e) => e.businessId === activeBusiness?.id) ||
    myEmps[0];
  const slipBiz =
    workspace?.businesses.find((b) => b.id === (activeRun?.businessId || myEmp?.businessId)) ||
    activeBusiness;

  return (
    <div className="space-y-5">
      <div className="no-print flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">My Payslip</h1>
          <p className="text-sm text-muted-foreground">Latest monthly earnings, statutory deductions, and YTD summary.</p>
        </div>
        {activeRun && mySlip && (
          <div className="flex flex-wrap items-center gap-2">
            {matchingRuns.length > 1 && (
              <select
                value={activeRun.id}
                onChange={(e) => setSelectedRunId(e.target.value)}
                aria-label="Select payslip period"
                className="h-[38px] rounded-md border border-border bg-card px-3 text-xs font-medium text-foreground"
              >
                {matchingRuns.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.monthLabel} ({r.status})
                  </option>
                ))}
              </select>
            )}
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-md bg-primary px-3.5 text-xs font-medium text-primary-foreground hover:opacity-90 cursor-pointer"
            >
              <Printer className="size-3.5" />
              Print payslip (A4)
            </button>
          </div>
        )}
      </div>

      {!mySlip || !activeRun ? (
        <div className="rounded-xl border border-border bg-card p-8 text-center text-sm text-muted-foreground">
          No payslip generated yet.
        </div>
      ) : (
        <PayslipDocument
          run={activeRun}
          item={mySlip}
          allRuns={runs}
          attendanceRecords={workspace?.attendanceRecords || []}
          business={slipBiz}
          settings={workspace?.settings}
          employee={myEmp}
        />
      )}
    </div>
  );
}

export function PayrollExtrasPage({ mode }: { mode: 'savings' | 'components' | 'loans' | 'journal' }) {
  const { workspace, activeBusiness } = useApp();
  const employees = (workspace?.employees || []).filter((e) => e.businessId === activeBusiness?.id);
  const titles = {
    savings: 'Employee Savings',
    components: 'Allowances & Deductions',
    loans: 'Staff Loans',
    journal: 'Payroll Journal',
  };

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">{titles[mode]}</h1>
        <p className="text-sm text-muted-foreground">Staff welfare, statutory deductions, and payroll ledger postings.</p>
      </div>
      {employees.length === 0 ? (
        <EmptyState
          icon={BadgeCent}
          title="No employee payroll records"
          description="Add staff to the Employees roster to view savings, allowances, loans, and journal postings."
        />
      ) : (
        <div className="rounded-xl border border-border bg-card overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-muted/50 text-xs text-muted-foreground">
              <tr>
                <th className="px-4 py-3 text-left">Staff #</th>
                <th className="px-4 py-3 text-left">Employee</th>
                <th className="px-4 py-3 text-right">Basic Salary</th>
                <th className="px-4 py-3 text-right">Allowances</th>
                <th className="px-4 py-3 text-right">Savings Balance</th>
                <th className="px-4 py-3 text-right">Loan Balance</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {employees.map((e) => (
                <tr key={e.id}>
                  <td className="px-4 py-3 font-mono text-xs">{e.staffNumber}</td>
                  <td className="px-4 py-3 font-medium">{e.fullName}</td>
                  <td className="px-4 py-3 text-right tabular-nums">{formatMoney(e.basicSalary)}</td>
                  <td className="px-4 py-3 text-right tabular-nums">{formatMoney(e.allowances)}</td>
                  <td className="px-4 py-3 text-right tabular-nums text-primary">{formatMoney(e.savingsBalance)}</td>
                  <td className="px-4 py-3 text-right tabular-nums">{formatMoney(e.loanBalance)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

export function RecruitmentAdminPage() {
  const { workspace, activeBusiness, refreshWorkspace, toast } = useApp();
  const vacancies = workspace?.vacancies || [];
  const apps = workspace?.jobApplications || [];
  const [form, setForm] = useState({ title: '', department: '', location: 'Ekumfi Essarkyir', summary: '' });
  const [deleteTarget, setDeleteTarget] = useState<Vacancy | null>(null);
  const [busy, setBusy] = useState(false);

  async function publish(e: React.FormEvent) {
    e.preventDefault();
    try {
      await api.createVacancy({ businessId: activeBusiness?.id, ...form });
      setForm({ title: '', department: '', location: 'Ekumfi Essarkyir', summary: '' });
      await refreshWorkspace();
      toast('Vacancy published to public website.');
    } catch (err) {
      toast((err as Error).message, 'error');
    }
  }

  async function togglePublish(v: Vacancy) {
    try {
      await api.updateVacancy(v.id, { published: !v.published });
      await refreshWorkspace();
      toast(v.published ? 'Vacancy unpublished.' : 'Vacancy published.');
    } catch (err) {
      toast((err as Error).message, 'error');
    }
  }

  async function confirmDeleteVacancy() {
    if (!deleteTarget) return;
    setBusy(true);
    try {
      await api.deleteVacancy(deleteTarget.id);
      setDeleteTarget(null);
      await refreshWorkspace();
      toast('Vacancy deleted.');
    } catch (err) {
      toast((err as Error).message, 'error');
    } finally {
      setBusy(false);
    }
  }

  async function updateApp(id: string, status: string) {
    try {
      await api.updateJobApplication(id, status);
      await refreshWorkspace();
      toast(`Application marked ${status}.`);
    } catch (err) {
      toast((err as Error).message, 'error');
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Recruitment</h1>
        <p className="text-sm text-muted-foreground">
          Publish open positions and review public career applications.
        </p>
      </div>

      <form onSubmit={publish} className="rounded-xl border border-border bg-card p-4 grid gap-3 sm:grid-cols-4">
        <input
          required
          placeholder="Role title"
          value={form.title}
          onChange={(e) => setForm({ ...form, title: e.target.value })}
          className="h-10 rounded-md border border-input bg-background px-3 text-sm"
        />
        <input
          placeholder="Department"
          value={form.department}
          onChange={(e) => setForm({ ...form, department: e.target.value })}
          className="h-10 rounded-md border border-input bg-background px-3 text-sm"
        />
        <input
          placeholder="Short summary"
          value={form.summary}
          onChange={(e) => setForm({ ...form, summary: e.target.value })}
          className="h-10 rounded-md border border-input bg-background px-3 text-sm"
        />
        <button
          type="submit"
          className="h-10 rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground cursor-pointer"
        >
          Publish vacancy
        </button>
      </form>

      <div className="grid gap-4 md:grid-cols-2">
        <div className="rounded-xl border border-border bg-card p-5 space-y-3">
          <h2 className="font-semibold">Vacancies ({vacancies.length})</h2>
          {vacancies.length === 0 ? (
            <EmptyState
              icon={Briefcase}
              title="No vacancies posted"
              description="Use the form above to publish open roles to the public careers portal."
            />
          ) : (
            vacancies.map((v) => (
              <div
                key={v.id}
                className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-2.5 last:border-0 text-sm"
              >
                <div>
                  <div className="font-medium flex items-center gap-2">
                    <span>{v.title}</span>
                    <StatusLabel
                      status={v.published ? 'active' : 'inactive'}
                      label={v.published ? 'Published' : 'Draft'}
                    />
                  </div>
                  <div className="text-xs text-muted-foreground">
                    {v.department} · {v.location}
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => void togglePublish(v)}
                    className="rounded-md border border-border bg-background px-2.5 py-1 text-xs font-medium hover:bg-secondary cursor-pointer"
                  >
                    {v.published ? 'Unpublish' : 'Publish'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setDeleteTarget(v)}
                    aria-label={`Delete ${v.title}`}
                    className="rounded-md p-1.5 text-muted-foreground hover:bg-destructive/10 hover:text-destructive cursor-pointer"
                  >
                    <Trash2 className="size-3.5" />
                  </button>
                </div>
              </div>
            ))
          )}
        </div>

        <div className="rounded-xl border border-border bg-card p-5 space-y-3">
          <h2 className="font-semibold">Applicant submissions ({apps.length})</h2>
          {apps.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              No applicants yet. Applications from /vacancies appear here.
            </p>
          ) : (
            apps.map((a) => (
              <div key={a.id} className="border-b border-border pb-2.5 last:border-0 text-sm space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold">{a.fullName}</span>
                  <StatusLabel status={a.status} />
                </div>
                <div className="text-xs text-muted-foreground">
                  {a.vacancyTitle} · {a.phone}
                </div>
                <div className="flex flex-wrap gap-3 pt-1">
                  <button
                    type="button"
                    onClick={() => void updateApp(a.id, 'shortlisted')}
                    className="text-xs text-primary underline cursor-pointer"
                  >
                    Shortlist
                  </button>
                  <button
                    type="button"
                    onClick={() => void updateApp(a.id, 'hired')}
                    className="text-xs text-primary underline cursor-pointer"
                  >
                    Mark hired
                  </button>
                  <button
                    type="button"
                    onClick={() => void updateApp(a.id, 'declined')}
                    className="text-xs text-destructive underline cursor-pointer"
                  >
                    Decline
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      </div>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete Vacancy?"
        message={
          deleteTarget
            ? `Remove "${deleteTarget.title}" from the careers directory?`
            : ''
        }
        confirmLabel="Delete Vacancy"
        busy={busy}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => void confirmDeleteVacancy()}
      />
    </div>
  );
}

export function ApprenticeshipAdminPage() {
  const { workspace, activeBusiness, refreshWorkspace, toast } = useApp();
  const progs = workspace?.apprenticeshipProgrammes || [];
  const apps = workspace?.apprenticeshipApplications || [];
  const [showAdd, setShowAdd] = useState(false);
  const [form, setForm] = useState({
    title: '',
    description: '',
    requirements: '',
    freeSlots: '5',
    formPrice: '50',
  });
  const [editing, setEditing] = useState<ApprenticeshipProgramme | null>(null);
  const [editForm, setEditForm] = useState({ freeSlots: '0', formPrice: '50', published: true });
  const [busy, setBusy] = useState(false);

  async function addProgramme(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      await api.createApprenticeship({
        businessId: activeBusiness?.id,
        title: form.title,
        description: form.description,
        requirements: form.requirements,
        freeSlots: Number(form.freeSlots || 0),
        formPrice: Number(form.formPrice || 0),
      });
      setShowAdd(false);
      setForm({ title: '', description: '', requirements: '', freeSlots: '5', formPrice: '50' });
      await refreshWorkspace();
      toast('Apprenticeship programme created.');
    } catch (err) {
      toast((err as Error).message, 'error');
    } finally {
      setBusy(false);
    }
  }

  function startEdit(p: ApprenticeshipProgramme) {
    setEditing(p);
    setEditForm({
      freeSlots: String(p.freeSlots),
      formPrice: String(p.formPrice),
      published: p.published,
    });
  }

  async function saveEdit(e: React.FormEvent) {
    e.preventDefault();
    if (!editing) return;
    setBusy(true);
    try {
      await api.updateApprenticeship(editing.id, {
        freeSlots: Number(editForm.freeSlots || 0),
        formPrice: Number(editForm.formPrice || 0),
        published: editForm.published,
      });
      setEditing(null);
      await refreshWorkspace();
      toast('Apprenticeship programme updated.');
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
          <h1 className="text-2xl font-semibold tracking-tight">Apprenticeship Management</h1>
          <p className="text-sm text-muted-foreground">
            Training programmes, free form quotas, and trainee applications.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowAdd((v) => !v)}
          className="inline-flex min-h-[40px] items-center gap-1.5 rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Plus className="size-4" />
          Add Programme
        </button>
      </div>

      {showAdd && (
        <form onSubmit={addProgramme} className="rounded-xl border border-border bg-card p-5 grid gap-3 sm:grid-cols-4">
          <input
            required
            placeholder="Programme title"
            value={form.title}
            onChange={(e) => setForm({ ...form, title: e.target.value })}
            className="h-10 rounded-md border border-input bg-background px-3 text-sm sm:col-span-2"
          />
          <input
            type="number"
            min="0"
            placeholder="Free slots"
            value={form.freeSlots}
            onChange={(e) => setForm({ ...form, freeSlots: e.target.value })}
            className="h-10 rounded-md border border-input bg-background px-3 text-sm tabular-nums"
          />
          <input
            type="number"
            min="0"
            placeholder="Paid form (GHS)"
            value={form.formPrice}
            onChange={(e) => setForm({ ...form, formPrice: e.target.value })}
            className="h-10 rounded-md border border-input bg-background px-3 text-sm tabular-nums"
          />
          <input
            placeholder="Short description"
            value={form.description}
            onChange={(e) => setForm({ ...form, description: e.target.value })}
            className="h-10 rounded-md border border-input bg-background px-3 text-sm sm:col-span-3"
          />
          <button
            type="submit"
            disabled={busy}
            className="h-10 rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground cursor-pointer disabled:opacity-50"
          >
            Publish Programme
          </button>
        </form>
      )}

      {editing && (
        <form onSubmit={saveEdit} className="rounded-xl border border-primary/40 bg-card p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold">Edit Programme — {editing.title}</h2>
            <button
              type="button"
              onClick={() => setEditing(null)}
              className="text-xs text-muted-foreground hover:text-foreground cursor-pointer"
            >
              Cancel
            </button>
          </div>
          <div className="grid gap-3 sm:grid-cols-4 items-end">
            <label className="block space-y-1 text-xs font-medium">
              <span>Free Slots Remaining</span>
              <input
                type="number"
                min="0"
                value={editForm.freeSlots}
                onChange={(e) => setEditForm({ ...editForm, freeSlots: e.target.value })}
                className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm tabular-nums"
              />
            </label>
            <label className="block space-y-1 text-xs font-medium">
              <span>Paid Form Fee (GHS)</span>
              <input
                type="number"
                min="0"
                value={editForm.formPrice}
                onChange={(e) => setEditForm({ ...editForm, formPrice: e.target.value })}
                className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm tabular-nums"
              />
            </label>
            <label className="flex items-center gap-2 h-10 text-sm font-medium cursor-pointer">
              <input
                type="checkbox"
                checked={editForm.published}
                onChange={(e) => setEditForm({ ...editForm, published: e.target.checked })}
              />
              <span>Published on website</span>
            </label>
            <button
              type="submit"
              disabled={busy}
              className="h-10 rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground cursor-pointer disabled:opacity-50"
            >
              Save Programme
            </button>
          </div>
        </form>
      )}

      {progs.length === 0 ? (
        <EmptyState
          icon={GraduationCap}
          title="No apprenticeship programmes"
          description="Create a training programme to publish slots and receive trainee applications."
          actionLabel="Add Programme"
          onAction={() => setShowAdd(true)}
        />
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {progs.map((p) => (
            <div key={p.id} className="rounded-xl border border-border bg-card p-5 space-y-2.5">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h2 className="text-lg font-semibold">{p.title}</h2>
                  <StatusLabel
                    status={p.published ? 'active' : 'inactive'}
                    label={p.published ? 'Published' : 'Hidden'}
                  />
                </div>
                <button
                  type="button"
                  onClick={() => startEdit(p)}
                  aria-label={`Edit ${p.title}`}
                  className="rounded-md p-1.5 text-muted-foreground hover:bg-secondary hover:text-foreground cursor-pointer"
                >
                  <Pencil className="size-4" />
                </button>
              </div>
              <p className="text-sm text-muted-foreground">{p.description}</p>
              <div className="text-xs font-semibold text-primary tabular-nums">
                {p.freeSlots} free forms remaining · Paid form: {formatMoney(p.formPrice)}
              </div>
            </div>
          ))}
        </div>
      )}

      <div className="rounded-xl border border-border bg-card p-5 space-y-3">
        <h2 className="font-semibold">Trainee Applications ({apps.length})</h2>
        {apps.length === 0 ? (
          <p className="text-sm text-muted-foreground">No trainee forms submitted yet.</p>
        ) : (
          apps.map((a) => (
            <div
              key={a.id}
              className="flex flex-wrap items-center justify-between gap-2 border-b border-border py-2 text-sm last:border-0"
            >
              <div>
                <span className="font-semibold">{a.fullName}</span> · {a.phone}
                <div className="text-xs text-muted-foreground">
                  {a.programmeTitle} · Code: <span className="font-mono">{a.accessCode}</span>
                </div>
              </div>
              <span className="text-xs text-muted-foreground">{formatDateTime(a.submittedAt)}</span>
            </div>
          ))
        )}
      </div>
    </div>
  );
}

export function UsersAccessPage() {
  const { workspace, refreshWorkspace, toast } = useApp();
  const users = workspace?.users || [];
  const businesses = workspace?.businesses || [];
  const [pendingAction, setPendingAction] = useState<{
    kind: 'toggle_active' | 'promote_ceo';
    userId: string;
    fullName: string;
    nextActive?: boolean;
  } | null>(null);
  const [busy, setBusy] = useState(false);

  async function updateRole(id: string, fullName: string, role: UserRoleCode) {
    if (role === 'ceo') {
      setPendingAction({ kind: 'promote_ceo', userId: id, fullName });
      return;
    }
    try {
      await api.updateUserAccess(id, { role });
      await refreshWorkspace();
      toast('User role updated.');
    } catch (err) {
      toast((err as Error).message, 'error');
    }
  }

  async function updateBusinessAssignment(id: string, businessId: string) {
    try {
      await api.updateUserAccess(id, { businessId: businessId || null });
      await refreshWorkspace();
      toast('Business assignment updated.');
    } catch (err) {
      toast((err as Error).message, 'error');
    }
  }

  async function confirmPendingAction() {
    if (!pendingAction) return;
    setBusy(true);
    try {
      if (pendingAction.kind === 'promote_ceo') {
        await api.updateUserAccess(pendingAction.userId, { role: 'ceo' });
        toast(`${pendingAction.fullName} promoted to CEO / Administrator.`);
      } else {
        await api.updateUserAccess(pendingAction.userId, { active: pendingAction.nextActive });
        toast(pendingAction.nextActive ? 'User activated.' : 'User suspended.');
      }
      setPendingAction(null);
      await refreshWorkspace();
    } catch (err) {
      toast((err as Error).message, 'error');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight flex items-center gap-2">
          <Users className="size-6 text-primary" />
          People &amp; Access
        </h1>
        <p className="text-sm text-muted-foreground">
          Manage staff accounts, roles, and business assignments.
        </p>
      </div>
      <div className="rounded-xl border border-border bg-card overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="bg-muted/50 text-xs text-muted-foreground">
            <tr>
              <th className="px-4 py-3 text-left">Name</th>
              <th className="px-4 py-3 text-left">Email</th>
              <th className="px-4 py-3 text-left">Role</th>
              <th className="px-4 py-3 text-left">Business</th>
              <th className="px-4 py-3 text-left">Status</th>
              <th className="px-4 py-3 text-right">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {users.map((u) => (
              <tr key={u.id}>
                <td className="px-4 py-3 font-semibold">{u.fullName}</td>
                <td className="px-4 py-3 text-muted-foreground">{u.email}</td>
                <td className="px-4 py-3">
                  <select
                    aria-label={`Role for ${u.fullName}`}
                    value={u.role}
                    onChange={(e) => void updateRole(u.id, u.fullName, e.target.value as UserRoleCode)}
                    className="h-9 rounded-md border border-input bg-background px-2 text-xs"
                  >
                    {Object.entries(ROLE_LABELS).map(([k, label]) => (
                      <option key={k} value={k}>
                        {label}
                      </option>
                    ))}
                  </select>
                </td>
                <td className="px-4 py-3">
                  <select
                    aria-label={`Business assignment for ${u.fullName}`}
                    value={u.businessId || ''}
                    onChange={(e) => void updateBusinessAssignment(u.id, e.target.value)}
                    className="h-9 rounded-md border border-input bg-background px-2 text-xs"
                  >
                    <option value="">All businesses</option>
                    {businesses.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.name}
                      </option>
                    ))}
                  </select>
                </td>
                <td className="px-4 py-3">
                  <StatusLabel
                    status={u.active ? 'active' : 'suspended'}
                    label={u.active ? 'Active' : 'Suspended'}
                  />
                </td>
                <td className="px-4 py-3 text-right whitespace-nowrap">
                  <button
                    type="button"
                    onClick={() =>
                      setPendingAction({
                        kind: 'toggle_active',
                        userId: u.id,
                        fullName: u.fullName,
                        nextActive: !u.active,
                      })
                    }
                    className={`text-xs font-medium underline cursor-pointer ${
                      u.active ? 'text-destructive' : 'text-primary'
                    }`}
                  >
                    {u.active ? 'Suspend' : 'Activate'}
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <ConfirmDialog
        open={Boolean(pendingAction)}
        title={
          pendingAction?.kind === 'promote_ceo'
            ? 'Grant CEO / Administrator Privileges?'
            : pendingAction?.nextActive
            ? 'Reactivate User Account?'
            : 'Suspend User Account?'
        }
        tone={pendingAction?.kind === 'toggle_active' && !pendingAction.nextActive ? 'danger' : 'primary'}
        message={
          pendingAction?.kind === 'promote_ceo'
            ? `Promote ${pendingAction.fullName} to CEO / Administrator with full cross-subsidiary, payroll, and backup privileges?`
            : pendingAction?.nextActive
            ? `Restore portal login access for ${pendingAction?.fullName}?`
            : `Suspend ${pendingAction?.fullName}? They will immediately lose portal login access until reactivated.`
        }
        confirmLabel={
          pendingAction?.kind === 'promote_ceo'
            ? 'Promote to CEO'
            : pendingAction?.nextActive
            ? 'Activate User'
            : 'Suspend User'
        }
        busy={busy}
        onCancel={() => setPendingAction(null)}
        onConfirm={() => void confirmPendingAction()}
      />
    </div>
  );
}

async function resizeGlobalLogoToPng(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read logo file.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () =>
        reject(new Error('Unsupported image format. Please upload a PNG, JPG, or WebP logo.'));
      img.onload = () => {
        const size = 512;
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Could not process logo image.'));
          return;
        }
        ctx.clearRect(0, 0, size, size);
        const scale = Math.min(size / img.width, size / img.height);
        const drawW = Math.max(1, Math.round(img.width * scale));
        const drawH = Math.max(1, Math.round(img.height * scale));
        const dx = Math.round((size - drawW) / 2);
        const dy = Math.round((size - drawH) / 2);
        ctx.drawImage(img, dx, dy, drawW, drawH);
        resolve(canvas.toDataURL('image/png'));
      };
      img.src = String(reader.result || '');
    };
    reader.readAsDataURL(file);
  });
}

export function GlobalSettingsPage() {
  const { workspace, publicSite, user, refreshWorkspace, refreshPublic, toast } = useApp();
  const s = workspace?.settings;
  const isCeo = user?.role === 'ceo';
  const [form, setForm] = useState({
    groupName: s?.groupName || "G'GAP Multi-System",
    tagline: s?.tagline || 'Connected businesses. Shared purpose. Built in Ghana.',
    heroEyebrow: s?.heroEyebrow || "Welcome to G'GAP",
    heroIntro: s?.heroIntro || '',
    sharedPurpose: s?.sharedPurpose || 'Customer satisfaction. Our priority.',
    footerText: s?.footerText || 'Connected businesses. Shared purpose. Built in Ghana.',
    phone: s?.phone || '0556804408',
    email: s?.email || 'godsentbuz@gmail.com',
    address: s?.address || 'Ekumfi Essarkyir, Central Region, Ghana',
    ghanaPostGps: s?.ghanaPostGps || 'CF-1003-1003',
    logoUrl: s?.logoUrl || '',
    signatureUrl: s?.signatureUrl || '',
    stampUrl: s?.stampUrl || '',
    signatoryName: s?.signatoryName || '',
    signatoryTitle: s?.signatoryTitle || '',
  });
  const [websiteDraft, setWebsiteDraft] = useState<WebsiteContentConfig>(() =>
    mergeWebsiteContent(s?.website)
  );
  const [savingSettings, setSavingSettings] = useState(false);
  const [logoBusy, setLogoBusy] = useState(false);
  const logoInputRef = useRef<HTMLInputElement>(null);
  const [backupBusy, setBackupBusy] = useState(false);
  const [restoreCandidate, setRestoreCandidate] = useState<Record<string, unknown> | null>(null);
  const [restoreFileName, setRestoreFileName] = useState('');
  const [restorePassword, setRestorePassword] = useState('');
  const [announcementsOpen, setAnnouncementsOpen] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!s) return;
    setForm({
      groupName: s.groupName || "G'GAP Multi-System",
      tagline: s.tagline || 'Connected businesses. Shared purpose. Built in Ghana.',
      heroEyebrow: s.heroEyebrow || "Welcome to G'GAP",
      heroIntro: s.heroIntro || '',
      sharedPurpose: s.sharedPurpose || 'Customer satisfaction. Our priority.',
      footerText: s.footerText || 'Connected businesses. Shared purpose. Built in Ghana.',
      phone: s.phone || '0556804408',
      email: s.email || 'godsentbuz@gmail.com',
      address: s.address || 'Ekumfi Essarkyir, Central Region, Ghana',
      ghanaPostGps: s.ghanaPostGps || 'CF-1003-1003',
      logoUrl: s.logoUrl || '',
      signatureUrl: s.signatureUrl || '',
      stampUrl: s.stampUrl || '',
      signatoryName: s.signatoryName || '',
      signatoryTitle: s.signatoryTitle || '',
    });
    setWebsiteDraft(mergeWebsiteContent(s.website));
  }, [s]);

  async function handleGlobalLogoFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!/^image\/(png|jpeg|jpg|webp)$/i.test(file.type)) {
      toast('Please upload a PNG, JPG, or WebP logo image.', 'error');
      e.target.value = '';
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      toast('Logo file must be 10MB or smaller.', 'error');
      e.target.value = '';
      return;
    }
    setLogoBusy(true);
    try {
      const pngDataUrl = await resizeGlobalLogoToPng(file);
      setForm((prev) => ({ ...prev, logoUrl: pngDataUrl }));
      toast('Logo ready — click Save Settings below to apply it everywhere.');
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Failed to process logo.', 'error');
    } finally {
      setLogoBusy(false);
      if (logoInputRef.current) logoInputRef.current.value = '';
    }
  }

  async function persistAllSettings(overrideWebsite?: WebsiteContentConfig) {
    setSavingSettings(true);
    try {
      await api.updateGlobalSettings({
        ...form,
        website: overrideWebsite || websiteDraft,
      });
      await Promise.all([refreshWorkspace(), refreshPublic()]);
      toast('Website content and global settings published.');
    } catch (err) {
      toast((err as Error).message, 'error');
    } finally {
      setSavingSettings(false);
    }
  }

  async function handleSaveBoardMembers(members: BoardMember[]) {
    try {
      await api.saveBoardMembers(members);
      await Promise.all([refreshWorkspace(), refreshPublic()]);
    } catch (err) {
      toast((err as Error).message, 'error');
      throw err;
    }
  }

  async function save(e: React.FormEvent) {
    e.preventDefault();
    await persistAllSettings();
  }

  async function handleDownloadBackup() {
    setBackupBusy(true);
    try {
      const snapshot = await api.downloadBackup();
      const blob = new Blob([JSON.stringify(snapshot, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `ggap-backup-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      toast('Full workspace JSON backup downloaded.');
    } catch (err) {
      toast((err as Error).message, 'error');
    } finally {
      setBackupBusy(false);
    }
  }

  async function handleFileSelected(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as Record<string, unknown>;
      setRestoreFileName(file.name);
      setRestorePassword('');
      setRestoreCandidate(parsed);
    } catch {
      toast('Selected file is not valid JSON.', 'error');
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  }

  async function confirmRestore() {
    if (!restoreCandidate) return;
    if (!restorePassword.trim()) {
      toast('Enter your CEO password to authorize workspace restore.', 'error');
      return;
    }
    setBackupBusy(true);
    try {
      const res = await api.restoreBackup(restoreCandidate, restorePassword);
      setRestoreCandidate(null);
      setRestoreFileName('');
      setRestorePassword('');
      await Promise.all([refreshWorkspace(), refreshPublic()]);
      toast(`Workspace restored (${res.businesses} businesses).`);
    } catch (err) {
      toast((err as Error).message, 'error');
    } finally {
      setBackupBusy(false);
    }
  }

  const boardMembers = workspace?.boardMembers ?? publicSite?.boardMembers ?? [];

  return (
    <div className="max-w-5xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Website &amp; Global Settings</h1>
          <p className="text-sm text-muted-foreground">
            Manage group branding, contact details, front page hero, and every public website tab.
          </p>
        </div>
        <a
          href="/"
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex h-10 items-center gap-2 rounded-md border border-border bg-card px-4 text-xs font-semibold text-foreground hover:bg-secondary whitespace-nowrap shrink-0"
        >
          Open Public Website ↗
        </a>
      </div>

      {!isCeo && (
        <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-xs text-amber-800 dark:text-amber-200">
          Read-only view: Only the CEO / Administrator can publish website or global brand updates.
        </div>
      )}

      {isCeo && (
        <div className="rounded-xl border border-border bg-card p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3 min-w-0">
            <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-primary text-primary-foreground">
              <Megaphone className="size-4" />
            </span>
            <div className="min-w-0 space-y-0.5">
              <h2 className="text-sm font-semibold text-foreground">
                CEO Screen Announcements ({(workspace?.announcements?.items || []).filter((a) => a.active).length} active)
              </h2>
              <p className="text-xs text-muted-foreground">
                Update the scrolling ticker shown below the top bar across every screen of the application.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setAnnouncementsOpen(true)}
            className="inline-flex h-9 items-center gap-1.5 rounded-md bg-primary px-4 text-xs font-semibold text-primary-foreground hover:opacity-90 cursor-pointer whitespace-nowrap shrink-0"
          >
            <Pencil className="size-3.5" />
            Manage Announcements
          </button>
          <AnnouncementsManagerModal
            open={announcementsOpen}
            onClose={() => setAnnouncementsOpen(false)}
          />
        </div>
      )}

      <form onSubmit={save} className="rounded-xl border border-border bg-card p-6 space-y-5">
        <div className="border-b border-border pb-3">
          <h2 className="text-base font-semibold">Group Identity, Logo &amp; Header / Footer Details</h2>
          <p className="text-xs text-muted-foreground">
            Displayed across the website header, contact bar, footer, and installable app shortcuts.
          </p>
        </div>

        {/* Global App Logo */}
        <div className="rounded-lg border border-border bg-muted/25 p-4 flex flex-col sm:flex-row items-start sm:items-center gap-4">
          <div className="size-20 shrink-0 rounded-xl border border-border bg-white p-1.5 flex items-center justify-center overflow-hidden shadow-xs">
            {form.logoUrl ? (
              <img
                src={form.logoUrl}
                alt={`${form.groupName || "G'GAP"} global logo`}
                className="size-full object-contain rounded-lg"
              />
            ) : (
              <span className="flex size-full items-center justify-center rounded-lg bg-primary text-2xl font-bold text-[#c8f542]">
                G
              </span>
            )}
          </div>
          <div className="space-y-2 min-w-0 flex-1">
            <div>
              <p className="text-sm font-semibold text-foreground">Global Application Logo</p>
              <p className="text-xs text-muted-foreground mt-0.5 leading-relaxed">
                Used as the browser title bar icon, public website header logo, and app shortcut icon (512×512 PNG).
              </p>
            </div>
            <input
              ref={logoInputRef}
              type="file"
              accept="image/png,image/jpeg,image/webp"
              disabled={logoBusy || !isCeo}
              onChange={(e) => void handleGlobalLogoFile(e)}
              className="hidden"
            />
            {isCeo && (
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={logoBusy}
                  onClick={() => logoInputRef.current?.click()}
                  className="inline-flex h-9 items-center gap-1.5 rounded-md border border-border bg-card px-3.5 text-xs font-semibold text-foreground hover:bg-secondary cursor-pointer disabled:opacity-60"
                >
                  <Upload className="size-3.5" />
                  {logoBusy ? 'Processing logo…' : form.logoUrl ? 'Change logo' : 'Upload logo'}
                </button>
                {form.logoUrl && (
                  <button
                    type="button"
                    onClick={() => setForm((prev) => ({ ...prev, logoUrl: '' }))}
                    className="inline-flex h-9 items-center gap-1 rounded-md px-2.5 text-xs font-medium text-destructive hover:bg-destructive/10 cursor-pointer"
                  >
                    <Trash2 className="size-3.5" />
                    Remove
                  </button>
                )}
              </div>
            )}
          </div>
        </div>

        <OfficialSignatureStampSection
          signatureUrl={form.signatureUrl}
          stampUrl={form.stampUrl}
          signatoryName={form.signatoryName}
          signatoryTitle={form.signatoryTitle}
          canEdit={isCeo}
          scopeLabel="all businesses (default fallback)"
          onChange={(patch) => setForm((prev) => ({ ...prev, ...patch }))}
          onError={(msg) => toast(msg, 'error')}
        />

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <label className="block space-y-1 text-sm">
            <span className="font-medium">Group Name</span>
            <input
              disabled={!isCeo}
              value={form.groupName}
              onChange={(e) => setForm({ ...form, groupName: e.target.value })}
              className="h-10 w-full rounded-md border border-input bg-background px-3 disabled:opacity-60"
            />
          </label>
          <label className="block space-y-1 text-sm">
            <span className="font-medium">Brand Tagline</span>
            <input
              disabled={!isCeo}
              value={form.tagline}
              onChange={(e) => setForm({ ...form, tagline: e.target.value })}
              className="h-10 w-full rounded-md border border-input bg-background px-3 disabled:opacity-60"
            />
          </label>
          <label className="block space-y-1 text-sm">
            <span className="font-medium">Footer Statement</span>
            <input
              disabled={!isCeo}
              value={form.footerText}
              onChange={(e) => setForm({ ...form, footerText: e.target.value })}
              className="h-10 w-full rounded-md border border-input bg-background px-3 disabled:opacity-60"
            />
          </label>
          <label className="block space-y-1 text-sm">
            <span className="font-medium">Primary Phone / WhatsApp</span>
            <input
              disabled={!isCeo}
              value={form.phone}
              onChange={(e) => setForm({ ...form, phone: e.target.value })}
              className="h-10 w-full rounded-md border border-input bg-background px-3 disabled:opacity-60"
            />
          </label>
          <label className="block space-y-1 text-sm">
            <span className="font-medium">Official Email</span>
            <input
              disabled={!isCeo}
              value={form.email}
              onChange={(e) => setForm({ ...form, email: e.target.value })}
              className="h-10 w-full rounded-md border border-input bg-background px-3 disabled:opacity-60"
            />
          </label>
          <label className="block space-y-1 text-sm">
            <span className="font-medium">Ghana Post GPS</span>
            <input
              disabled={!isCeo}
              value={form.ghanaPostGps}
              onChange={(e) => setForm({ ...form, ghanaPostGps: e.target.value })}
              className="h-10 w-full rounded-md border border-input bg-background px-3 font-mono disabled:opacity-60"
            />
          </label>
        </div>
        <label className="block space-y-1 text-sm">
          <span className="font-medium">Headquarters Physical Address</span>
          <input
            disabled={!isCeo}
            value={form.address}
            onChange={(e) => setForm({ ...form, address: e.target.value })}
            className="h-10 w-full rounded-md border border-input bg-background px-3 disabled:opacity-60"
          />
        </label>

        {isCeo && (
          <div className="flex justify-end">
            <button
              type="submit"
              disabled={savingSettings}
              className="min-h-[40px] rounded-md bg-primary px-5 text-sm font-medium text-primary-foreground cursor-pointer disabled:opacity-50"
            >
              {savingSettings ? 'Saving…' : 'Save branding & contact'}
            </button>
          </div>
        )}
      </form>

      <WebsiteEditorPanel
        website={websiteDraft}
        settings={form}
        boardMembers={boardMembers}
        canEdit={isCeo}
        onChangeWebsite={setWebsiteDraft}
        onChangeCoreSettings={(patch) => setForm((prev) => ({ ...prev, ...patch }))}
        onSaveSettings={persistAllSettings}
        onSaveBoardMembers={handleSaveBoardMembers}
        saving={savingSettings}
        toast={toast}
      />

      {isCeo && (
        <div className="rounded-xl border border-border bg-card p-6 space-y-4">
          <div className="flex items-start gap-3">
            <ShieldCheck className="size-5 text-primary mt-0.5 shrink-0" />
            <div>
              <h2 className="text-base font-semibold">Workspace Backup &amp; Restore (CEO Only)</h2>
              <p className="text-xs text-muted-foreground">
                Export an offline JSON snapshot of all businesses, accounts, ledgers, staff, and invoices, or restore from a saved snapshot.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              disabled={backupBusy}
              onClick={() => void handleDownloadBackup()}
              className="inline-flex min-h-[40px] items-center gap-2 rounded-md border border-border bg-background px-4 text-sm font-medium hover:bg-secondary whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
            >
              <Download className="size-4" />
              Download JSON Backup
            </button>

            <label className="inline-flex min-h-[40px] items-center gap-2 rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground hover:bg-primary/90 whitespace-nowrap shrink-0 cursor-pointer">
              <Upload className="size-4" />
              <span>Restore from JSON File</span>
              <input
                ref={fileInputRef}
                type="file"
                accept=".json,application/json"
                onChange={(e) => void handleFileSelected(e)}
                className="sr-only"
              />
            </label>

            <a
              href="/admin/data-restore"
              className="inline-flex min-h-[40px] items-center gap-2 rounded-md border border-destructive/40 bg-destructive/5 px-4 text-sm font-medium text-destructive hover:bg-destructive/10 whitespace-nowrap shrink-0"
            >
              Open Data Reset &amp; Old-System Restore →
            </a>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(restoreCandidate)}
        title="Restore Full Workspace Backup?"
        message={`Restore workspace state from "${restoreFileName}"? This overwrites current live businesses, ledgers, invoices, and user accounts with the snapshot contents.`}
        confirmLabel="Restore Snapshot"
        busy={backupBusy}
        onCancel={() => {
          setRestoreCandidate(null);
          setRestoreFileName('');
          setRestorePassword('');
        }}
        onConfirm={() => void confirmRestore()}
      >
        <label className="block space-y-1.5 text-sm">
          <span className="font-medium text-foreground">Confirm CEO Password</span>
          <input
            type="password"
            autoComplete="current-password"
            value={restorePassword}
            onChange={(e) => setRestorePassword(e.target.value)}
            placeholder="Enter your CEO password"
            className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
          />
        </label>
      </ConfirmDialog>
    </div>
  );
}

export function ProfilePage() {
  const { user, navigate, refreshWorkspace, toast } = useApp();
  const avatarInputRef = useRef<HTMLInputElement | null>(null);
  const [form, setForm] = useState({
    fullName: user?.fullName || '',
    phone: user?.phone || '',
    region: user?.region || 'Central',
    district: user?.district || 'Ekumfi',
    ghanaPostGps: user?.ghanaPostGps || '',
    payoutMethod: user?.payoutMethod || 'momo',
    momoNetwork: user?.momoNetwork || 'MTN',
    momoNumber: user?.momoNumber || '',
    bankName: user?.bankName || '',
    bankAccount: user?.bankAccount || '',
    avatarUrl: user?.avatarUrl || '',
    newPassword: '',
  });
  const [saving, setSaving] = useState(false);
  const [uploadingAvatar, setUploadingAvatar] = useState(false);

  async function handleAvatarSelect(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setUploadingAvatar(true);
    try {
      const dataUrl = await compressImageToAvatarDataUrl(file, 400, 0.85);
      setForm((f) => ({ ...f, avatarUrl: dataUrl }));
      await api.updateProfile({ avatarUrl: dataUrl });
      await refreshWorkspace();
      toast('Profile picture updated.');
    } catch (err) {
      toast((err as Error).message, 'error');
    } finally {
      setUploadingAvatar(false);
    }
  }

  async function handleAvatarRemove() {
    setUploadingAvatar(true);
    try {
      setForm((f) => ({ ...f, avatarUrl: '' }));
      await api.updateProfile({ avatarUrl: '' });
      await refreshWorkspace();
      toast('Profile picture removed.');
    } catch (err) {
      toast((err as Error).message, 'error');
    } finally {
      setUploadingAvatar(false);
    }
  }

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      await api.updateProfile(form);
      setForm((f) => ({ ...f, newPassword: '' }));
      await refreshWorkspace();
      toast('Profile updated.');
    } catch (err) {
      toast((err as Error).message, 'error');
    } finally {
      setSaving(false);
    }
  }

  const initials = (form.fullName || user?.fullName || user?.email || 'U')
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() || '')
    .join('');

  return (
    <div className="max-w-2xl space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">My Profile</h1>
          <p className="text-sm text-muted-foreground">
            {user?.email} · {user ? ROLE_LABELS[user.role] : ''}
          </p>
        </div>
        <button
          type="button"
          onClick={() => navigate('/onboarding')}
          className="inline-flex h-9 items-center gap-1.5 rounded-md border border-border bg-card px-3.5 text-xs font-semibold text-foreground hover:bg-muted whitespace-nowrap shrink-0 cursor-pointer"
        >
          Complete / Edit Employee File
        </button>
      </div>
      <form onSubmit={save} className="rounded-xl border border-border bg-card p-6 space-y-5">
        {/* Profile Picture */}
        <div className="flex flex-wrap items-center gap-4 border-b border-border pb-5">
          {form.avatarUrl ? (
            <img
              src={form.avatarUrl}
              alt={form.fullName || 'Profile picture'}
              className="size-20 shrink-0 rounded-full border-2 border-primary/40 object-cover shadow-xs"
            />
          ) : (
            <div className="flex size-20 shrink-0 items-center justify-center rounded-full border-2 border-border bg-primary/10 text-xl font-bold text-primary">
              {initials || 'U'}
            </div>
          )}
          <div className="min-w-0 flex-1 space-y-1.5">
            <h2 className="text-sm font-semibold text-foreground">Profile picture</h2>
            <p className="text-xs text-muted-foreground">
              Upload a JPG, PNG, or WEBP photo. Newly hired applicants automatically use their uploaded passport photo.
            </p>
            <div className="flex flex-wrap items-center gap-2 pt-1">
              <input
                ref={avatarInputRef}
                type="file"
                accept="image/png,image/jpeg,image/webp"
                onChange={(e) => void handleAvatarSelect(e)}
                className="hidden"
              />
              <button
                type="button"
                disabled={uploadingAvatar}
                onClick={() => avatarInputRef.current?.click()}
                className="inline-flex h-8 items-center gap-1.5 rounded-md border border-border bg-background px-3 text-xs font-medium text-foreground hover:bg-secondary disabled:opacity-50 cursor-pointer"
              >
                <Upload className="size-3.5" />
                {uploadingAvatar ? 'Uploading…' : form.avatarUrl ? 'Change photo' : 'Upload photo'}
              </button>
              {form.avatarUrl && (
                <button
                  type="button"
                  disabled={uploadingAvatar}
                  onClick={() => void handleAvatarRemove()}
                  className="inline-flex h-8 items-center gap-1.5 rounded-md border border-destructive/30 px-3 text-xs font-medium text-destructive hover:bg-destructive/10 disabled:opacity-50 cursor-pointer"
                >
                  <Trash2 className="size-3.5" />
                  Remove
                </button>
              )}
            </div>
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <label className="block space-y-1 text-sm">
            <span className="font-medium">Full name</span>
            <input
              value={form.fullName}
              onChange={(e) => setForm({ ...form, fullName: e.target.value })}
              className="h-10 w-full rounded-md border border-input bg-background px-3"
            />
          </label>
          <label className="block space-y-1 text-sm">
            <span className="font-medium">Phone</span>
            <input
              value={form.phone}
              onChange={(e) => setForm({ ...form, phone: e.target.value })}
              className="h-10 w-full rounded-md border border-input bg-background px-3"
            />
          </label>
          <label className="block space-y-1 text-sm">
            <span className="font-medium">Region</span>
            <input
              value={form.region}
              onChange={(e) => setForm({ ...form, region: e.target.value })}
              className="h-10 w-full rounded-md border border-input bg-background px-3"
            />
          </label>
          <label className="block space-y-1 text-sm">
            <span className="font-medium">Ghana Post GPS</span>
            <input
              value={form.ghanaPostGps}
              onChange={(e) => setForm({ ...form, ghanaPostGps: e.target.value })}
              className="h-10 w-full rounded-md border border-input bg-background px-3 font-mono"
            />
          </label>
        </div>

        <div className="border-t border-border pt-4 grid gap-4 sm:grid-cols-3">
          <label className="block space-y-1 text-sm">
            <span className="font-medium">Payout method</span>
            <select
              value={form.payoutMethod}
              onChange={(e) => setForm({ ...form, payoutMethod: e.target.value as 'momo' | 'bank' })}
              className="h-10 w-full rounded-md border border-input bg-background px-3"
            >
              <option value="momo">Mobile Money</option>
              <option value="bank">Bank Account</option>
            </select>
          </label>
          <label className="block space-y-1 text-sm">
            <span className="font-medium">MoMo Network</span>
            <input
              value={form.momoNetwork}
              onChange={(e) => setForm({ ...form, momoNetwork: e.target.value })}
              className="h-10 w-full rounded-md border border-input bg-background px-3"
            />
          </label>
          <label className="block space-y-1 text-sm">
            <span className="font-medium">MoMo Number</span>
            <input
              value={form.momoNumber}
              onChange={(e) => setForm({ ...form, momoNumber: e.target.value })}
              className="h-10 w-full rounded-md border border-input bg-background px-3 font-mono"
            />
          </label>
        </div>

        <div className="border-t border-border pt-4 grid gap-4 sm:grid-cols-2">
          <label className="block space-y-1 text-sm">
            <span className="font-medium">Bank Name</span>
            <input
              value={form.bankName}
              onChange={(e) => setForm({ ...form, bankName: e.target.value })}
              className="h-10 w-full rounded-md border border-input bg-background px-3"
            />
          </label>
          <label className="block space-y-1 text-sm">
            <span className="font-medium">Bank Account Number</span>
            <input
              value={form.bankAccount}
              onChange={(e) => setForm({ ...form, bankAccount: e.target.value })}
              className="h-10 w-full rounded-md border border-input bg-background px-3 font-mono"
            />
          </label>
        </div>

        <label className="block space-y-1 text-sm border-t border-border pt-4">
          <span className="font-medium">New password (optional)</span>
          <input
            type="password"
            placeholder="Leave blank to keep current password"
            value={form.newPassword}
            onChange={(e) => setForm({ ...form, newPassword: e.target.value })}
            className="h-10 w-full rounded-md border border-input bg-background px-3"
          />
        </label>

        <button
          type="submit"
          disabled={saving}
          className="min-h-[40px] rounded-md bg-primary px-5 text-sm font-medium text-primary-foreground cursor-pointer"
        >
          {saving ? 'Saving...' : 'Save profile'}
        </button>
      </form>
    </div>
  );
}
