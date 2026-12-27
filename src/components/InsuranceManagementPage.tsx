import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Banknote,
  Building2,
  Calendar,
  CalendarCheck2,
  CalendarClock,
  Car,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  FileText,
  GraduationCap,
  HeartPulse,
  Home,
  PauseCircle,
  Pencil,
  PiggyBank,
  PlayCircle,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  Shield,
  ShieldCheck,
  Trash2,
  Umbrella,
  User,
  UserCheck,
  Users,
  Wallet,
  X,
  XCircle,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { api } from '../lib/api';
import { formatDate, formatMoney } from '../lib/format';
import type {
  InsuranceDeductionRecord,
  InsuranceFrequency,
  InsurancePolicy,
  InsurancePolicyStatus,
  InsurancePolicyType,
  InsuranceRelationship,
} from '../types/ggap';
import { ConfirmDialog, EmptyState } from './UiPrimitives';

const todayIso = () => new Date().toISOString().slice(0, 10);

function monthlyFactor(freq: InsuranceFrequency): number {
  if (freq === 'quarterly') return 1 / 3;
  if (freq === 'semi_annual') return 1 / 6;
  if (freq === 'annual') return 1 / 12;
  return 1;
}

function advanceDatePreview(startIso: string, freq: InsuranceFrequency, debitDay: number): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec((startIso || todayIso()).slice(0, 10));
  const base = m
    ? new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, 1))
    : new Date(Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth(), 1));
  const step = freq === 'quarterly' ? 3 : freq === 'semi_annual' ? 6 : freq === 'annual' ? 12 : 1;
  const nextFirst = new Date(Date.UTC(base.getUTCFullYear(), base.getUTCMonth() + step, 1));
  const lastDay = new Date(Date.UTC(nextFirst.getUTCFullYear(), nextFirst.getUTCMonth() + 1, 0)).getUTCDate();
  const day = Math.max(1, Math.min(Math.max(1, Math.min(28, debitDay || 1)), lastDay));
  return new Date(Date.UTC(nextFirst.getUTCFullYear(), nextFirst.getUTCMonth(), day))
    .toISOString()
    .slice(0, 10);
}

const POLICY_TYPE_META: Record<
  InsurancePolicyType,
  {
    label: string;
    desc: string;
    icon: React.ComponentType<{ className?: string }>;
    iconBg: string;
    activeCard: string;
    textAccent: string;
  }
> = {
  health: {
    label: 'Health & Medical',
    desc: 'Hospital & medical cover',
    icon: HeartPulse,
    iconBg: 'bg-rose-500/12 text-rose-600 dark:text-rose-400',
    activeCard: 'border-rose-500 bg-rose-500/8 ring-1 ring-rose-500/40',
    textAccent: 'text-rose-700 dark:text-rose-300',
  },
  life: {
    label: 'Life Insurance',
    desc: 'Term or whole life cover',
    icon: ShieldCheck,
    iconBg: 'bg-blue-500/12 text-blue-600 dark:text-blue-400',
    activeCard: 'border-blue-500 bg-blue-500/8 ring-1 ring-blue-500/40',
    textAccent: 'text-blue-700 dark:text-blue-300',
  },
  education: {
    label: 'Education Plan',
    desc: 'School & university fund',
    icon: GraduationCap,
    iconBg: 'bg-amber-500/12 text-amber-600 dark:text-amber-400',
    activeCard: 'border-amber-500 bg-amber-500/8 ring-1 ring-amber-500/40',
    textAccent: 'text-amber-700 dark:text-amber-300',
  },
  investment_savings: {
    label: 'Savings / Endowment',
    desc: 'Wealth & future payout',
    icon: PiggyBank,
    iconBg: 'bg-emerald-500/12 text-emerald-600 dark:text-emerald-400',
    activeCard: 'border-emerald-500 bg-emerald-500/8 ring-1 ring-emerald-500/40',
    textAccent: 'text-emerald-700 dark:text-emerald-300',
  },
  motor: {
    label: 'Motor / Vehicle',
    desc: 'Private or family car',
    icon: Car,
    iconBg: 'bg-sky-500/12 text-sky-600 dark:text-sky-400',
    activeCard: 'border-sky-500 bg-sky-500/8 ring-1 ring-sky-500/40',
    textAccent: 'text-sky-700 dark:text-sky-300',
  },
  home_property: {
    label: 'Home & Property',
    desc: 'House & contents cover',
    icon: Home,
    iconBg: 'bg-teal-500/12 text-teal-600 dark:text-teal-400',
    activeCard: 'border-teal-500 bg-teal-500/8 ring-1 ring-teal-500/40',
    textAccent: 'text-teal-700 dark:text-teal-300',
  },
  funeral: {
    label: 'Funeral / Family Cover',
    desc: 'Last respect & family plan',
    icon: Umbrella,
    iconBg: 'bg-violet-500/12 text-violet-600 dark:text-violet-400',
    activeCard: 'border-violet-500 bg-violet-500/8 ring-1 ring-violet-500/40',
    textAccent: 'text-violet-700 dark:text-violet-300',
  },
  other: {
    label: 'Other Policy',
    desc: 'Custom personal cover',
    icon: Shield,
    iconBg: 'bg-slate-500/12 text-slate-600 dark:text-slate-300',
    activeCard: 'border-slate-500 bg-slate-500/8 ring-1 ring-slate-500/40',
    textAccent: 'text-slate-700 dark:text-slate-200',
  },
};

const RELATIONSHIP_META: Record<
  InsuranceRelationship,
  { label: string; icon: React.ComponentType<{ className?: string }>; tone: string }
> = {
  self: {
    label: 'Myself (CEO)',
    icon: User,
    tone: 'text-indigo-700 dark:text-indigo-300',
  },
  spouse: {
    label: 'Spouse',
    icon: Users,
    tone: 'text-rose-700 dark:text-rose-300',
  },
  child: {
    label: 'Child',
    icon: GraduationCap,
    tone: 'text-amber-700 dark:text-amber-300',
  },
  parent: {
    label: 'Parent',
    icon: HeartPulse,
    tone: 'text-teal-700 dark:text-teal-300',
  },
  sibling: {
    label: 'Sibling',
    icon: Users,
    tone: 'text-sky-700 dark:text-sky-300',
  },
  other_family: {
    label: 'Other Family',
    icon: Users,
    tone: 'text-violet-700 dark:text-violet-300',
  },
  business_key_person: {
    label: 'Key Person',
    icon: UserCheck,
    tone: 'text-emerald-700 dark:text-emerald-300',
  },
};

const FREQUENCY_LABELS: Record<InsuranceFrequency, string> = {
  monthly: 'Monthly',
  quarterly: 'Quarterly',
  semi_annual: 'Every 6 Months',
  annual: 'Yearly',
};

const STATUS_META: Record<
  InsurancePolicyStatus,
  { label: string; cls: string; icon: React.ComponentType<{ className?: string }> }
> = {
  active: {
    label: 'Active',
    cls: 'border-emerald-500 bg-emerald-500/12 text-emerald-800 dark:text-emerald-300',
    icon: CheckCircle2,
  },
  paused: {
    label: 'Paused',
    cls: 'border-amber-500 bg-amber-500/12 text-amber-800 dark:text-amber-300',
    icon: PauseCircle,
  },
  lapsed: {
    label: 'Lapsed',
    cls: 'border-rose-500 bg-rose-500/12 text-rose-800 dark:text-rose-300',
    icon: AlertTriangle,
  },
  matured: {
    label: 'Matured',
    cls: 'border-sky-500 bg-sky-500/12 text-sky-800 dark:text-sky-300',
    icon: ShieldCheck,
  },
  cancelled: {
    label: 'Cancelled',
    cls: 'border-slate-400 bg-slate-500/12 text-slate-700 dark:text-slate-300',
    icon: XCircle,
  },
};

interface PolicyFormState {
  mode: 'create' | 'edit';
  policyId?: string;
  businessId: string;
  policyNumber: string;
  provider: string;
  policyName: string;
  policyType: InsurancePolicyType;
  insuredPerson: string;
  relationship: InsuranceRelationship;
  beneficiaryName: string;
  premiumAmount: string;
  sumAssured: string;
  frequency: InsuranceFrequency;
  debitDay: string;
  moneyAccountId: string;
  autoDeduct: boolean;
  startDate: string;
  nextDebitDate: string;
  maturityDate: string;
  status: InsurancePolicyStatus;
  notes: string;
  deductNow: boolean;
}

export function InsuranceManagementPage() {
  const { workspace, activeBusiness, user, refreshWorkspace, toast } = useApp();
  const isCeo = user?.role === 'ceo';
  const businesses = workspace?.businesses || [];
  const activeBizId = activeBusiness?.id || businesses[0]?.id || '';
  const allAccounts = workspace?.moneyAccounts || [];

  const [scope, setScope] = useState<'business' | 'all'>('business');
  const [allPoliciesList, setAllPoliciesList] = useState<InsurancePolicy[] | null>(null);
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<'all' | 'self' | 'family' | 'auto' | 'paused'>('all');
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const [modal, setModal] = useState<PolicyFormState | null>(null);
  const [payModal, setPayModal] = useState<InsurancePolicy | null>(null);
  const [payAmount, setPayAmount] = useState('');
  const [payAccountId, setPayAccountId] = useState('');
  const [payDate, setPayDate] = useState(todayIso());
  const [payLabel, setPayLabel] = useState('');
  const [payRef, setPayRef] = useState('');
  const [payNotes, setPayNotes] = useState('');
  const [payAdvance, setPayAdvance] = useState(true);
  const [deleteTarget, setDeleteTarget] = useState<InsurancePolicy | null>(null);
  const [reverseTarget, setReverseTarget] = useState<{
    policy: InsurancePolicy;
    deduction: InsuranceDeductionRecord;
  } | null>(null);
  const [busy, setBusy] = useState(false);

  const currency = activeBusiness?.currency || 'GHS';

  const workspacePolicies = useMemo(
    () => (workspace?.insurancePolicies || []).filter((p) => p.businessId === activeBizId),
    [workspace?.insurancePolicies, activeBizId]
  );

  useEffect(() => {
    if (scope !== 'all' || !isCeo) return;
    let cancelled = false;
    api
      .listInsurancePolicies({ scope: 'all' })
      .then((list) => {
        if (!cancelled) setAllPoliciesList(list);
      })
      .catch(() => {
        if (!cancelled) setAllPoliciesList(workspace?.insurancePolicies || []);
      });
    return () => {
      cancelled = true;
    };
  }, [scope, isCeo, workspace?.insurancePolicies]);

  const policies = scope === 'all' && allPoliciesList ? allPoliciesList : workspacePolicies;

  const accountById = useMemo(() => {
    const map = new Map<string, (typeof allAccounts)[number]>();
    for (const a of allAccounts) map.set(a.id, a);
    return map;
  }, [allAccounts]);

  const businessById = useMemo(() => {
    const map = new Map<string, (typeof businesses)[number]>();
    for (const b of businesses) map.set(b.id, b);
    return map;
  }, [businesses]);

  const today = todayIso();
  const in30Days = new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10);

  const stats = useMemo(() => {
    const active = policies.filter((p) => p.status === 'active');
    const autoOn = active.filter((p) => p.autoDeduct);
    const monthlyCommitment = active.reduce(
      (sum, p) => sum + Number(p.premiumAmount || 0) * monthlyFactor(p.frequency),
      0
    );
    const totalPaidAll = policies.reduce((sum, p) => sum + Number(p.totalPaid || 0), 0);
    const dueNow = active.filter((p) => p.nextDebitDate && p.nextDebitDate <= today);
    const dueSoon = active.filter(
      (p) => p.nextDebitDate && p.nextDebitDate > today && p.nextDebitDate <= in30Days
    );
    const dueNowAmount = dueNow.reduce((sum, p) => sum + Number(p.premiumAmount || 0), 0);
    const upcoming30Amount = [...dueNow, ...dueSoon].reduce(
      (sum, p) => sum + Number(p.premiumAmount || 0),
      0
    );
    return {
      activeCount: active.length,
      autoOnCount: autoOn.length,
      pausedCount: policies.filter((p) => p.status !== 'active').length,
      monthlyCommitment,
      totalPaidAll,
      dueNowCount: dueNow.length,
      dueNowAmount,
      dueSoonCount: dueSoon.length,
      upcoming30Amount,
    };
  }, [policies, today, in30Days]);

  const accountExposure = useMemo(() => {
    const map = new Map<
      string,
      { id: string; name: string; balance: number | null; monthlyTotal: number; count: number }
    >();
    for (const p of policies) {
      if (p.status !== 'active') continue;
      const acct = accountById.get(p.moneyAccountId);
      const existing = map.get(p.moneyAccountId);
      const monthlyVal = Number(p.premiumAmount || 0) * monthlyFactor(p.frequency);
      if (existing) {
        existing.monthlyTotal += monthlyVal;
        existing.count += 1;
      } else {
        const lastDed = p.deductions?.[0];
        map.set(p.moneyAccountId, {
          id: p.moneyAccountId,
          name: acct?.name || lastDed?.moneyAccountName || 'Linked Business Account',
          balance: acct ? acct.balance : null,
          monthlyTotal: monthlyVal,
          count: 1,
        });
      }
    }
    return Array.from(map.values()).sort((a, b) => b.monthlyTotal - a.monthlyTotal);
  }, [policies, accountById]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return policies.filter((p) => {
      if (filter === 'self' && p.relationship !== 'self') return false;
      if (filter === 'family' && (p.relationship === 'self' || p.relationship === 'business_key_person')) {
        return false;
      }
      if (filter === 'auto' && !(p.status === 'active' && p.autoDeduct)) return false;
      if (filter === 'paused' && p.status === 'active') return false;
      if (!q) return true;
      return `${p.policyName} ${p.provider} ${p.insuredPerson} ${p.policyNumber || ''} ${p.beneficiaryName || ''}`
        .toLowerCase()
        .includes(q);
    });
  }, [policies, filter, search]);

  if (!isCeo) {
    return (
      <div className="mx-auto max-w-xl py-16">
        <EmptyState
          icon={Shield}
          title="CEO Access Required"
          description="Personal and family insurance policies funded by business accounts are private and managed exclusively by the CEO / Administrator."
        />
      </div>
    );
  }

  function openCreateModal() {
    const defaultBiz = activeBizId;
    const defaultAccts = allAccounts.filter((a) => a.businessId === defaultBiz);
    const start = todayIso();
    const day = Math.min(28, Math.max(1, new Date().getDate()));
    setModal({
      mode: 'create',
      businessId: defaultBiz,
      policyNumber: '',
      provider: '',
      policyName: '',
      policyType: 'health',
      insuredPerson: '',
      relationship: 'self',
      beneficiaryName: '',
      premiumAmount: '',
      sumAssured: '',
      frequency: 'monthly',
      debitDay: String(day),
      moneyAccountId: defaultAccts[0]?.id || allAccounts[0]?.id || '',
      autoDeduct: true,
      startDate: start,
      nextDebitDate: advanceDatePreview(start, 'monthly', day),
      maturityDate: '',
      status: 'active',
      notes: '',
      deductNow: false,
    });
  }

  function openEditModal(policy: InsurancePolicy) {
    setModal({
      mode: 'edit',
      policyId: policy.id,
      businessId: policy.businessId,
      policyNumber: policy.policyNumber || '',
      provider: policy.provider,
      policyName: policy.policyName,
      policyType: policy.policyType,
      insuredPerson: policy.insuredPerson,
      relationship: policy.relationship,
      beneficiaryName: policy.beneficiaryName || '',
      premiumAmount: String(policy.premiumAmount),
      sumAssured: policy.sumAssured ? String(policy.sumAssured) : '',
      frequency: policy.frequency,
      debitDay: String(policy.debitDay || 1),
      moneyAccountId: policy.moneyAccountId,
      autoDeduct: policy.autoDeduct,
      startDate: policy.startDate,
      nextDebitDate: policy.nextDebitDate,
      maturityDate: policy.maturityDate || '',
      status: policy.status,
      notes: policy.notes || '',
      deductNow: false,
    });
  }

  function openPayModal(policy: InsurancePolicy) {
    setPayModal(policy);
    setPayAmount(String(policy.premiumAmount));
    setPayAccountId(policy.moneyAccountId || allAccounts[0]?.id || '');
    setPayDate(todayIso());
    setPayLabel('');
    setPayRef('');
    setPayNotes('');
    setPayAdvance(true);
  }

  async function reloadAfterChange() {
    await refreshWorkspace();
    if (scope === 'all') {
      try {
        const list = await api.listInsurancePolicies({ scope: 'all' });
        setAllPoliciesList(list);
      } catch {
        // ignore
      }
    }
  }

  async function submitModal(e: React.FormEvent) {
    e.preventDefault();
    if (!modal) return;
    const premium = Number(modal.premiumAmount || 0);
    if (!modal.provider.trim() || !modal.policyName.trim() || !modal.insuredPerson.trim()) {
      toast('Enter provider, policy name, and insured person name.', 'error');
      return;
    }
    if (premium <= 0) {
      toast('Enter a positive premium amount.', 'error');
      return;
    }
    if (!modal.moneyAccountId) {
      toast('Select an account to deduct premiums from.', 'error');
      return;
    }
    setBusy(true);
    try {
      const payload = {
        businessId: modal.businessId,
        policyNumber: modal.policyNumber.trim(),
        provider: modal.provider.trim(),
        policyName: modal.policyName.trim(),
        policyType: modal.policyType,
        insuredPerson: modal.insuredPerson.trim(),
        relationship: modal.relationship,
        beneficiaryName: modal.beneficiaryName.trim(),
        premiumAmount: premium,
        sumAssured: modal.sumAssured.trim() ? Number(modal.sumAssured) : undefined,
        frequency: modal.frequency,
        debitDay: Math.max(1, Math.min(28, Number(modal.debitDay || 1))),
        moneyAccountId: modal.moneyAccountId,
        autoDeduct: modal.autoDeduct,
        startDate: modal.startDate,
        nextDebitDate: modal.nextDebitDate,
        maturityDate: modal.maturityDate || '',
        status: modal.status,
        notes: modal.notes.trim(),
        ...(modal.mode === 'create' ? { deductNow: modal.deductNow } : {}),
      };
      if (modal.mode === 'create') {
        await api.createInsurancePolicy(payload);
        toast(
          modal.deductNow
            ? 'Insurance policy added and first premium deducted from account.'
            : 'Insurance policy registered.'
        );
      } else if (modal.policyId) {
        await api.updateInsurancePolicy(modal.policyId, payload);
        toast('Insurance policy updated.');
      }
      setModal(null);
      await reloadAfterChange();
    } catch (err) {
      toast((err as Error).message, 'error');
    } finally {
      setBusy(false);
    }
  }

  async function toggleAutoDeduct(policy: InsurancePolicy) {
    setBusy(true);
    try {
      await api.updateInsurancePolicy(policy.id, { autoDeduct: !policy.autoDeduct });
      await reloadAfterChange();
      toast(
        !policy.autoDeduct
          ? `Auto-debit enabled for ${policy.policyName}.`
          : `Auto-debit paused for ${policy.policyName}.`
      );
    } catch (err) {
      toast((err as Error).message, 'error');
    } finally {
      setBusy(false);
    }
  }

  async function handleRunDue() {
    setBusy(true);
    try {
      const res = await api.runDueInsuranceDeductions();
      await reloadAfterChange();
      if (res.processedCount > 0) {
        toast(
          `Processed ${res.processedCount} due deduction(s) totaling ${formatMoney(res.totalAmount, currency)}.`
        );
      } else {
        toast('No auto-debit insurance premiums are due right now.');
      }
    } catch (err) {
      toast((err as Error).message, 'error');
    } finally {
      setBusy(false);
    }
  }

  async function submitPay(e: React.FormEvent) {
    e.preventDefault();
    if (!payModal) return;
    const amt = Number(payAmount || 0);
    if (amt <= 0 || !payAccountId) {
      toast('Enter a positive amount and select an account.', 'error');
      return;
    }
    setBusy(true);
    try {
      await api.recordInsurancePayment(payModal.id, {
        amount: amt,
        moneyAccountId: payAccountId,
        paymentDate: payDate,
        label: payLabel.trim() || undefined,
        reference: payRef.trim() || undefined,
        notes: payNotes.trim() || undefined,
        advanceSchedule: payAdvance,
      });
      setPayModal(null);
      await reloadAfterChange();
      toast('Insurance payment recorded and deducted from account.');
    } catch (err) {
      toast((err as Error).message, 'error');
    } finally {
      setBusy(false);
    }
  }

  async function confirmReverseDeduction() {
    if (!reverseTarget) return;
    setBusy(true);
    try {
      await api.reverseInsuranceDeduction(reverseTarget.policy.id, reverseTarget.deduction.id);
      setReverseTarget(null);
      await reloadAfterChange();
      toast('Deduction reversed and refunded back to the linked account.');
    } catch (err) {
      toast((err as Error).message, 'error');
    } finally {
      setBusy(false);
    }
  }

  async function confirmDeletePolicy() {
    if (!deleteTarget) return;
    setBusy(true);
    try {
      await api.deleteInsurancePolicy(deleteTarget.id);
      setDeleteTarget(null);
      await reloadAfterChange();
      toast('Insurance policy deleted.');
    } catch (err) {
      toast((err as Error).message, 'error');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-5">
      {/* Page Header */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight flex items-center gap-2.5 text-foreground">
            <span className="flex size-9 items-center justify-center rounded-xl bg-teal-500/12 text-teal-600 dark:text-teal-400">
              <ShieldCheck className="size-5" />
            </span>
            Personal &amp; Family Insurance
          </h1>
          <p className="text-xs sm:text-sm text-muted-foreground mt-1 max-w-2xl">
            Track life, health, education, motor, and family policies funded automatically from your business accounts. Private to CEO.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={busy}
            onClick={() => void handleRunDue()}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-border bg-card px-3.5 text-xs font-medium text-foreground hover:bg-secondary cursor-pointer whitespace-nowrap disabled:opacity-50"
          >
            <RefreshCw className={`size-3.5 ${busy ? 'animate-spin' : ''}`} />
            Run Due Auto-Debits{stats.dueNowCount > 0 ? ` (${stats.dueNowCount})` : ''}
          </button>
          <button
            type="button"
            onClick={openCreateModal}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-primary px-4 text-xs font-semibold text-primary-foreground hover:bg-primary/90 cursor-pointer whitespace-nowrap"
          >
            <Plus className="size-4" />
            Add Insurance Policy
          </button>
        </div>
      </div>

      {/* Executive Summary Band */}
      <div className="grid sm:grid-cols-2 lg:grid-cols-4 rounded-xl border border-border bg-card divide-y sm:divide-y-0 sm:divide-x divide-border overflow-hidden">
        <div className="p-5 space-y-1">
          <div className="text-xs font-medium text-muted-foreground">Active Policies</div>
          <div className="text-2xl font-bold tabular-nums text-foreground">
            {stats.activeCount}
            <span className="text-sm font-normal text-muted-foreground"> / {policies.length}</span>
          </div>
          <div className="text-xs text-muted-foreground tabular-nums">
            {stats.autoOnCount} auto-debit ON · {stats.pausedCount} paused / closed
          </div>
        </div>

        <div className="p-5 space-y-1">
          <div className="text-xs font-medium text-muted-foreground">Monthly Commitment</div>
          <div className="text-2xl font-bold tabular-nums text-teal-700 dark:text-teal-400">
            {formatMoney(stats.monthlyCommitment, currency)}
          </div>
          <div className="text-xs text-muted-foreground tabular-nums">
            Normalized monthly average ({formatMoney(stats.monthlyCommitment * 12, currency)} / yr)
          </div>
        </div>

        <div className="p-5 space-y-1">
          <div className="text-xs font-medium text-muted-foreground">Total Paid to Date</div>
          <div className="text-2xl font-semibold tabular-nums text-foreground">
            {formatMoney(stats.totalPaidAll, currency)}
          </div>
          <div className="text-xs text-muted-foreground">
            Auto-debits &amp; manual payments combined
          </div>
        </div>

        <div className="p-5 space-y-1">
          <div className="text-xs font-medium text-muted-foreground">Due / Next 30 Days</div>
          <div className="text-2xl font-bold tabular-nums text-amber-700 dark:text-amber-400">
            {formatMoney(stats.upcoming30Amount, currency)}
          </div>
          <div className="text-xs text-muted-foreground tabular-nums">
            {stats.dueNowCount > 0
              ? `${stats.dueNowCount} due now (${formatMoney(stats.dueNowAmount, currency)})`
              : `${stats.dueSoonCount} scheduled within 30 days`}
          </div>
        </div>
      </div>

      {/* Linked Account Exposure Strip */}
      {accountExposure.length > 0 && (
        <section className="rounded-xl border border-border bg-card p-4 sm:p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Wallet className="size-4 text-primary" />
              <h2 className="text-sm font-semibold text-foreground">Business Accounts Funding Insurance</h2>
            </div>
            <span className="text-xs text-muted-foreground">
              Monthly draw per linked account so you can keep enough balance ready
            </span>
          </div>
          <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
            {accountExposure.map((row) => {
              const tight = row.balance !== null && row.balance < row.monthlyTotal;
              return (
                <div
                  key={row.id}
                  className={`rounded-lg border p-3 flex items-center justify-between gap-3 ${
                    tight
                      ? 'border-amber-500/40 bg-amber-500/6'
                      : 'border-border bg-background/60'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-foreground truncate">{row.name}</div>
                    <div className="text-[11px] text-muted-foreground tabular-nums">
                      {row.count} policy(s) · Balance:{' '}
                      <span className={tight ? 'text-amber-700 dark:text-amber-400 font-semibold' : 'text-foreground font-medium'}>
                        {row.balance !== null ? formatMoney(row.balance, currency) : 'Other business'}
                      </span>
                    </div>
                  </div>
                  <div className="text-right shrink-0 tabular-nums">
                    <div className="text-xs font-bold text-foreground">
                      {formatMoney(row.monthlyTotal, currency)}
                    </div>
                    <div className="text-[10px] text-muted-foreground">/ month</div>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Search, Scope Toggle & Filters */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5 flex-1 min-w-[240px]">
          <div className="relative w-full sm:max-w-xs">
            <Search className="pointer-events-none absolute left-3 top-3 size-4 text-muted-foreground" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search person, provider, policy #..."
              aria-label="Search insurance policies"
              className="h-10 w-full rounded-lg border border-input bg-card pl-9 pr-3 text-sm"
            />
          </div>

          {businesses.length > 1 && (
            <div className="inline-flex rounded-lg border border-border bg-muted/60 p-1">
              <button
                type="button"
                onClick={() => setScope('business')}
                className={`rounded-md px-3 py-1.5 text-xs font-medium cursor-pointer whitespace-nowrap ${
                  scope === 'business'
                    ? 'bg-card text-foreground shadow-xs font-semibold'
                    : 'text-muted-foreground hover:text-foreground'
                }`}
              >
                {activeBusiness?.name || 'Current Business'}
              </button>
              <button
                type="button"
                onClick={() => setScope('all')}
                className={`rounded-md px-3 py-1.5 text-xs font-medium cursor-pointer whitespace-nowrap ${
                  scope === 'all'
                    ? 'bg-card text-foreground shadow-xs font-semibold'
                    : 'text-muted-foreground hover:text-foreground'
                }`}
              >
                All Businesses
              </button>
            </div>
          )}
        </div>

        <div className="inline-flex rounded-lg border border-border bg-muted/60 p-1 overflow-x-auto max-w-full">
          {(
            [
              { id: 'all', label: `All (${policies.length})` },
              { id: 'self', label: 'Myself' },
              { id: 'family', label: 'Family' },
              { id: 'auto', label: 'Auto-Debit ON' },
              { id: 'paused', label: 'Paused / Closed' },
            ] as const
          ).map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setFilter(f.id)}
              className={`rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                filter === f.id
                  ? 'bg-card text-foreground shadow-xs font-semibold'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>
      </div>

      {/* Policies List */}
      {filtered.length === 0 ? (
        <EmptyState
          icon={ShieldCheck}
          title={policies.length === 0 ? 'No insurance policies recorded yet' : 'No matching policies'}
          description={
            policies.length === 0
              ? 'Add life, health, education, motor, or family insurance policies and link any business account for automatic premium tracking and deductions.'
              : 'Try adjusting your search or filter tabs.'
          }
          actionLabel={policies.length === 0 ? 'Add First Policy' : undefined}
          onAction={policies.length === 0 ? openCreateModal : undefined}
        />
      ) : (
        <div className="space-y-4">
          {filtered.map((p) => {
            const typeMeta = POLICY_TYPE_META[p.policyType] || POLICY_TYPE_META.other;
            const TypeIcon = typeMeta.icon;
            const relMeta = RELATIONSHIP_META[p.relationship] || RELATIONSHIP_META.other_family;
            const statusMeta = STATUS_META[p.status] || STATUS_META.active;
            const StatusIcon = statusMeta.icon;
            const acct = accountById.get(p.moneyAccountId);
            const biz = businessById.get(p.businessId);
            const isOverdue = p.status === 'active' && Boolean(p.nextDebitDate && p.nextDebitDate <= today);
            const monthlyEq = Number(p.premiumAmount || 0) * monthlyFactor(p.frequency);
            const isOpen = Boolean(expanded[p.id]);
            const deductions = p.deductions || [];

            return (
              <article
                key={p.id}
                className="rounded-xl border border-border bg-card p-5 sm:p-6 space-y-4"
              >
                {/* Header */}
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="flex items-start gap-3 min-w-0">
                    <div className={`mt-0.5 flex size-11 shrink-0 items-center justify-center rounded-xl ${typeMeta.iconBg}`}>
                      <TypeIcon className="size-5" />
                    </div>
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                        <span className={`font-semibold ${typeMeta.textAccent}`}>{typeMeta.label}</span>
                        <span aria-hidden="true">·</span>
                        <span className={`font-medium ${relMeta.tone}`}>{relMeta.label}</span>
                        <span aria-hidden="true">·</span>
                        <span>{p.provider}</span>
                        {p.policyNumber && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="font-mono tabular-nums">#{p.policyNumber}</span>
                          </>
                        )}
                        {scope === 'all' && biz && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="text-foreground font-medium">{biz.name}</span>
                          </>
                        )}
                      </div>
                      <div className="flex flex-wrap items-center gap-2.5">
                        <h3 className="text-lg font-semibold text-foreground">{p.policyName}</h3>
                        <span className="inline-flex items-center gap-1 text-xs font-medium text-muted-foreground">
                          <StatusIcon className="size-3.5" />
                          {statusMeta.label}
                        </span>
                      </div>
                      <p className="text-xs text-muted-foreground">
                        Insured: <span className="font-medium text-foreground">{p.insuredPerson}</span>
                        {p.beneficiaryName ? ` · Beneficiary: ${p.beneficiaryName}` : ''}
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                    {p.status === 'active' && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void toggleAutoDeduct(p)}
                        className={`inline-flex h-9 items-center gap-1.5 rounded-lg border px-3 text-xs font-semibold cursor-pointer whitespace-nowrap transition-colors ${
                          p.autoDeduct
                            ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/15'
                            : 'border-border bg-background text-muted-foreground hover:text-foreground'
                        }`}
                      >
                        {p.autoDeduct ? (
                          <PlayCircle className="size-3.5" />
                        ) : (
                          <PauseCircle className="size-3.5" />
                        )}
                        {p.autoDeduct ? 'Auto-Debit ON' : 'Auto-Debit OFF'}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => openEditModal(p)}
                      className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-border bg-background px-3 text-xs font-medium text-foreground hover:bg-secondary cursor-pointer whitespace-nowrap"
                    >
                      <Pencil className="size-3.5" />
                      Edit
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeleteTarget(p)}
                      aria-label={`Delete ${p.policyName}`}
                      className="inline-flex h-9 items-center justify-center rounded-lg border border-border bg-background px-2.5 text-muted-foreground hover:border-destructive/40 hover:bg-destructive/10 hover:text-destructive cursor-pointer"
                    >
                      <Trash2 className="size-3.5" />
                    </button>
                  </div>
                </div>

                {/* 4-Column Tabular Metrics */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 border-y border-border py-3.5 tabular-nums">
                  <div>
                    <div className="text-xs text-muted-foreground">Premium ({FREQUENCY_LABELS[p.frequency]})</div>
                    <div className="mt-0.5 text-sm font-bold text-foreground">
                      {formatMoney(p.premiumAmount, currency)}
                    </div>
                  </div>
                  <div>
                    <div className="text-xs text-muted-foreground">Monthly Equivalent</div>
                    <div className="mt-0.5 text-sm font-semibold text-muted-foreground">
                      {formatMoney(monthlyEq, currency)} / mo
                    </div>
                  </div>
                  <div>
                    <div className="text-xs text-muted-foreground">Total Paid</div>
                    <div className="mt-0.5 text-sm font-semibold text-emerald-700 dark:text-emerald-400">
                      {formatMoney(p.totalPaid || 0, currency)}
                    </div>
                  </div>
                  <div>
                    <div className="text-xs text-muted-foreground">Next Debit Date</div>
                    <div
                      className={`mt-0.5 text-sm font-semibold inline-flex items-center gap-1 ${
                        isOverdue ? 'text-amber-700 dark:text-amber-400' : 'text-foreground'
                      }`}
                    >
                      {isOverdue && <AlertTriangle className="size-3.5" />}
                      {p.nextDebitDate ? formatDate(p.nextDebitDate) : '—'}
                    </div>
                  </div>
                </div>

                {/* Linked Account & Action Strip */}
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
                    <span className="inline-flex items-center gap-1.5 text-foreground font-medium">
                      <Wallet className="size-3.5 text-primary" />
                      {acct ? (
                        <>
                          {acct.name}{' '}
                          <span className="text-muted-foreground font-normal tabular-nums">
                            ({formatMoney(acct.balance, currency)})
                          </span>
                        </>
                      ) : (
                        deductions[0]?.moneyAccountName || 'Linked Account'
                      )}
                    </span>
                    <span className="tabular-nums">Day {p.debitDay || 1} of cycle</span>
                    {p.sumAssured ? (
                      <span className="tabular-nums">Cover: {formatMoney(p.sumAssured, currency)}</span>
                    ) : null}
                    {p.maturityDate && (
                      <span className="tabular-nums">Matures: {formatDate(p.maturityDate)}</span>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => setExpanded((prev) => ({ ...prev, [p.id]: !prev[p.id] }))}
                      className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-border bg-background px-3 text-xs font-medium text-foreground hover:bg-secondary cursor-pointer whitespace-nowrap"
                    >
                      {isOpen ? <ChevronUp className="size-3.5" /> : <ChevronDown className="size-3.5" />}
                      Deductions ({deductions.length})
                    </button>
                    <button
                      type="button"
                      onClick={() => openPayModal(p)}
                      className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg bg-primary px-4 text-xs font-semibold text-primary-foreground hover:bg-primary/90 cursor-pointer whitespace-nowrap"
                    >
                      <Banknote className="size-3.5" />
                      Record Payment
                    </button>
                  </div>
                </div>

                {/* Expandable Deduction History */}
                {isOpen && (
                  <div className="border-t border-border pt-4 space-y-2.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-semibold text-foreground">Deduction &amp; Payment History</span>
                      <span className="text-muted-foreground tabular-nums">
                        Started {formatDate(p.startDate)}
                      </span>
                    </div>

                    {deductions.length === 0 ? (
                      <p className="rounded-lg border border-dashed border-border p-3 text-xs text-muted-foreground">
                        No deductions recorded yet. Auto-debit will trigger on{' '}
                        <span className="font-medium text-foreground">{formatDate(p.nextDebitDate)}</span>{' '}
                        when enabled, or click Record Payment to log one now.
                      </p>
                    ) : (
                      <div className="overflow-x-auto rounded-lg border border-border">
                        <table className="w-full text-left text-xs">
                          <thead className="bg-muted/50 text-muted-foreground">
                            <tr>
                              <th className="px-3 py-2 font-medium">Period</th>
                              <th className="px-3 py-2 font-medium">Date Paid</th>
                              <th className="px-3 py-2 font-medium">Account Deducted</th>
                              <th className="px-3 py-2 font-medium">Type</th>
                              <th className="px-3 py-2 font-medium">Ref / Notes</th>
                              <th className="px-3 py-2 font-medium text-right">Amount</th>
                              <th className="px-3 py-2 font-medium text-right">Undo</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-border">
                            {deductions.map((d) => (
                              <tr key={d.id} className="hover:bg-muted/25">
                                <td className="px-3 py-2.5 font-medium text-foreground whitespace-nowrap">
                                  {d.label}
                                </td>
                                <td className="px-3 py-2.5 text-muted-foreground tabular-nums whitespace-nowrap">
                                  {formatDate(d.paymentDate)}
                                </td>
                                <td className="px-3 py-2.5 text-foreground whitespace-nowrap">
                                  {d.moneyAccountName}
                                </td>
                                <td className="px-3 py-2.5 whitespace-nowrap">
                                  <span
                                    className={`font-medium ${
                                      d.mode === 'auto_debit'
                                        ? 'text-emerald-700 dark:text-emerald-400'
                                        : 'text-sky-700 dark:text-sky-400'
                                    }`}
                                  >
                                    {d.mode === 'auto_debit' ? 'Auto-Debit' : 'Manual'}
                                  </span>
                                </td>
                                <td className="px-3 py-2.5 text-muted-foreground truncate max-w-[200px]">
                                  {d.reference || d.notes || '—'}
                                </td>
                                <td className="px-3 py-2.5 text-right font-mono font-semibold tabular-nums text-foreground whitespace-nowrap">
                                  {formatMoney(d.amount, currency)}
                                </td>
                                <td className="px-3 py-2.5 text-right">
                                  <button
                                    type="button"
                                    title="Reverse & refund to account"
                                    onClick={() => setReverseTarget({ policy: p, deduction: d })}
                                    className="rounded border border-border p-1 text-muted-foreground hover:border-destructive/40 hover:text-destructive cursor-pointer"
                                  >
                                    <RotateCcw className="size-3" />
                                  </button>
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                    {p.notes && (
                      <p className="text-xs text-muted-foreground pt-1">
                        <span className="font-medium text-foreground">Notes:</span> {p.notes}
                      </p>
                    )}
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}

      {/* Add / Edit Insurance Policy Modal */}
      {modal && (() => {
        const activeType = POLICY_TYPE_META[modal.policyType];
        const bizAccounts = allAccounts.filter((a) => a.businessId === modal.businessId);
        const selectableAccounts = bizAccounts.length > 0 ? bizAccounts : allAccounts;
        const monthlyPreview = Number(modal.premiumAmount || 0) * monthlyFactor(modal.frequency);

        return (
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="insurance-modal-title"
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-[2px] p-3 sm:p-5"
            onClick={() => !busy && setModal(null)}
          >
            <form
              onSubmit={submitModal}
              onClick={(e) => e.stopPropagation()}
              className="flex max-h-[92vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-border bg-card text-card-foreground shadow-2xl"
            >
              {/* Colored Header */}
              <div className="flex items-start justify-between gap-3 border-b border-border bg-gradient-to-r from-teal-500/10 via-sky-500/6 to-emerald-500/8 px-6 py-4">
                <div className="flex items-center gap-3 min-w-0">
                  <div className={`flex size-11 shrink-0 items-center justify-center rounded-xl border border-border/60 ${activeType.iconBg}`}>
                    <activeType.icon className="size-5" />
                  </div>
                  <div className="min-w-0">
                    <h2 id="insurance-modal-title" className="text-lg font-semibold tracking-tight text-foreground truncate">
                      {modal.mode === 'create' ? 'New Insurance Policy' : 'Edit Insurance Policy'}
                    </h2>
                    <p className="text-xs text-muted-foreground mt-0.5 truncate">
                      Link a personal or family policy to any business account for automatic premium tracking.
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => setModal(null)}
                  className="rounded-lg p-1.5 text-muted-foreground hover:bg-background hover:text-foreground cursor-pointer"
                >
                  <X className="size-4" />
                </button>
              </div>

              <div className="flex-1 overflow-y-auto px-6 py-5 space-y-6">
                {/* 1. Who & What Type */}
                <section className="space-y-3">
                  <div className="flex items-center gap-2">
                    <span className="flex size-7 items-center justify-center rounded-lg bg-indigo-500/12 text-indigo-600 dark:text-indigo-400">
                      <Users className="size-4" />
                    </span>
                    <div>
                      <h3 className="text-sm font-semibold text-foreground">Who Is Insured &amp; Policy Type</h3>
                      <p className="text-[11px] text-muted-foreground">Choose whether this policy covers you or a family member.</p>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    {(Object.keys(RELATIONSHIP_META) as InsuranceRelationship[]).map((rel) => {
                      const rm = RELATIONSHIP_META[rel];
                      const Icon = rm.icon;
                      const selected = modal.relationship === rel;
                      return (
                        <button
                          key={rel}
                          type="button"
                          onClick={() =>
                            setModal({
                              ...modal,
                              relationship: rel,
                              insuredPerson:
                                rel === 'self' && !modal.insuredPerson
                                  ? user?.fullName || ''
                                  : modal.insuredPerson,
                            })
                          }
                          className={`flex items-center gap-2 rounded-lg border px-2.5 py-2 text-xs transition-all cursor-pointer ${
                            selected
                              ? 'border-primary bg-primary/8 font-semibold text-foreground'
                              : 'border-border bg-background text-muted-foreground hover:bg-muted/50 hover:text-foreground'
                          }`}
                        >
                          <Icon className={`size-3.5 shrink-0 ${selected ? rm.tone : ''}`} />
                          <span className="truncate">{rm.label}</span>
                        </button>
                      );
                    })}
                  </div>

                  <div className="grid gap-3 sm:grid-cols-2">
                    <label className="block space-y-1 text-xs font-medium">
                      <span>Insured Person Full Name *</span>
                      <input
                        required
                        placeholder="e.g. Kwame Mensah / Ama Mensah"
                        value={modal.insuredPerson}
                        onChange={(e) => setModal({ ...modal, insuredPerson: e.target.value })}
                        className="h-10 w-full rounded-lg border border-input bg-background px-3 text-sm"
                      />
                    </label>
                    <label className="block space-y-1 text-xs font-medium">
                      <span>Beneficiary Name (optional)</span>
                      <input
                        placeholder="Person who receives the benefit"
                        value={modal.beneficiaryName}
                        onChange={(e) => setModal({ ...modal, beneficiaryName: e.target.value })}
                        className="h-10 w-full rounded-lg border border-input bg-background px-3 text-sm"
                      />
                    </label>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    {(Object.keys(POLICY_TYPE_META) as InsurancePolicyType[]).map((tk) => {
                      const tm = POLICY_TYPE_META[tk];
                      const Icon = tm.icon;
                      const selected = modal.policyType === tk;
                      return (
                        <button
                          key={tk}
                          type="button"
                          onClick={() => setModal({ ...modal, policyType: tk })}
                          className={`flex items-start gap-2 rounded-xl border p-2.5 text-left transition-all cursor-pointer ${
                            selected ? tm.activeCard : 'border-border bg-background hover:bg-muted/50'
                          }`}
                        >
                          <span className={`flex size-7 shrink-0 items-center justify-center rounded-lg ${tm.iconBg}`}>
                            <Icon className="size-3.5" />
                          </span>
                          <div className="min-w-0">
                            <div className={`text-xs font-semibold truncate ${selected ? tm.textAccent : 'text-foreground'}`}>
                              {tm.label}
                            </div>
                            <div className="text-[10px] text-muted-foreground truncate">{tm.desc}</div>
                          </div>
                        </button>
                      );
                    })}
                  </div>

                  <div className="grid gap-3 sm:grid-cols-3">
                    <label className="block space-y-1 text-xs font-medium">
                      <span>Insurance Company / Provider *</span>
                      <input
                        required
                        placeholder="e.g. Enterprise Life, Hollard, SIC Life"
                        value={modal.provider}
                        onChange={(e) => setModal({ ...modal, provider: e.target.value })}
                        className="h-10 w-full rounded-lg border border-input bg-background px-3 text-sm"
                      />
                    </label>
                    <label className="block space-y-1 text-xs font-medium">
                      <span>Policy Name *</span>
                      <input
                        required
                        placeholder="e.g. Family Health Shield"
                        value={modal.policyName}
                        onChange={(e) => setModal({ ...modal, policyName: e.target.value })}
                        className="h-10 w-full rounded-lg border border-input bg-background px-3 text-sm"
                      />
                    </label>
                    <label className="block space-y-1 text-xs font-medium">
                      <span>Policy Number (optional)</span>
                      <input
                        placeholder="e.g. POL-2026-0192"
                        value={modal.policyNumber}
                        onChange={(e) => setModal({ ...modal, policyNumber: e.target.value })}
                        className="h-10 w-full rounded-lg border border-input bg-background px-3 text-sm font-mono tabular-nums"
                      />
                    </label>
                  </div>
                </section>

                {/* 2. Premium, Schedule & Account */}
                <section className="space-y-3 border-t border-border pt-5">
                  <div className="flex items-center gap-2">
                    <span className="flex size-7 items-center justify-center rounded-lg bg-emerald-500/12 text-emerald-600 dark:text-emerald-400">
                      <Wallet className="size-4" />
                    </span>
                    <div>
                      <h3 className="text-sm font-semibold text-foreground">Premium &amp; Linked Account</h3>
                      <p className="text-[11px] text-muted-foreground">Choose how much to deduct, how often, and from which business account.</p>
                    </div>
                  </div>

                  <div className="grid gap-3 sm:grid-cols-4">
                    <label className="block space-y-1 text-xs font-medium">
                      <span>Premium ({currency}) *</span>
                      <input
                        required
                        type="number"
                        step="0.01"
                        min="0.01"
                        placeholder="0.00"
                        value={modal.premiumAmount}
                        onChange={(e) => setModal({ ...modal, premiumAmount: e.target.value })}
                        className="h-10 w-full rounded-lg border border-input bg-background px-3 text-sm font-mono font-semibold tabular-nums"
                      />
                    </label>

                    <label className="block space-y-1 text-xs font-medium">
                      <span>Cover Value (optional)</span>
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        placeholder="Sum assured"
                        value={modal.sumAssured}
                        onChange={(e) => setModal({ ...modal, sumAssured: e.target.value })}
                        className="h-10 w-full rounded-lg border border-input bg-background px-3 text-sm font-mono tabular-nums"
                      />
                    </label>

                    <label className="block space-y-1 text-xs font-medium">
                      <span>Frequency</span>
                      <select
                        value={modal.frequency}
                        onChange={(e) => {
                          const freq = e.target.value as InsuranceFrequency;
                          setModal({
                            ...modal,
                            frequency: freq,
                            nextDebitDate: advanceDatePreview(
                              modal.startDate,
                              freq,
                              Number(modal.debitDay || 1)
                            ),
                          });
                        }}
                        className="h-10 w-full rounded-lg border border-input bg-background px-3 text-sm"
                      >
                        <option value="monthly">Monthly</option>
                        <option value="quarterly">Quarterly (3 mo)</option>
                        <option value="semi_annual">Semi-Annual (6 mo)</option>
                        <option value="annual">Annual (12 mo)</option>
                      </select>
                    </label>

                    <label className="block space-y-1 text-xs font-medium">
                      <span>Debit Day (1–28)</span>
                      <input
                        type="number"
                        min="1"
                        max="28"
                        value={modal.debitDay}
                        onChange={(e) => {
                          const day = Math.max(1, Math.min(28, Number(e.target.value || 1)));
                          setModal({ ...modal, debitDay: String(day) });
                        }}
                        className="h-10 w-full rounded-lg border border-input bg-background px-3 text-sm font-mono tabular-nums"
                      />
                    </label>
                  </div>

                  <div className="grid gap-3 sm:grid-cols-2">
                    {businesses.length > 1 && (
                      <label className="block space-y-1 text-xs font-medium">
                        <span className="inline-flex items-center gap-1">
                          <Building2 className="size-3.5 text-muted-foreground" />
                          Business Unit
                        </span>
                        <select
                          value={modal.businessId}
                          onChange={(e) => {
                            const bizId = e.target.value;
                            const firstAcct = allAccounts.find((a) => a.businessId === bizId);
                            setModal({
                              ...modal,
                              businessId: bizId,
                              moneyAccountId: firstAcct?.id || modal.moneyAccountId,
                            });
                          }}
                          className="h-10 w-full rounded-lg border border-input bg-background px-3 text-sm"
                        >
                          {businesses.map((b) => (
                            <option key={b.id} value={b.id}>
                              {b.name}
                            </option>
                          ))}
                        </select>
                      </label>
                    )}

                    <label className={`block space-y-1 text-xs font-medium ${businesses.length <= 1 ? 'sm:col-span-2' : ''}`}>
                      <span className="inline-flex items-center gap-1">
                        <Wallet className="size-3.5 text-emerald-600 dark:text-emerald-400" />
                        Account to Deduct From *
                      </span>
                      <select
                        required
                        value={modal.moneyAccountId}
                        onChange={(e) => setModal({ ...modal, moneyAccountId: e.target.value })}
                        className="h-10 w-full rounded-lg border border-input bg-background px-3 text-sm"
                      >
                        {selectableAccounts.length === 0 ? (
                          <option value="">No accounts configured</option>
                        ) : (
                          selectableAccounts.map((a) => (
                            <option key={a.id} value={a.id}>
                              {a.name} — {formatMoney(a.balance, currency)}
                            </option>
                          ))
                        )}
                      </select>
                    </label>
                  </div>

                  {/* Key Dates */}
                  <div className="grid gap-3 sm:grid-cols-3">
                    <label className="block rounded-xl border border-sky-500/30 bg-sky-500/5 p-3 space-y-1.5 text-xs">
                      <span className="inline-flex items-center gap-1.5 font-semibold text-sky-800 dark:text-sky-300">
                        <Calendar className="size-3.5" />
                        Policy Start Date
                      </span>
                      <input
                        type="date"
                        value={modal.startDate}
                        onChange={(e) => setModal({ ...modal, startDate: e.target.value })}
                        className="h-9 w-full rounded-md border border-sky-500/30 bg-background px-2.5 text-xs tabular-nums"
                      />
                    </label>

                    <label className="block rounded-xl border border-amber-500/30 bg-amber-500/5 p-3 space-y-1.5 text-xs">
                      <span className="inline-flex items-center gap-1.5 font-semibold text-amber-800 dark:text-amber-300">
                        <CalendarClock className="size-3.5" />
                        Next Auto-Debit Date
                      </span>
                      <input
                        type="date"
                        value={modal.nextDebitDate}
                        onChange={(e) => setModal({ ...modal, nextDebitDate: e.target.value })}
                        className="h-9 w-full rounded-md border border-amber-500/30 bg-background px-2.5 text-xs tabular-nums"
                      />
                    </label>

                    <label className="block rounded-xl border border-violet-500/30 bg-violet-500/5 p-3 space-y-1.5 text-xs">
                      <span className="inline-flex items-center gap-1.5 font-semibold text-violet-800 dark:text-violet-300">
                        <CalendarCheck2 className="size-3.5" />
                        Maturity Date (optional)
                      </span>
                      <input
                        type="date"
                        value={modal.maturityDate}
                        onChange={(e) => setModal({ ...modal, maturityDate: e.target.value })}
                        className="h-9 w-full rounded-md border border-violet-500/30 bg-background px-2.5 text-xs tabular-nums"
                      />
                    </label>
                  </div>

                  {Number(modal.premiumAmount || 0) > 0 && (
                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-teal-500/25 bg-teal-500/6 px-4 py-2.5 text-xs tabular-nums">
                      <span className="text-muted-foreground">
                        Effective monthly budget impact:
                      </span>
                      <span className="font-bold text-teal-700 dark:text-teal-300">
                        {formatMoney(monthlyPreview, currency)} / month ({formatMoney(monthlyPreview * 12, currency)} / year)
                      </span>
                    </div>
                  )}
                </section>

                {/* 3. Auto-Debit Instruction & Status */}
                <section className="space-y-3 border-t border-border pt-5">
                  <label className="flex items-start gap-3 rounded-xl border border-emerald-500/30 bg-emerald-500/6 p-3.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={modal.autoDeduct}
                      onChange={(e) => setModal({ ...modal, autoDeduct: e.target.checked })}
                      className="mt-0.5 size-4 accent-emerald-600 cursor-pointer"
                    />
                    <div className="text-xs">
                      <div className="font-semibold text-foreground">
                        Enable Automatic Account Deduction (Standing Order)
                      </div>
                      <p className="text-muted-foreground mt-0.5">
                        Automatically deducts {modal.premiumAmount ? formatMoney(Number(modal.premiumAmount), currency) : 'the premium'} from the linked account whenever the Next Auto-Debit Date arrives and advances the schedule without double-charging.
                      </p>
                    </div>
                  </label>

                  {modal.mode === 'create' && (
                    <label className="flex items-center gap-2.5 rounded-lg border border-border bg-muted/35 px-3.5 py-2.5 text-xs cursor-pointer">
                      <input
                        type="checkbox"
                        checked={modal.deductNow}
                        onChange={(e) => setModal({ ...modal, deductNow: e.target.checked })}
                        className="size-4 accent-primary cursor-pointer"
                      />
                      <span className="text-foreground">
                        Also deduct the first premium immediately right now when saving
                      </span>
                    </label>
                  )}

                  {modal.mode === 'edit' && (
                    <div className="space-y-1.5 text-xs font-medium">
                      <span className="block text-foreground">Policy Status</span>
                      <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                        {(Object.keys(STATUS_META) as InsurancePolicyStatus[]).map((st) => {
                          const sm = STATUS_META[st];
                          const Icon = sm.icon;
                          const selected = modal.status === st;
                          return (
                            <button
                              key={st}
                              type="button"
                              onClick={() => setModal({ ...modal, status: st })}
                              className={`flex h-9 items-center justify-center gap-1 rounded-lg border text-xs cursor-pointer transition-colors ${
                                selected
                                  ? `${sm.cls} font-semibold`
                                  : 'border-border bg-background text-muted-foreground hover:text-foreground'
                              }`}
                            >
                              <Icon className="size-3.5" />
                              {sm.label}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  <label className="block space-y-1 text-xs font-medium">
                    <span className="inline-flex items-center gap-1">
                      <FileText className="size-3.5 text-muted-foreground" />
                      Notes / Standing Order Reference (optional)
                    </span>
                    <input
                      placeholder="Agent contact, standing order bank ref, or renewal details"
                      value={modal.notes}
                      onChange={(e) => setModal({ ...modal, notes: e.target.value })}
                      className="h-10 w-full rounded-lg border border-input bg-background px-3 text-sm"
                    />
                  </label>
                </section>
              </div>

              {/* Footer */}
              <div className="flex flex-wrap justify-end gap-2 border-t border-border bg-muted/40 px-6 py-3.5">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => setModal(null)}
                  className="min-h-[40px] rounded-lg border border-border bg-background px-4 text-xs font-medium hover:bg-secondary cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={busy || selectableAccounts.length === 0}
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-primary px-5 text-xs font-semibold text-primary-foreground hover:bg-primary/90 cursor-pointer disabled:opacity-50"
                >
                  <CheckCircle2 className="size-4" />
                  {busy
                    ? 'Saving...'
                    : modal.mode === 'create'
                    ? 'Save Insurance Policy'
                    : 'Save Changes'}
                </button>
              </div>
            </form>
          </div>
        );
      })()}

      {/* Record Manual Premium Payment Modal */}
      {payModal && (() => {
        const chosenAcct = accountById.get(payAccountId);
        const amtNum = Math.max(0, Number(payAmount || 0));
        const afterBal = chosenAcct ? Math.round((chosenAcct.balance - amtNum) * 100) / 100 : null;
        return (
          <div
            role="dialog"
            aria-modal="true"
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
            onClick={() => !busy && setPayModal(null)}
          >
            <form
              onSubmit={submitPay}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-md rounded-2xl border border-border bg-card p-6 text-card-foreground shadow-2xl space-y-4"
            >
              <div className="flex items-start justify-between gap-2 border-b border-border pb-3">
                <div>
                  <h2 className="text-base font-semibold">Record Insurance Payment</h2>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    {payModal.policyName} · {payModal.insuredPerson}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setPayModal(null)}
                  className="rounded-md p-1 text-muted-foreground hover:bg-secondary cursor-pointer"
                >
                  <X className="size-4" />
                </button>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <label className="block space-y-1 text-xs font-medium">
                  <span>Amount ({currency}) *</span>
                  <input
                    required
                    type="number"
                    step="0.01"
                    min="0.01"
                    value={payAmount}
                    onChange={(e) => setPayAmount(e.target.value)}
                    className="h-10 w-full rounded-lg border border-input bg-background px-3 text-sm font-mono font-semibold tabular-nums"
                  />
                </label>
                <label className="block space-y-1 text-xs font-medium">
                  <span>Payment Date *</span>
                  <input
                    required
                    type="date"
                    value={payDate}
                    onChange={(e) => setPayDate(e.target.value)}
                    className="h-10 w-full rounded-lg border border-input bg-background px-3 text-sm tabular-nums"
                  />
                </label>
              </div>

              <label className="block space-y-1 text-xs font-medium">
                <span>Deduct From Account *</span>
                <select
                  required
                  value={payAccountId}
                  onChange={(e) => setPayAccountId(e.target.value)}
                  className="h-10 w-full rounded-lg border border-input bg-background px-3 text-sm"
                >
                  {allAccounts.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name} — {formatMoney(a.balance, currency)}
                    </option>
                  ))}
                </select>
              </label>

              <div className="grid gap-3 sm:grid-cols-2">
                <label className="block space-y-1 text-xs font-medium">
                  <span>Period Label (optional)</span>
                  <input
                    placeholder="e.g. Dec 2026"
                    value={payLabel}
                    onChange={(e) => setPayLabel(e.target.value)}
                    className="h-10 w-full rounded-lg border border-input bg-background px-3 text-sm"
                  />
                </label>
                <label className="block space-y-1 text-xs font-medium">
                  <span>Reference # (optional)</span>
                  <input
                    placeholder="Bank slip / MoMo ID"
                    value={payRef}
                    onChange={(e) => setPayRef(e.target.value)}
                    className="h-10 w-full rounded-lg border border-input bg-background px-3 text-sm"
                  />
                </label>
              </div>

              <label className="block space-y-1 text-xs font-medium">
                <span>Notes (optional)</span>
                <input
                  placeholder="Any remarks"
                  value={payNotes}
                  onChange={(e) => setPayNotes(e.target.value)}
                  className="h-10 w-full rounded-lg border border-input bg-background px-3 text-sm"
                />
              </label>

              <label className="flex items-center gap-2 text-xs text-foreground cursor-pointer">
                <input
                  type="checkbox"
                  checked={payAdvance}
                  onChange={(e) => setPayAdvance(e.target.checked)}
                  className="size-4 accent-primary cursor-pointer"
                />
                <span>Advance Next Auto-Debit Date to the following cycle</span>
              </label>

              {chosenAcct && afterBal !== null && (
                <div className="rounded-lg border border-border bg-muted/40 p-3 text-xs space-y-1 tabular-nums">
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Account balance before</span>
                    <span>{formatMoney(chosenAcct.balance, currency)}</span>
                  </div>
                  <div className="flex justify-between font-semibold">
                    <span className="text-muted-foreground">Account balance after</span>
                    <span className={afterBal < 0 ? 'text-rose-600 dark:text-rose-400' : 'text-foreground'}>
                      {formatMoney(afterBal, currency)}
                    </span>
                  </div>
                </div>
              )}

              <div className="flex justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setPayModal(null)}
                  className="min-h-[38px] rounded-lg border border-border px-4 text-xs font-medium hover:bg-secondary cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={busy}
                  className="min-h-[38px] rounded-lg bg-primary px-5 text-xs font-semibold text-primary-foreground hover:bg-primary/90 cursor-pointer disabled:opacity-50"
                >
                  {busy ? 'Recording...' : 'Confirm & Deduct'}
                </button>
              </div>
            </form>
          </div>
        );
      })()}

      <ConfirmDialog
        open={Boolean(reverseTarget)}
        title="Reverse & Refund This Insurance Deduction?"
        message={
          reverseTarget
            ? `Undo "${reverseTarget.deduction.label}" and refund ${formatMoney(reverseTarget.deduction.amount, currency)} back to ${reverseTarget.deduction.moneyAccountName}?`
            : ''
        }
        confirmLabel="Reverse & Refund"
        tone="danger"
        busy={busy}
        onCancel={() => setReverseTarget(null)}
        onConfirm={() => void confirmReverseDeduction()}
      />

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete Insurance Policy?"
        message={
          deleteTarget
            ? `Remove "${deleteTarget.policyName}" (${deleteTarget.insuredPerson})? Previous deductions already applied to account balances will not be reversed.`
            : ''
        }
        confirmLabel="Delete Policy"
        tone="danger"
        busy={busy}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => void confirmDeletePolicy()}
      />
    </div>
  );
}
