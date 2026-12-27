import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Landmark,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  Trash2,
  Wallet,
  X,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { api } from '../lib/api';
import { formatDate, formatMoney } from '../lib/format';
import type { BusinessLoan, LoanRepaymentPeriod } from '../types/ggap';
import { ConfirmDialog, EmptyState, StatusLabel } from './UiPrimitives';

interface ScheduledPeriod {
  periodKey: string;
  monthIndex: number;
  label: string;
  shortLabel: string;
  dueDate: string;
  suggestedAmount: number;
  paidRecord?: LoanRepaymentPeriod;
}

function buildLoanSchedule(loan: BusinessLoan): ScheduledPeriod[] {
  const totalMonths = Math.max(1, Math.min(240, Math.round(Number(loan.tenureMonths || 12))));
  const baseDate = (() => {
    if (loan.createdAt) {
      const d = new Date(loan.createdAt);
      if (!Number.isNaN(d.getTime())) return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1));
    }
    if (loan.dueDate) {
      const end = new Date(`${loan.dueDate.slice(0, 10)}T00:00:00Z`);
      if (!Number.isNaN(end.getTime())) {
        return new Date(Date.UTC(end.getUTCFullYear(), end.getUTCMonth() - (totalMonths - 1), 1));
      }
    }
    const now = new Date();
    return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
  })();

  const paidByKey = new Map<string, LoanRepaymentPeriod>();
  for (const rep of loan.repayments || []) {
    paidByKey.set(rep.periodKey, rep);
  }

  const fallbackMonthly =
    Number(loan.monthlyInstallment || 0) > 0
      ? Math.round(Number(loan.monthlyInstallment) * 100) / 100
      : Math.round((Number(loan.principal || 0) / totalMonths) * 100) / 100;

  const list: ScheduledPeriod[] = [];
  for (let i = 0; i < totalMonths; i++) {
    const dt = new Date(Date.UTC(baseDate.getUTCFullYear(), baseDate.getUTCMonth() + i, 1));
    const ym = `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}`;
    const monthName = dt.toLocaleDateString('en-GH', { month: 'short', year: 'numeric', timeZone: 'UTC' });
    const dueDt = new Date(Date.UTC(dt.getUTCFullYear(), dt.getUTCMonth() + 1, 0));
    const dueIso = dueDt.toISOString().slice(0, 10);
    const periodKey = `M${i + 1}-${ym}`;
    list.push({
      periodKey,
      monthIndex: i + 1,
      label: `Month ${i + 1} · ${monthName}`,
      shortLabel: monthName,
      dueDate: dueIso,
      suggestedAmount: fallbackMonthly,
      paidRecord: paidByKey.get(periodKey),
    });
  }
  return list;
}

const todayIso = () => new Date().toISOString().slice(0, 10);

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
  const [repaySelectedKeys, setRepaySelectedKeys] = useState<string[]>([]);
  const [repayAmt, setRepayAmt] = useState('');
  const [repayAmtManual, setRepayAmtManual] = useState(false);
  const [repayAcct, setRepayAcct] = useState('');
  const [repayDate, setRepayDate] = useState(todayIso());
  const [repayRef, setRepayRef] = useState('');
  const [repayNotes, setRepayNotes] = useState('');
  const [expandedSchedule, setExpandedSchedule] = useState<Record<string, boolean>>({});
  const [cardTicks, setCardTicks] = useState<Record<string, string[]>>({});
  const [deleteTarget, setDeleteTarget] = useState<BusinessLoan | null>(null);
  const [reverseTarget, setReverseTarget] = useState<{ loan: BusinessLoan; rep: LoanRepaymentPeriod } | null>(null);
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

  function openRepayModal(loan: BusinessLoan, preselectedKeys?: string[]) {
    const schedule = buildLoanSchedule(loan);
    const unpaid = schedule.filter((s) => !s.paidRecord);
    const keys =
      preselectedKeys && preselectedKeys.length > 0
        ? preselectedKeys.filter((k) => unpaid.some((u) => u.periodKey === k))
        : unpaid.length > 0
        ? [unpaid[0].periodKey]
        : [];
    const sum = unpaid
      .filter((u) => keys.includes(u.periodKey))
      .reduce((acc, u) => acc + u.suggestedAmount, 0);
    const defaultAmt =
      sum > 0
        ? Math.min(loan.balanceRemaining, Math.round(sum * 100) / 100)
        : Math.min(loan.balanceRemaining, loan.monthlyInstallment || loan.balanceRemaining);
    setRepayTarget(loan);
    setRepaySelectedKeys(keys);
    setRepayAmt(defaultAmt > 0 ? defaultAmt.toFixed(2) : '');
    setRepayAmtManual(false);
    setRepayAcct(loan.disbursementAccountId || accounts[0]?.id || '');
    setRepayDate(todayIso());
    setRepayRef('');
    setRepayNotes('');
  }

  function toggleModalPeriod(periodKey: string, loan: BusinessLoan) {
    const schedule = buildLoanSchedule(loan);
    setRepaySelectedKeys((prev) => {
      const next = prev.includes(periodKey)
        ? prev.filter((k) => k !== periodKey)
        : [...prev, periodKey];
      if (!repayAmtManual) {
        const total = schedule
          .filter((s) => !s.paidRecord && next.includes(s.periodKey))
          .reduce((acc, s) => acc + s.suggestedAmount, 0);
        const capped = Math.min(loan.balanceRemaining, Math.round(total * 100) / 100);
        setRepayAmt(capped > 0 ? capped.toFixed(2) : '');
      }
      return next;
    });
  }

  function toggleCardTick(loanId: string, periodKey: string) {
    setCardTicks((prev) => {
      const cur = prev[loanId] || [];
      const next = cur.includes(periodKey)
        ? cur.filter((k) => k !== periodKey)
        : [...cur, periodKey];
      return { ...prev, [loanId]: next };
    });
  }

  async function submitRepay(e: React.FormEvent) {
    e.preventDefault();
    if (!repayTarget) return;
    const chosenAccount = repayAcct || accounts[0]?.id || '';
    if (!chosenAccount) {
      toast('Please select an account the loan was paid from.', 'error');
      return;
    }
    const schedule = buildLoanSchedule(repayTarget);
    const selectedPeriods = schedule
      .filter((s) => !s.paidRecord && repaySelectedKeys.includes(s.periodKey))
      .map((s) => ({
        periodKey: s.periodKey,
        label: s.label,
        dueDate: s.dueDate,
        amount: s.suggestedAmount,
      }));
    const amtNum = Number(repayAmt || 0);
    if (amtNum <= 0 && selectedPeriods.length === 0) {
      toast('Tick at least one period or enter a repayment amount.', 'error');
      return;
    }
    setBusy(true);
    try {
      await api.repayLoan(repayTarget.id, amtNum, chosenAccount, {
        periods: selectedPeriods.length > 0 ? selectedPeriods : undefined,
        paymentDate: repayDate,
        reference: repayRef.trim() || undefined,
        notes: repayNotes.trim() || undefined,
      });
      setCardTicks((prev) => ({ ...prev, [repayTarget.id]: [] }));
      setRepayTarget(null);
      setRepaySelectedKeys([]);
      setRepayAmt('');
      setRepayAmtManual(false);
      await refreshWorkspace();
      toast(
        selectedPeriods.length > 1
          ? `${selectedPeriods.length} periods marked paid and linked to account.`
          : selectedPeriods.length === 1
          ? `${selectedPeriods[0].label} marked paid and linked to account.`
          : 'Loan repayment recorded.'
      );
    } catch (err) {
      toast((err as Error).message, 'error');
    } finally {
      setBusy(false);
    }
  }

  async function confirmReverseRepayment() {
    if (!reverseTarget) return;
    setBusy(true);
    try {
      await api.reverseLoanRepayment(reverseTarget.loan.id, reverseTarget.rep.periodKey);
      setReverseTarget(null);
      await refreshWorkspace();
      toast('Repayment reversed and restored to linked account.');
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
            const schedule = buildLoanSchedule(l);
            const paidPeriodsCount = schedule.filter((s) => Boolean(s.paidRecord)).length;
            const customReps = (l.repayments || []).filter(
              (r) => !schedule.some((s) => s.periodKey === r.periodKey)
            );
            const isScheduleOpen = Boolean(expandedSchedule[l.id]);
            const tickedForLoan = (cardTicks[l.id] || []).filter((k) =>
              schedule.some((s) => s.periodKey === k && !s.paidRecord)
            );
            const tickedTotal = schedule
              .filter((s) => tickedForLoan.includes(s.periodKey))
              .reduce((acc, s) => acc + s.suggestedAmount, 0);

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

                    <button
                      type="button"
                      onClick={() =>
                        setExpandedSchedule((prev) => ({ ...prev, [l.id]: !prev[l.id] }))
                      }
                      className="inline-flex min-h-[36px] items-center gap-1.5 rounded-md border border-border bg-background px-3 text-xs font-medium text-foreground hover:bg-secondary cursor-pointer whitespace-nowrap"
                    >
                      {isScheduleOpen ? (
                        <ChevronUp className="size-3.5" />
                      ) : (
                        <ChevronDown className="size-3.5" />
                      )}
                      Schedule ({paidPeriodsCount}/{schedule.length} paid)
                    </button>

                    {l.status === 'active' && l.balanceRemaining > 0 && (
                      <button
                        type="button"
                        onClick={() => openRepayModal(l, tickedForLoan)}
                        className="inline-flex min-h-[36px] items-center gap-1.5 rounded-md bg-primary px-4 text-xs font-semibold text-primary-foreground hover:bg-primary/90 cursor-pointer whitespace-nowrap"
                      >
                        <CheckCircle2 className="size-3.5" />
                        {tickedForLoan.length > 0
                          ? `Pay ${tickedForLoan.length} Selected`
                          : 'Record Repayment'}
                      </button>
                    )}
                  </div>
                </div>

                {/* Expandable Monthly / Period Repayment Checklist */}
                {isScheduleOpen && (
                  <div className="border-t border-border pt-4 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <h4 className="text-xs font-semibold text-foreground">
                          Monthly Repayment Schedule — tick one or more periods to mark paid
                        </h4>
                        <p className="text-[11px] text-muted-foreground">
                          {paidPeriodsCount} of {schedule.length} scheduled periods paid
                          {customReps.length > 0 ? ` · ${customReps.length} custom payment(s)` : ''}
                        </p>
                      </div>
                      {l.status === 'active' && l.balanceRemaining > 0 && (
                        <div className="flex items-center gap-2 text-xs">
                          <button
                            type="button"
                            onClick={() =>
                              setCardTicks((prev) => ({
                                ...prev,
                                [l.id]: schedule.filter((s) => !s.paidRecord).map((s) => s.periodKey),
                              }))
                            }
                            className="font-medium text-primary hover:underline cursor-pointer"
                          >
                            Tick all unpaid
                          </button>
                          {tickedForLoan.length > 0 && (
                            <button
                              type="button"
                              onClick={() => setCardTicks((prev) => ({ ...prev, [l.id]: [] }))}
                              className="font-medium text-muted-foreground hover:text-foreground cursor-pointer"
                            >
                              Clear
                            </button>
                          )}
                        </div>
                      )}
                    </div>

                    <div className="overflow-x-auto rounded-lg border border-border">
                      <table className="w-full text-left text-xs">
                        <thead className="bg-muted/50 text-muted-foreground">
                          <tr>
                            <th className="w-10 px-3 py-2 text-center">Paid</th>
                            <th className="px-3 py-2 font-medium">Period / Month</th>
                            <th className="px-3 py-2 font-medium">Due Date</th>
                            <th className="px-3 py-2 font-medium text-right">Amount</th>
                            <th className="px-3 py-2 font-medium">Paid From Account</th>
                            <th className="px-3 py-2 font-medium">Date / Ref</th>
                            <th className="px-3 py-2 font-medium text-right">Status</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-border">
                          {schedule.map((row) => {
                            const rep = row.paidRecord;
                            const isChecked = tickedForLoan.includes(row.periodKey);
                            return (
                              <tr
                                key={row.periodKey}
                                className={
                                  rep
                                    ? 'bg-emerald-500/5'
                                    : isChecked
                                    ? 'bg-primary/5'
                                    : 'hover:bg-muted/25'
                                }
                              >
                                <td className="px-3 py-2.5 text-center">
                                  {rep ? (
                                    <CheckCircle2 className="mx-auto size-4 text-emerald-600 dark:text-emerald-400" />
                                  ) : (
                                    <input
                                      type="checkbox"
                                      disabled={l.status !== 'active' || l.balanceRemaining <= 0}
                                      checked={isChecked}
                                      onChange={() => toggleCardTick(l.id, row.periodKey)}
                                      aria-label={`Select ${row.label} for repayment`}
                                      className="size-4 accent-primary cursor-pointer disabled:cursor-not-allowed"
                                    />
                                  )}
                                </td>
                                <td className="px-3 py-2.5 font-medium text-foreground whitespace-nowrap">
                                  {row.label}
                                </td>
                                <td className="px-3 py-2.5 text-muted-foreground tabular-nums whitespace-nowrap">
                                  {formatDate(row.dueDate)}
                                </td>
                                <td className="px-3 py-2.5 text-right font-mono font-semibold tabular-nums">
                                  {formatMoney(rep ? rep.amount : row.suggestedAmount, currency)}
                                </td>
                                <td className="px-3 py-2.5 text-foreground whitespace-nowrap">
                                  {rep ? rep.moneyAccountName : <span className="text-muted-foreground">—</span>}
                                </td>
                                <td className="px-3 py-2.5 text-muted-foreground whitespace-nowrap">
                                  {rep ? (
                                    <>
                                      {formatDate(rep.paymentDate)}
                                      {rep.reference ? ` · ${rep.reference}` : ''}
                                    </>
                                  ) : (
                                    '—'
                                  )}
                                </td>
                                <td className="px-3 py-2.5 text-right whitespace-nowrap">
                                  {rep ? (
                                    <div className="inline-flex items-center gap-2">
                                      <span className="font-semibold text-emerald-700 dark:text-emerald-400">
                                        Paid
                                      </span>
                                      {isCeo && (
                                        <button
                                          type="button"
                                          title="Undo / untick this period"
                                          onClick={() => setReverseTarget({ loan: l, rep })}
                                          className="rounded border border-border p-1 text-muted-foreground hover:text-destructive hover:border-destructive/40 cursor-pointer"
                                        >
                                          <RotateCcw className="size-3" />
                                        </button>
                                      )}
                                    </div>
                                  ) : (
                                    <span className="text-muted-foreground">Unpaid</span>
                                  )}
                                </td>
                              </tr>
                            );
                          })}

                          {customReps.map((rep) => (
                            <tr key={rep.periodKey} className="bg-emerald-500/5">
                              <td className="px-3 py-2.5 text-center">
                                <CheckCircle2 className="mx-auto size-4 text-emerald-600 dark:text-emerald-400" />
                              </td>
                              <td className="px-3 py-2.5 font-medium text-foreground">{rep.label}</td>
                              <td className="px-3 py-2.5 text-muted-foreground">—</td>
                              <td className="px-3 py-2.5 text-right font-mono font-semibold tabular-nums">
                                {formatMoney(rep.amount, currency)}
                              </td>
                              <td className="px-3 py-2.5 text-foreground">{rep.moneyAccountName}</td>
                              <td className="px-3 py-2.5 text-muted-foreground whitespace-nowrap">
                                {formatDate(rep.paymentDate)}
                                {rep.reference ? ` · ${rep.reference}` : ''}
                              </td>
                              <td className="px-3 py-2.5 text-right whitespace-nowrap">
                                <div className="inline-flex items-center gap-2">
                                  <span className="font-semibold text-emerald-700 dark:text-emerald-400">
                                    Paid
                                  </span>
                                  {isCeo && (
                                    <button
                                      type="button"
                                      title="Undo custom repayment"
                                      onClick={() => setReverseTarget({ loan: l, rep })}
                                      className="rounded border border-border p-1 text-muted-foreground hover:text-destructive hover:border-destructive/40 cursor-pointer"
                                    >
                                      <RotateCcw className="size-3" />
                                    </button>
                                  )}
                                </div>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>

                    {tickedForLoan.length > 0 && l.status === 'active' && l.balanceRemaining > 0 && (
                      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-primary/30 bg-primary/5 px-4 py-3 text-xs">
                        <div className="text-foreground">
                          <span className="font-semibold">{tickedForLoan.length} period(s) ticked</span>
                          <span className="text-muted-foreground">
                            {' '}· Suggested total{' '}
                          </span>
                          <span className="font-mono font-bold tabular-nums">
                            {formatMoney(Math.min(l.balanceRemaining, tickedTotal), currency)}
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => openRepayModal(l, tickedForLoan)}
                          className="inline-flex min-h-[34px] items-center gap-1.5 rounded-md bg-primary px-4 text-xs font-semibold text-primary-foreground hover:bg-primary/90 cursor-pointer"
                        >
                          <Wallet className="size-3.5" />
                          Choose Account &amp; Mark Paid
                        </button>
                      </div>
                    )}
                  </div>
                )}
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

      {/* Upgraded Multi-Period Repayment Modal */}
      {repayTarget && (() => {
        const schedule = buildLoanSchedule(repayTarget);
        const unpaidRows = schedule.filter((s) => !s.paidRecord);
        const selectedAcctObj = accounts.find((a) => a.id === repayAcct) || accounts[0];
        const amtNum = Math.max(0, Number(repayAmt || 0));
        const overAccountBal = Boolean(selectedAcctObj && amtNum > selectedAcctObj.balance);
        const newLoanBalance = Math.max(0, Math.round((repayTarget.balanceRemaining - amtNum) * 100) / 100);

        return (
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
              className="max-h-[92vh] w-full max-w-xl overflow-y-auto rounded-xl border border-border bg-card p-5 sm:p-6 text-card-foreground shadow-xl space-y-4"
            >
              <div className="flex items-start justify-between gap-2 border-b border-border pb-3">
                <div>
                  <h2 id="repay-modal-title" className="text-base font-semibold">
                    Record Loan Repayment
                  </h2>
                  <p className="text-xs text-muted-foreground mt-0.5 tabular-nums">
                    {repayTarget.lender} · Remaining balance{' '}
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

              {/* 1. Tick one or more periods */}
              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-foreground">
                    1. Tick Paid Period(s) — select one or more months
                  </span>
                  {unpaidRows.length > 0 && (
                    <div className="flex items-center gap-2 text-[11px]">
                      <button
                        type="button"
                        onClick={() => {
                          const allKeys = unpaidRows.map((u) => u.periodKey);
                          setRepaySelectedKeys(allKeys);
                          if (!repayAmtManual) {
                            const sum = unpaidRows.reduce((s, u) => s + u.suggestedAmount, 0);
                            setRepayAmt(Math.min(repayTarget.balanceRemaining, sum).toFixed(2));
                          }
                        }}
                        className="font-semibold text-primary hover:underline cursor-pointer"
                      >
                        Select all ({unpaidRows.length})
                      </button>
                      {repaySelectedKeys.length > 0 && (
                        <button
                          type="button"
                          onClick={() => {
                            setRepaySelectedKeys([]);
                            if (!repayAmtManual) setRepayAmt('');
                          }}
                          className="text-muted-foreground hover:text-foreground cursor-pointer"
                        >
                          Clear ticks
                        </button>
                      )}
                    </div>
                  )}
                </div>

                {unpaidRows.length === 0 ? (
                  <p className="rounded-lg border border-dashed border-border p-3 text-xs text-muted-foreground">
                    All scheduled months are already ticked as paid. You can still type a custom amount below to pay down the remaining balance.
                  </p>
                ) : (
                  <div className="max-h-48 overflow-y-auto rounded-lg border border-border divide-y divide-border">
                    {unpaidRows.map((row) => {
                      const checked = repaySelectedKeys.includes(row.periodKey);
                      return (
                        <label
                          key={row.periodKey}
                          className={`flex items-center justify-between gap-3 px-3 py-2.5 text-xs cursor-pointer transition-colors ${
                            checked ? 'bg-primary/5' : 'hover:bg-muted/40'
                          }`}
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => toggleModalPeriod(row.periodKey, repayTarget)}
                              className="size-4 accent-primary cursor-pointer shrink-0"
                            />
                            <div className="min-w-0">
                              <div className="font-medium text-foreground truncate">{row.label}</div>
                              <div className="text-[11px] text-muted-foreground">
                                Due {formatDate(row.dueDate)}
                              </div>
                            </div>
                          </div>
                          <span className="font-mono font-semibold tabular-nums text-foreground shrink-0">
                            {formatMoney(row.suggestedAmount, currency)}
                          </span>
                        </label>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* 2. Type amount & link account */}
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="block space-y-1 text-xs font-medium">
                  <span className="flex items-center justify-between">
                    <span>2. Amount to Pay ({currency})</span>
                    {repayAmtManual && repaySelectedKeys.length > 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          setRepayAmtManual(false);
                          const sum = unpaidRows
                            .filter((u) => repaySelectedKeys.includes(u.periodKey))
                            .reduce((s, u) => s + u.suggestedAmount, 0);
                          setRepayAmt(Math.min(repayTarget.balanceRemaining, sum).toFixed(2));
                        }}
                        className="text-[11px] text-primary hover:underline cursor-pointer"
                      >
                        Use ticked sum
                      </button>
                    )}
                  </span>
                  <input
                    required
                    type="number"
                    step="0.01"
                    min="0.01"
                    max={repayTarget.balanceRemaining}
                    placeholder="Type amount or tick periods"
                    value={repayAmt}
                    onChange={(e) => {
                      setRepayAmt(e.target.value);
                      setRepayAmtManual(true);
                    }}
                    className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm font-mono font-semibold tabular-nums"
                  />
                </label>

                <label className="block space-y-1 text-xs font-medium">
                  <span>3. Payment Date</span>
                  <input
                    type="date"
                    required
                    value={repayDate}
                    onChange={(e) => setRepayDate(e.target.value)}
                    className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
                  />
                </label>
              </div>

              <label className="block space-y-1 text-xs font-medium">
                <span>4. Account Paid From (required)</span>
                <select
                  required
                  value={repayAcct}
                  onChange={(e) => setRepayAcct(e.target.value)}
                  className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
                >
                  {accounts.length === 0 ? (
                    <option value="">No accounts configured</option>
                  ) : (
                    accounts.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.name} — {formatMoney(a.balance, currency)}
                      </option>
                    ))
                  )}
                </select>
                {overAccountBal && (
                  <p className="text-[11px] text-amber-700 dark:text-amber-400">
                    Note: this amount is higher than the current balance in {selectedAcctObj?.name}.
                  </p>
                )}
              </label>

              <div className="grid gap-3 sm:grid-cols-2">
                <label className="block space-y-1 text-xs font-medium">
                  <span>Reference / Receipt # (optional)</span>
                  <input
                    placeholder="Bank slip, MoMo ID, cheque #"
                    value={repayRef}
                    onChange={(e) => setRepayRef(e.target.value)}
                    className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
                  />
                </label>
                <label className="block space-y-1 text-xs font-medium">
                  <span>Note (optional)</span>
                  <input
                    placeholder="e.g. Paid Q1 installment"
                    value={repayNotes}
                    onChange={(e) => setRepayNotes(e.target.value)}
                    className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
                  />
                </label>
              </div>

              {/* Live Summary */}
              <div className="rounded-lg border border-border bg-muted/40 p-3.5 text-xs space-y-1.5 tabular-nums">
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Periods marked paid</span>
                  <span className="font-semibold text-foreground">
                    {repaySelectedKeys.length > 0
                      ? `${repaySelectedKeys.length} selected period(s)`
                      : 'Custom payment (no month ticked)'}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Deducted from</span>
                  <span className="font-semibold text-foreground">
                    {selectedAcctObj ? selectedAcctObj.name : '—'}
                  </span>
                </div>
                <div className="flex justify-between border-t border-border pt-1.5">
                  <span className="text-muted-foreground">New loan balance after payment</span>
                  <span className="font-mono font-bold text-primary">
                    {formatMoney(newLoanBalance, currency)}
                  </span>
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setRepayTarget(null)}
                  className="min-h-[38px] rounded-md border border-border px-4 text-xs font-medium hover:bg-secondary cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={busy || accounts.length === 0}
                  className="min-h-[38px] rounded-md bg-primary px-5 text-xs font-semibold text-primary-foreground hover:bg-primary/90 cursor-pointer disabled:opacity-50"
                >
                  {busy
                    ? 'Recording...'
                    : repaySelectedKeys.length > 0
                    ? `Confirm & Mark ${repaySelectedKeys.length} Paid`
                    : 'Confirm Repayment'}
                </button>
              </div>
            </form>
          </div>
        );
      })()}

      <ConfirmDialog
        open={Boolean(reverseTarget)}
        title="Undo / Reverse This Loan Repayment?"
        message={
          reverseTarget
            ? `Unmark "${reverseTarget.rep.label}" as paid and refund ${formatMoney(reverseTarget.rep.amount, currency)} back to ${reverseTarget.rep.moneyAccountName}?`
            : ''
        }
        confirmLabel="Undo Repayment"
        tone="danger"
        busy={busy}
        onCancel={() => setReverseTarget(null)}
        onConfirm={() => void confirmReverseRepayment()}
      />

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
