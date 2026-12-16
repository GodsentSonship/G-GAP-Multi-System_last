import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Landmark,
  Pencil,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { api } from '../lib/api';
import { formatDate, formatMoney } from '../lib/format';
import type { BusinessLoan } from '../types/ggap';
import { ConfirmDialog, EmptyState, StatusLabel } from './UiPrimitives';

const LOAN_TYPE_LABELS: Record<NonNullable<BusinessLoan['loanType']>, string> = {
  working_capital: 'Working Capital',
  equipment: 'Equipment / Machinery',
  expansion: 'Branch Expansion',
  emergency: 'Emergency Bridge',
  overdraft: 'Bank Overdraft',
  other: 'Other Facility',
};

interface LoanFormState {
  mode: 'create' | 'edit';
  loanId?: string;
  lender: string;
  loanType: NonNullable<BusinessLoan['loanType']>;
  principal: string;
  interestRate: string;
  tenureMonths: string;
  monthlyInstallment: string;
  balanceRemaining: string;
  dueDate: string;
  purpose: string;
  collateral: string;
  guarantorName: string;
  guarantorPhone: string;
  disbursementAccountId: string;
  approvalStatus: NonNullable<BusinessLoan['approvalStatus']>;
  status: BusinessLoan['status'];
}

export function LoansManagementPanel({
  businessId,
  showPageHeader = true,
}: {
  businessId: string;
  showPageHeader?: boolean;
}) {
  const { workspace, activeBusiness, user, refreshWorkspace, toast } = useApp();
  const isCeo = user?.role === 'ceo';
  const biz =
    (workspace?.businesses || []).find((b) => b.id === businessId) || activeBusiness;
  const currency = biz?.currency || 'GHS';
  const loans = (workspace?.businessLoans || []).filter((l) => l.businessId === businessId);
  const accounts = (workspace?.moneyAccounts || []).filter((a) => a.businessId === businessId);

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'settled' | 'pending'>('all');
  const [modal, setModal] = useState<LoanFormState | null>(null);
  const [repayTarget, setRepayTarget] = useState<BusinessLoan | null>(null);
  const [repayAmt, setRepayAmt] = useState('');
  const [repayAcct, setRepayAcct] = useState('');
  const [deleteTarget, setDeleteTarget] = useState<BusinessLoan | null>(null);
  const [busy, setBusy] = useState(false);

  const metrics = useMemo(() => {
    const activeLoans = loans.filter((l) => l.status === 'active');
    const settledLoans = loans.filter((l) => l.status === 'settled');
    const pendingApproval = loans.filter((l) => l.approvalStatus === 'pending');
    const totalPrincipal = loans.reduce((s, l) => s + Number(l.principal || 0), 0);
    const totalRemaining = activeLoans.reduce((s, l) => s + Number(l.balanceRemaining || 0), 0);
    const totalMonthlyService = activeLoans.reduce(
      (s, l) => s + Number(l.monthlyInstallment || 0),
      0
    );
    const totalRepaid = Math.max(0, totalPrincipal - totalRemaining);
    const overallPct =
      totalPrincipal > 0 ? Math.min(100, Math.round((totalRepaid / totalPrincipal) * 100)) : 0;

    return {
      activeCount: activeLoans.length,
      settledCount: settledLoans.length,
      pendingCount: pendingApproval.length,
      totalPrincipal,
      totalRemaining,
      totalMonthlyService,
      totalRepaid,
      overallPct,
    };
  }, [loans]);

  const filteredLoans = useMemo(() => {
    const q = search.trim().toLowerCase();
    return loans.filter((l) => {
      if (statusFilter === 'active' && l.status !== 'active') return false;
      if (statusFilter === 'settled' && l.status !== 'settled') return false;
      if (statusFilter === 'pending' && l.approvalStatus !== 'pending') return false;
      if (!q) return true;
      return `${l.lender} ${l.purpose || ''} ${l.collateral || ''} ${l.guarantorName || ''} ${l.guarantorPhone || ''}`
        .toLowerCase()
        .includes(q);
    });
  }, [loans, statusFilter, search]);

  function openCreateModal() {
    setModal({
      mode: 'create',
      lender: '',
      loanType: 'working_capital',
      principal: '',
      interestRate: '18',
      tenureMonths: '12',
      monthlyInstallment: '',
      balanceRemaining: '',
      dueDate: new Date(Date.now() + 365 * 86400000).toISOString().slice(0, 10),
      purpose: '',
      collateral: '',
      guarantorName: '',
      guarantorPhone: '',
      disbursementAccountId: accounts[0]?.id || '',
      approvalStatus: isCeo ? 'approved' : 'pending',
      status: 'active',
    });
  }

  function openEditModal(loan: BusinessLoan) {
    setModal({
      mode: 'edit',
      loanId: loan.id,
      lender: loan.lender,
      loanType: loan.loanType || 'working_capital',
      principal: String(loan.principal ?? ''),
      interestRate: String(loan.interestRate ?? 0),
      tenureMonths: String(loan.tenureMonths ?? 12),
      monthlyInstallment: String(loan.monthlyInstallment ?? ''),
      balanceRemaining: String(loan.balanceRemaining ?? 0),
      dueDate: loan.dueDate || new Date().toISOString().slice(0, 10),
      purpose: loan.purpose || '',
      collateral: loan.collateral || '',
      guarantorName: loan.guarantorName || '',
      guarantorPhone: loan.guarantorPhone || '',
      disbursementAccountId: loan.disbursementAccountId || accounts[0]?.id || '',
      approvalStatus: loan.approvalStatus || 'approved',
      status: loan.status || 'active',
    });
  }

  const calc = useMemo(() => {
    if (!modal) return { interest: 0, repayable: 0, installment: 0 };
    const p = Math.max(0, Number(modal.principal || 0));
    const r = Math.max(0, Number(modal.interestRate || 0));
    const m = Math.max(1, Number(modal.tenureMonths || 1));
    const interest = p * (r / 100) * (m / 12);
    const repayable = p + interest;
    const installment = Math.round((repayable / m) * 100) / 100;
    return { interest, repayable, installment };
  }, [modal]);

  async function submitModal(e: React.FormEvent) {
    e.preventDefault();
    if (!modal) return;
    const p = Math.max(0, Number(modal.principal || 0));
    const r = Math.max(0, Number(modal.interestRate || 0));
    const m = Math.max(1, Math.round(Number(modal.tenureMonths || 12)));
    const inst =
      modal.monthlyInstallment.trim() !== ''
        ? Math.max(0, Number(modal.monthlyInstallment))
        : calc.installment;

    if (!modal.lender.trim() || p <= 0) {
      toast('Enter a lender name and positive principal amount.', 'error');
      return;
    }

    setBusy(true);
    try {
      if (modal.mode === 'create') {
        await api.createLoan({
          businessId,
          lender: modal.lender.trim(),
          loanType: modal.loanType,
          principal: p,
          interestRate: r,
          tenureMonths: m,
          monthlyInstallment: inst,
          dueDate: modal.dueDate,
          purpose: modal.purpose.trim(),
          collateral: modal.collateral.trim(),
          guarantorName: modal.guarantorName.trim(),
          guarantorPhone: modal.guarantorPhone.trim(),
          disbursementAccountId: modal.disbursementAccountId || accounts[0]?.id || '',
        });
        toast('Business loan facility created.');
      } else if (modal.loanId) {
        await api.updateLoan(modal.loanId, {
          lender: modal.lender.trim(),
          loanType: modal.loanType,
          principal: p,
          interestRate: r,
          tenureMonths: m,
          monthlyInstallment: inst,
          balanceRemaining: Math.max(0, Number(modal.balanceRemaining || 0)),
          dueDate: modal.dueDate,
          purpose: modal.purpose.trim(),
          collateral: modal.collateral.trim(),
          guarantorName: modal.guarantorName.trim(),
          guarantorPhone: modal.guarantorPhone.trim(),
          disbursementAccountId: modal.disbursementAccountId,
          approvalStatus: modal.approvalStatus,
          status: modal.status,
        });
        toast('Loan facility updated.');
      }
      setModal(null);
      await refreshWorkspace();
    } catch (err) {
      toast((err as Error).message, 'error');
    } finally {
      setBusy(false);
    }
  }

  async function setApproval(
    loan: BusinessLoan,
    approvalStatus: 'approved' | 'disbursed' | 'declined'
  ) {
    setBusy(true);
    try {
      await api.updateLoan(loan.id, { approvalStatus });
      await refreshWorkspace();
      toast(`Loan marked as ${approvalStatus}.`);
    } catch (err) {
      toast((err as Error).message, 'error');
    } finally {
      setBusy(false);
    }
  }

  async function submitRepay(e: React.FormEvent) {
    e.preventDefault();
    if (!repayTarget) return;
    setBusy(true);
    try {
      await api.repayLoan(
        repayTarget.id,
        Number(repayAmt || 0),
        repayAcct || accounts[0]?.id
      );
      setRepayTarget(null);
      setRepayAmt('');
      await refreshWorkspace();
      toast('Loan repayment recorded.');
    } catch (err) {
      toast((err as Error).message, 'error');
    } finally {
      setBusy(false);
    }
  }

  async function confirmDeleteLoan() {
    if (!deleteTarget) return;
    setBusy(true);
    try {
      await api.deleteLoan(deleteTarget.id);
      setDeleteTarget(null);
      await refreshWorkspace();
      toast('Loan facility deleted.');
    } catch (err) {
      toast((err as Error).message, 'error');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          {showPageHeader ? (
            <h1 className="text-2xl font-semibold tracking-tight flex items-center gap-2">
              <Landmark className="size-6 text-primary" />
              Business Loans &amp; Credit Facilities
            </h1>
          ) : (
            <h2 className="text-lg font-semibold tracking-tight text-foreground">
              Business Loans &amp; Credit Facilities
            </h2>
          )}
          <p className="text-xs sm:text-sm text-muted-foreground mt-0.5 max-w-2xl">
            Manage bank loans, working capital credit lines, repayment progress, collateral, and CEO approvals.
          </p>
        </div>

        <button
          type="button"
          onClick={openCreateModal}
          className="inline-flex min-h-[40px] items-center gap-1.5 rounded-md bg-primary px-4 text-xs font-semibold text-primary-foreground hover:bg-primary/90 whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Plus className="size-4" />
          New Loan Facility
        </button>
      </div>

      {/* Executive Summary Band */}
      <div className="grid sm:grid-cols-2 lg:grid-cols-4 rounded-xl border border-border bg-card divide-y sm:divide-y-0 sm:divide-x divide-border overflow-hidden">
        <div className="p-5 space-y-1">
          <div className="text-xs font-medium text-muted-foreground">Active / Total Facilities</div>
          <div className="text-2xl font-bold tabular-nums text-foreground">
            {metrics.activeCount}{' '}
            <span className="text-sm font-normal text-muted-foreground">/ {loans.length}</span>
          </div>
          <div className="text-xs text-muted-foreground tabular-nums">
            {metrics.settledCount} settled · {metrics.pendingCount} pending approval
          </div>
        </div>

        <div className="p-5 space-y-1">
          <div className="text-xs font-medium text-muted-foreground">Total Principal Borrowed</div>
          <div className="text-2xl font-semibold tabular-nums text-foreground">
            {formatMoney(metrics.totalPrincipal, currency)}
          </div>
          <div className="text-xs text-muted-foreground tabular-nums">
            {formatMoney(metrics.totalRepaid, currency)} repaid ({metrics.overallPct}%)
          </div>
        </div>

        <div className="p-5 space-y-1">
          <div className="text-xs font-medium text-muted-foreground">Outstanding Balance</div>
          <div className="text-2xl font-bold tabular-nums text-primary">
            {formatMoney(metrics.totalRemaining, currency)}
          </div>
          <div className="text-xs text-muted-foreground">
            Remaining principal across active loans
          </div>
        </div>

        <div className="p-5 space-y-1">
          <div className="text-xs font-medium text-muted-foreground">Monthly Debt Service</div>
          <div className="text-2xl font-semibold tabular-nums text-foreground">
            {formatMoney(metrics.totalMonthlyService, currency)}
          </div>
          <div className="text-xs text-muted-foreground">Scheduled monthly installments</div>
        </div>
      </div>

      {/* Search & Segmented Status Filter */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="relative w-full sm:max-w-xs">
          <Search className="pointer-events-none absolute left-3 top-3 size-4 text-muted-foreground" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search lender, purpose, guarantor..."
            aria-label="Search business loans"
            className="h-10 w-full rounded-md border border-input bg-card pl-9 pr-3 text-sm"
          />
        </div>

        <div className="inline-flex rounded-lg border border-border bg-muted/60 p-1 overflow-x-auto max-w-full">
          {(
            [
              { id: 'all', label: `All (${loans.length})` },
              { id: 'active', label: `Active (${metrics.activeCount})` },
              { id: 'settled', label: `Settled (${metrics.settledCount})` },
              { id: 'pending', label: `Pending (${metrics.pendingCount})` },
            ] as const
          ).map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setStatusFilter(f.id)}
              className={`rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                statusFilter === f.id
                  ? 'bg-card text-foreground shadow-xs font-semibold'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>
      </div>

      {/* Facility List */}
      {filteredLoans.length === 0 ? (
        <EmptyState
          icon={Landmark}
          title={loans.length === 0 ? 'No business loans recorded' : 'No matching loan facilities'}
          description={
            loans.length === 0
              ? 'Register bank loans, equipment financing, or working capital credit lines to track installments, approvals, and payoffs.'
              : 'Adjust your search terms or switch the status filter above.'
          }
          actionLabel={loans.length === 0 ? 'Add First Loan Facility' : undefined}
          onAction={loans.length === 0 ? openCreateModal : undefined}
        />
      ) : (
        <div className="space-y-4">
          {filteredLoans.map((l) => {
            const paid = Math.max(0, Number(l.principal || 0) - Number(l.balanceRemaining || 0));
            const pct =
              l.principal > 0 ? Math.min(100, Math.round((paid / l.principal) * 100)) : 100;
            const disbAcct = accounts.find((a) => a.id === l.disbursementAccountId);
            const loanTypeLabel = LOAN_TYPE_LABELS[l.loanType || 'working_capital'];

            return (
              <article
                key={l.id}
                className="rounded-xl border border-border bg-card p-5 sm:p-6 space-y-4"
              >
                {/* Header Row */}
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                      <span>{loanTypeLabel}</span>
                      <span aria-hidden="true">·</span>
                      <span className="tabular-nums">{l.interestRate}% p.a.</span>
                      <span aria-hidden="true">·</span>
                      <span className="tabular-nums">{l.tenureMonths || 12} months</span>
                      <span aria-hidden="true">·</span>
                      <span className="tabular-nums">Maturity {l.dueDate}</span>
                    </div>

                    <div className="flex flex-wrap items-center gap-2.5">
                      <h3 className="text-lg font-semibold text-foreground">{l.lender}</h3>
                      <StatusLabel status={l.status} />
                      {l.approvalStatus && (
                        <span className="text-xs font-medium capitalize text-muted-foreground">
                          · {l.approvalStatus}
                        </span>
                      )}
                    </div>
                  </div>

                  {isCeo && (
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => openEditModal(l)}
                        className="inline-flex h-9 items-center gap-1.5 rounded-md border border-border bg-background px-3 text-xs font-medium text-foreground hover:bg-secondary whitespace-nowrap cursor-pointer"
                      >
                        <Pencil className="size-3.5" />
                        Edit Facility
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeleteTarget(l)}
                        aria-label={`Delete ${l.lender}`}
                        className="inline-flex h-9 items-center justify-center rounded-md border border-border bg-background px-2.5 text-muted-foreground hover:border-destructive/40 hover:bg-destructive/10 hover:text-destructive cursor-pointer"
                      >
                        <Trash2 className="size-3.5" />
                      </button>
                    </div>
                  )}
                </div>

                {/* 4-Column Tabular Metrics */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 border-y border-border py-3.5 tabular-nums">
                  <div>
                    <div className="text-xs text-muted-foreground">Principal</div>
                    <div className="mt-0.5 text-sm font-semibold text-foreground">
                      {formatMoney(l.principal, currency)}
                    </div>
                  </div>
                  <div>
                    <div className="text-xs text-muted-foreground">Amount Repaid</div>
                    <div className="mt-0.5 text-sm font-semibold text-emerald-700 dark:text-emerald-400">
                      {formatMoney(paid, currency)}
                    </div>
                  </div>
                  <div>
                    <div className="text-xs text-muted-foreground">Balance Remaining</div>
                    <div className="mt-0.5 text-base font-bold text-primary">
                      {formatMoney(l.balanceRemaining, currency)}
                    </div>
                  </div>
                  <div>
                    <div className="text-xs text-muted-foreground">Monthly Installment</div>
                    <div className="mt-0.5 text-sm font-semibold text-foreground">
                      {formatMoney(l.monthlyInstallment, currency)}
                    </div>
                  </div>
                </div>

                {/* Progress Bar */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs text-muted-foreground tabular-nums">
                    <span>Paydown Progress</span>
                    <span className="font-medium text-foreground">{pct}% settled</span>
                  </div>
                  <div className="h-2 w-full overflow-hidden rounded-full bg-muted">
                    <div className="h-full bg-primary transition-all" style={{ width: `${pct}%` }} />
                  </div>
                </div>

                {/* Details & Action Strip */}
                <div className="flex flex-wrap items-end justify-between gap-3 pt-1">
                  <div className="space-y-1 text-xs text-muted-foreground max-w-2xl">
                    {l.purpose && (
                      <p className="text-foreground">
                        <span className="text-muted-foreground">Purpose:</span> {l.purpose}
                      </p>
                    )}
                    <p>
                      {disbAcct ? `Account: ${disbAcct.name}` : 'No linked disbursement account'}
                      {l.collateral ? ` · Collateral: ${l.collateral}` : ''}
                      {l.guarantorName
                        ? ` · Guarantor: ${l.guarantorName}${l.guarantorPhone ? ` (${l.guarantorPhone})` : ''}`
                        : ''}
                    </p>
                    {l.lastEditedAt && (
                      <p className="text-[11px] text-muted-foreground">
                        Last edited {formatDate(l.lastEditedAt)}
                        {l.lastEditedBy ? ` by ${l.lastEditedBy}` : ''}
                      </p>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {isCeo && l.approvalStatus === 'pending' && (
                      <>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void setApproval(l, 'declined')}
                          className="min-h-[36px] rounded-md border border-border bg-background px-3 text-xs font-medium text-destructive hover:bg-destructive/10 cursor-pointer"
                        >
                          Decline
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void setApproval(l, 'approved')}
                          className="min-h-[36px] rounded-md border border-primary/40 bg-background px-3 text-xs font-medium text-primary hover:bg-primary/10 cursor-pointer"
                        >
                          Approve
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void setApproval(l, 'disbursed')}
                          className="min-h-[36px] rounded-md bg-emerald-700 px-3 text-xs font-semibold text-white hover:bg-emerald-800 cursor-pointer"
                        >
                          Approve &amp; Disburse
                        </button>
                      </>
                    )}

                    {isCeo && l.approvalStatus === 'approved' && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void setApproval(l, 'disbursed')}
                        className="min-h-[36px] rounded-md bg-emerald-700 px-3 text-xs font-semibold text-white hover:bg-emerald-800 cursor-pointer"
                      >
                        Disburse to Account
                      </button>
                    )}

                    {l.status === 'active' && l.balanceRemaining > 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          setRepayTarget(l);
                          setRepayAmt(
                            String(
                              Math.min(
                                l.balanceRemaining,
                                l.monthlyInstallment || l.balanceRemaining
                              )
                            )
                          );
                          setRepayAcct(accounts[0]?.id || '');
                        }}
                        className="inline-flex min-h-[36px] items-center gap-1.5 rounded-md bg-primary px-4 text-xs font-semibold text-primary-foreground hover:bg-primary/90 cursor-pointer whitespace-nowrap"
                      >
                        <CheckCircle2 className="size-3.5" />
                        Record Repayment
                      </button>
                    )}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Create / Edit Loan Facility Modal */}
      {modal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="loan-modal-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
          onClick={() => !busy && setModal(null)}
        >
          <form
            onSubmit={submitModal}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-2xl rounded-xl border border-border bg-card p-6 text-card-foreground shadow-xl space-y-5 max-h-[90vh] overflow-y-auto"
          >
            <div className="flex items-start justify-between gap-3 border-b border-border pb-3">
              <div>
                <h2 id="loan-modal-title" className="text-lg font-semibold">
                  {modal.mode === 'create' ? 'New Business Loan Facility' : 'Edit Loan Facility'}
                </h2>
                <p className="text-xs text-muted-foreground mt-0.5">
                  {modal.mode === 'create'
                    ? 'Enter lender terms, collateral, guarantor, and installment calculation.'
                    : 'Only the CEO / Administrator can edit loan terms, balances, or approval status.'}
                </p>
              </div>
              <button
                type="button"
                disabled={busy}
                onClick={() => setModal(null)}
                aria-label="Close dialog"
                className="rounded-md p-1.5 text-muted-foreground hover:bg-secondary cursor-pointer"
              >
                <X className="size-4" />
              </button>
            </div>

            <div className="grid gap-3.5 sm:grid-cols-3">
              <label className="block space-y-1 text-xs font-medium sm:col-span-2">
                <span>Lender / Institution *</span>
                <input
                  required
                  placeholder="e.g. GCB Bank SME / Fidelity Bank / Director Facility"
                  value={modal.lender}
                  onChange={(e) => setModal({ ...modal, lender: e.target.value })}
                  className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
                />
              </label>

              <label className="block space-y-1 text-xs font-medium">
                <span>Loan Type</span>
                <select
                  value={modal.loanType}
                  onChange={(e) =>
                    setModal({
                      ...modal,
                      loanType: e.target.value as NonNullable<BusinessLoan['loanType']>,
                    })
                  }
                  className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
                >
                  <option value="working_capital">Working Capital</option>
                  <option value="equipment">Equipment / Machinery</option>
                  <option value="expansion">Branch Expansion</option>
                  <option value="emergency">Emergency Bridge</option>
                  <option value="overdraft">Bank Overdraft</option>
                  <option value="other">Other</option>
                </select>
              </label>

              <label className="block space-y-1 text-xs font-medium">
                <span>Principal Amount ({currency}) *</span>
                <input
                  required
                  type="number"
                  step="0.01"
                  min="1"
                  value={modal.principal}
                  onChange={(e) => setModal({ ...modal, principal: e.target.value })}
                  className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm font-mono tabular-nums"
                />
              </label>

              <label className="block space-y-1 text-xs font-medium">
                <span>Annual Interest Rate (%)</span>
                <input
                  type="number"
                  step="0.1"
                  min="0"
                  value={modal.interestRate}
                  onChange={(e) => setModal({ ...modal, interestRate: e.target.value })}
                  className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm font-mono tabular-nums"
                />
              </label>

              <label className="block space-y-1 text-xs font-medium">
                <span>Tenure (Months)</span>
                <input
                  type="number"
                  min="1"
                  max="240"
                  value={modal.tenureMonths}
                  onChange={(e) => setModal({ ...modal, tenureMonths: e.target.value })}
                  className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm font-mono tabular-nums"
                />
              </label>

              <label className="block space-y-1 text-xs font-medium">
                <span className="flex items-center justify-between gap-2">
                  <span>Monthly Installment ({currency})</span>
                  {calc.installment > 0 && (
                    <button
                      type="button"
                      onClick={() =>
                        setModal({ ...modal, monthlyInstallment: String(calc.installment) })
                      }
                      className="text-[11px] font-semibold text-primary hover:underline cursor-pointer"
                    >
                      Use auto ({calc.installment.toFixed(2)})
                    </button>
                  )}
                </span>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  placeholder={calc.installment > 0 ? String(calc.installment) : 'Auto'}
                  value={modal.monthlyInstallment}
                  onChange={(e) => setModal({ ...modal, monthlyInstallment: e.target.value })}
                  className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm font-mono tabular-nums"
                />
              </label>

              {modal.mode === 'edit' && (
                <label className="block space-y-1 text-xs font-medium">
                  <span>Remaining Balance ({currency})</span>
                  <input
                    required
                    type="number"
                    step="0.01"
                    min="0"
                    value={modal.balanceRemaining}
                    onChange={(e) => setModal({ ...modal, balanceRemaining: e.target.value })}
                    className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm font-mono tabular-nums"
                  />
                </label>
              )}

              <label className="block space-y-1 text-xs font-medium">
                <span>Final Maturity / Due Date</span>
                <input
                  type="date"
                  value={modal.dueDate}
                  onChange={(e) => setModal({ ...modal, dueDate: e.target.value })}
                  className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
                />
              </label>

              <label className="block space-y-1 text-xs font-medium">
                <span>Disbursement Account</span>
                <select
                  value={modal.disbursementAccountId}
                  onChange={(e) => setModal({ ...modal, disbursementAccountId: e.target.value })}
                  className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
                >
                  {accounts.length === 0 ? (
                    <option value="">No accounts configured</option>
                  ) : (
                    accounts.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.name}
                      </option>
                    ))
                  )}
                </select>
              </label>

              {modal.mode === 'edit' && (
                <>
                  <label className="block space-y-1 text-xs font-medium">
                    <span>Facility Status</span>
                    <select
                      value={modal.status}
                      onChange={(e) =>
                        setModal({
                          ...modal,
                          status: e.target.value as 'active' | 'settled',
                        })
                      }
                      className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
                    >
                      <option value="active">Active</option>
                      <option value="settled">Settled</option>
                    </select>
                  </label>

                  <label className="block space-y-1 text-xs font-medium">
                    <span>Approval Stage</span>
                    <select
                      value={modal.approvalStatus}
                      onChange={(e) =>
                        setModal({
                          ...modal,
                          approvalStatus: e.target.value as NonNullable<
                            BusinessLoan['approvalStatus']
                          >,
                        })
                      }
                      className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
                    >
                      <option value="pending">Pending</option>
                      <option value="approved">Approved</option>
                      <option value="disbursed">Disbursed</option>
                      <option value="declined">Declined</option>
                    </select>
                  </label>
                </>
              )}

              <label className="block space-y-1 text-xs font-medium sm:col-span-3">
                <span>Purpose of Loan</span>
                <input
                  placeholder="e.g. Purchase 3.2m large-format printer head & bulk stock"
                  value={modal.purpose}
                  onChange={(e) => setModal({ ...modal, purpose: e.target.value })}
                  className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
                />
              </label>

              <label className="block space-y-1 text-xs font-medium">
                <span>Collateral / Security</span>
                <input
                  placeholder="e.g. Press machine / Unsecured"
                  value={modal.collateral}
                  onChange={(e) => setModal({ ...modal, collateral: e.target.value })}
                  className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
                />
              </label>

              <label className="block space-y-1 text-xs font-medium">
                <span>Guarantor Full Name</span>
                <input
                  placeholder="Name of guarantor"
                  value={modal.guarantorName}
                  onChange={(e) => setModal({ ...modal, guarantorName: e.target.value })}
                  className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
                />
              </label>

              <label className="block space-y-1 text-xs font-medium">
                <span>Guarantor Phone</span>
                <input
                  placeholder="024 000 0000"
                  value={modal.guarantorPhone}
                  onChange={(e) => setModal({ ...modal, guarantorPhone: e.target.value })}
                  className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm font-mono tabular-nums"
                />
              </label>
            </div>

            {Number(modal.principal || 0) > 0 && (
              <div className="rounded-lg border border-border bg-muted/40 p-4 grid gap-3 sm:grid-cols-3 text-xs tabular-nums">
                <div>
                  <div className="text-muted-foreground">Estimated Interest</div>
                  <div className="mt-0.5 text-sm font-semibold">
                    {formatMoney(calc.interest, currency)}
                  </div>
                </div>
                <div>
                  <div className="text-muted-foreground">Total Repayable</div>
                  <div className="mt-0.5 text-sm font-semibold">
                    {formatMoney(calc.repayable, currency)}
                  </div>
                </div>
                <div>
                  <div className="text-muted-foreground">
                    Suggested Monthly ({Math.max(1, Number(modal.tenureMonths || 1))} mo)
                  </div>
                  <div className="mt-0.5 text-sm font-bold text-primary">
                    {formatMoney(calc.installment, currency)}
                  </div>
                </div>
              </div>
            )}

            <div className="flex flex-wrap justify-end gap-2 border-t border-border pt-4">
              <button
                type="button"
                disabled={busy}
                onClick={() => setModal(null)}
                className="min-h-[40px] rounded-md border border-border bg-background px-4 text-xs font-medium hover:bg-secondary cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={busy}
                className="min-h-[40px] rounded-md bg-primary px-5 text-xs font-semibold text-primary-foreground hover:bg-primary/90 cursor-pointer disabled:opacity-50"
              >
                {busy
                  ? 'Saving...'
                  : modal.mode === 'create'
                  ? 'Submit Loan Facility'
                  : 'Save Loan Changes'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Repayment Modal */}
      {repayTarget && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="repay-modal-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
          onClick={() => !busy && setRepayTarget(null)}
        >
          <form
            onSubmit={submitRepay}
            onClick={(e) => e.stopPropagation()}
            className="max-h-[90vh] w-full max-w-md overflow-y-auto rounded-xl border border-border bg-card p-5 sm:p-6 text-card-foreground shadow-xl space-y-4"
          >
            <div className="flex items-start justify-between gap-2 border-b border-border pb-3">
              <div>
                <h2 id="repay-modal-title" className="text-base font-semibold">
                  Record Loan Repayment
                </h2>
                <p className="text-xs text-muted-foreground mt-0.5">
                  {repayTarget.lender} · Balance{' '}
                  {formatMoney(repayTarget.balanceRemaining, currency)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setRepayTarget(null)}
                className="rounded-md p-1 text-muted-foreground hover:bg-secondary cursor-pointer"
              >
                <X className="size-4" />
              </button>
            </div>

            <label className="block space-y-1 text-xs font-medium">
              <span>Repayment Amount ({currency})</span>
              <input
                required
                type="number"
                step="0.01"
                min="0.01"
                max={repayTarget.balanceRemaining}
                value={repayAmt}
                onChange={(e) => setRepayAmt(e.target.value)}
                className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm font-mono tabular-nums"
              />
            </label>

            <label className="block space-y-1 text-xs font-medium">
              <span>Pay From Account</span>
              <select
                value={repayAcct}
                onChange={(e) => setRepayAcct(e.target.value)}
                className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
              >
                {accounts.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name} ({formatMoney(a.balance, currency)})
                  </option>
                ))}
              </select>
            </label>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setRepayTarget(null)}
                className="min-h-[38px] rounded-md border border-border px-4 text-xs font-medium hover:bg-secondary cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={busy}
                className="min-h-[38px] rounded-md bg-primary px-4 text-xs font-semibold text-primary-foreground hover:bg-primary/90 cursor-pointer disabled:opacity-50"
              >
                {busy ? 'Recording...' : 'Confirm Repayment'}
              </button>
            </div>
          </form>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete Business Loan Facility?"
        message={
          deleteTarget
            ? `Permanently remove "${deleteTarget.lender}" (${formatMoney(deleteTarget.principal, currency)})? Previous payment/account balance movements are not reversed.`
            : ''
        }
        confirmLabel="Delete Facility"
        tone="danger"
        busy={busy}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => void confirmDeleteLoan()}
      />
    </div>
  );
}
