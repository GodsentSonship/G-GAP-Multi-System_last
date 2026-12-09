import React, { useMemo, useState } from 'react';
import {
  Coins,
  FileText,
  HandCoins,
  Landmark,
  Pencil,
  Plus,
  Printer,
  SlidersHorizontal,
  Trash2,
  User,
  X,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { api } from '../lib/api';
import { formatMoney } from '../lib/format';
import type { Business, Employee, PayItem, PayrollRun, StaffLoan } from '../types/ggap';
import { ConfirmDialog } from './UiPrimitives';
import { PayslipDocument } from './PayslipDocument';

function formatCedi(amount: number, currency?: string): string {
  const value = Number(amount || 0);
  if (currency && currency.toUpperCase() !== 'GHS') {
    return formatMoney(value, currency);
  }
  return `GH₵${value.toLocaleString('en-GH', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function findMyEmployees(
  employees: Employee[],
  user: { id: string; email?: string; fullName?: string } | null
): Employee[] {
  if (!user) return [];
  const emailLower = (user.email || '').trim().toLowerCase();
  const nameUpper = (user.fullName || '').trim().toUpperCase();
  return employees.filter(
    (e) =>
      (e.userId && e.userId === user.id) ||
      (emailLower && (e.email || '').trim().toLowerCase() === emailLower) ||
      (nameUpper && e.fullName.trim().toUpperCase() === nameUpper)
  );
}

function findMyEmployee(
  employees: Employee[],
  user: { id: string; email?: string; fullName?: string } | null
): Employee | undefined {
  return findMyEmployees(employees, user)[0];
}

function formatEmploymentType(type: Employee['employmentType']): string {
  if (type === 'part_time') return 'Part time';
  if (type === 'apprentice') return 'Apprentice';
  return 'Full time';
}

function ModalShell({
  title,
  subtitle,
  onClose,
  children,
  maxWidth = 'max-w-lg',
}: {
  title: string;
  subtitle?: string;
  onClose: () => void;
  children: React.ReactNode;
  maxWidth?: string;
}) {
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4"
      role="dialog"
      aria-modal="true"
      aria-label={title}
      onClick={onClose}
    >
      <div
        className={`w-full ${maxWidth} max-h-[90vh] overflow-y-auto rounded-xs border border-border bg-card p-6 shadow-xl`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-4 flex items-start justify-between gap-4 border-b border-border pb-3">
          <div>
            <h2 className="text-lg font-semibold text-foreground">{title}</h2>
            {subtitle && <p className="mt-0.5 text-xs text-muted-foreground">{subtitle}</p>}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-xs p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
            aria-label="Close dialog"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

interface PayslipEntry {
  run: PayrollRun;
  item: PayrollRun['items'][number];
  business?: Business;
  employee?: Employee;
}

function MyPayslipsCard() {
  const { workspace, activeBusiness, user } = useApp();
  const bizId = activeBusiness?.id || '';
  const currency = activeBusiness?.currency;
  const [printingSlip, setPrintingSlip] = useState<PayslipEntry | null>(null);

  const myPayslips = useMemo<PayslipEntry[]>(() => {
    if (!user || !workspace) return [];
    const allMyEmployees = findMyEmployees(workspace.employees || [], user);
    if (allMyEmployees.length === 0) return [];
    const myEmpIds = new Set(allMyEmployees.map((e) => e.id));
    const myStaffNos = new Set(allMyEmployees.map((e) => e.staffNumber).filter(Boolean));
    const bizMap = new Map((workspace.businesses || []).map((b) => [b.id, b]));

    const runs = (workspace.payrollRuns || []).filter(
      (r) => r.status === 'approved' || r.status === 'paid'
    );

    const rows: PayslipEntry[] = [];
    for (const run of runs) {
      const item = run.items.find(
        (i) => myEmpIds.has(i.employeeId) || (i.staffNumber && myStaffNos.has(i.staffNumber))
      );
      if (item) {
        const slipBiz = bizMap.get(run.businessId);
        const emp =
          allMyEmployees.find((e) => e.id === item.employeeId) ||
          allMyEmployees.find((e) => e.businessId === run.businessId) ||
          allMyEmployees[0];
        rows.push({
          run,
          item,
          business: slipBiz,
          employee: emp,
        });
      }
    }
    rows.sort((a, b) => {
      if (a.run.businessId === bizId && b.run.businessId !== bizId) return -1;
      if (b.run.businessId === bizId && a.run.businessId !== bizId) return 1;
      return b.run.runDate.localeCompare(a.run.runDate);
    });
    return rows;
  }, [workspace, bizId, user]);

  return (
    <>
      <div
        className={`rounded-xs border border-border bg-card p-6 ${
          printingSlip ? 'print:hidden' : ''
        }`}
      >
        <h2 className="text-base font-semibold text-foreground">My payslips</h2>

        <div className="mt-5 overflow-x-auto">
          <table className="w-full min-w-[680px] border-collapse text-sm">
            <thead>
              <tr className="border-b border-border text-left text-[13px] font-medium text-muted-foreground">
                <th className="pb-3 pr-4 font-medium">Period</th>
                <th className="pb-3 px-4 font-medium">Gross</th>
                <th className="pb-3 px-4 font-medium">SSNIT</th>
                <th className="pb-3 px-4 font-medium">PAYE</th>
                <th className="pb-3 px-4 font-medium">Employee savings</th>
                <th className="pb-3 px-4 font-medium">Other</th>
                <th className="pb-3 pl-4 text-right font-medium">Net pay</th>
                {myPayslips.length > 0 && <th className="pb-3 pl-3 text-right font-medium" />}
              </tr>
            </thead>
            <tbody>
              {myPayslips.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-8 text-center text-sm text-muted-foreground">
                    No approved or paid payslips yet.
                  </td>
                </tr>
              ) : (
                myPayslips.map((entry) => {
                  const slipCur = entry.business?.currency || currency;
                  const slipBizName = entry.business?.name || activeBusiness?.name || "G'GAP";
                  return (
                    <tr key={entry.run.id} className="border-b border-border/70 last:border-b-0">
                      <td className="py-3.5 pr-4 font-medium text-foreground">
                        <span>{entry.run.monthLabel}</span>
                        <span className="ml-2 inline-block rounded-xs bg-muted px-1.5 py-0.5 text-[11px] capitalize text-muted-foreground">
                          {entry.run.status}
                        </span>
                        {entry.run.businessId !== bizId && (
                          <span className="block text-[11px] font-normal text-muted-foreground">
                            {slipBizName}
                          </span>
                        )}
                      </td>
                      <td className="py-3.5 px-4 tabular-nums text-foreground">
                        {formatCedi(entry.item.gross, slipCur)}
                      </td>
                      <td className="py-3.5 px-4 tabular-nums text-foreground">
                        {formatCedi(entry.item.onProbation ? 0 : entry.item.ssnitEmployee, slipCur)}
                      </td>
                      <td className="py-3.5 px-4 tabular-nums text-foreground">
                        {formatCedi(entry.item.paye, slipCur)}
                      </td>
                      <td className="py-3.5 px-4 tabular-nums text-foreground">
                        {formatCedi(entry.item.employeeSavings || 0, slipCur)}
                      </td>
                      <td className="py-3.5 px-4 tabular-nums text-foreground">
                        {formatCedi(entry.item.otherDeductions || 0, slipCur)}
                      </td>
                      <td className="py-3.5 pl-4 text-right font-semibold tabular-nums text-foreground">
                        {formatCedi(entry.item.netPay, slipCur)}
                      </td>
                      <td className="py-3.5 pl-3 text-right">
                        <button
                          type="button"
                          onClick={() => setPrintingSlip(entry)}
                          className="inline-flex items-center gap-1 rounded-xs border border-border px-2.5 py-1 text-xs font-medium text-foreground hover:bg-muted cursor-pointer"
                        >
                          <Printer className="h-3.5 w-3.5" />
                          View / Print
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

      {printingSlip && (
        <div
          className="payslip-modal-backdrop fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          role="dialog"
          aria-modal="true"
          aria-label={`Payslip ${printingSlip.run.monthLabel}`}
          onClick={() => setPrintingSlip(null)}
        >
          <div
            className="payslip-modal-shell max-h-[92vh] w-full max-w-4xl overflow-y-auto rounded-sm border border-border bg-card p-5 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3 border-b border-border pb-3 print:hidden">
              <div>
                <h2 className="text-base font-semibold text-foreground">
                  Payslip · {printingSlip.run.monthLabel}
                </h2>
                <p className="text-xs text-muted-foreground">
                  {printingSlip.item.fullName} ({printingSlip.item.staffNumber}) ·{' '}
                  {printingSlip.business?.name || activeBusiness?.name}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="inline-flex items-center gap-1.5 rounded-xs bg-primary px-3.5 py-1.5 text-xs font-medium text-primary-foreground hover:opacity-90 cursor-pointer"
                >
                  <Printer className="h-3.5 w-3.5" />
                  Print payslip (A4)
                </button>
                <button
                  type="button"
                  onClick={() => setPrintingSlip(null)}
                  className="inline-flex items-center gap-1 rounded-xs border border-border px-3 py-1.5 text-xs font-medium text-foreground hover:bg-muted cursor-pointer"
                >
                  <X className="h-3.5 w-3.5" />
                  Close
                </button>
              </div>
            </div>

            <PayslipDocument
              run={printingSlip.run}
              item={printingSlip.item}
              allRuns={workspace?.payrollRuns || []}
              attendanceRecords={workspace?.attendanceRecords || []}
              business={printingSlip.business || activeBusiness}
              settings={workspace?.settings}
              employee={printingSlip.employee}
            />
          </div>
        </div>
      )}
    </>
  );
}

// ─── 1. My Payslip (/payroll/my-payslip) ────────────────────────────────────
export function MyPayslipView() {
  const { workspace, activeBusiness, user } = useApp();
  const bizId = activeBusiness?.id || '';
  const [selectedRunId, setSelectedRunId] = useState<string>('');

  const myPayslips = useMemo<PayslipEntry[]>(() => {
    if (!user || !workspace) return [];
    const allMyEmployees = findMyEmployees(workspace.employees || [], user);
    if (allMyEmployees.length === 0) return [];
    const myEmpIds = new Set(allMyEmployees.map((e) => e.id));
    const myStaffNos = new Set(allMyEmployees.map((e) => e.staffNumber).filter(Boolean));
    const bizMap = new Map((workspace.businesses || []).map((b) => [b.id, b]));

    const runs = (workspace.payrollRuns || []).filter(
      (r) => r.status === 'approved' || r.status === 'paid'
    );

    const rows: PayslipEntry[] = [];
    for (const run of runs) {
      const item = run.items.find(
        (i) => myEmpIds.has(i.employeeId) || (i.staffNumber && myStaffNos.has(i.staffNumber))
      );
      if (item) {
        const slipBiz = bizMap.get(run.businessId);
        const emp =
          allMyEmployees.find((e) => e.id === item.employeeId) ||
          allMyEmployees.find((e) => e.businessId === run.businessId) ||
          allMyEmployees[0];
        rows.push({ run, item, business: slipBiz, employee: emp });
      }
    }
    rows.sort((a, b) => {
      if (a.run.businessId === bizId && b.run.businessId !== bizId) return -1;
      if (b.run.businessId === bizId && a.run.businessId !== bizId) return 1;
      return b.run.runDate.localeCompare(a.run.runDate);
    });
    return rows;
  }, [workspace, bizId, user]);

  const activeEntry =
    myPayslips.find((entry) => entry.run.id === selectedRunId) || myPayslips[0] || null;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-foreground">My payslip</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Your own approved and paid payslips — formatted for A4 printing.
          </p>
        </div>

        {activeEntry && (
          <div className="flex flex-wrap items-center gap-2">
            {myPayslips.length > 1 && (
              <select
                value={activeEntry.run.id}
                onChange={(e) => setSelectedRunId(e.target.value)}
                aria-label="Select pay period"
                className="h-9 rounded-xs border border-border bg-card px-3 text-xs font-medium text-foreground"
              >
                {myPayslips.map((entry) => (
                  <option key={entry.run.id} value={entry.run.id}>
                    {entry.run.monthLabel} ({entry.run.status})
                    {entry.run.businessId !== bizId && entry.business?.name
                      ? ` · ${entry.business.name}`
                      : ''}
                  </option>
                ))}
              </select>
            )}
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex h-9 items-center gap-1.5 rounded-xs bg-primary px-3.5 text-xs font-medium text-primary-foreground hover:opacity-90 cursor-pointer"
            >
              <Printer className="h-3.5 w-3.5" />
              Print payslip (A4)
            </button>
          </div>
        )}
      </div>

      {activeEntry ? (
        <PayslipDocument
          run={activeEntry.run}
          item={activeEntry.item}
          allRuns={workspace?.payrollRuns || []}
          attendanceRecords={workspace?.attendanceRecords || []}
          business={activeEntry.business || activeBusiness}
          settings={workspace?.settings}
          employee={activeEntry.employee}
        />
      ) : (
        <div className="rounded-xs border border-border bg-card p-8 text-center text-sm text-muted-foreground">
          No approved or paid payslips yet. Payslips appear here once the administrator approves the payroll.
        </div>
      )}

      {myPayslips.length > 0 && (
        <div className="rounded-xs border border-border bg-card p-5 print:hidden">
          <h2 className="text-sm font-semibold text-foreground">All my payslip periods</h2>
          <div className="mt-3 overflow-x-auto">
            <table className="w-full min-w-[640px] border-collapse text-sm">
              <thead>
                <tr className="border-b border-border text-left text-xs font-medium text-muted-foreground">
                  <th className="pb-2.5 pr-4">Period</th>
                  <th className="pb-2.5 px-4 text-right">Gross</th>
                  <th className="pb-2.5 px-4 text-right">SSNIT</th>
                  <th className="pb-2.5 px-4 text-right">PAYE</th>
                  <th className="pb-2.5 px-4 text-right">Net pay</th>
                  <th className="pb-2.5 pl-4 text-right">Action</th>
                </tr>
              </thead>
              <tbody>
                {myPayslips.map((entry) => {
                  const slipCur = entry.business?.currency || activeBusiness?.currency;
                  const isSelected = activeEntry?.run.id === entry.run.id;
                  return (
                    <tr
                      key={entry.run.id}
                      className={`border-b border-border/60 last:border-b-0 ${
                        isSelected ? 'bg-muted/40' : ''
                      }`}
                    >
                      <td className="py-2.5 pr-4 font-medium text-foreground">
                        {entry.run.monthLabel}
                        <span className="ml-2 rounded-xs bg-muted px-1.5 py-0.5 text-[11px] capitalize text-muted-foreground">
                          {entry.run.status}
                        </span>
                      </td>
                      <td className="py-2.5 px-4 text-right tabular-nums">
                        {formatCedi(entry.item.gross, slipCur)}
                      </td>
                      <td className="py-2.5 px-4 text-right tabular-nums">
                        {formatCedi(entry.item.onProbation ? 0 : entry.item.ssnitEmployee, slipCur)}
                      </td>
                      <td className="py-2.5 px-4 text-right tabular-nums">
                        {formatCedi(entry.item.paye, slipCur)}
                      </td>
                      <td className="py-2.5 px-4 text-right font-semibold tabular-nums">
                        {formatCedi(entry.item.netPay, slipCur)}
                      </td>
                      <td className="py-2.5 pl-4 text-right">
                        <button
                          type="button"
                          onClick={() => setSelectedRunId(entry.run.id)}
                          className={`rounded-xs border px-2.5 py-1 text-xs font-medium cursor-pointer ${
                            isSelected
                              ? 'border-primary bg-primary text-primary-foreground'
                              : 'border-border text-foreground hover:bg-muted'
                          }`}
                        >
                          {isSelected ? 'Viewing' : 'View'}
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}

// ─── 2. Employee Savings (/payroll/savings) ─────────────────────────────────
export function EmployeeSavingsView() {
  const { workspace, activeBusiness, user, refreshWorkspace, toast } = useApp();
  const bizId = activeBusiness?.id || '';
  const currency = activeBusiness?.currency;
  const isManager = Boolean(
    user && ['ceo', 'business_manager', 'hr_manager', 'accountant'].includes(user.role)
  );

  const employees = useMemo(
    () => (workspace?.employees || []).filter((e) => e.businessId === bizId),
    [workspace, bizId]
  );
  const myEmp = useMemo(() => findMyEmployee(employees, user), [employees, user]);
  const visibleEmployees = isManager ? employees : myEmp ? [myEmp] : [];

  const withdrawals = useMemo(
    () =>
      (workspace?.savingsWithdrawals || [])
        .filter((w) => w.businessId === bizId)
        .filter((w) => isManager || (myEmp && w.employeeId === myEmp.id)),
    [workspace, bizId, isManager, myEmp]
  );
  const deposits = useMemo(
    () =>
      (workspace?.savingsDeposits || [])
        .filter((d) => d.businessId === bizId)
        .filter((d) => isManager || (myEmp && d.employeeId === myEmp.id)),
    [workspace, bizId, isManager, myEmp]
  );

  const bankAccounts = useMemo(
    () =>
      (workspace?.moneyAccounts || []).filter(
        (a) => a.businessId === bizId && (a.kind === 'bank' || a.kind === 'momo' || a.kind === 'cash')
      ),
    [workspace, bizId]
  );
  const assignedBankId = workspace?.savingsBankByBusiness?.[bizId] || '';
  const [selectedBankId, setSelectedBankId] = useState<string>('');
  const effectiveBankId = selectedBankId || assignedBankId || bankAccounts[0]?.id || '';
  const [savingBank, setSavingBank] = useState(false);

  // Edit agreed monthly deduction modal
  const [editingEmp, setEditingEmp] = useState<Employee | null>(null);
  const [deductionInput, setDeductionInput] = useState('');
  const [savingDeduction, setSavingDeduction] = useState(false);

  // Request withdrawal modal
  const [showWithdrawModal, setShowWithdrawModal] = useState(false);
  const [withdrawForm, setWithdrawForm] = useState({
    employeeId: '',
    amount: '',
    reason: '',
  });
  const [submittingWithdraw, setSubmittingWithdraw] = useState(false);

  // Record deposit form
  const [depositForm, setDepositForm] = useState({
    employeeId: '',
    amount: '',
    date: new Date().toISOString().slice(0, 10),
    reference: '',
  });
  const [submittingDeposit, setSubmittingDeposit] = useState(false);

  const getAvailable = (emp: Employee) => {
    const held = (workspace?.savingsWithdrawals || [])
      .filter(
        (w) =>
          w.employeeId === emp.id &&
          (w.status === 'pending' || w.status === 'approved')
      )
      .reduce((sum, w) => sum + Number(w.amount || 0), 0);
    return Math.max(0, Number(emp.savingsBalance || 0) - held);
  };

  const handleSaveDeduction = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingEmp) return;
    setSavingDeduction(true);
    try {
      await api.updateEmployee(editingEmp.id, {
        savingsDeduction: Math.max(0, Number(deductionInput || 0)),
      });
      await refreshWorkspace();
      toast('Monthly savings deduction updated.', 'success');
      setEditingEmp(null);
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Failed to update savings deduction.', 'error');
    } finally {
      setSavingDeduction(false);
    }
  };

  const handleRequestWithdrawal = async (e: React.FormEvent) => {
    e.preventDefault();
    const targetId = withdrawForm.employeeId || myEmp?.id || visibleEmployees[0]?.id || '';
    if (!targetId) {
      toast('Select an employee.', 'error');
      return;
    }
    setSubmittingWithdraw(true);
    try {
      await api.requestSavingsWithdrawal({
        businessId: bizId,
        employeeId: targetId,
        amount: Number(withdrawForm.amount || 0),
        reason: withdrawForm.reason.trim(),
      });
      await refreshWorkspace();
      toast('Withdrawal request submitted.', 'success');
      setShowWithdrawModal(false);
      setWithdrawForm({ employeeId: '', amount: '', reason: '' });
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Unable to request withdrawal.', 'error');
    } finally {
      setSubmittingWithdraw(false);
    }
  };

  const handleUpdateWithdrawal = async (
    id: string,
    status: 'approved' | 'paid' | 'declined'
  ) => {
    try {
      await api.updateSavingsWithdrawal(id, status);
      await refreshWorkspace();
      toast(`Withdrawal marked ${status}.`, 'success');
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Failed to update withdrawal.', 'error');
    }
  };

  const handleAssignBank = async () => {
    if (!effectiveBankId) {
      toast('Select a bank account first.', 'error');
      return;
    }
    setSavingBank(true);
    try {
      await api.assignSavingsBank(bizId, effectiveBankId);
      await refreshWorkspace();
      setSelectedBankId('');
      toast('Savings holding bank account assigned.', 'success');
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Failed to assign bank account.', 'error');
    } finally {
      setSavingBank(false);
    }
  };

  const handleRecordDeposit = async (e: React.FormEvent) => {
    e.preventDefault();
    const targetId = depositForm.employeeId || employees[0]?.id || '';
    if (!targetId) {
      toast('Select an employee.', 'error');
      return;
    }
    setSubmittingDeposit(true);
    try {
      await api.recordSavingsDeposit({
        businessId: bizId,
        employeeId: targetId,
        amount: Number(depositForm.amount || 0),
        date: depositForm.date,
        bankAccountId: effectiveBankId,
        reference: depositForm.reference.trim(),
      });
      await refreshWorkspace();
      toast('Savings deposit recorded.', 'success');
      setDepositForm({
        employeeId: targetId,
        amount: '',
        date: new Date().toISOString().slice(0, 10),
        reference: '',
      });
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Failed to record deposit.', 'error');
    } finally {
      setSubmittingDeposit(false);
    }
  };

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold tracking-tight text-foreground">Employee Savings</h1>

      {/* Sub-header row */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2 text-sm font-medium text-muted-foreground">
          <Coins className="h-4 w-4 text-primary" />
          <span>Salary savings</span>
        </div>
        <button
          type="button"
          onClick={() => {
            setWithdrawForm({
              employeeId: myEmp?.id || visibleEmployees[0]?.id || '',
              amount: '',
              reason: '',
            });
            setShowWithdrawModal(true);
          }}
          className="inline-flex items-center gap-2 rounded-xs bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition hover:opacity-90"
        >
          <HandCoins className="h-4 w-4" />
          Request withdrawal
        </button>
      </div>

      {/* Savings Table */}
      <div className="overflow-x-auto border-t border-border">
        <table className="w-full min-w-[640px] border-collapse text-sm">
          <thead>
            <tr className="border-b border-border text-left text-[13px] font-medium text-muted-foreground">
              <th className="py-3.5 pr-4 font-medium">Employee</th>
              <th className="py-3.5 px-4 font-medium">Deduction</th>
              <th className="py-3.5 px-4 text-right font-medium">Accumulated savings</th>
              <th className="py-3.5 px-4 text-right font-medium">Available to request</th>
              <th className="w-12 py-3.5 pl-4 text-right font-medium" />
            </tr>
          </thead>
          <tbody>
            {visibleEmployees.length === 0 ? (
              <tr>
                <td colSpan={5} className="py-8 text-center text-sm text-muted-foreground">
                  No employee savings records found for this business.
                </td>
              </tr>
            ) : (
              visibleEmployees.map((emp) => {
                const available = getAvailable(emp);
                return (
                  <tr key={emp.id} className="border-b border-border/80">
                    <td className="py-4 pr-4 font-semibold uppercase tracking-wide text-foreground">
                      {emp.fullName}
                    </td>
                    <td className="py-4 px-4 tabular-nums text-foreground">
                      {formatCedi(emp.savingsDeduction || 0, currency)}
                    </td>
                    <td className="py-4 px-4 text-right tabular-nums text-foreground">
                      {formatCedi(emp.savingsBalance || 0, currency)}
                    </td>
                    <td className="py-4 px-4 text-right tabular-nums text-foreground">
                      {formatCedi(available, currency)}
                    </td>
                    <td className="py-4 pl-4 text-right">
                      {isManager && (
                        <button
                          type="button"
                          onClick={() => {
                            setEditingEmp(emp);
                            setDeductionInput(String(emp.savingsDeduction ?? 0));
                          }}
                          title="Edit agreed monthly savings deduction"
                          aria-label={`Edit monthly savings deduction for ${emp.fullName}`}
                          className="rounded-xs p-1.5 text-muted-foreground transition hover:bg-muted hover:text-foreground"
                        >
                          <SlidersHorizontal className="h-4 w-4" />
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      <p className="text-xs text-muted-foreground">
        Agreed savings are deducted on each newly prepared payslip. Savings accumulate after salary
        is marked paid and remain payable to the employee.
      </p>

      {/* Savings bank & reconciliation */}
      {isManager && (
        <div className="space-y-5 border-t border-border pt-6">
          <div className="flex items-center gap-2 text-base font-semibold text-foreground">
            <Landmark className="h-4 w-4 text-foreground" />
            <h2>Savings bank &amp; reconciliation</h2>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-semibold text-foreground">
              Savings holding bank account
            </label>
            <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center">
              <select
                value={effectiveBankId}
                onChange={(e) => setSelectedBankId(e.target.value)}
                className="h-10 flex-1 rounded-xs border border-border bg-card px-3 text-sm text-foreground focus:border-primary focus:outline-none"
              >
                {bankAccounts.length === 0 && (
                  <option value="">No bank or money accounts configured</option>
                )}
                {bankAccounts.map((acc) => (
                  <option key={acc.id} value={acc.id}>
                    {acc.name}
                    {acc.accountNumber ? ` · ${acc.accountNumber}` : ''}
                  </option>
                ))}
              </select>
              <button
                type="button"
                disabled={savingBank || !effectiveBankId}
                onClick={handleAssignBank}
                className={`h-10 rounded-xs px-5 text-sm font-medium text-primary-foreground transition ${
                  effectiveBankId && effectiveBankId !== assignedBankId
                    ? 'bg-primary hover:opacity-90'
                    : 'bg-primary/55 hover:bg-primary/80'
                } disabled:cursor-not-allowed disabled:opacity-40`}
              >
                {savingBank ? 'Saving...' : 'Assign bank'}
              </button>
            </div>
          </div>

          {/* Record savings deposit already made */}
          <div className="pt-2">
            <h3 className="mb-3 text-sm font-semibold text-foreground">
              Record savings deposit already made
            </h3>
            <form
              onSubmit={handleRecordDeposit}
              className="grid grid-cols-1 gap-3 rounded-xs border border-border bg-card p-4 sm:grid-cols-2 lg:grid-cols-5"
            >
              <div>
                <label className="mb-1 block text-xs font-medium text-muted-foreground">
                  Employee
                </label>
                <select
                  value={depositForm.employeeId || employees[0]?.id || ''}
                  onChange={(e) =>
                    setDepositForm((prev) => ({ ...prev, employeeId: e.target.value }))
                  }
                  className="h-9 w-full rounded-xs border border-border bg-background px-2.5 text-sm text-foreground focus:border-primary focus:outline-none"
                >
                  {employees.map((emp) => (
                    <option key={emp.id} value={emp.id}>
                      {emp.fullName}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-muted-foreground">
                  Amount (GHS)
                </label>
                <input
                  type="number"
                  step="0.01"
                  min="0.01"
                  required
                  placeholder="0.00"
                  value={depositForm.amount}
                  onChange={(e) =>
                    setDepositForm((prev) => ({ ...prev, amount: e.target.value }))
                  }
                  className="h-9 w-full rounded-xs border border-border bg-background px-2.5 text-sm text-foreground focus:border-primary focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-muted-foreground">
                  Deposit date
                </label>
                <input
                  type="date"
                  required
                  value={depositForm.date}
                  onChange={(e) =>
                    setDepositForm((prev) => ({ ...prev, date: e.target.value }))
                  }
                  className="h-9 w-full rounded-xs border border-border bg-background px-2.5 text-sm text-foreground focus:border-primary focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-muted-foreground">
                  Reference (optional)
                </label>
                <input
                  type="text"
                  placeholder="Bank slip / MoMo ref"
                  value={depositForm.reference}
                  onChange={(e) =>
                    setDepositForm((prev) => ({ ...prev, reference: e.target.value }))
                  }
                  className="h-9 w-full rounded-xs border border-border bg-background px-2.5 text-sm text-foreground focus:border-primary focus:outline-none"
                />
              </div>
              <div className="flex items-end">
                <button
                  type="submit"
                  disabled={submittingDeposit || employees.length === 0}
                  className="h-9 w-full rounded-xs bg-primary px-4 text-sm font-medium text-primary-foreground transition hover:opacity-90 disabled:opacity-50"
                >
                  {submittingDeposit ? 'Recording...' : 'Record deposit'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Withdrawal requests history */}
      {withdrawals.length > 0 && (
        <div className="rounded-xs border border-border bg-card p-5">
          <h3 className="mb-3 text-sm font-semibold text-foreground">Withdrawal requests</h3>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[600px] border-collapse text-sm">
              <thead>
                <tr className="border-b border-border text-left text-xs font-medium text-muted-foreground">
                  <th className="pb-2.5 pr-3">Employee</th>
                  <th className="pb-2.5 px-3">Amount</th>
                  <th className="pb-2.5 px-3">Reason</th>
                  <th className="pb-2.5 px-3">Date</th>
                  <th className="pb-2.5 px-3">Status</th>
                  {isManager && <th className="pb-2.5 pl-3 text-right">Actions</th>}
                </tr>
              </thead>
              <tbody>
                {withdrawals.map((w) => (
                  <tr key={w.id} className="border-b border-border/70 last:border-b-0">
                    <td className="py-3 pr-3 font-medium uppercase text-foreground">
                      {w.employeeName}
                    </td>
                    <td className="py-3 px-3 tabular-nums text-foreground">
                      {formatCedi(w.amount, currency)}
                    </td>
                    <td className="py-3 px-3 text-muted-foreground">{w.reason || '—'}</td>
                    <td className="py-3 px-3 text-xs text-muted-foreground">
                      {w.createdAt?.slice(0, 10)}
                    </td>
                    <td className="py-3 px-3">
                      <span
                        className={`inline-block rounded-xs px-2 py-0.5 text-[11px] font-medium capitalize ${
                          w.status === 'paid'
                            ? 'bg-emerald-600 text-white'
                            : w.status === 'approved'
                              ? 'bg-primary text-primary-foreground'
                              : w.status === 'declined'
                                ? 'bg-destructive/15 text-destructive'
                                : 'bg-muted text-foreground'
                        }`}
                      >
                        {w.status}
                      </span>
                    </td>
                    {isManager && (
                      <td className="py-3 pl-3 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          {w.status === 'pending' && (
                            <>
                              <button
                                type="button"
                                onClick={() => handleUpdateWithdrawal(w.id, 'approved')}
                                className="rounded-xs border border-border px-2 py-1 text-xs font-medium text-foreground hover:bg-muted"
                              >
                                Approve
                              </button>
                              <button
                                type="button"
                                onClick={() => handleUpdateWithdrawal(w.id, 'declined')}
                                className="rounded-xs border border-border px-2 py-1 text-xs font-medium text-destructive hover:bg-destructive/10"
                              >
                                Decline
                              </button>
                            </>
                          )}
                          {(w.status === 'pending' || w.status === 'approved') && (
                            <button
                              type="button"
                              onClick={() => handleUpdateWithdrawal(w.id, 'paid')}
                              className="rounded-xs bg-primary px-2 py-1 text-xs font-medium text-primary-foreground hover:opacity-90"
                            >
                              Mark paid
                            </button>
                          )}
                        </div>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Recorded deposits history */}
      {deposits.length > 0 && (
        <div className="rounded-xs border border-border bg-card p-5">
          <h3 className="mb-3 text-sm font-semibold text-foreground">Recorded savings deposits</h3>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[520px] border-collapse text-sm">
              <thead>
                <tr className="border-b border-border text-left text-xs font-medium text-muted-foreground">
                  <th className="pb-2.5 pr-3">Date</th>
                  <th className="pb-2.5 px-3">Employee</th>
                  <th className="pb-2.5 px-3">Reference</th>
                  <th className="pb-2.5 pl-3 text-right">Amount</th>
                </tr>
              </thead>
              <tbody>
                {deposits.map((d) => (
                  <tr key={d.id} className="border-b border-border/70 last:border-b-0">
                    <td className="py-2.5 pr-3 text-xs text-muted-foreground">{d.date}</td>
                    <td className="py-2.5 px-3 font-medium uppercase text-foreground">
                      {d.employeeName}
                    </td>
                    <td className="py-2.5 px-3 text-muted-foreground">{d.reference || '—'}</td>
                    <td className="py-2.5 pl-3 text-right font-medium tabular-nums text-foreground">
                      {formatCedi(d.amount, currency)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Edit deduction modal */}
      {editingEmp && (
        <ModalShell
          title="Edit monthly savings deduction"
          subtitle={editingEmp.fullName}
          onClose={() => setEditingEmp(null)}
          maxWidth="max-w-sm"
        >
          <form onSubmit={handleSaveDeduction} className="space-y-4">
            <div>
              <label className="mb-1 block text-xs font-semibold text-foreground">
                Agreed monthly deduction (GHS)
              </label>
              <input
                type="number"
                step="0.01"
                min="0"
                required
                value={deductionInput}
                onChange={(e) => setDeductionInput(e.target.value)}
                className="h-10 w-full rounded-xs border border-border bg-background px-3 text-sm text-foreground focus:border-primary focus:outline-none"
              />
              <p className="mt-1.5 text-xs text-muted-foreground">
                Deducted automatically on each newly prepared payslip and accumulated once paid.
              </p>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setEditingEmp(null)}
                className="rounded-xs border border-border px-3.5 py-2 text-xs font-medium text-foreground hover:bg-muted"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingDeduction}
                className="rounded-xs bg-primary px-4 py-2 text-xs font-medium text-primary-foreground hover:opacity-90 disabled:opacity-50"
              >
                {savingDeduction ? 'Saving...' : 'Save deduction'}
              </button>
            </div>
          </form>
        </ModalShell>
      )}

      {/* Request withdrawal modal */}
      {showWithdrawModal && (
        <ModalShell
          title="Request savings withdrawal"
          subtitle="Withdrawals cannot exceed available accumulated savings."
          onClose={() => setShowWithdrawModal(false)}
          maxWidth="max-w-md"
        >
          <form onSubmit={handleRequestWithdrawal} className="space-y-4">
            {isManager && visibleEmployees.length > 0 && (
              <div>
                <label className="mb-1 block text-xs font-semibold text-foreground">Employee</label>
                <select
                  value={withdrawForm.employeeId}
                  onChange={(e) =>
                    setWithdrawForm((prev) => ({ ...prev, employeeId: e.target.value }))
                  }
                  className="h-10 w-full rounded-xs border border-border bg-background px-3 text-sm text-foreground focus:border-primary focus:outline-none"
                >
                  {visibleEmployees.map((emp) => (
                    <option key={emp.id} value={emp.id}>
                      {emp.fullName} (Available: {formatCedi(getAvailable(emp), currency)})
                    </option>
                  ))}
                </select>
              </div>
            )}
            <div>
              <label className="mb-1 block text-xs font-semibold text-foreground">
                Amount (GHS)
              </label>
              <input
                type="number"
                step="0.01"
                min="0.01"
                required
                placeholder="0.00"
                value={withdrawForm.amount}
                onChange={(e) =>
                  setWithdrawForm((prev) => ({ ...prev, amount: e.target.value }))
                }
                className="h-10 w-full rounded-xs border border-border bg-background px-3 text-sm text-foreground focus:border-primary focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-foreground">
                Reason (optional)
              </label>
              <textarea
                rows={3}
                placeholder="State reason for withdrawal..."
                value={withdrawForm.reason}
                onChange={(e) =>
                  setWithdrawForm((prev) => ({ ...prev, reason: e.target.value }))
                }
                className="w-full rounded-xs border border-border bg-background p-3 text-sm text-foreground focus:border-primary focus:outline-none"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowWithdrawModal(false)}
                className="rounded-xs border border-border px-3.5 py-2 text-xs font-medium text-foreground hover:bg-muted"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submittingWithdraw}
                className="rounded-xs bg-primary px-4 py-2 text-xs font-medium text-primary-foreground hover:opacity-90 disabled:opacity-50"
              >
                {submittingWithdraw ? 'Submitting...' : 'Submit request'}
              </button>
            </div>
          </form>
        </ModalShell>
      )}
    </div>
  );
}

// ─── 3. Employees (/payroll/employees) ──────────────────────────────────────
export function EmployeesDirectoryView() {
  const { workspace, activeBusiness, user, navigate, refreshWorkspace, toast } = useApp();
  const bizId = activeBusiness?.id || '';
  const currency = activeBusiness?.currency;
  const isManager = Boolean(
    user && ['ceo', 'business_manager', 'hr_manager'].includes(user.role)
  );
  const [enrollingCeo, setEnrollingCeo] = useState(false);

  const [hrTab, setHrTab] = useState<'resignation' | 'leave'>('resignation');
  const [search, setSearch] = useState('');
  const [viewingFileEmp, setViewingFileEmp] = useState<Employee | null>(null);

  const employees = useMemo(
    () => (workspace?.employees || []).filter((e) => e.businessId === bizId),
    [workspace, bizId]
  );
  const resignations = useMemo(
    () => (workspace?.resignations || []).filter((r) => r.businessId === bizId),
    [workspace, bizId]
  );
  const leaveRequests = useMemo(
    () => (workspace?.leaveRequests || []).filter((l) => l.businessId === bizId),
    [workspace, bizId]
  );
  const users = workspace?.users || [];

  const filteredEmployees = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return employees;
    return employees.filter(
      (e) =>
        e.fullName.toLowerCase().includes(q) ||
        (e.staffNumber || '').toLowerCase().includes(q) ||
        (e.jobTitle || '').toLowerCase().includes(q) ||
        (e.phone || '').toLowerCase().includes(q)
    );
  }, [employees, search]);

  const activeStaff = employees.filter((e) => e.status === 'active');
  const monthlyBasicBill = activeStaff.reduce(
    (sum, e) => sum + Number(e.basicSalary || 0),
    0
  );

  const findLinkedUser = (emp: Employee) =>
    (emp.userId ? users.find((u) => u.id === emp.userId) : undefined) ||
    (emp.email
      ? users.find((u) => u.email.toLowerCase() === emp.email.toLowerCase())
      : undefined);

  // New Employee modal
  const [showNew, setShowNew] = useState(false);
  const [newForm, setNewForm] = useState({
    fullName: '',
    phone: '',
    email: '',
    jobTitle: '',
    employmentType: 'full_time' as Employee['employmentType'],
    basicSalary: '500',
    allowances: '0',
    savingsDeduction: '0',
    payoutMethod: 'momo' as 'momo' | 'bank',
    momoNetwork: 'MTN',
    momoNumber: '',
    bankName: '',
    bankAccount: '',
    ssnitMember: true,
    onProbation: false,
    probationEndDate: '',
  });
  const [creatingEmp, setCreatingEmp] = useState(false);

  // Edit Employee modal
  const [editingEmp, setEditingEmp] = useState<Employee | null>(null);
  const [editForm, setEditForm] = useState({
    fullName: '',
    phone: '',
    email: '',
    jobTitle: '',
    employmentType: 'full_time' as Employee['employmentType'],
    basicSalary: '',
    allowances: '',
    savingsDeduction: '',
    payoutMethod: 'momo' as 'momo' | 'bank',
    momoNetwork: 'MTN',
    momoNumber: '',
    bankName: '',
    bankAccount: '',
    ssnitMember: true,
    onProbation: false,
    probationEndDate: '',
    status: 'active' as Employee['status'],
  });
  const [savingEmp, setSavingEmp] = useState(false);

  // Delete confirmation
  const [deletingEmp, setDeletingEmp] = useState<Employee | null>(null);

  // Log resignation modal
  const [showResignModal, setShowResignModal] = useState(false);
  const [resignForm, setResignForm] = useState({
    employeeId: '',
    noticeDate: new Date().toISOString().slice(0, 10),
    lastWorkingDay: new Date().toISOString().slice(0, 10),
    reason: '',
  });

  // Request leave modal
  const [showLeaveModal, setShowLeaveModal] = useState(false);
  const [leaveForm, setLeaveForm] = useState({
    employeeId: '',
    leaveType: 'Annual' as 'Annual' | 'Sick' | 'Maternity' | 'Unpaid' | 'Compassionate',
    startDate: new Date().toISOString().slice(0, 10),
    endDate: new Date().toISOString().slice(0, 10),
    reason: '',
  });

  const handleCreateEmployee = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreatingEmp(true);
    try {
      const created = await api.createEmployee({
        businessId: bizId,
        fullName: newForm.fullName.trim(),
        phone: newForm.phone.trim(),
        email: newForm.email.trim(),
        jobTitle: newForm.jobTitle.trim(),
        employmentType: newForm.employmentType,
        basicSalary: Number(newForm.basicSalary || 0),
        allowances: Number(newForm.allowances || 0),
        payoutMethod: newForm.payoutMethod,
        momoNetwork: newForm.momoNetwork,
        momoNumber: newForm.momoNumber.trim(),
        bankName: newForm.bankName.trim(),
        bankAccount: newForm.bankAccount.trim(),
        ssnitMember: newForm.ssnitMember,
        onProbation: newForm.onProbation,
        probationEndDate: newForm.onProbation ? newForm.probationEndDate : '',
        savingsDeduction: Math.max(0, Number(newForm.savingsDeduction || 0)),
      });
      if (created?.id && Number(newForm.savingsDeduction || 0) > 0 && !created.savingsDeduction) {
        await api.updateEmployee(created.id, {
          savingsDeduction: Number(newForm.savingsDeduction || 0),
        });
      }
      await refreshWorkspace();
      toast('Employee added.', 'success');
      setShowNew(false);
      setNewForm({
        fullName: '',
        phone: '',
        email: '',
        jobTitle: '',
        employmentType: 'full_time',
        basicSalary: '500',
        allowances: '0',
        savingsDeduction: '0',
        payoutMethod: 'momo',
        momoNetwork: 'MTN',
        momoNumber: '',
        bankName: '',
        bankAccount: '',
        ssnitMember: true,
        onProbation: false,
        probationEndDate: '',
      });
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Failed to create employee.', 'error');
    } finally {
      setCreatingEmp(false);
    }
  };

  const openEditEmployee = (emp: Employee) => {
    setEditingEmp(emp);
    setEditForm({
      fullName: emp.fullName,
      phone: emp.phone || '',
      email: emp.email || '',
      jobTitle: emp.jobTitle || '',
      employmentType: emp.employmentType || 'full_time',
      basicSalary: String(emp.basicSalary ?? 0),
      allowances: String(emp.allowances ?? 0),
      savingsDeduction: String(emp.savingsDeduction ?? 0),
      payoutMethod: emp.payoutMethod || 'momo',
      momoNetwork: emp.momoNetwork || 'MTN',
      momoNumber: emp.momoNumber || '',
      bankName: emp.bankName || '',
      bankAccount: emp.bankAccount || '',
      ssnitMember: Boolean(emp.ssnitMember),
      onProbation: Boolean(emp.onProbation),
      probationEndDate: emp.probationEndDate || '',
      status: emp.status || 'active',
    });
  };

  const handleToggleProbation = async (emp: Employee) => {
    const nextProbation = !emp.onProbation;
    try {
      await api.updateEmployee(emp.id, {
        onProbation: nextProbation,
        ...(nextProbation ? {} : { probationEndDate: '' }),
      });
      await refreshWorkspace();
      toast(
        nextProbation
          ? `${emp.fullName} set to Probation (SSNIT paused; savings still deducted).`
          : `${emp.fullName} confirmed off Probation (SSNIT active if enrolled).`,
        'success'
      );
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Failed to update probation status.', 'error');
    }
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingEmp) return;
    setSavingEmp(true);
    try {
      await api.updateEmployee(editingEmp.id, {
        fullName: editForm.fullName.trim(),
        phone: editForm.phone.trim(),
        email: editForm.email.trim(),
        jobTitle: editForm.jobTitle.trim(),
        employmentType: editForm.employmentType,
        basicSalary: Number(editForm.basicSalary || 0),
        allowances: Number(editForm.allowances || 0),
        savingsDeduction: Math.max(0, Number(editForm.savingsDeduction || 0)),
        payoutMethod: editForm.payoutMethod,
        momoNetwork: editForm.momoNetwork,
        momoNumber: editForm.momoNumber.trim(),
        bankName: editForm.bankName.trim(),
        bankAccount: editForm.bankAccount.trim(),
        ssnitMember: editForm.ssnitMember,
        onProbation: editForm.onProbation,
        probationEndDate: editForm.onProbation ? editForm.probationEndDate : '',
        status: editForm.status,
      });
      await refreshWorkspace();
      toast('Employee updated.', 'success');
      setEditingEmp(null);
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Failed to update employee.', 'error');
    } finally {
      setSavingEmp(false);
    }
  };

  const handleToggleLogin = async (emp: Employee) => {
    try {
      const res = await api.toggleEmployeeLogin(emp.id);
      await refreshWorkspace();
      toast(
        res.active ? `${emp.fullName}'s login unlocked.` : `${emp.fullName}'s login locked.`,
        'success'
      );
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Failed to update login state.', 'error');
    }
  };

  const handleDeleteEmployee = async () => {
    if (!deletingEmp) return;
    try {
      await api.deleteEmployee(deletingEmp.id);
      await refreshWorkspace();
      toast('Employee removed.', 'success');
      setDeletingEmp(null);
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Failed to delete employee.', 'error');
    }
  };

  const handleUpdateResignation = async (
    id: string,
    status: 'acknowledged' | 'completed'
  ) => {
    try {
      await api.updateResignation(id, status);
      await refreshWorkspace();
      toast(
        status === 'completed'
          ? 'Resignation approved — records kept and login switched off.'
          : 'Resignation acknowledged.',
        'success'
      );
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Failed to update resignation.', 'error');
    }
  };

  const handleCreateResignation = async (e: React.FormEvent) => {
    e.preventDefault();
    const empId = resignForm.employeeId || employees[0]?.id;
    if (!empId) return;
    try {
      await api.createResignation({
        businessId: bizId,
        employeeId: empId,
        noticeDate: resignForm.noticeDate,
        lastWorkingDay: resignForm.lastWorkingDay,
        reason: resignForm.reason.trim(),
      });
      await refreshWorkspace();
      toast('Resignation recorded.', 'success');
      setShowResignModal(false);
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Failed to submit resignation.', 'error');
    }
  };

  const handleUpdateLeave = async (id: string, status: 'approved' | 'declined') => {
    try {
      await api.updateLeaveStatus(id, status);
      await refreshWorkspace();
      toast(`Leave request ${status}.`, 'success');
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Failed to update leave request.', 'error');
    }
  };

  const handleCreateLeave = async (e: React.FormEvent) => {
    e.preventDefault();
    const empId = leaveForm.employeeId || employees[0]?.id;
    if (!empId) return;
    try {
      await api.createLeaveRequest({
        businessId: bizId,
        employeeId: empId,
        leaveType: leaveForm.leaveType,
        startDate: leaveForm.startDate,
        endDate: leaveForm.endDate,
        reason: leaveForm.reason.trim(),
      });
      await refreshWorkspace();
      toast('Leave request submitted.', 'success');
      setShowLeaveModal(false);
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Failed to submit leave request.', 'error');
    }
  };

  return (
    <div className="space-y-5">
      {/* Top Resignation / Leave underline tabs */}
      <div>
        <div className="inline-flex items-end border-b border-border/60">
          <button
            type="button"
            onClick={() => setHrTab('resignation')}
            className={`px-4 py-2 text-sm font-medium transition ${
              hrTab === 'resignation'
                ? 'border-b-2 border-primary bg-card text-primary'
                : 'bg-muted/50 text-muted-foreground hover:text-foreground'
            }`}
          >
            Resignation
          </button>
          <button
            type="button"
            onClick={() => setHrTab('leave')}
            className={`px-4 py-2 text-sm font-medium transition ${
              hrTab === 'leave'
                ? 'border-b-2 border-primary bg-card text-primary'
                : 'bg-muted/50 text-muted-foreground hover:text-foreground'
            }`}
          >
            Leave
          </button>
        </div>

        {/* Tab content card */}
        <div className="mt-2 rounded-xs border border-border bg-card p-6">
          {hrTab === 'resignation' ? (
            <>
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <h2 className="text-base font-semibold text-foreground">Resignations</h2>
                  <p className="mt-1 text-sm text-muted-foreground">
                    Approving keeps the employee&apos;s records and switches off their login.
                  </p>
                </div>
                {employees.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setResignForm({
                        employeeId: employees[0]?.id || '',
                        noticeDate: new Date().toISOString().slice(0, 10),
                        lastWorkingDay: new Date().toISOString().slice(0, 10),
                        reason: '',
                      });
                      setShowResignModal(true);
                    }}
                    className="inline-flex items-center gap-1 rounded-xs border border-border px-2.5 py-1 text-xs font-medium text-muted-foreground hover:bg-muted hover:text-foreground"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Log resignation
                  </button>
                )}
              </div>

              {resignations.length === 0 ? (
                <p className="mt-5 text-sm text-muted-foreground">
                  No resignations have been sent in yet.
                </p>
              ) : (
                <div className="mt-4 divide-y divide-border">
                  {resignations.map((r) => (
                    <div
                      key={r.id}
                      className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm"
                    >
                      <div>
                        <p className="font-semibold uppercase text-foreground">{r.employeeName}</p>
                        <p className="text-xs text-muted-foreground">
                          Notice: {r.noticeDate} · Last working day: {r.lastWorkingDay}
                          {r.reason ? ` · ${r.reason}` : ''}
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        <span
                          className={`rounded-xs px-2 py-0.5 text-[11px] font-medium capitalize ${
                            r.status === 'completed'
                              ? 'bg-primary text-primary-foreground'
                              : 'bg-muted text-foreground'
                          }`}
                        >
                          {r.status === 'completed' ? 'approved' : r.status}
                        </span>
                        {isManager && r.status === 'submitted' && (
                          <button
                            type="button"
                            onClick={() => handleUpdateResignation(r.id, 'acknowledged')}
                            className="rounded-xs border border-border px-2.5 py-1 text-xs font-medium text-foreground hover:bg-muted"
                          >
                            Acknowledge
                          </button>
                        )}
                        {isManager && r.status !== 'completed' && (
                          <button
                            type="button"
                            onClick={() => handleUpdateResignation(r.id, 'completed')}
                            className="rounded-xs bg-primary px-2.5 py-1 text-xs font-medium text-primary-foreground hover:opacity-90"
                          >
                            Approve
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </>
          ) : (
            <>
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <h2 className="text-base font-semibold text-foreground">Leave requests</h2>
                  <p className="mt-1 text-sm text-muted-foreground">
                    Review and approve or decline submitted staff leave requests.
                  </p>
                </div>
                {employees.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setLeaveForm({
                        employeeId: employees[0]?.id || '',
                        leaveType: 'Annual',
                        startDate: new Date().toISOString().slice(0, 10),
                        endDate: new Date().toISOString().slice(0, 10),
                        reason: '',
                      });
                      setShowLeaveModal(true);
                    }}
                    className="inline-flex items-center gap-1 rounded-xs border border-border px-2.5 py-1 text-xs font-medium text-muted-foreground hover:bg-muted hover:text-foreground"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Request leave
                  </button>
                )}
              </div>

              {leaveRequests.length === 0 ? (
                <p className="mt-5 text-sm text-muted-foreground">
                  No leave requests have been sent in yet.
                </p>
              ) : (
                <div className="mt-4 divide-y divide-border">
                  {leaveRequests.map((l) => (
                    <div
                      key={l.id}
                      className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm"
                    >
                      <div>
                        <p className="font-semibold uppercase text-foreground">
                          {l.employeeName}{' '}
                          <span className="ml-1 text-xs font-normal normal-case text-muted-foreground">
                            ({l.leaveType})
                          </span>
                        </p>
                        <p className="text-xs text-muted-foreground">
                          {l.startDate} to {l.endDate}
                          {l.reason ? ` · ${l.reason}` : ''}
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        <span
                          className={`rounded-xs px-2 py-0.5 text-[11px] font-medium capitalize ${
                            l.status === 'approved'
                              ? 'bg-primary text-primary-foreground'
                              : l.status === 'declined'
                                ? 'bg-destructive/15 text-destructive'
                                : 'bg-muted text-foreground'
                          }`}
                        >
                          {l.status}
                        </span>
                        {isManager && l.status === 'pending' && (
                          <>
                            <button
                              type="button"
                              onClick={() => handleUpdateLeave(l.id, 'approved')}
                              className="rounded-xs bg-primary px-2.5 py-1 text-xs font-medium text-primary-foreground hover:opacity-90"
                            >
                              Approve
                            </button>
                            <button
                              type="button"
                              onClick={() => handleUpdateLeave(l.id, 'declined')}
                              className="rounded-xs border border-border px-2.5 py-1 text-xs font-medium text-destructive hover:bg-destructive/10"
                            >
                              Decline
                            </button>
                          </>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </>
          )}
        </div>
      </div>

      {/* Action bar: New employee + CEO actions + Search */}
      <div className="flex flex-wrap items-center gap-3">
        {isManager && (
          <button
            type="button"
            onClick={() => setShowNew(true)}
            className="h-10 rounded-xs bg-primary px-5 text-sm font-semibold text-primary-foreground transition hover:opacity-90 whitespace-nowrap cursor-pointer"
          >
            New employee
          </button>
        )}
        {isManager &&
          bizId &&
          !findMyEmployee(employees, user) &&
          user?.role === 'ceo' && (
            <button
              type="button"
              disabled={enrollingCeo}
              onClick={async () => {
                setEnrollingCeo(true);
                try {
                  await api.enrollCeoEmployee(bizId);
                  await refreshWorkspace();
                  toast(`CEO added to ${activeBusiness?.name || 'business'} employee roster.`, 'success');
                } catch (err) {
                  toast(err instanceof Error ? err.message : 'Could not add CEO to roster.', 'error');
                } finally {
                  setEnrollingCeo(false);
                }
              }}
              className="h-10 rounded-xs border border-primary bg-primary/10 px-4 text-sm font-semibold text-primary transition hover:bg-primary/15 whitespace-nowrap cursor-pointer disabled:opacity-50"
            >
              {enrollingCeo ? 'Adding CEO...' : 'Add CEO to this business'}
            </button>
          )}
        <button
          type="button"
          onClick={() => navigate('/onboarding')}
          className="h-10 rounded-xs border border-border bg-card px-4 text-sm font-medium text-foreground transition hover:bg-muted whitespace-nowrap cursor-pointer"
        >
          My Employee File
        </button>
        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search name, staff number, role..."
          className="h-10 w-full max-w-xs rounded-xs border border-border bg-card px-3.5 text-sm text-foreground placeholder:text-muted-foreground focus:border-primary focus:outline-none"
        />
      </div>

      {/* Summary strip card */}
      <div className="flex flex-wrap items-center gap-10 rounded-xs border border-border bg-card px-6 py-4">
        <div>
          <p className="text-xs text-muted-foreground">Active staff</p>
          <p className="mt-1 text-xl font-bold tabular-nums text-foreground">
            {activeStaff.length}
          </p>
        </div>
        <div>
          <p className="text-xs text-muted-foreground">Monthly basic salary bill</p>
          <p className="mt-1 text-xl font-bold tabular-nums text-foreground">
            {formatCedi(monthlyBasicBill, currency)}
          </p>
        </div>
      </div>

      {/* Employees table card */}
      <div className="overflow-x-auto rounded-xs border border-border bg-card px-5 py-2">
        <table className="w-full min-w-[780px] border-collapse text-sm">
          <thead>
            <tr className="border-b border-border text-left text-[13px] font-medium text-muted-foreground">
              <th className="py-3.5 pr-4 font-medium">Employee</th>
              <th className="py-3.5 px-3 font-medium">Staff no.</th>
              <th className="py-3.5 px-3 font-medium">Role</th>
              <th className="py-3.5 px-3 font-medium">Type</th>
              <th className="py-3.5 px-3 text-right font-medium">Basic salary</th>
              <th className="py-3.5 px-4 font-medium">Status</th>
              <th className="py-3.5 pl-3 text-right font-medium" />
            </tr>
          </thead>
          <tbody>
            {filteredEmployees.length === 0 ? (
              <tr>
                <td colSpan={7} className="py-10 text-center text-sm text-muted-foreground">
                  {search ? 'No employees match your search.' : 'No employees added yet.'}
                </td>
              </tr>
            ) : (
              filteredEmployees.map((emp) => {
                const missingPayout =
                  !(emp.momoNumber || '').trim() && !(emp.bankAccount || '').trim();
                const linkedUser = findLinkedUser(emp);
                const isSelf = Boolean(
                  user &&
                    ((emp.userId && emp.userId === user.id) ||
                      (linkedUser && linkedUser.id === user.id))
                );

                return (
                  <tr
                    key={emp.id}
                    className="border-b border-border/80 align-middle last:border-b-0"
                  >
                    <td className="py-4 pr-4">
                      <div className="flex items-center gap-3">
                        {emp.passportPhotoUrl || linkedUser?.avatarUrl ? (
                          <img
                            src={emp.passportPhotoUrl || linkedUser?.avatarUrl}
                            alt={emp.fullName}
                            className="size-10 shrink-0 rounded-md border border-border object-cover"
                          />
                        ) : (
                          <div className="flex size-10 shrink-0 items-center justify-center rounded-md border border-border bg-muted text-muted-foreground">
                            <User className="size-4" />
                          </div>
                        )}
                        <div className="min-w-0">
                          <p className="font-semibold uppercase tracking-wide text-foreground">
                            {emp.fullName}
                          </p>
                          {emp.phone && (
                            <p className="mt-0.5 text-xs text-muted-foreground">{emp.phone}</p>
                          )}
                          {emp.onProbation && (
                            <p className="mt-1 inline-flex items-center gap-1 rounded-xs bg-amber-500/15 px-2 py-0.5 text-[11px] font-medium text-amber-800 dark:text-amber-300">
                              On probation · No SSNIT
                              {emp.probationEndDate ? ` (ends ${emp.probationEndDate})` : ''}
                            </p>
                          )}
                          {Number(emp.savingsDeduction || 0) > 0 && (
                            <p className="mt-0.5 text-[11px] text-muted-foreground">
                              Monthly savings deduction: {formatCedi(emp.savingsDeduction || 0, currency)}
                            </p>
                          )}
                          {isSelf && Number(emp.basicSalary || 0) <= 0 && (
                            <p className="mt-1 text-xs font-medium text-amber-700 dark:text-amber-300">
                              Basic salary is GH₵0.00 — click Edit to set CEO salary &amp; allowances
                            </p>
                          )}
                          {missingPayout && (
                            <p className="mt-1 text-xs font-medium text-red-600 dark:text-red-400">
                              Bank/MoMo details missing — salary can&apos;t be paid
                            </p>
                          )}
                        </div>
                      </div>
                    </td>
                    <td className="py-4 px-3 text-sm text-foreground">{emp.staffNumber}</td>
                    <td className="py-4 px-3 text-sm text-foreground">{emp.jobTitle}</td>
                    <td className="py-4 px-3 text-sm text-foreground">
                      {formatEmploymentType(emp.employmentType)}
                    </td>
                    <td className="py-4 px-3 text-right tabular-nums text-foreground">
                      {formatCedi(emp.basicSalary, currency)}
                    </td>
                    <td className="py-4 px-4">
                      <span
                        className={`inline-block rounded-xs px-2.5 py-0.5 text-xs font-medium lowercase ${
                          emp.status === 'active'
                            ? 'bg-primary text-primary-foreground'
                            : emp.status === 'on_leave'
                              ? 'bg-amber-500/20 text-amber-800 dark:text-amber-300'
                              : 'bg-muted text-muted-foreground'
                        }`}
                      >
                        {emp.status === 'on_leave' ? 'on leave' : emp.status}
                      </span>
                    </td>
                    <td className="py-4 pl-3 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-4 text-xs font-semibold">
                        {(isManager || isSelf) && (
                          <button
                            type="button"
                            onClick={() => setViewingFileEmp(emp)}
                            className="inline-flex items-center gap-1 text-primary transition hover:opacity-80 cursor-pointer"
                          >
                            <FileText className="h-3.5 w-3.5" />
                            File
                          </button>
                        )}
                        {isManager && linkedUser && !isSelf && (
                          <button
                            type="button"
                            onClick={() => handleToggleLogin(emp)}
                            className="text-foreground transition hover:text-primary cursor-pointer"
                          >
                            {linkedUser.active
                              ? 'Login active · Lock'
                              : 'Login locked · Unlock'}
                          </button>
                        )}
                        {isManager && (
                          <button
                            type="button"
                            onClick={() => void handleToggleProbation(emp)}
                            className={`transition cursor-pointer ${
                              emp.onProbation
                                ? 'text-amber-700 hover:opacity-80 dark:text-amber-300'
                                : 'text-muted-foreground hover:text-foreground'
                            }`}
                          >
                            {emp.onProbation ? 'End probation' : 'Set probation'}
                          </button>
                        )}
                        {isManager && (
                          <button
                            type="button"
                            onClick={() => openEditEmployee(emp)}
                            className="text-foreground transition hover:text-primary cursor-pointer"
                          >
                            Edit
                          </button>
                        )}
                        {isManager && !isSelf && (
                          <button
                            type="button"
                            onClick={() => setDeletingEmp(emp)}
                            title={`Delete ${emp.fullName}`}
                            aria-label={`Delete ${emp.fullName}`}
                            className="text-red-600 transition hover:opacity-75 dark:text-red-400 cursor-pointer"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {/* New employee modal */}
      {showNew && (
        <ModalShell
          title="New employee"
          subtitle="Add a staff member to payroll for this business."
          onClose={() => setShowNew(false)}
          maxWidth="max-w-xl"
        >
          <form onSubmit={handleCreateEmployee} className="space-y-4">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <label className="mb-1 block text-xs font-semibold text-foreground">Full name</label>
                <input
                  type="text"
                  required
                  value={newForm.fullName}
                  onChange={(e) => setNewForm((p) => ({ ...p, fullName: e.target.value }))}
                  className="h-9 w-full rounded-xs border border-border bg-background px-3 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-foreground">Phone</label>
                <input
                  type="text"
                  required
                  value={newForm.phone}
                  onChange={(e) => setNewForm((p) => ({ ...p, phone: e.target.value }))}
                  className="h-9 w-full rounded-xs border border-border bg-background px-3 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-foreground">Email</label>
                <input
                  type="email"
                  value={newForm.email}
                  onChange={(e) => setNewForm((p) => ({ ...p, email: e.target.value }))}
                  className="h-9 w-full rounded-xs border border-border bg-background px-3 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-foreground">
                  Role / Job title
                </label>
                <input
                  type="text"
                  required
                  value={newForm.jobTitle}
                  onChange={(e) => setNewForm((p) => ({ ...p, jobTitle: e.target.value }))}
                  className="h-9 w-full rounded-xs border border-border bg-background px-3 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-foreground">
                  Employment type
                </label>
                <select
                  value={newForm.employmentType}
                  onChange={(e) =>
                    setNewForm((p) => ({
                      ...p,
                      employmentType: e.target.value as Employee['employmentType'],
                    }))
                  }
                  className="h-9 w-full rounded-xs border border-border bg-background px-3 text-sm"
                >
                  <option value="full_time">Full time</option>
                  <option value="part_time">Part time</option>
                  <option value="apprentice">Apprentice</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-foreground">
                  Basic salary (GHS)
                </label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  required
                  value={newForm.basicSalary}
                  onChange={(e) => setNewForm((p) => ({ ...p, basicSalary: e.target.value }))}
                  className="h-9 w-full rounded-xs border border-border bg-background px-3 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-foreground">
                  Monthly savings deduction (GHS)
                </label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  value={newForm.savingsDeduction}
                  onChange={(e) =>
                    setNewForm((p) => ({ ...p, savingsDeduction: e.target.value }))
                  }
                  className="h-9 w-full rounded-xs border border-border bg-background px-3 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-foreground">
                  MoMo number
                </label>
                <input
                  type="text"
                  placeholder="024..."
                  value={newForm.momoNumber}
                  onChange={(e) => setNewForm((p) => ({ ...p, momoNumber: e.target.value }))}
                  className="h-9 w-full rounded-xs border border-border bg-background px-3 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-foreground">
                  Bank account
                </label>
                <input
                  type="text"
                  placeholder="Account number"
                  value={newForm.bankAccount}
                  onChange={(e) => setNewForm((p) => ({ ...p, bankAccount: e.target.value }))}
                  className="h-9 w-full rounded-xs border border-border bg-background px-3 text-sm"
                />
              </div>
            </div>
            <div className="space-y-2.5 rounded-xs border border-border bg-muted/30 p-3">
              <label className="flex items-start gap-2 text-xs font-medium text-foreground cursor-pointer">
                <input
                  type="checkbox"
                  checked={newForm.onProbation}
                  onChange={(e) => setNewForm((p) => ({ ...p, onProbation: e.target.checked }))}
                  className="mt-0.5"
                />
                <span>
                  On probation{' '}
                  <span className="font-normal text-muted-foreground">
                    (No SSNIT is deducted or paid during probation; employee savings is still deducted)
                  </span>
                </span>
              </label>
              {newForm.onProbation && (
                <div className="pl-5">
                  <label className="mb-1 block text-[11px] font-medium text-muted-foreground">
                    Probation end date (optional)
                  </label>
                  <input
                    type="date"
                    value={newForm.probationEndDate}
                    onChange={(e) =>
                      setNewForm((p) => ({ ...p, probationEndDate: e.target.value }))
                    }
                    className="h-8 w-48 rounded-xs border border-border bg-background px-2.5 text-xs"
                  />
                </div>
              )}
              <label
                className={`flex items-center gap-2 text-xs cursor-pointer ${
                  newForm.onProbation ? 'text-muted-foreground' : 'text-foreground'
                }`}
              >
                <input
                  type="checkbox"
                  checked={newForm.ssnitMember}
                  onChange={(e) => setNewForm((p) => ({ ...p, ssnitMember: e.target.checked }))}
                />
                SSNIT contributor (5.5% employee / 13% employer)
                {newForm.onProbation ? ' — paused while on probation' : ''}
              </label>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowNew(false)}
                className="rounded-xs border border-border px-3.5 py-2 text-xs font-medium hover:bg-muted"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={creatingEmp}
                className="rounded-xs bg-primary px-4 py-2 text-xs font-medium text-primary-foreground hover:opacity-90 disabled:opacity-50"
              >
                {creatingEmp ? 'Adding...' : 'Add employee'}
              </button>
            </div>
          </form>
        </ModalShell>
      )}

      {/* Edit employee modal */}
      {editingEmp && (
        <ModalShell
          title="Edit employee"
          subtitle={`${editingEmp.staffNumber} · ${editingEmp.fullName}`}
          onClose={() => setEditingEmp(null)}
          maxWidth="max-w-xl"
        >
          <form onSubmit={handleSaveEdit} className="space-y-4">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <label className="mb-1 block text-xs font-semibold text-foreground">Full name</label>
                <input
                  type="text"
                  required
                  value={editForm.fullName}
                  onChange={(e) => setEditForm((p) => ({ ...p, fullName: e.target.value }))}
                  className="h-9 w-full rounded-xs border border-border bg-background px-3 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-foreground">Phone</label>
                <input
                  type="text"
                  value={editForm.phone}
                  onChange={(e) => setEditForm((p) => ({ ...p, phone: e.target.value }))}
                  className="h-9 w-full rounded-xs border border-border bg-background px-3 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-foreground">Email</label>
                <input
                  type="email"
                  value={editForm.email}
                  onChange={(e) => setEditForm((p) => ({ ...p, email: e.target.value }))}
                  className="h-9 w-full rounded-xs border border-border bg-background px-3 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-foreground">Role</label>
                <input
                  type="text"
                  required
                  value={editForm.jobTitle}
                  onChange={(e) => setEditForm((p) => ({ ...p, jobTitle: e.target.value }))}
                  className="h-9 w-full rounded-xs border border-border bg-background px-3 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-foreground">Type</label>
                <select
                  value={editForm.employmentType}
                  onChange={(e) =>
                    setEditForm((p) => ({
                      ...p,
                      employmentType: e.target.value as Employee['employmentType'],
                    }))
                  }
                  className="h-9 w-full rounded-xs border border-border bg-background px-3 text-sm"
                >
                  <option value="full_time">Full time</option>
                  <option value="part_time">Part time</option>
                  <option value="apprentice">Apprentice</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-foreground">
                  Basic salary (GHS)
                </label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  required
                  value={editForm.basicSalary}
                  onChange={(e) => setEditForm((p) => ({ ...p, basicSalary: e.target.value }))}
                  className="h-9 w-full rounded-xs border border-border bg-background px-3 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-foreground">
                  Fixed allowances (GHS)
                </label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  value={editForm.allowances}
                  onChange={(e) => setEditForm((p) => ({ ...p, allowances: e.target.value }))}
                  className="h-9 w-full rounded-xs border border-border bg-background px-3 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-foreground">
                  Monthly savings deduction (GHS)
                </label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  value={editForm.savingsDeduction}
                  onChange={(e) =>
                    setEditForm((p) => ({ ...p, savingsDeduction: e.target.value }))
                  }
                  className="h-9 w-full rounded-xs border border-border bg-background px-3 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-foreground">Status</label>
                <select
                  value={editForm.status}
                  onChange={(e) =>
                    setEditForm((p) => ({
                      ...p,
                      status: e.target.value as Employee['status'],
                    }))
                  }
                  className="h-9 w-full rounded-xs border border-border bg-background px-3 text-sm"
                >
                  <option value="active">active</option>
                  <option value="on_leave">on leave</option>
                  <option value="inactive">inactive</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-foreground">
                  MoMo network
                </label>
                <select
                  value={editForm.momoNetwork}
                  onChange={(e) => setEditForm((p) => ({ ...p, momoNetwork: e.target.value }))}
                  className="h-9 w-full rounded-xs border border-border bg-background px-3 text-sm"
                >
                  <option value="MTN">MTN MoMo</option>
                  <option value="Telecel">Telecel Cash</option>
                  <option value="AT">AT Money</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-foreground">
                  MoMo number
                </label>
                <input
                  type="text"
                  placeholder="024..."
                  value={editForm.momoNumber}
                  onChange={(e) => setEditForm((p) => ({ ...p, momoNumber: e.target.value }))}
                  className="h-9 w-full rounded-xs border border-border bg-background px-3 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-foreground">Bank name</label>
                <input
                  type="text"
                  value={editForm.bankName}
                  onChange={(e) => setEditForm((p) => ({ ...p, bankName: e.target.value }))}
                  className="h-9 w-full rounded-xs border border-border bg-background px-3 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-foreground">
                  Bank account number
                </label>
                <input
                  type="text"
                  value={editForm.bankAccount}
                  onChange={(e) => setEditForm((p) => ({ ...p, bankAccount: e.target.value }))}
                  className="h-9 w-full rounded-xs border border-border bg-background px-3 text-sm"
                />
              </div>
            </div>
            <div className="space-y-2.5 rounded-xs border border-border bg-muted/30 p-3">
              <label className="flex items-start gap-2 text-xs font-medium text-foreground cursor-pointer">
                <input
                  type="checkbox"
                  checked={editForm.onProbation}
                  onChange={(e) => setEditForm((p) => ({ ...p, onProbation: e.target.checked }))}
                  className="mt-0.5"
                />
                <span>
                  On probation{' '}
                  <span className="font-normal text-muted-foreground">
                    (No SSNIT is deducted or paid during probation; employee savings is still deducted)
                  </span>
                </span>
              </label>
              {editForm.onProbation && (
                <div className="pl-5">
                  <label className="mb-1 block text-[11px] font-medium text-muted-foreground">
                    Probation end date (optional)
                  </label>
                  <input
                    type="date"
                    value={editForm.probationEndDate}
                    onChange={(e) =>
                      setEditForm((p) => ({ ...p, probationEndDate: e.target.value }))
                    }
                    className="h-8 w-48 rounded-xs border border-border bg-background px-2.5 text-xs"
                  />
                </div>
              )}
              <label
                className={`flex items-center gap-2 text-xs cursor-pointer ${
                  editForm.onProbation ? 'text-muted-foreground' : 'text-foreground'
                }`}
              >
                <input
                  type="checkbox"
                  checked={editForm.ssnitMember}
                  onChange={(e) => setEditForm((p) => ({ ...p, ssnitMember: e.target.checked }))}
                />
                SSNIT contributor (5.5% employee / 13% employer)
                {editForm.onProbation ? ' — paused while on probation' : ''}
              </label>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditingEmp(null)}
                className="rounded-xs border border-border px-3.5 py-2 text-xs font-medium hover:bg-muted"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingEmp}
                className="rounded-xs bg-primary px-4 py-2 text-xs font-medium text-primary-foreground hover:opacity-90 disabled:opacity-50"
              >
                {savingEmp ? 'Saving...' : 'Save changes'}
              </button>
            </div>
          </form>
        </ModalShell>
      )}

      {/* Log resignation modal */}
      {showResignModal && (
        <ModalShell
          title="Log resignation"
          subtitle="Record a staff resignation notice for review."
          onClose={() => setShowResignModal(false)}
          maxWidth="max-w-md"
        >
          <form onSubmit={handleCreateResignation} className="space-y-3">
            <div>
              <label className="mb-1 block text-xs font-semibold">Employee</label>
              <select
                value={resignForm.employeeId}
                onChange={(e) => setResignForm((p) => ({ ...p, employeeId: e.target.value }))}
                className="h-9 w-full rounded-xs border border-border bg-background px-3 text-sm"
              >
                {employees.map((e) => (
                  <option key={e.id} value={e.id}>
                    {e.fullName}
                  </option>
                ))}
              </select>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block text-xs font-semibold">Notice date</label>
                <input
                  type="date"
                  required
                  value={resignForm.noticeDate}
                  onChange={(e) => setResignForm((p) => ({ ...p, noticeDate: e.target.value }))}
                  className="h-9 w-full rounded-xs border border-border bg-background px-2.5 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold">Last working day</label>
                <input
                  type="date"
                  required
                  value={resignForm.lastWorkingDay}
                  onChange={(e) =>
                    setResignForm((p) => ({ ...p, lastWorkingDay: e.target.value }))
                  }
                  className="h-9 w-full rounded-xs border border-border bg-background px-2.5 text-sm"
                />
              </div>
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold">Reason</label>
              <textarea
                rows={3}
                required
                value={resignForm.reason}
                onChange={(e) => setResignForm((p) => ({ ...p, reason: e.target.value }))}
                className="w-full rounded-xs border border-border bg-background p-2.5 text-sm"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowResignModal(false)}
                className="rounded-xs border border-border px-3 py-1.5 text-xs font-medium"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="rounded-xs bg-primary px-4 py-1.5 text-xs font-medium text-primary-foreground"
              >
                Submit
              </button>
            </div>
          </form>
        </ModalShell>
      )}

      {/* Request leave modal */}
      {showLeaveModal && (
        <ModalShell
          title="Submit leave request"
          onClose={() => setShowLeaveModal(false)}
          maxWidth="max-w-md"
        >
          <form onSubmit={handleCreateLeave} className="space-y-3">
            <div>
              <label className="mb-1 block text-xs font-semibold">Employee</label>
              <select
                value={leaveForm.employeeId}
                onChange={(e) => setLeaveForm((p) => ({ ...p, employeeId: e.target.value }))}
                className="h-9 w-full rounded-xs border border-border bg-background px-3 text-sm"
              >
                {employees.map((e) => (
                  <option key={e.id} value={e.id}>
                    {e.fullName}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold">Leave type</label>
              <select
                value={leaveForm.leaveType}
                onChange={(e) =>
                  setLeaveForm((p) => ({
                    ...p,
                    leaveType: e.target.value as typeof leaveForm.leaveType,
                  }))
                }
                className="h-9 w-full rounded-xs border border-border bg-background px-3 text-sm"
              >
                <option value="Annual">Annual</option>
                <option value="Sick">Sick</option>
                <option value="Maternity">Maternity</option>
                <option value="Compassionate">Compassionate</option>
                <option value="Unpaid">Unpaid</option>
              </select>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block text-xs font-semibold">Start date</label>
                <input
                  type="date"
                  required
                  value={leaveForm.startDate}
                  onChange={(e) => setLeaveForm((p) => ({ ...p, startDate: e.target.value }))}
                  className="h-9 w-full rounded-xs border border-border bg-background px-2.5 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold">End date</label>
                <input
                  type="date"
                  required
                  value={leaveForm.endDate}
                  onChange={(e) => setLeaveForm((p) => ({ ...p, endDate: e.target.value }))}
                  className="h-9 w-full rounded-xs border border-border bg-background px-2.5 text-sm"
                />
              </div>
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold">Reason</label>
              <textarea
                rows={3}
                value={leaveForm.reason}
                onChange={(e) => setLeaveForm((p) => ({ ...p, reason: e.target.value }))}
                className="w-full rounded-xs border border-border bg-background p-2.5 text-sm"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowLeaveModal(false)}
                className="rounded-xs border border-border px-3 py-1.5 text-xs font-medium"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="rounded-xs bg-primary px-4 py-1.5 text-xs font-medium text-primary-foreground"
              >
                Submit
              </button>
            </div>
          </form>
        </ModalShell>
      )}

      {/* Employee File viewer modal */}
      {viewingFileEmp && (
        <ModalShell
          title="Employee File"
          subtitle={`${viewingFileEmp.staffNumber} · ${activeBusiness?.name || ''}`}
          onClose={() => setViewingFileEmp(null)}
          maxWidth="max-w-3xl"
        >
          <div className="space-y-5 text-xs">
            {/* Header strip with passport photo */}
            <div className="flex flex-col gap-4 rounded-md border border-border bg-muted/25 p-4 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-center gap-4">
                <div className="flex size-24 shrink-0 items-center justify-center overflow-hidden rounded-md border border-border bg-background">
                  {viewingFileEmp.passportPhotoUrl ? (
                    <img
                      src={viewingFileEmp.passportPhotoUrl}
                      alt={viewingFileEmp.fullName}
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <User className="size-8 text-muted-foreground/60" />
                  )}
                </div>
                <div className="space-y-1">
                  <p className="text-base font-bold uppercase tracking-wide text-foreground">
                    {viewingFileEmp.fullName}
                  </p>
                  <p className="text-xs font-medium text-foreground">
                    {viewingFileEmp.jobTitle || 'Staff'} ·{' '}
                    {formatEmploymentType(viewingFileEmp.employmentType)}
                  </p>
                  <p className="font-mono text-[11px] text-muted-foreground">
                    Staff No: {viewingFileEmp.staffNumber} · Hired: {viewingFileEmp.hireDate || '—'}
                  </p>
                  {viewingFileEmp.onProbation && (
                    <p className="text-[11px] font-semibold text-amber-700 dark:text-amber-300">
                      Status: On Probation (SSNIT paused · Savings still deducted)
                      {viewingFileEmp.probationEndDate
                        ? ` · Ends ${viewingFileEmp.probationEndDate}`
                        : ''}
                    </p>
                  )}
                  {viewingFileEmp.onboardingCompletedAt ? (
                    <p className="text-[11px] font-medium text-emerald-700 dark:text-emerald-400">
                      Onboarding submitted:{' '}
                      {new Date(viewingFileEmp.onboardingCompletedAt).toLocaleDateString('en-GH', {
                        year: 'numeric',
                        month: 'short',
                        day: 'numeric',
                      })}
                    </p>
                  ) : (
                    <p className="text-[11px] text-amber-700 dark:text-amber-400">
                      Onboarding form not yet submitted by employee
                    </p>
                  )}
                </div>
              </div>
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-1.5 self-start rounded-xs border border-border bg-background px-3 py-1.5 text-xs font-medium text-foreground hover:bg-muted print:hidden cursor-pointer sm:self-center"
              >
                <Printer className="h-3.5 w-3.5" />
                Print file
              </button>
            </div>

            {/* 1. Personal & Identity */}
            <div className="space-y-2">
              <h3 className="border-b border-border pb-1 text-xs font-bold uppercase tracking-wider text-muted-foreground">
                1. Personal &amp; Identity Details
              </h3>
              <dl className="grid grid-cols-1 gap-x-4 gap-y-2.5 sm:grid-cols-3">
                <div>
                  <dt className="text-[11px] text-muted-foreground">Phone</dt>
                  <dd className="font-medium text-foreground">{viewingFileEmp.phone || '—'}</dd>
                </div>
                <div>
                  <dt className="text-[11px] text-muted-foreground">Email</dt>
                  <dd className="font-medium text-foreground break-all">
                    {viewingFileEmp.email || '—'}
                  </dd>
                </div>
                <div>
                  <dt className="text-[11px] text-muted-foreground">Ghana Card No.</dt>
                  <dd className="font-mono font-medium text-foreground">
                    {viewingFileEmp.ghanaCardNumber || '—'}
                  </dd>
                </div>
                <div>
                  <dt className="text-[11px] text-muted-foreground">Date of Birth</dt>
                  <dd className="font-medium text-foreground">
                    {viewingFileEmp.dateOfBirth || '—'}
                  </dd>
                </div>
                <div>
                  <dt className="text-[11px] text-muted-foreground">Gender</dt>
                  <dd className="font-medium text-foreground">{viewingFileEmp.gender || '—'}</dd>
                </div>
                <div>
                  <dt className="text-[11px] text-muted-foreground">Marital Status</dt>
                  <dd className="font-medium text-foreground">
                    {viewingFileEmp.maritalStatus || '—'}
                  </dd>
                </div>
                <div>
                  <dt className="text-[11px] text-muted-foreground">Nationality</dt>
                  <dd className="font-medium text-foreground">
                    {viewingFileEmp.nationality || '—'}
                  </dd>
                </div>
                <div>
                  <dt className="text-[11px] text-muted-foreground">Hometown</dt>
                  <dd className="font-medium text-foreground">{viewingFileEmp.hometown || '—'}</dd>
                </div>
                <div>
                  <dt className="text-[11px] text-muted-foreground">GhanaPost GPS</dt>
                  <dd className="font-mono font-medium text-foreground">
                    {viewingFileEmp.ghanaPostGps || '—'}
                  </dd>
                </div>
                <div className="sm:col-span-2">
                  <dt className="text-[11px] text-muted-foreground">Residential Address</dt>
                  <dd className="font-medium text-foreground">
                    {viewingFileEmp.residentialAddress || '—'}
                  </dd>
                </div>
                <div>
                  <dt className="text-[11px] text-muted-foreground">Region / District</dt>
                  <dd className="font-medium text-foreground">
                    {[viewingFileEmp.region, viewingFileEmp.district].filter(Boolean).join(' · ') ||
                      '—'}
                  </dd>
                </div>
                <div className="sm:col-span-3">
                  <dt className="text-[11px] text-muted-foreground">Languages Spoken</dt>
                  <dd className="font-medium text-foreground">
                    {viewingFileEmp.languagesSpoken || '—'}
                  </dd>
                </div>
              </dl>
            </div>

            {/* 2. Statutory & Payment */}
            <div className="space-y-2">
              <h3 className="border-b border-border pb-1 text-xs font-bold uppercase tracking-wider text-muted-foreground">
                2. Statutory &amp; Salary Payment Details
              </h3>
              <dl className="grid grid-cols-1 gap-x-4 gap-y-2.5 sm:grid-cols-3">
                <div>
                  <dt className="text-[11px] text-muted-foreground">SSNIT Number</dt>
                  <dd className="font-mono font-medium text-foreground">
                    {viewingFileEmp.ssnitNumber || '—'}
                  </dd>
                </div>
                <div>
                  <dt className="text-[11px] text-muted-foreground">GRA TIN Number</dt>
                  <dd className="font-mono font-medium text-foreground">
                    {viewingFileEmp.tinNumber || '—'}
                  </dd>
                </div>
                <div>
                  <dt className="text-[11px] text-muted-foreground">Payout Method</dt>
                  <dd className="font-medium uppercase text-foreground">
                    {viewingFileEmp.payoutMethod === 'bank' ? 'Bank Account' : 'Mobile Money (MoMo)'}
                  </dd>
                </div>
                {viewingFileEmp.payoutMethod === 'bank' ? (
                  <>
                    <div>
                      <dt className="text-[11px] text-muted-foreground">Bank Name</dt>
                      <dd className="font-medium text-foreground">
                        {viewingFileEmp.bankName || '—'}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-[11px] text-muted-foreground">Branch</dt>
                      <dd className="font-medium text-foreground">
                        {viewingFileEmp.bankBranch || '—'}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-[11px] text-muted-foreground">Account Number</dt>
                      <dd className="font-mono font-medium text-foreground">
                        {viewingFileEmp.bankAccount || '—'}
                      </dd>
                    </div>
                    <div className="sm:col-span-3">
                      <dt className="text-[11px] text-muted-foreground">Account Holder Name</dt>
                      <dd className="font-medium text-foreground">
                        {viewingFileEmp.bankAccountName || '—'}
                      </dd>
                    </div>
                  </>
                ) : (
                  <>
                    <div>
                      <dt className="text-[11px] text-muted-foreground">MoMo Network</dt>
                      <dd className="font-medium text-foreground">
                        {viewingFileEmp.momoNetwork || '—'}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-[11px] text-muted-foreground">MoMo Number</dt>
                      <dd className="font-mono font-medium text-foreground">
                        {viewingFileEmp.momoNumber || '—'}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-[11px] text-muted-foreground">Registered Name</dt>
                      <dd className="font-medium text-foreground">
                        {viewingFileEmp.momoAccountName || '—'}
                      </dd>
                    </div>
                  </>
                )}
              </dl>
            </div>

            {/* 3. Education & Experience */}
            <div className="space-y-2">
              <h3 className="border-b border-border pb-1 text-xs font-bold uppercase tracking-wider text-muted-foreground">
                3. Education, Qualifications &amp; Experience
              </h3>
              <dl className="grid grid-cols-1 gap-x-4 gap-y-2.5 sm:grid-cols-3">
                <div>
                  <dt className="text-[11px] text-muted-foreground">Highest Qualification</dt>
                  <dd className="font-medium text-foreground">
                    {viewingFileEmp.highestQualification || '—'}
                  </dd>
                </div>
                <div>
                  <dt className="text-[11px] text-muted-foreground">Institution</dt>
                  <dd className="font-medium text-foreground">
                    {viewingFileEmp.institution || '—'}
                  </dd>
                </div>
                <div>
                  <dt className="text-[11px] text-muted-foreground">Year Completed</dt>
                  <dd className="font-medium text-foreground">
                    {viewingFileEmp.yearCompleted || '—'}
                  </dd>
                </div>
                <div className="sm:col-span-3">
                  <dt className="text-[11px] text-muted-foreground">Key Skills</dt>
                  <dd className="font-medium text-foreground">{viewingFileEmp.skills || '—'}</dd>
                </div>
                <div className="sm:col-span-3">
                  <dt className="text-[11px] text-muted-foreground">Previous Work Experience</dt>
                  <dd className="whitespace-pre-line font-medium text-foreground">
                    {viewingFileEmp.previousExperience || '—'}
                  </dd>
                </div>
              </dl>
            </div>

            {/* 4. Emergency Contact & Guarantor */}
            <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
              <div className="space-y-2">
                <h3 className="border-b border-border pb-1 text-xs font-bold uppercase tracking-wider text-muted-foreground">
                  4. Emergency Contact (Next of Kin)
                </h3>
                <dl className="space-y-1.5">
                  <div>
                    <dt className="text-[11px] text-muted-foreground">Name</dt>
                    <dd className="font-medium text-foreground">
                      {viewingFileEmp.emergencyContactName || '—'}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[11px] text-muted-foreground">Relationship</dt>
                    <dd className="font-medium text-foreground">
                      {viewingFileEmp.emergencyContactRelation || '—'}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[11px] text-muted-foreground">Phone</dt>
                    <dd className="font-medium text-foreground">
                      {viewingFileEmp.emergencyContactPhone || '—'}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[11px] text-muted-foreground">Address</dt>
                    <dd className="font-medium text-foreground">
                      {viewingFileEmp.emergencyContactAddress || '—'}
                    </dd>
                  </div>
                </dl>
              </div>
              <div className="space-y-2">
                <h3 className="border-b border-border pb-1 text-xs font-bold uppercase tracking-wider text-muted-foreground">
                  5. Referee / Guarantor
                </h3>
                <dl className="space-y-1.5">
                  <div>
                    <dt className="text-[11px] text-muted-foreground">Name</dt>
                    <dd className="font-medium text-foreground">
                      {viewingFileEmp.guarantorName || '—'}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[11px] text-muted-foreground">Relationship / Occupation</dt>
                    <dd className="font-medium text-foreground">
                      {viewingFileEmp.guarantorRelation || '—'}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[11px] text-muted-foreground">Phone</dt>
                    <dd className="font-medium text-foreground">
                      {viewingFileEmp.guarantorPhone || '—'}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[11px] text-muted-foreground">Address</dt>
                    <dd className="font-medium text-foreground">
                      {viewingFileEmp.guarantorAddress || '—'}
                    </dd>
                  </div>
                </dl>
              </div>
            </div>

            <div className="flex justify-end gap-2 border-t border-border pt-3 print:hidden">
              {isManager && (
                <button
                  type="button"
                  onClick={() => {
                    const target = viewingFileEmp;
                    setViewingFileEmp(null);
                    openEditEmployee(target);
                  }}
                  className="rounded-xs border border-border px-3 py-1.5 text-xs font-medium text-foreground hover:bg-muted cursor-pointer"
                >
                  Edit payroll record
                </button>
              )}
              <button
                type="button"
                onClick={() => setViewingFileEmp(null)}
                className="rounded-xs bg-primary px-4 py-1.5 text-xs font-medium text-primary-foreground hover:opacity-90 cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        </ModalShell>
      )}

      <ConfirmDialog
        open={Boolean(deletingEmp)}
        title="Delete employee"
        message={
          deletingEmp
            ? `Are you sure you want to remove ${deletingEmp.fullName} from this business?`
            : ''
        }
        confirmLabel="Delete"
        tone="danger"
        onCancel={() => setDeletingEmp(null)}
        onConfirm={handleDeleteEmployee}
      />
    </div>
  );
}

// ─── 4. Allowances & deductions (/payroll/components) ───────────────────────
export function AllowancesDeductionsView() {
  const { workspace, activeBusiness, user, refreshWorkspace, toast } = useApp();
  const bizId = activeBusiness?.id || '';
  const currency = activeBusiness?.currency;
  const isManager = Boolean(
    user && ['ceo', 'business_manager', 'hr_manager', 'accountant'].includes(user.role)
  );

  const employees = useMemo(
    () => (workspace?.employees || []).filter((e) => e.businessId === bizId),
    [workspace, bizId]
  );
  const payItems = useMemo(
    () => (workspace?.payItems || []).filter((p) => p.businessId === bizId),
    [workspace, bizId]
  );

  const [showModal, setShowModal] = useState(false);
  const [editing, setEditing] = useState<PayItem | null>(null);
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState<PayItem | null>(null);
  const [form, setForm] = useState({
    name: '',
    kind: 'allowance' as 'allowance' | 'deduction',
    basis: 'fixed' as 'fixed' | 'percent_basic',
    value: '',
    appliesTo: 'all',
    status: 'active' as 'active' | 'inactive',
  });

  const openCreate = () => {
    setEditing(null);
    setForm({
      name: '',
      kind: 'allowance',
      basis: 'fixed',
      value: '',
      appliesTo: 'all',
      status: 'active',
    });
    setShowModal(true);
  };

  const openEdit = (item: PayItem) => {
    setEditing(item);
    setForm({
      name: item.name,
      kind: item.kind,
      basis: item.basis,
      value: String(item.value ?? 0),
      appliesTo: item.appliesTo || 'all',
      status: item.status || 'active',
    });
    setShowModal(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      if (editing) {
        await api.updatePayItem(editing.id, {
          name: form.name.trim(),
          kind: form.kind,
          basis: form.basis,
          value: Number(form.value || 0),
          appliesTo: form.appliesTo,
          status: form.status,
        });
        toast('Pay item updated.', 'success');
      } else {
        await api.createPayItem({
          businessId: bizId,
          name: form.name.trim(),
          kind: form.kind,
          basis: form.basis,
          value: Number(form.value || 0),
          appliesTo: form.appliesTo,
          status: form.status,
        });
        toast('Pay item added.', 'success');
      }
      await refreshWorkspace();
      setShowModal(false);
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Failed to save pay item.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!deleting) return;
    try {
      await api.deletePayItem(deleting.id);
      await refreshWorkspace();
      toast('Pay item deleted.', 'success');
      setDeleting(null);
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Failed to delete pay item.', 'error');
    }
  };

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-foreground">
          Allowances, incentives &amp; deductions
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Allowances, performance incentives, bonuses, and deductions applied when payroll is prepared for staff (including the CEO).
        </p>
      </div>

      {isManager && (
        <div>
          <button
            type="button"
            onClick={openCreate}
            className="rounded-xs bg-primary px-5 py-2.5 text-sm font-semibold text-primary-foreground transition hover:opacity-90 cursor-pointer"
          >
            New pay item
          </button>
        </div>
      )}

      <div className="overflow-x-auto rounded-xs border border-border bg-card px-6 py-4">
        <table className="w-full min-w-[680px] border-collapse text-sm">
          <thead>
            <tr className="border-b border-border text-left text-[13px] font-medium text-muted-foreground">
              <th className="pb-3 pr-4 font-medium">Name</th>
              <th className="pb-3 px-4 font-medium">Kind</th>
              <th className="pb-3 px-4 font-medium">Basis</th>
              <th className="pb-3 px-4 font-medium">Value</th>
              <th className="pb-3 px-4 font-medium">Applies to</th>
              <th className="pb-3 pl-4 font-medium">Status</th>
              {payItems.length > 0 && isManager && (
                <th className="pb-3 pl-3 text-right font-medium" />
              )}
            </tr>
          </thead>
          <tbody>
            {payItems.length === 0 ? (
              <tr>
                <td colSpan={6} className="py-16 text-center text-sm text-muted-foreground">
                  No allowances, incentives, or deductions yet.
                </td>
              </tr>
            ) : (
              payItems.map((item) => {
                const appliesLabel =
                  item.appliesTo === 'all'
                    ? 'All staff (incl. CEO)'
                    : item.appliesToLabel ||
                      employees.find((e) => e.id === item.appliesTo)?.fullName ||
                      'Specific employee';

                return (
                  <tr key={item.id} className="border-b border-border/80 last:border-b-0">
                    <td className="py-3.5 pr-4 font-medium text-foreground">{item.name}</td>
                    <td className="py-3.5 px-4 capitalize text-foreground">{item.kind}</td>
                    <td className="py-3.5 px-4 text-muted-foreground">
                      {item.basis === 'percent_basic' ? 'Percentage of basic' : 'Fixed amount'}
                    </td>
                    <td className="py-3.5 px-4 tabular-nums text-foreground">
                      {item.basis === 'percent_basic'
                        ? `${item.value}%`
                        : formatCedi(item.value, currency)}
                    </td>
                    <td className="py-3.5 px-4 text-foreground">{appliesLabel}</td>
                    <td className="py-3.5 pl-4">
                      <span
                        className={`inline-block rounded-xs px-2.5 py-0.5 text-xs font-medium lowercase ${
                          item.status === 'active'
                            ? 'bg-primary text-primary-foreground'
                            : 'bg-muted text-muted-foreground'
                        }`}
                      >
                        {item.status}
                      </span>
                    </td>
                    {isManager && (
                      <td className="py-3.5 pl-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-3">
                          <button
                            type="button"
                            onClick={() => openEdit(item)}
                            className="inline-flex items-center gap-1 text-xs font-medium text-foreground hover:text-primary"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                            Edit
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeleting(item)}
                            aria-label={`Delete ${item.name}`}
                            className="text-red-600 hover:opacity-75 dark:text-red-400"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </td>
                    )}
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {showModal && (
        <ModalShell
          title={editing ? 'Edit pay item' : 'New pay item'}
          subtitle="Applied automatically whenever a new payroll run is prepared."
          onClose={() => setShowModal(false)}
          maxWidth="max-w-md"
        >
          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="mb-1 block text-xs font-semibold text-foreground">Name</label>
              <input
                type="text"
                required
                placeholder="e.g. Executive incentive, Transport allowance, Commission"
                value={form.name}
                onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))}
                className="h-10 w-full rounded-xs border border-border bg-background px-3 text-sm"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block text-xs font-semibold text-foreground">Kind</label>
                <select
                  value={form.kind}
                  onChange={(e) =>
                    setForm((p) => ({
                      ...p,
                      kind: e.target.value as 'allowance' | 'deduction',
                    }))
                  }
                  className="h-10 w-full rounded-xs border border-border bg-background px-3 text-sm"
                >
                  <option value="allowance">Allowance / Incentive</option>
                  <option value="deduction">Deduction</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-foreground">Basis</label>
                <select
                  value={form.basis}
                  onChange={(e) =>
                    setForm((p) => ({
                      ...p,
                      basis: e.target.value as 'fixed' | 'percent_basic',
                    }))
                  }
                  className="h-10 w-full rounded-xs border border-border bg-background px-3 text-sm"
                >
                  <option value="fixed">Fixed amount</option>
                  <option value="percent_basic">Percentage of basic</option>
                </select>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block text-xs font-semibold text-foreground">
                  {form.basis === 'percent_basic' ? 'Percentage (%)' : 'Amount (GHS)'}
                </label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  required
                  value={form.value}
                  onChange={(e) => setForm((p) => ({ ...p, value: e.target.value }))}
                  className="h-10 w-full rounded-xs border border-border bg-background px-3 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-foreground">Status</label>
                <select
                  value={form.status}
                  onChange={(e) =>
                    setForm((p) => ({
                      ...p,
                      status: e.target.value as 'active' | 'inactive',
                    }))
                  }
                  className="h-10 w-full rounded-xs border border-border bg-background px-3 text-sm"
                >
                  <option value="active">Active</option>
                  <option value="inactive">Inactive</option>
                </select>
              </div>
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-foreground">Applies to</label>
              <select
                value={form.appliesTo}
                onChange={(e) => setForm((p) => ({ ...p, appliesTo: e.target.value }))}
                className="h-10 w-full rounded-xs border border-border bg-background px-3 text-sm"
              >
                <option value="all">All staff (including CEO)</option>
                {employees.map((e) => (
                  <option key={e.id} value={e.id}>
                    {e.fullName}{e.jobTitle ? ` · ${e.jobTitle}` : ''}
                  </option>
                ))}
              </select>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowModal(false)}
                className="rounded-xs border border-border px-3.5 py-2 text-xs font-medium hover:bg-muted"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="rounded-xs bg-primary px-4 py-2 text-xs font-medium text-primary-foreground hover:opacity-90 disabled:opacity-50"
              >
                {saving ? 'Saving...' : editing ? 'Save changes' : 'Create pay item'}
              </button>
            </div>
          </form>
        </ModalShell>
      )}

      <ConfirmDialog
        open={Boolean(deleting)}
        title="Delete pay item"
        message={deleting ? `Delete "${deleting.name}" from payroll items?` : ''}
        confirmLabel="Delete"
        tone="danger"
        onCancel={() => setDeleting(null)}
        onConfirm={handleDelete}
      />
    </div>
  );
}

// ─── 5. Staff loans (/payroll/loans) ────────────────────────────────────────
export function StaffLoansView() {
  const { workspace, activeBusiness, user, refreshWorkspace, toast } = useApp();
  const bizId = activeBusiness?.id || '';
  const currency = activeBusiness?.currency;
  const isManager = Boolean(
    user && ['ceo', 'business_manager', 'hr_manager', 'accountant'].includes(user.role)
  );

  const employees = useMemo(
    () => (workspace?.employees || []).filter((e) => e.businessId === bizId),
    [workspace, bizId]
  );
  const myEmp = useMemo(() => findMyEmployee(employees, user), [employees, user]);

  const loans = useMemo(() => {
    const all = (workspace?.staffLoans || []).filter((l) => l.businessId === bizId);
    if (isManager) return all;
    return all.filter(
      (l) =>
        (user && l.userId === user.id) ||
        (myEmp && l.employeeId === myEmp.id)
    );
  }, [workspace, bizId, isManager, user, myEmp]);

  const [amount, setAmount] = useState('');
  const [months, setMonths] = useState('6');
  const [reason, setReason] = useState('');
  const [submitting, setSubmitting] = useState(false);

  // Repayment modal
  const [repayingLoan, setRepayingLoan] = useState<StaffLoan | null>(null);
  const [repayAmount, setRepayAmount] = useState('');
  const [savingRepay, setSavingRepay] = useState(false);

  const parsedAmount = Math.max(0, Number(amount || 0));
  const parsedMonths = Math.max(1, Math.min(60, Math.round(Number(months || 6)) || 6));
  const monthlyDeduction = parsedAmount > 0 ? parsedAmount / parsedMonths : 0;

  const handleApply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (parsedAmount <= 0) {
      toast('Enter a loan amount greater than 0.', 'error');
      return;
    }
    setSubmitting(true);
    try {
      await api.applyStaffLoan({
        businessId: bizId,
        employeeId: myEmp?.id,
        amount: parsedAmount,
        months: parsedMonths,
        reason: reason.trim(),
      });
      await refreshWorkspace();
      toast('Interest-free staff loan application submitted.', 'success');
      setAmount('');
      setMonths('6');
      setReason('');
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Failed to apply for loan.', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleStatusChange = async (loanId: string, status: 'approved' | 'declined') => {
    try {
      await api.updateStaffLoan(loanId, { status });
      await refreshWorkspace();
      toast(`Loan ${status}.`, 'success');
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Failed to update loan status.', 'error');
    }
  };

  const handleRecordRepayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!repayingLoan) return;
    setSavingRepay(true);
    try {
      await api.updateStaffLoan(repayingLoan.id, {
        repayAmount: Number(repayAmount || 0),
      });
      await refreshWorkspace();
      toast('Loan repayment recorded.', 'success');
      setRepayingLoan(null);
      setRepayAmount('');
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Failed to record repayment.', 'error');
    } finally {
      setSavingRepay(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-foreground">Staff loans</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Apply for an interest-free staff loan and track repayments deducted from salary. No
          interest is charged.
        </p>
      </div>

      {/* My loans card */}
      <div className="rounded-xs border border-border bg-card p-6">
        <h2 className="text-base font-semibold text-foreground">My loans</h2>

        <form onSubmit={handleApply} className="mt-5 space-y-4">
          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-foreground">
                Amount (GHS)
              </label>
              <input
                type="number"
                step="0.01"
                min="0.01"
                required
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                className="h-10 w-full rounded-xs border border-border bg-background px-3 text-sm text-foreground focus:border-primary focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-foreground">
                Repay over (months)
              </label>
              <input
                type="number"
                min="1"
                max="60"
                required
                value={months}
                onChange={(e) => setMonths(e.target.value)}
                className="h-10 w-full rounded-xs border border-border bg-background px-3 text-sm text-foreground focus:border-primary focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-foreground">
                Monthly deduction
              </label>
              <div className="flex h-10 items-center text-base font-semibold tabular-nums text-foreground">
                {formatCedi(monthlyDeduction, currency)}
              </div>
            </div>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-semibold text-foreground">
              Reason (optional)
            </label>
            <textarea
              rows={3}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              className="w-full rounded-xs border border-border bg-background p-3 text-sm text-foreground focus:border-primary focus:outline-none"
            />
          </div>

          <div>
            <button
              type="submit"
              disabled={submitting}
              className="rounded-xs bg-primary px-5 py-2.5 text-sm font-semibold text-primary-foreground transition hover:opacity-90 disabled:opacity-50"
            >
              {submitting ? 'Submitting...' : 'Apply for loan'}
            </button>
          </div>
        </form>

        {/* Active / historical loan records */}
        {loans.length > 0 && (
          <div className="mt-6 overflow-x-auto border-t border-border pt-5">
            <table className="w-full min-w-[680px] border-collapse text-sm">
              <thead>
                <tr className="border-b border-border text-left text-xs font-medium text-muted-foreground">
                  {isManager && <th className="pb-2.5 pr-3">Employee</th>}
                  <th className="pb-2.5 px-3">Amount</th>
                  <th className="pb-2.5 px-3">Months</th>
                  <th className="pb-2.5 px-3">Monthly deduction</th>
                  <th className="pb-2.5 px-3">Balance</th>
                  <th className="pb-2.5 px-3">Status</th>
                  {isManager && <th className="pb-2.5 pl-3 text-right">Actions</th>}
                </tr>
              </thead>
              <tbody>
                {loans.map((loan) => (
                  <tr key={loan.id} className="border-b border-border/70 last:border-b-0">
                    {isManager && (
                      <td className="py-3 pr-3 font-medium uppercase text-foreground">
                        {loan.employeeName}
                      </td>
                    )}
                    <td className="py-3 px-3 tabular-nums text-foreground">
                      {formatCedi(loan.amount, currency)}
                    </td>
                    <td className="py-3 px-3 tabular-nums text-muted-foreground">
                      {loan.months} mo
                    </td>
                    <td className="py-3 px-3 tabular-nums text-foreground">
                      {formatCedi(loan.monthlyDeduction, currency)}
                    </td>
                    <td className="py-3 px-3 font-medium tabular-nums text-foreground">
                      {formatCedi(loan.balanceRemaining, currency)}
                    </td>
                    <td className="py-3 px-3">
                      <span
                        className={`inline-block rounded-xs px-2 py-0.5 text-[11px] font-medium capitalize ${
                          loan.status === 'approved'
                            ? 'bg-primary text-primary-foreground'
                            : loan.status === 'repaid'
                              ? 'bg-emerald-600 text-white'
                              : loan.status === 'declined'
                                ? 'bg-destructive/15 text-destructive'
                                : 'bg-muted text-foreground'
                        }`}
                      >
                        {loan.status}
                      </span>
                    </td>
                    {isManager && (
                      <td className="py-3 pl-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          {loan.status === 'pending' && (
                            <>
                              <button
                                type="button"
                                onClick={() => handleStatusChange(loan.id, 'approved')}
                                className="rounded-xs bg-primary px-2.5 py-1 text-xs font-medium text-primary-foreground hover:opacity-90"
                              >
                                Approve
                              </button>
                              <button
                                type="button"
                                onClick={() => handleStatusChange(loan.id, 'declined')}
                                className="rounded-xs border border-border px-2.5 py-1 text-xs font-medium text-destructive hover:bg-destructive/10"
                              >
                                Decline
                              </button>
                            </>
                          )}
                          {loan.status === 'approved' && loan.balanceRemaining > 0 && (
                            <button
                              type="button"
                              onClick={() => {
                                setRepayingLoan(loan);
                                setRepayAmount(
                                  String(
                                    Math.min(loan.monthlyDeduction, loan.balanceRemaining)
                                  )
                                );
                              }}
                              className="rounded-xs border border-border px-2.5 py-1 text-xs font-medium text-foreground hover:bg-muted"
                            >
                              Record repayment
                            </button>
                          )}
                        </div>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* My payslips card below */}
      <MyPayslipsCard />

      {repayingLoan && (
        <ModalShell
          title="Record loan repayment"
          subtitle={`${repayingLoan.employeeName} · Remaining balance: ${formatCedi(
            repayingLoan.balanceRemaining,
            currency
          )}`}
          onClose={() => setRepayingLoan(null)}
          maxWidth="max-w-sm"
        >
          <form onSubmit={handleRecordRepayment} className="space-y-4">
            <div>
              <label className="mb-1 block text-xs font-semibold text-foreground">
                Repayment amount (GHS)
              </label>
              <input
                type="number"
                step="0.01"
                min="0.01"
                max={repayingLoan.balanceRemaining}
                required
                value={repayAmount}
                onChange={(e) => setRepayAmount(e.target.value)}
                className="h-10 w-full rounded-xs border border-border bg-background px-3 text-sm"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setRepayingLoan(null)}
                className="rounded-xs border border-border px-3.5 py-2 text-xs font-medium hover:bg-muted"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingRepay}
                className="rounded-xs bg-primary px-4 py-2 text-xs font-medium text-primary-foreground hover:opacity-90 disabled:opacity-50"
              >
                {savingRepay ? 'Recording...' : 'Save repayment'}
              </button>
            </div>
          </form>
        </ModalShell>
      )}
    </div>
  );
}
