import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  Banknote,
  Building2,
  CheckCircle2,
  Coins,
  Copy,
  CreditCard,
  Droplets,
  ExternalLink,
  Eye,
  EyeOff,
  FileSpreadsheet,
  GitBranch,
  HandCoins,
  Landmark,
  Layers,
  MessageSquare,
  MessageSquareHeart,
  Plus,
  Printer,
  Send,
  Settings,
  ShieldAlert,
  ShieldCheck,
  Shirt,
  Smartphone,
  Snowflake,
  Sparkles,
  Star,
  Trash2,
  TrendingDown,
  TrendingUp,
  Upload,
  UserCheck,
  Users,
  Wallet,
  Warehouse,
  X,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { api } from '../lib/api';
import { INDUSTRY_LABELS, formatDateTime, formatMoney, safeExternalUrl } from '../lib/format';
import {
  PRODUCTION_COST_CATEGORIES,
  PRODUCTION_COST_CATEGORY_MAP,
  SALARY_RESERVE_EXTRA_PERCENT,
  getComprehensivePresetForIndustry,
  getProductionLabourPercent,
  inferProductionCostCategory,
  normalizeProductionCostSlices,
} from '../lib/productionCost';
import { getBusinessTheme } from '../lib/businessThemes';
import { OfficialSignatureStampSection } from './OfficialStampSignatureUploader';
import {
  ColdStoreDashboard,
  GeneralBusinessDashboard,
  LaundryDashboard,
  MomoDashboard,
  WarehouseDashboard,
} from './BusinessDashboards';
import { SachetWaterDashboard } from './SachetWaterPages';
import { TopCustomersPerformanceCard } from './TopCustomersPerformanceCard';
import type {
  Business,
  BusinessPaymentSettings,
  BusinessSmsSettings,
  IndustryKey,
  ProductionCostCategory,
  ProductionCostSlice,
} from '../types/ggap';
import { ConfirmDialog, EmptyState, FilterBar, StatusLabel } from './UiPrimitives';
import { getInvoiceCollectibleBalance } from '../lib/writtenOffDebt';
import { getDebtorCollectibleBalance } from '../lib/invoiceJobGate';
import { BankAndMomoPanel } from './BankAndMomoPanel';
import { ClockTimerSettingsPanel } from './ClockTimerSettingsPanel';
import { LoansManagementPanel } from './LoansManagementPanel';
import { WhatsappLinkSettingsCard } from './WhatsappLinkSettingsCard';
import { NewYearGreetingModal } from './NewYearGreetingModal';
import {
  ACCOUNTING_MONTH_OPTIONS,
  DEFAULT_NEW_YEAR_CUSTOMER_SMS_TEMPLATE,
  DEFAULT_NEW_YEAR_STAFF_SMS_TEMPLATE,
  computeAccountingPeriodState,
  getDaysInMonth,
  renderNewYearTemplate,
} from '../lib/accountingYear';

const GHANA_REGIONS = [
  'Ahafo',
  'Ashanti',
  'Bono',
  'Bono East',
  'Central',
  'Eastern',
  'Greater Accra',
  'North East',
  'Northern',
  'Oti',
  'Savannah',
  'Upper East',
  'Upper West',
  'Volta',
  'Western',
  'Western North',
];

async function resizeBusinessLogoToPng(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read logo file.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () =>
        reject(new Error('Unsupported image format. Please upload PNG, JPG, WebP, or SVG.'));
      img.onload = () => {
        const size = 400;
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

function BusinessLogoUploader({
  value,
  businessName,
  disabled = false,
  onChange,
  onError,
}: {
  value: string;
  businessName?: string;
  disabled?: boolean;
  onChange: (next: string) => void;
  onError: (msg: string) => void;
}) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [busy, setBusy] = useState(false);

  async function handleFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!/^image\/(png|jpeg|jpg|webp|svg\+xml)$/i.test(file.type)) {
      onError('Please upload a PNG, JPG, WebP, or SVG logo image.');
      e.target.value = '';
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      onError('Logo file must be 10MB or smaller.');
      e.target.value = '';
      return;
    }
    setBusy(true);
    try {
      const pngDataUrl = await resizeBusinessLogoToPng(file);
      onChange(pngDataUrl);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to process logo.');
    } finally {
      setBusy(false);
      if (inputRef.current) inputRef.current.value = '';
    }
  }

  return (
    <div className="rounded-lg border border-border bg-muted/25 p-4 flex flex-col sm:flex-row items-start sm:items-center gap-4">
      <div className="size-20 shrink-0 rounded-xl border border-border bg-white p-1.5 flex items-center justify-center overflow-hidden shadow-xs">
        {value ? (
          <img
            src={value}
            alt={`${businessName || 'Business'} logo`}
            className="size-full object-contain rounded-lg"
          />
        ) : (
          <Building2 className="size-8 text-muted-foreground/50" />
        )}
      </div>
      <div className="space-y-2 min-w-0 flex-1">
        <div>
          <p className="text-sm font-semibold text-foreground">Business Logo</p>
          <p className="text-xs text-muted-foreground mt-0.5 leading-relaxed">
            Appears on generated statements, receipts, invoices, quotations, job &amp; apprenticeship
            application forms, offer letters, appointment letters, and payslips. PNG with
            transparent background works best.
          </p>
        </div>
        <input
          ref={inputRef}
          type="file"
          accept="image/png,image/jpeg,image/webp,image/svg+xml"
          disabled={disabled || busy}
          onChange={(e) => void handleFile(e)}
          className="hidden"
        />
        {!disabled && (
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={() => inputRef.current?.click()}
              className="inline-flex h-9 items-center gap-1.5 rounded-md border border-border bg-card px-3.5 text-xs font-semibold text-foreground hover:bg-secondary cursor-pointer disabled:opacity-60"
            >
              <Upload className="size-3.5" />
              {busy ? 'Processing logo…' : value ? 'Change logo' : 'Upload logo'}
            </button>
            {value && (
              <button
                type="button"
                onClick={() => onChange('')}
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
  );
}

export function GlobalHubPage() {
  const { workspace, user, activeBusiness, isAdmin, canCreateBusiness, navigate, setActiveBusinessId, refreshWorkspace, toast } = useApp();
  const isCeo = user?.role === 'ceo';
  const [clearModalOpen, setClearModalOpen] = useState(false);
  const [clearPhrase, setClearPhrase] = useState('');
  const [clearPassword, setClearPassword] = useState('');
  const [clearBusy, setClearBusy] = useState(false);
  const businesses = workspace?.businesses || [];
  const staffLandingPath = activeBusiness
    ? `/businesses/${activeBusiness.id}`
    : businesses[0]
      ? `/businesses/${businesses[0].id}`
      : '/businesses';

  useEffect(() => {
    if (user && !isCeo) {
      navigate(staffLandingPath, { replace: true });
    }
  }, [user, isCeo, staffLandingPath, navigate]);
  const branches = workspace?.branches || [];
  const departments = workspace?.departments || [];
  const reviews = workspace?.serviceReviews || [];
  const activity = workspace?.auditLogs || [];
  const invoices = workspace?.invoices || [];
  const payments = workspace?.payments || [];
  const expenses = workspace?.expenses || [];
  const customers = workspace?.customers || [];
  const employees = workspace?.employees || [];
  const printJobs = workspace?.printJobs || [];
  const activeCount = businesses.filter((b) => b.status === 'active').length;

  const financials = useMemo(() => {
    const invoiced = invoices.reduce((s, i) => s + i.total, 0);
    const collected = payments.reduce((s, p) => s + p.amount, 0);
    const spent = expenses.reduce((s, e) => s + e.amount, 0);
    const receivables = invoices.reduce((s, i) => s + getDebtorCollectibleBalance(i, printJobs), 0);
    const netProfit = collected - spent;
    const unpaidCount = invoices.filter((i) => getDebtorCollectibleBalance(i, printJobs) > 0.01).length;
    const activeJobsCount = printJobs.filter((j) => j.status !== 'delivered' && j.status !== 'cancelled').length;
    const pendingTx = unpaidCount + activeJobsCount;
    const activeCustomersCount = customers.length;
    const activeEmployeesCount = employees.filter((e) => e.status === 'active').length;

    const perBusiness = businesses.map((biz) => {
      const bCollected = payments.filter((p) => p.businessId === biz.id).reduce((s, p) => s + p.amount, 0);
      const bSpent = expenses.filter((e) => e.businessId === biz.id).reduce((s, e) => s + e.amount, 0);
      const bDebt = invoices
        .filter((i) => i.businessId === biz.id)
        .reduce((s, i) => s + getDebtorCollectibleBalance(i, printJobs), 0);
      return {
        id: biz.id,
        name: biz.name,
        collected: bCollected,
        spent: bSpent,
        debt: bDebt,
        net: bCollected - bSpent,
      };
    });
    const maxScale = Math.max(1, ...perBusiness.flatMap((b) => [b.collected, b.spent, b.debt]));
    return {
      invoiced,
      collected,
      spent,
      receivables,
      netProfit,
      pendingTx,
      unpaidCount,
      activeJobsCount,
      activeCustomersCount,
      activeEmployeesCount,
      perBusiness,
      maxScale,
    };
  }, [businesses, invoices, payments, expenses, customers, employees, printJobs]);

  const reviewStats = useMemo(() => {
    if (reviews.length === 0) {
      return { overall: 0, happyRate: 0, unhappy: 0, serviceAvg: 0, qualityAvg: 0, timelinessAvg: 0 };
    }
    const scores = reviews.map((r) => (r.serviceRating + r.qualityRating + r.timelinessRating) / 3);
    const overall = Math.round((scores.reduce((a, b) => a + b, 0) / scores.length) * 10) / 10;
    const avg = (arr: number[]) => Math.round((arr.reduce((a, b) => a + b, 0) / arr.length) * 10) / 10;
    const happy = scores.filter((s) => s >= 4).length;
    const unhappy = scores.filter((s) => s < 3).length;
    return {
      overall,
      happyRate: Math.round((happy / scores.length) * 100),
      unhappy,
      serviceAvg: avg(reviews.map((r) => r.serviceRating)),
      qualityAvg: avg(reviews.map((r) => r.qualityRating)),
      timelinessAvg: avg(reviews.map((r) => r.timelinessRating)),
    };
  }, [reviews]);

  if (!isCeo) {
    return null;
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">
            {workspace?.settings.groupName || 'Global Hub'}
          </h1>
          <p className="text-sm text-muted-foreground">
            Parent control level — consolidated performance across all {businesses.length} subsidiary business{businesses.length === 1 ? '' : 'es'}.
          </p>
        </div>
        {canCreateBusiness && (
          <button
            type="button"
            onClick={() => navigate('/businesses/new')}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground hover:bg-primary/90 cursor-pointer whitespace-nowrap shrink-0"
          >
            <Plus className="size-4" />
            New business
          </button>
        )}
      </div>

      {/* Quick Action Shortcuts */}
      <div className="flex flex-wrap items-center gap-2 rounded-xl border border-border bg-card p-3">
        <span className="px-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
          Quick actions
        </span>
        {[
          { label: 'New Invoice', to: '/sales/invoices/new', icon: FileSpreadsheet },
          { label: 'Log Expense', to: '/finance/expense-entry', icon: Wallet },
          { label: 'New Print Job', to: '/industry/print-jobs', icon: Printer },
          { label: 'Customers', to: '/sales/customers', icon: Users },
          { label: 'Run Payroll', to: '/payroll/runs', icon: Coins },
          { label: 'P&L Reports', to: '/finance/reports', icon: TrendingUp },
        ].map((act) => {
          const Icon = act.icon;
          return (
            <button
              key={act.to}
              type="button"
              onClick={() => navigate(act.to)}
              className="inline-flex min-h-[36px] items-center gap-1.5 rounded-md border border-border bg-background px-3 text-xs font-medium hover:bg-secondary cursor-pointer whitespace-nowrap shrink-0"
            >
              <Icon className="size-3.5 text-primary" />
              {act.label}
            </button>
          );
        })}
        {isCeo && (
          <button
            type="button"
            onClick={() => {
              setClearPhrase('');
              setClearPassword('');
              setClearModalOpen(true);
            }}
            className="ml-auto inline-flex min-h-[36px] items-center gap-1.5 rounded-md border border-destructive/40 bg-destructive/5 px-3 text-xs font-semibold text-destructive hover:bg-destructive/12 cursor-pointer whitespace-nowrap shrink-0"
          >
            <Trash2 className="size-3.5" />
            Clear Payments &amp; Expenses
          </button>
        )}
      </div>

      {/* Consolidated Financial KPIs */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border border-border border-t-2 border-t-primary bg-card p-5">
          <div className="flex items-start justify-between gap-2">
            <div>
              <div className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                Total Collected
              </div>
              <div className="mt-1 text-2xl font-semibold tabular-nums text-primary">
                {formatMoney(financials.collected)}
              </div>
              <div className="mt-0.5 text-xs text-muted-foreground tabular-nums">
                Invoiced: {formatMoney(financials.invoiced)}
              </div>
            </div>
            <Banknote className="size-6 shrink-0 text-primary/65" />
          </div>
        </div>
        <div className="rounded-xl border border-border border-t-2 border-t-chart-2 bg-card p-5">
          <div className="flex items-start justify-between gap-2">
            <div>
              <div className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                Total Expenditure
              </div>
              <div className="mt-1 text-2xl font-semibold tabular-nums">
                {formatMoney(financials.spent)}
              </div>
              <div className="mt-0.5 text-xs text-muted-foreground">
                Across {expenses.length} logged expense{expenses.length === 1 ? '' : 's'}
              </div>
            </div>
            <TrendingDown className="size-6 shrink-0 text-chart-2" />
          </div>
        </div>
        <div className="rounded-xl border border-border border-t-2 border-t-primary bg-card p-5">
          <div className="flex items-start justify-between gap-2">
            <div>
              <div className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                Net Cash Profit
              </div>
              <div
                className={`mt-1 text-2xl font-semibold tabular-nums ${
                  financials.netProfit >= 0 ? 'text-primary' : 'text-destructive'
                }`}
              >
                {formatMoney(financials.netProfit)}
              </div>
              <div className="mt-0.5 text-xs text-muted-foreground">
                Receipts less expenses
              </div>
            </div>
            <TrendingUp className="size-6 shrink-0 text-primary/65" />
          </div>
        </div>
        <div className="rounded-xl border border-border border-t-2 border-t-destructive bg-card p-5">
          <div className="flex items-start justify-between gap-2">
            <div>
              <div className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                Outstanding Balances
              </div>
              <div
                className={`mt-1 text-2xl font-semibold tabular-nums ${
                  financials.receivables > 0 ? 'text-destructive' : ''
                }`}
              >
                {formatMoney(financials.receivables)}
              </div>
              <div className="mt-0.5 text-xs text-muted-foreground">
                {financials.unpaidCount} unpaid · {financials.activeJobsCount} active print jobs
              </div>
            </div>
            <HandCoins className="size-6 shrink-0 text-destructive/75" />
          </div>
        </div>
      </div>

      {/* Group Structure & Workforce KPI Strip */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {[
          { label: 'Businesses', value: businesses.length, sub: `${activeCount} active · ${branches.length} branches · ${departments.length} depts`, icon: Building2 },
          { label: 'Active Customers', value: financials.activeCustomersCount, sub: 'directory across businesses', icon: Users },
          { label: 'Active Employees', value: financials.activeEmployeesCount, sub: `${workspace?.users.length ?? 0} system accounts`, icon: UserCheck },
          { label: 'Pending Work & Dues', value: financials.pendingTx, sub: `${financials.unpaidCount} invoices · ${financials.activeJobsCount} jobs`, icon: Layers },
        ].map((kpi) => {
          const Icon = kpi.icon;
          return (
            <div key={kpi.label} className="rounded-xl border border-border bg-card p-5">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <div className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                    {kpi.label}
                  </div>
                  <div className="mt-1 text-2xl font-semibold tabular-nums">{kpi.value}</div>
                  <div className="mt-0.5 text-xs text-muted-foreground">{kpi.sub}</div>
                </div>
                <Icon className="size-7 text-primary/60" />
              </div>
            </div>
          );
        })}
      </div>

      {/* Business Performance Comparison Chart */}
      {financials.perBusiness.length > 0 && (
        <section className="rounded-xl border border-border bg-card p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-3">
            <div>
              <h2 className="text-base font-semibold">Subsidiary performance comparison</h2>
              <p className="text-xs text-muted-foreground">
                Live collections, expenditure, and unpaid balances calculated from business records.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-4 text-xs text-muted-foreground">
              <span className="inline-flex items-center gap-1.5">
                <span className="size-2.5 rounded-xs bg-chart-1" /> Collected
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="size-2.5 rounded-xs bg-chart-2" /> Expenses
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="size-2.5 rounded-xs bg-destructive" /> Outstanding
              </span>
            </div>
          </div>
          <div className="space-y-4">
            {financials.perBusiness.map((row) => (
              <div key={row.id} className="space-y-1.5">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <button
                    type="button"
                    onClick={() => {
                      setActiveBusinessId(row.id);
                      navigate(`/businesses/${row.id}`);
                    }}
                    className="font-semibold text-foreground hover:text-primary cursor-pointer"
                  >
                    {row.name}
                  </button>
                  <div className="flex flex-wrap gap-3 tabular-nums text-muted-foreground">
                    <span>In: <strong className="text-primary">{formatMoney(row.collected)}</strong></span>
                    <span>Out: <strong className="text-foreground">{formatMoney(row.spent)}</strong></span>
                    <span>Due: <strong className={row.debt > 0 ? 'text-destructive' : ''}>{formatMoney(row.debt)}</strong></span>
                  </div>
                </div>
                <svg viewBox="0 0 600 18" className="h-4 w-full" preserveAspectRatio="none">
                  <rect y="0" width="600" height="5" rx="2" className="fill-muted" />
                  <rect
                    y="0"
                    width={Math.max(row.collected > 0 ? 6 : 0, (row.collected / financials.maxScale) * 600)}
                    height="5"
                    rx="2"
                    className="fill-chart-1"
                  />
                  <rect y="6" width="600" height="5" rx="2" className="fill-muted" />
                  <rect
                    y="6"
                    width={Math.max(row.spent > 0 ? 6 : 0, (row.spent / financials.maxScale) * 600)}
                    height="5"
                    rx="2"
                    className="fill-chart-2"
                  />
                  <rect y="12" width="600" height="5" rx="2" className="fill-muted" />
                  <rect
                    y="12"
                    width={Math.max(row.debt > 0 ? 6 : 0, (row.debt / financials.maxScale) * 600)}
                    height="5"
                    rx="2"
                    className="fill-destructive"
                  />
                </svg>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Customers Performance — Top 5 to Reward (CEO Dashboard) */}
      <TopCustomersPerformanceCard
        businesses={businesses}
        customers={customers}
        invoices={invoices}
        payments={payments}
        currency={activeBusiness?.currency || 'GHS'}
        rewardRanges={workspace?.settings?.customerRewardRanges || []}
        isCeo={isCeo}
        onSaveRewardRanges={async (ranges) => {
          const { api } = await import('../lib/api');
          await api.updateGlobalSettings({ customerRewardRanges: ranges });
          await refreshWorkspace();
        }}
        onOpenCustomers={() => navigate('/sales/customers')}
        onToast={(msg) => toast(msg)}
      />

      {/* Customer Satisfaction Section */}
      {isAdmin && (
        <section className="space-y-3" aria-labelledby="hub-reviews-heading">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <h2 id="hub-reviews-heading" className="flex items-center gap-2 text-lg font-semibold">
                <MessageSquareHeart className="size-5 text-primary" />
                Customer satisfaction
              </h2>
              <p className="text-sm text-muted-foreground">
                What customers say after paying, across all businesses.
              </p>
            </div>
            <button
              type="button"
              onClick={() => navigate('/reports/service-reviews')}
              className="min-h-[38px] rounded-md border border-border bg-card px-3 text-xs font-medium hover:bg-secondary cursor-pointer"
            >
              Open full review report
            </button>
          </div>

          <div className="grid gap-4 sm:grid-cols-3">
            <div className="rounded-xl border border-border bg-card p-5 space-y-1.5">
              <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                Overall score
              </p>
              <p className="text-2xl font-semibold tabular-nums sm:text-3xl">{reviewStats.overall} / 5</p>
              <div className="flex items-center gap-1 text-accent">
                {[1, 2, 3, 4, 5].map((n) => (
                  <Star
                    key={n}
                    className={`size-4 ${n <= Math.round(reviewStats.overall) ? 'fill-current' : 'opacity-30'}`}
                  />
                ))}
              </div>
            </div>

            <div className="rounded-xl border border-border bg-card p-5 space-y-1.5">
              <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                Happy customers
              </p>
              <p className="text-2xl font-semibold tabular-nums sm:text-3xl">{reviewStats.happyRate}%</p>
              <p className="text-xs text-muted-foreground">
                {reviewStats.unhappy} unhappy review{reviewStats.unhappy === 1 ? '' : 's'} to follow up
              </p>
            </div>

            <div className="rounded-xl border border-border bg-card p-5 space-y-1.5">
              <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                Reviews received
              </p>
              <p className="text-2xl font-semibold tabular-nums sm:text-3xl">{reviews.length}</p>
              <p className="text-xs text-muted-foreground">All service areas rated</p>
            </div>
          </div>

          {reviews.length > 0 && (
            <div className="grid gap-4 lg:grid-cols-2">
              <div className="rounded-xl border border-border bg-card p-5 space-y-3">
                <h3 className="text-sm font-semibold">Service area breakdown</h3>
                {[
                  { label: 'Customer Service', score: reviewStats.serviceAvg },
                  { label: 'Print & Work Quality', score: reviewStats.qualityAvg },
                  { label: 'Delivery Timeliness', score: reviewStats.timelinessAvg },
                ].map((dim) => (
                  <div key={dim.label} className="space-y-1 text-xs">
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">{dim.label}</span>
                      <span className="font-semibold tabular-nums">{dim.score} / 5</span>
                    </div>
                    <div className="h-2 w-full overflow-hidden rounded bg-muted">
                      <div className="h-full bg-primary" style={{ width: `${(dim.score / 5) * 100}%` }} />
                    </div>
                  </div>
                ))}
              </div>
              <div className="rounded-xl border border-border bg-card p-5">
                <h3 className="text-sm font-semibold mb-3">Latest customer comments</h3>
                <div className="divide-y divide-border">
                  {reviews.slice(0, 3).map((r) => (
                    <div key={r.id} className="py-2.5 flex flex-wrap items-start justify-between gap-2 text-sm">
                      <div>
                        <span className="font-medium">{r.customerName}</span>
                        <span className="text-muted-foreground"> · {r.invoiceNumber}</span>
                        <p className="mt-0.5 text-muted-foreground">{r.comments}</p>
                      </div>
                      <span className="text-xs font-semibold text-primary tabular-nums">
                        {((r.serviceRating + r.qualityRating + r.timelinessRating) / 3).toFixed(1)} / 5
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}
        </section>
      )}

      {/* Businesses Grid */}
      <section className="space-y-3">
        <h2 className="text-lg font-semibold">Our businesses</h2>
        <div className="grid gap-5 lg:grid-cols-2">
          {businesses.map((biz) => {
            const brCount = branches.filter((b) => b.businessId === biz.id).length;
            const depCount = departments.filter((d) => d.businessId === biz.id).length;
            return (
              <div key={biz.id} className="overflow-hidden rounded-xl border border-border bg-card">
                <div className="flex items-center gap-4 bg-sidebar p-5 text-sidebar-foreground">
                  <div className="flex size-16 shrink-0 items-center justify-center rounded-lg bg-background text-xl font-black text-primary">
                    {biz.name.slice(0, 1)}
                  </div>
                  <div className="min-w-0">
                    <div className="truncate text-lg font-semibold">{biz.name}</div>
                    {biz.slogan && (
                      <div className="truncate text-sm italic text-sidebar-primary">“{biz.slogan}”</div>
                    )}
                    <div className="mt-1 flex flex-wrap items-center gap-2 text-xs opacity-80">
                      <span>{INDUSTRY_LABELS[biz.industry]}</span>
                      {biz.tradingName && <span>· {biz.tradingName}</span>}
                      <span>· {biz.status}</span>
                    </div>
                  </div>
                </div>

                <div className="space-y-4 p-5 text-sm">
                  {biz.missionStatement && (
                    <div>
                      <div className="text-xs font-semibold uppercase tracking-wide text-primary">
                        Mission
                      </div>
                      <p className="mt-1 text-muted-foreground">{biz.missionStatement}</p>
                    </div>
                  )}
                  <dl className="grid gap-x-4 gap-y-2 border-t border-border pt-3 sm:grid-cols-2">
                    <div>
                      <dt className="text-xs text-muted-foreground">Phone</dt>
                      <dd className="font-medium">{biz.phone || '—'}</dd>
                    </div>
                    <div>
                      <dt className="text-xs text-muted-foreground">Ghana Post GPS</dt>
                      <dd className="font-mono font-medium">{biz.ghanaPostGps || '—'}</dd>
                    </div>
                    <div>
                      <dt className="text-xs text-muted-foreground">Location</dt>
                      <dd className="font-medium">
                        {[biz.address, biz.district, biz.region].filter(Boolean).join(', ')}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-xs text-muted-foreground">Structure</dt>
                      <dd className="font-medium tabular-nums">
                        {brCount} branches · {depCount} departments
                      </dd>
                    </div>
                  </dl>
                  <button
                    type="button"
                    onClick={() => {
                      setActiveBusinessId(biz.id);
                      navigate(`/businesses/${biz.id}`);
                    }}
                    className="inline-flex min-h-[38px] items-center gap-2 rounded-md border border-border px-3.5 text-xs font-medium hover:bg-secondary cursor-pointer"
                  >
                    Open business
                    <ArrowRight className="size-3.5" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Recent Activity */}
      <div className="rounded-xl border border-border bg-card p-5">
        <h2 className="text-base font-semibold mb-3">Recent activity</h2>
        <div className="divide-y divide-border text-sm">
          {activity.slice(0, 8).map((log) => (
            <div key={log.id} className="flex flex-wrap justify-between gap-2 py-2.5">
              <span>
                <span className="font-medium">{log.userName}</span> {log.action}{' '}
                <span className="text-primary">{log.entity}</span>
              </span>
              <span className="text-xs text-muted-foreground tabular-nums">
                {formatDateTime(log.createdAt)}
              </span>
            </div>
          ))}
        </div>
      </div>

      {/* CEO-only Clear All Payments & Expenses Confirmation Modal */}
      {isCeo && clearModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs"
          onClick={() => !clearBusy && setClearModalOpen(false)}
        >
          <form
            onClick={(e) => e.stopPropagation()}
            onSubmit={async (e) => {
              e.preventDefault();
              if (clearPhrase.trim().toUpperCase() !== 'RESET') {
                toast('Type RESET to confirm clearing payments and expenses.', 'error');
                return;
              }
              if (!clearPassword.trim()) {
                toast('Enter your CEO / Administrator password to continue.', 'error');
                return;
              }
              setClearBusy(true);
              try {
                const res = await api.resetSystemData({
                  scope: 'payments_expenses',
                  confirmPhrase: clearPhrase.trim(),
                  password: clearPassword,
                });
                setClearModalOpen(false);
                setClearPhrase('');
                setClearPassword('');
                await refreshWorkspace();
                toast(
                  `Cleared all payments and expenses.${
                    res.snapshotFilename ? ` Safety backup saved: ${res.snapshotFilename}` : ''
                  }`
                );
              } catch (err) {
                toast((err as Error).message, 'error');
              } finally {
                setClearBusy(false);
              }
            }}
            className="w-full max-w-md rounded-xl border border-border bg-card p-6 shadow-xl space-y-4"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5 text-destructive">
                <ShieldAlert className="size-5 shrink-0" />
                <h3 className="text-base font-semibold">Clear All Payments &amp; Expenses</h3>
              </div>
              <button
                type="button"
                disabled={clearBusy}
                onClick={() => setClearModalOpen(false)}
                className="rounded-md p-1 text-muted-foreground hover:bg-secondary cursor-pointer"
              >
                <X className="size-4" />
              </button>
            </div>

            <div className="space-y-2.5 text-xs">
              <div className="rounded-lg border border-destructive/30 bg-destructive/5 p-3 space-y-1">
                <div className="font-semibold text-destructive">Will be cleared:</div>
                <ul className="list-disc pl-4 text-foreground/85 space-y-0.5 tabular-nums">
                  <li>
                    All recorded payments ({payments.length} record{payments.length === 1 ? '' : 's'} ·{' '}
                    {formatMoney(financials.collected)})
                  </li>
                  <li>
                    All recorded expenses ({expenses.length} record{expenses.length === 1 ? '' : 's'} ·{' '}
                    {formatMoney(financials.spent)})
                  </li>
                </ul>
              </div>

              <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/5 p-3 space-y-1">
                <div className="font-semibold text-emerald-700 dark:text-emerald-400">
                  Will be kept safe (not cleared):
                </div>
                <ul className="list-disc pl-4 text-foreground/85 space-y-0.5 tabular-nums">
                  <li>Debts &amp; written-off invoices</li>
                  <li>
                    Unpaid &amp; partial invoices ({financials.unpaidCount} outstanding ·{' '}
                    {formatMoney(financials.receivables)} balance preserved)
                  </li>
                  <li>Customers ({customers.length})</li>
                  <li>Products &amp; services list ({(workspace?.items || []).length})</li>
                </ul>
              </div>

              <p className="text-[11px] text-muted-foreground">
                An automatic safety backup is saved on the server right before clearing and can be restored anytime from Data Restore &amp; Reset → Safety Snapshots.
              </p>
            </div>

            <div className="space-y-3 pt-1">
              <label className="block space-y-1 text-xs">
                <span className="font-semibold text-foreground">
                  Type <code className="font-mono text-destructive">RESET</code> to confirm
                </span>
                <input
                  type="text"
                  required
                  value={clearPhrase}
                  onChange={(e) => setClearPhrase(e.target.value)}
                  placeholder="RESET"
                  className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm font-mono uppercase focus:outline-none focus:ring-2 focus:ring-destructive/40"
                />
              </label>

              <label className="block space-y-1 text-xs">
                <span className="font-semibold text-foreground">CEO / Administrator Password</span>
                <input
                  type="password"
                  required
                  value={clearPassword}
                  onChange={(e) => setClearPassword(e.target.value)}
                  placeholder="Enter your password"
                  className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm focus:outline-none focus:ring-2 focus:ring-destructive/40"
                />
              </label>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={clearBusy}
                onClick={() => setClearModalOpen(false)}
                className="h-9 rounded-md border border-border px-4 text-xs font-medium hover:bg-secondary cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={clearBusy || clearPhrase.trim().toUpperCase() !== 'RESET' || !clearPassword.trim()}
                className="inline-flex h-9 items-center gap-1.5 rounded-md bg-destructive px-4 text-xs font-semibold text-destructive-foreground hover:opacity-95 disabled:opacity-50 cursor-pointer"
              >
                <Trash2 className="size-3.5" />
                {clearBusy ? 'Clearing...' : 'Clear Payments & Expenses'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

export function BusinessesListPage() {
  const { workspace, user, canCreateBusiness, navigate, setActiveBusinessId, refreshWorkspace, refreshPublic, toast } = useApp();
  const isCeo = user?.role === 'ceo';
  const [search, setSearch] = useState('');
  const [industryFilter, setIndustryFilter] = useState('all');
  const [deleteTarget, setDeleteTarget] = useState<Business | null>(null);
  const businesses = workspace?.businesses || [];
  const invoices = workspace?.invoices || [];
  const payments = workspace?.payments || [];
  const printJobs = workspace?.printJobs || [];

  const filtered = businesses.filter((b) => {
    const q = search.trim().toLowerCase();
    const matchesSearch =
      !q ||
      b.name.toLowerCase().includes(q) ||
      b.tradingName.toLowerCase().includes(q) ||
      b.address.toLowerCase().includes(q) ||
      b.taxId.toLowerCase().includes(q);
    const matchesInd = industryFilter === 'all' || b.industry === industryFilter;
    return matchesSearch && matchesInd;
  });

  const industryOpts = [
    { value: 'all', label: 'All industries' },
    ...Array.from(new Set(businesses.map((b) => b.industry))).map((k) => ({
      value: k,
      label: INDUSTRY_LABELS[k],
    })),
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Businesses</h1>
          <p className="text-sm text-muted-foreground">
            Manage all subsidiary companies, branches, and industry modules.
          </p>
        </div>
        {canCreateBusiness && (
          <button
            type="button"
            onClick={() => navigate('/businesses/new')}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground cursor-pointer whitespace-nowrap shrink-0"
          >
            <Plus className="size-4" />
            New business
          </button>
        )}
      </div>

      <FilterBar
        search={search}
        onSearchChange={setSearch}
        searchPlaceholder="Filter businesses by name, address, or TIN..."
        filterValue={industryFilter}
        onFilterChange={setIndustryFilter}
        filterOptions={industryOpts}
      />

      {filtered.length === 0 ? (
        <EmptyState
          icon={Building2}
          title="No matching businesses"
          description="Adjust your search filter or register a new subsidiary under G'GAP Multi-System."
          actionLabel={canCreateBusiness ? 'Register new business' : undefined}
          onAction={canCreateBusiness ? () => navigate('/businesses/new') : undefined}
        />
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {filtered.map((biz) => {
            const bCollected = payments
              .filter((p) => p.businessId === biz.id)
              .reduce((s, p) => s + p.amount, 0);
            const bDebt = invoices
              .filter((i) => i.businessId === biz.id)
              .reduce((s, i) => s + getDebtorCollectibleBalance(i, printJobs), 0);
            const extUrl = safeExternalUrl(biz.website);
            const cardTheme = getBusinessTheme(biz.industry);
            return (
              <div key={biz.id} className="rounded-xl border border-border bg-card overflow-hidden flex flex-col">
                <div className={`h-1.5 w-full ${cardTheme.stripeClass}`} />
                <div className="p-5 space-y-3 flex-1 flex flex-col">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-start gap-3 min-w-0">
                    {biz.logoUrl && (
                      <div className="size-12 shrink-0 rounded-xl border border-border bg-white p-1 flex items-center justify-center overflow-hidden shadow-xs">
                        <img
                          src={biz.logoUrl}
                          alt={`${biz.name} logo`}
                          className="size-full object-contain rounded-lg"
                        />
                      </div>
                    )}
                    <div className="min-w-0">
                      <p className={`text-xs font-semibold ${cardTheme.kickerClass}`}>
                        {INDUSTRY_LABELS[biz.industry]}
                      </p>
                      <h2 className="truncate text-lg font-semibold">{biz.name}</h2>
                      <p className="text-xs text-muted-foreground">
                        {biz.address || 'Ekumfi'} · TIN {biz.taxId || '—'}
                      </p>
                    </div>
                  </div>
                  <StatusLabel status={biz.status} />
                </div>
                <p className="text-sm text-muted-foreground line-clamp-2">{biz.description || biz.slogan}</p>
                <div className="grid grid-cols-2 gap-3 rounded-lg border border-border bg-muted/30 px-3 py-2 text-xs">
                  <div>
                    <span className="text-muted-foreground">Collected: </span>
                    <strong className="tabular-nums text-primary">{formatMoney(bCollected, biz.currency)}</strong>
                  </div>
                  <div>
                    <span className="text-muted-foreground">Debtors: </span>
                    <strong className={`tabular-nums ${bDebt > 0 ? 'text-destructive' : ''}`}>
                      {formatMoney(bDebt, biz.currency)}
                    </strong>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setActiveBusinessId(biz.id);
                      navigate(`/businesses/${biz.id}`);
                    }}
                    className="inline-flex min-h-[38px] items-center gap-1.5 rounded-md border border-border px-3 text-xs font-medium hover:bg-secondary cursor-pointer whitespace-nowrap shrink-0"
                  >
                    Open dashboard
                    <ArrowRight className="size-3.5" />
                  </button>
                  {canCreateBusiness && (
                    <button
                      type="button"
                      onClick={() => {
                        setActiveBusinessId(biz.id);
                        navigate(`/businesses/${biz.id}/settings`);
                      }}
                      className="inline-flex min-h-[38px] items-center gap-1.5 rounded-md border border-border px-3 text-xs font-medium hover:bg-secondary cursor-pointer whitespace-nowrap shrink-0"
                    >
                      <Settings className="size-3.5" />
                      Settings
                    </button>
                  )}
                  {extUrl && (
                    <a
                      href={extUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex min-h-[38px] items-center gap-1.5 rounded-md border border-border px-3 text-xs font-medium text-muted-foreground hover:bg-secondary hover:text-foreground whitespace-nowrap shrink-0"
                    >
                      Website
                      <ExternalLink className="size-3.5" />
                    </a>
                  )}
                  {isCeo && (
                    <button
                      type="button"
                      disabled={businesses.length <= 1}
                      title={
                        businesses.length <= 1
                          ? 'Register another business before deleting the last remaining entity'
                          : `Delete ${biz.name}`
                      }
                      onClick={() => setDeleteTarget(biz)}
                      className="ml-auto inline-flex min-h-[38px] items-center gap-1.5 rounded-md border border-destructive/30 px-3 text-xs font-medium text-destructive hover:bg-destructive/10 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer whitespace-nowrap shrink-0"
                    >
                      <Trash2 className="size-3.5" />
                      Delete
                    </button>
                  )}
                </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      <DeleteBusinessModal
        business={deleteTarget}
        onClose={() => setDeleteTarget(null)}
        onDeleted={async (nextBusinessId, deletedName) => {
          setDeleteTarget(null);
          if (nextBusinessId) setActiveBusinessId(nextBusinessId);
          await Promise.all([refreshWorkspace(), refreshPublic()]);
          toast(`"${deletedName}" has been permanently deleted.`);
        }}
      />
    </div>
  );
}

export function NewBusinessPage() {
  const { navigate, refreshWorkspace, refreshPublic, setActiveBusinessId, toast } = useApp();
  const [form, setForm] = useState({
    name: '',
    industry: 'printing_press' as IndustryKey,
    phone: '',
    email: '',
    address: '',
    region: 'Central',
    district: 'Ekumfi District',
    ghanaPostGps: '',
    slogan: '',
    registrationNumber: '',
    description: '',
    debtLimit: '200',
    logoUrl: '',
  });
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!form.name.trim()) {
      setErrorMsg('Please enter a business name.');
      return;
    }
    setSaving(true);
    setErrorMsg('');
    try {
      const created = await api.createBusiness({
        ...form,
        debtLimit: Number(form.debtLimit || 200),
      });
      await Promise.all([refreshWorkspace(), refreshPublic()]);
      setActiveBusinessId(created.id);
      toast(`${created.name} created!`);
      navigate(`/businesses/${created.id}`);
    } catch (err) {
      const msg = (err as Error).message || 'Failed to create business.';
      setErrorMsg(msg);
      toast(msg, 'error');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="max-w-2xl space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Register a new business</h1>
        <p className="text-sm text-muted-foreground">
          Add a new subsidiary under G'GAP Multi-System.
        </p>
      </div>
      <form onSubmit={submit} className="rounded-xl border border-border bg-card p-5 sm:p-6 space-y-4">
        {errorMsg && (
          <div className="rounded-md border border-destructive/40 bg-destructive/10 px-4 py-3 text-sm text-destructive">
            {errorMsg}
          </div>
        )}
        <BusinessLogoUploader
          value={form.logoUrl}
          businessName={form.name}
          onChange={(next) => setForm({ ...form, logoUrl: next })}
          onError={(msg) => toast(msg, 'error')}
        />
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="block space-y-1 text-sm">
            <span className="font-medium">Business name *</span>
            <input
              required
              placeholder="e.g. G'GAP Car Wash"
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              className="h-11 w-full rounded-md border border-input bg-background px-3"
            />
          </label>
          <label className="block space-y-1 text-sm">
            <span className="font-medium">Industry</span>
            <select
              value={form.industry}
              onChange={(e) => setForm({ ...form, industry: e.target.value as IndustryKey })}
              className="h-11 w-full rounded-md border border-input bg-background px-3"
            >
              {Object.entries(INDUSTRY_LABELS).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </select>
          </label>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="block space-y-1 text-sm">
            <span className="font-medium">Phone</span>
            <input
              placeholder="0556804408"
              value={form.phone}
              onChange={(e) => setForm({ ...form, phone: e.target.value })}
              className="h-11 w-full rounded-md border border-input bg-background px-3"
            />
          </label>
          <label className="block space-y-1 text-sm">
            <span className="font-medium">Email</span>
            <input
              type="email"
              placeholder="business@g-gap-buz.app"
              value={form.email}
              onChange={(e) => setForm({ ...form, email: e.target.value })}
              className="h-11 w-full rounded-md border border-input bg-background px-3"
            />
          </label>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="block space-y-1 text-sm">
            <span className="font-medium">Address</span>
            <input
              placeholder="Ekumfi Essarkyir"
              value={form.address}
              onChange={(e) => setForm({ ...form, address: e.target.value })}
              className="h-11 w-full rounded-md border border-input bg-background px-3"
            />
          </label>
          <label className="block space-y-1 text-sm">
            <span className="font-medium">Ghana Post GPS</span>
            <input
              placeholder="CF-1003-1003"
              value={form.ghanaPostGps}
              onChange={(e) => setForm({ ...form, ghanaPostGps: e.target.value })}
              className="h-11 w-full rounded-md border border-input bg-background px-3 font-mono"
            />
          </label>
        </div>
        <div className="grid gap-4 sm:grid-cols-3">
          <label className="block space-y-1 text-sm">
            <span className="font-medium">Region (Ghana)</span>
            <select
              value={form.region}
              onChange={(e) => setForm({ ...form, region: e.target.value })}
              className="h-11 w-full rounded-md border border-input bg-background px-3"
            >
              {GHANA_REGIONS.map((reg) => (
                <option key={reg} value={reg}>
                  {reg} Region
                </option>
              ))}
            </select>
          </label>
          <label className="block space-y-1 text-sm">
            <span className="font-medium">District / Municipal</span>
            <input
              value={form.district}
              onChange={(e) => setForm({ ...form, district: e.target.value })}
              className="h-11 w-full rounded-md border border-input bg-background px-3"
            />
          </label>
          <label className="block space-y-1 text-sm">
            <span className="font-medium">Customer debt limit (GHS)</span>
            <input
              type="number"
              value={form.debtLimit}
              onChange={(e) => setForm({ ...form, debtLimit: e.target.value })}
              className="h-11 w-full rounded-md border border-input bg-background px-3 tabular-nums"
            />
          </label>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="block space-y-1 text-sm">
            <span className="font-medium">Slogan</span>
            <input
              placeholder="Quality & reliable service"
              value={form.slogan}
              onChange={(e) => setForm({ ...form, slogan: e.target.value })}
              className="h-11 w-full rounded-md border border-input bg-background px-3"
            />
          </label>
          <label className="block space-y-1 text-sm">
            <span className="font-medium">RGD Registration No.</span>
            <input
              placeholder="BN-..."
              value={form.registrationNumber}
              onChange={(e) => setForm({ ...form, registrationNumber: e.target.value })}
              className="h-11 w-full rounded-md border border-input bg-background px-3"
            />
          </label>
        </div>
        <label className="block space-y-1 text-sm">
          <span className="font-medium">Description</span>
          <textarea
            rows={2}
            value={form.description}
            onChange={(e) => setForm({ ...form, description: e.target.value })}
            className="w-full rounded-md border border-input bg-background p-3 text-sm"
          />
        </label>
        <div className="flex flex-wrap justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={() => navigate('/businesses')}
            className="min-h-[44px] rounded-md border border-border px-4 text-sm cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={saving}
            className="min-h-[44px] rounded-md bg-primary px-5 text-sm font-medium text-primary-foreground hover:bg-primary/90 disabled:opacity-50 cursor-pointer"
          >
            {saving ? 'Creating...' : 'Create business'}
          </button>
        </div>
      </form>
    </div>
  );
}

type BusinessTabId =
  | 'overview'
  | 'branches'
  | 'departments'
  | 'accounts'
  | 'loans'
  | 'production'
  | 'settings'
  | 'sms'
  | 'payment'
  | 'clock';

const VALID_BIZ_TABS: BusinessTabId[] = [
  'overview',
  'branches',
  'departments',
  'accounts',
  'loans',
  'production',
  'settings',
  'sms',
  'payment',
  'clock',
];

export function BusinessDetailPage({
  businessId,
  initialTab,
}: {
  businessId: string;
  initialTab?: string;
}) {
  const { workspace, user, canCreateBusiness, navigate, refreshWorkspace, toast } = useApp();
  const isCeo = user?.role === 'ceo';
  const STAFF_BIZ_TABS: BusinessTabId[] = ['overview', 'branches', 'departments'];
  const biz =
    workspace?.businesses.find((b) => b.id === businessId) || workspace?.businesses[0];

  const resolvedInitial: BusinessTabId =
    initialTab &&
    VALID_BIZ_TABS.includes(initialTab as BusinessTabId) &&
    (isCeo || STAFF_BIZ_TABS.includes(initialTab as BusinessTabId))
      ? (initialTab as BusinessTabId)
      : 'overview';

  const [tab, setTab] = useState<BusinessTabId>(resolvedInitial);
  const [overviewPeriod, setOverviewPeriod] = useState<'month' | 'all'>('month');
  const [branchForm, setBranchForm] = useState({ name: '', code: '', managerName: '', phone: '', ghanaPostGps: '' });
  const [deptForm, setDeptForm] = useState({ name: '', code: '', headName: '' });
  const [confirmState, setConfirmState] = useState<{
    title: string;
    message: string;
    confirmLabel: string;
    tone: 'danger' | 'primary';
    run: () => Promise<void>;
  } | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (
      initialTab &&
      VALID_BIZ_TABS.includes(initialTab as BusinessTabId) &&
      (isCeo || STAFF_BIZ_TABS.includes(initialTab as BusinessTabId))
    ) {
      setTab(initialTab as BusinessTabId);
    } else {
      setTab('overview');
    }
  }, [initialTab, businessId, isCeo]);

  if (!biz) {
    return (
      <div className="rounded-xl border border-border bg-card p-8 text-center text-sm text-muted-foreground">
        Business not found.
      </div>
    );
  }

  const currentMonth = new Date().toISOString().slice(0, 7);
  const invoices = (workspace?.invoices || []).filter((i) => i.businessId === biz.id);
  const payments = (workspace?.payments || []).filter((p) => p.businessId === biz.id);
  const expenses = (workspace?.expenses || []).filter((e) => e.businessId === biz.id);
  const branches = (workspace?.branches || []).filter((b) => b.businessId === biz.id);
  const departments = (workspace?.departments || []).filter((d) => d.businessId === biz.id);
  const moneyAccounts = (workspace?.moneyAccounts || []).filter((m) => m.businessId === biz.id);
  const loans = (workspace?.businessLoans || []).filter((l) => l.businessId === biz.id);

  const bizPrintJobs = (workspace?.printJobs || []).filter((j) => j.businessId === biz.id);
  const debtors = invoices.filter((i) => getDebtorCollectibleBalance(i, bizPrintJobs) > 0.01);
  const owed = debtors.reduce((s, i) => s + getDebtorCollectibleBalance(i, bizPrintJobs), 0);
  const groupedDebtors = Array.from(
    debtors
      .reduce((map, inv) => {
        const key = inv.customerId || `name:${inv.customerName.trim().toLowerCase()}`;
        const bal = getDebtorCollectibleBalance(inv, bizPrintJobs);
        const existing = map.get(key);
        if (!existing) {
          map.set(key, {
            key,
            customerId: inv.customerId,
            customerName: inv.customerName,
            invoiceNumbers: [inv.invoiceNumber],
            oldestDueDate: inv.dueDate,
            latestInvoiceId: inv.id,
            totalOwed: bal,
          });
        } else {
          existing.invoiceNumbers.push(inv.invoiceNumber);
          existing.totalOwed = Math.round((existing.totalOwed + bal) * 100) / 100;
          if (inv.dueDate && (!existing.oldestDueDate || inv.dueDate < existing.oldestDueDate)) {
            existing.oldestDueDate = inv.dueDate;
          }
        }
        return map;
      }, new Map<string, { key: string; customerId: string; customerName: string; invoiceNumbers: string[]; oldestDueDate: string; latestInvoiceId: string; totalOwed: number }>())
      .values()
  ).sort((a, b) => b.totalOwed - a.totalOwed);

  const monthInvoices = invoices.filter((i) => i.issueDate?.startsWith(currentMonth));
  const monthPayments = payments.filter((p) => p.paymentDate?.startsWith(currentMonth));
  const monthExpenses = expenses.filter((e) => e.date?.startsWith(currentMonth));

  const invoicedThisMonth = monthInvoices.reduce((s, i) => s + i.total, 0);
  const receiptsThisMonth = monthPayments.reduce((s, p) => s + p.amount, 0);
  const expensesThisMonth = monthExpenses.reduce((s, e) => s + e.amount, 0);

  const invoicedDisplay =
    overviewPeriod === 'month' ? invoicedThisMonth : invoices.reduce((s, i) => s + i.total, 0);
  const receiptsDisplay =
    overviewPeriod === 'month' ? receiptsThisMonth : payments.reduce((s, p) => s + p.amount, 0);
  const expensesDisplay =
    overviewPeriod === 'month' ? expensesThisMonth : expenses.reduce((s, e) => s + e.amount, 0);
  const netMovement = receiptsDisplay - expensesDisplay;

  const maxBar = Math.max(invoicedDisplay, receiptsDisplay, expensesDisplay, 1);
  const totalCashFlow = receiptsDisplay + expensesDisplay;
  const receiptsShare = totalCashFlow > 0 ? receiptsDisplay / totalCashFlow : 0;

  const bizTheme = getBusinessTheme(biz.industry);
  const HeaderIcon =
    biz.industry === 'printing_press'
      ? Printer
      : biz.industry === 'laundry'
      ? Shirt
      : biz.industry === 'cold_store'
      ? Snowflake
      : biz.industry === 'construction_warehouse'
      ? Warehouse
      : biz.industry === 'mobile_money_services'
      ? Smartphone
      : biz.industry === 'sachet_water'
      ? Droplets
      : Building2;

  function selectTab(nextTab: BusinessTabId) {
    setTab(nextTab);
    navigate(nextTab === 'overview' ? `/businesses/${biz!.id}` : `/businesses/${biz!.id}/${nextTab}`);
  }

  async function addBranch(e: React.FormEvent) {
    e.preventDefault();
    try {
      await api.createBranch({ businessId: biz!.id, ...branchForm });
      setBranchForm({ name: '', code: '', managerName: '', phone: '', ghanaPostGps: '' });
      await refreshWorkspace();
      toast('Branch added.');
    } catch (err) {
      toast((err as Error).message, 'error');
    }
  }

  async function toggleBranchStatus(branchId: string, current: 'active' | 'inactive') {
    try {
      await api.updateBranch(branchId, { status: current === 'active' ? 'inactive' : 'active' });
      await refreshWorkspace();
      toast('Branch status updated.');
    } catch (err) {
      toast((err as Error).message, 'error');
    }
  }

  async function addDepartment(e: React.FormEvent) {
    e.preventDefault();
    try {
      await api.createDepartment({ businessId: biz!.id, ...deptForm });
      setDeptForm({ name: '', code: '', headName: '' });
      await refreshWorkspace();
      toast('Department added.');
    } catch (err) {
      toast((err as Error).message, 'error');
    }
  }

  async function executeConfirm() {
    if (!confirmState) return;
    setBusy(true);
    try {
      await confirmState.run();
      setConfirmState(null);
    } catch (err) {
      toast((err as Error).message, 'error');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-5">
      {/* Header matching Business Settings layout */}
      <div className="space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-start gap-4 min-w-0">
            {biz.logoUrl ? (
              <div className="size-16 sm:size-20 shrink-0 rounded-2xl border border-border bg-white p-1.5 flex items-center justify-center overflow-hidden shadow-xs">
                <img
                  src={biz.logoUrl}
                  alt={`${biz.name} logo`}
                  className="size-full object-contain rounded-xl"
                />
              </div>
            ) : (
              <div className={`grid size-14 sm:size-16 shrink-0 place-items-center rounded-2xl shadow-xs ${bizTheme.accentBg}`}>
                <HeaderIcon className="size-7" />
              </div>
            )}
            <div className="space-y-1 min-w-0">
              <span className={`inline-block text-xs font-bold uppercase tracking-wider ${bizTheme.kickerClass}`}>
                {INDUSTRY_LABELS[biz.industry]} · {bizTheme.heroLabel}
              </span>
              <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-foreground">
                {biz.name}
              </h1>
              <p className="text-sm text-muted-foreground">
                {INDUSTRY_LABELS[biz.industry]} · {biz.currency} · {biz.region}
                {biz.district ? `, ${biz.district}` : ''}
              </p>
              {biz.slogan && (
                <p className="text-xs italic text-muted-foreground">&ldquo;{biz.slogan}&rdquo;</p>
              )}
            </div>
          </div>

          <div className="flex flex-col items-end gap-3">
            <span
              className={`inline-flex items-center rounded-md px-3 py-1 text-xs font-semibold tracking-wide ${
                biz.status === 'active'
                  ? 'bg-primary text-primary-foreground'
                  : 'bg-destructive text-destructive-foreground'
              }`}
            >
              {biz.status}
            </span>
            <div className="flex flex-wrap items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => navigate(`/prices/${biz.id}`)}
                className="min-h-[38px] rounded-md border border-border bg-card px-3.5 text-xs font-medium hover:bg-secondary whitespace-nowrap shrink-0 cursor-pointer"
              >
                Public Price List
              </button>
              <button
                type="button"
                onClick={() => navigate('/sales/invoices/new')}
                className="min-h-[38px] rounded-md bg-primary px-3.5 text-xs font-medium text-primary-foreground hover:bg-primary/90 whitespace-nowrap shrink-0 cursor-pointer"
              >
                {biz.industry === 'laundry' ? '+ New Order Ticket' : '+ New invoice'}
              </button>
              {biz.industry === 'laundry' && (
                <button
                  type="button"
                  onClick={() => navigate('/industry/laundry-board')}
                  className="min-h-[38px] rounded-md border border-border bg-card px-3.5 text-xs font-medium hover:bg-secondary whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Order Board
                </button>
              )}
              {biz.industry === 'cold_store' && (
                <>
                  <button
                    type="button"
                    onClick={() => navigate('/cold-store/dispatch')}
                    className="min-h-[38px] rounded-md border border-border bg-card px-3.5 text-xs font-medium hover:bg-secondary whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    Dispatch Board
                  </button>
                  <button
                    type="button"
                    onClick={() => navigate('/cold-store/rooms')}
                    className="min-h-[38px] rounded-md border border-border bg-card px-3.5 text-xs font-medium hover:bg-secondary whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    Cold Rooms
                  </button>
                </>
              )}
              {biz.industry === 'construction_warehouse' && (
                <>
                  <button
                    type="button"
                    onClick={() => navigate('/warehouse/dispatch')}
                    className="min-h-[38px] rounded-md border border-border bg-card px-3.5 text-xs font-medium hover:bg-secondary whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    Gate Pass Board
                  </button>
                  <button
                    type="button"
                    onClick={() => navigate('/warehouse/yard')}
                    className="min-h-[38px] rounded-md border border-border bg-card px-3.5 text-xs font-medium hover:bg-secondary whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    Yard Stock
                  </button>
                </>
              )}
              {biz.industry === 'sachet_water' && (
                <>
                  <button
                    type="button"
                    onClick={() => navigate('/water/production')}
                    className="min-h-[38px] rounded-md border border-sky-300 bg-sky-50 px-3.5 text-xs font-semibold text-sky-800 hover:bg-sky-100 dark:border-sky-800 dark:bg-sky-950/40 dark:text-sky-300 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    Production
                  </button>
                  <button
                    type="button"
                    onClick={() => navigate('/water/deliveries')}
                    className="min-h-[38px] rounded-md border border-border bg-card px-3.5 text-xs font-medium hover:bg-secondary whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    Deliveries
                  </button>
                  <button
                    type="button"
                    onClick={() => navigate('/water/settings')}
                    className="min-h-[38px] rounded-md border border-border bg-card px-3.5 text-xs font-medium hover:bg-secondary whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    Water Settings
                  </button>
                </>
              )}
              {biz.industry === 'printing_press' && (
                <button
                  type="button"
                  onClick={() => navigate('/industry/print-jobs')}
                  className="min-h-[38px] rounded-md border border-border bg-card px-3.5 text-xs font-medium hover:bg-secondary whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Print jobs
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Bold Horizontal Accent Bar — themed per business industry */}
        <div className={`h-[3px] w-full rounded-full ${bizTheme.stripeClass}`} />
      </div>

      {/* Tab Navigation — staff only see Overview, Branches & Departments */}
      <div className="flex items-center gap-1 overflow-x-auto rounded-lg bg-muted/70 p-1">
        {(
          [
            { id: 'overview', label: 'Overview' },
            { id: 'branches', label: `Branches (${branches.length})` },
            { id: 'departments', label: `Departments (${departments.length})` },
            ...(isCeo
              ? [
                  { id: 'accounts' as BusinessTabId, label: `Bank & MoMo (${moneyAccounts.length})` },
                  { id: 'loans' as BusinessTabId, label: `Loans (${loans.length})` },
                  {
                    id: 'production' as BusinessTabId,
                    label:
                      biz.industry === 'laundry' ||
                      biz.industry === 'cold_store' ||
                      biz.industry === 'construction_warehouse'
                        ? 'Operating cost'
                        : 'Production cost',
                  },
                  { id: 'settings' as BusinessTabId, label: 'Settings' },
                  { id: 'sms' as BusinessTabId, label: 'SMS & WhatsApp' },
                  { id: 'payment' as BusinessTabId, label: 'Payment settings' },
                  { id: 'clock' as BusinessTabId, label: 'Time Clock' },
                ]
              : []),
          ] as { id: BusinessTabId; label: string }[]
        ).map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => selectTab(t.id)}
            className={`whitespace-nowrap shrink-0 rounded-md px-3.5 py-2 text-xs sm:text-sm transition-colors cursor-pointer ${
              tab === t.id
                ? `bg-card text-foreground font-semibold border-b-2 ${bizTheme.tabActiveBorder} shadow-xs`
                : 'text-muted-foreground hover:text-foreground hover:bg-card/50 border-b-2 border-transparent font-medium'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* TAB 1: OVERVIEW — Distinct Dashboard & Palette Per Business Industry */}
      {tab === 'overview' && (
        <div className="space-y-6">
          {isCeo ? (
            biz.industry === 'laundry' ? (
              <LaundryDashboard
                biz={biz}
                invoices={invoices}
                payments={payments}
                expenses={expenses}
                invoicedThisMonth={invoicedThisMonth}
                receiptsThisMonth={receiptsThisMonth}
                expensesThisMonth={expensesThisMonth}
                owed={owed}
                debtors={debtors}
                navigate={navigate}
              />
            ) : biz.industry === 'cold_store' ? (
              <ColdStoreDashboard
                biz={biz}
                invoices={invoices}
                payments={payments}
                expenses={expenses}
                invoicedThisMonth={invoicedThisMonth}
                receiptsThisMonth={receiptsThisMonth}
                expensesThisMonth={expensesThisMonth}
                owed={owed}
                debtors={debtors}
                navigate={navigate}
              />
            ) : biz.industry === 'construction_warehouse' ? (
              <WarehouseDashboard
                biz={biz}
                invoices={invoices}
                payments={payments}
                expenses={expenses}
                invoicedThisMonth={invoicedThisMonth}
                receiptsThisMonth={receiptsThisMonth}
                expensesThisMonth={expensesThisMonth}
                owed={owed}
                debtors={debtors}
                navigate={navigate}
              />
            ) : biz.industry === 'sachet_water' ? (
              <SachetWaterDashboard biz={biz} navigate={navigate} />
            ) : biz.industry === 'mobile_money_services' ? (
              <MomoDashboard
                biz={biz}
                invoices={invoices}
                payments={payments}
                expenses={expenses}
                invoicedThisMonth={invoicedThisMonth}
                receiptsThisMonth={receiptsThisMonth}
                expensesThisMonth={expensesThisMonth}
                owed={owed}
                debtors={debtors}
                navigate={navigate}
              />
            ) : biz.industry !== 'printing_press' ? (
              <GeneralBusinessDashboard
                biz={biz}
                invoices={invoices}
                payments={payments}
                expenses={expenses}
                invoicedThisMonth={invoicedThisMonth}
                receiptsThisMonth={receiptsThisMonth}
                expensesThisMonth={expensesThisMonth}
                owed={owed}
                debtors={debtors}
                navigate={navigate}
              />
            ) : (
            <>
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                {[
                  {
                    label: 'Outstanding',
                    value: formatMoney(owed, biz.currency),
                    sub: `${debtors.length} unpaid invoices`,
                    icon: HandCoins,
                    danger: owed > 0,
                  },
                  {
                    label: 'Invoiced this month',
                    value: formatMoney(invoicedThisMonth, biz.currency),
                    sub: 'all sent invoices',
                    icon: FileSpreadsheet,
                    danger: false,
                  },
                  {
                    label: 'Receipts this month',
                    value: formatMoney(receiptsThisMonth, biz.currency),
                    sub: 'money collected',
                    icon: Banknote,
                    danger: false,
                  },
                  {
                    label: 'Expenses this month',
                    value: formatMoney(expensesThisMonth, biz.currency),
                    sub: 'money spent',
                    icon: TrendingDown,
                    danger: false,
                  },
                ].map((stat) => {
                  const Icon = stat.icon;
                  return (
                    <div
                      key={stat.label}
                      className={`rounded-xl border border-border border-t-2 bg-card p-5 ${
                        stat.danger ? 'border-t-destructive' : 'border-t-primary'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="text-xs font-medium text-muted-foreground">{stat.label}</div>
                          <div
                            className={`my-1.5 text-2xl font-bold tabular-nums ${
                              stat.danger ? 'text-destructive' : 'text-foreground'
                            }`}
                          >
                            {stat.value}
                          </div>
                          <div className="text-xs text-muted-foreground">{stat.sub}</div>
                        </div>
                        <span
                          className={`grid size-9 shrink-0 place-items-center rounded-lg ${
                            stat.danger
                              ? 'bg-destructive/10 text-destructive'
                              : 'bg-primary/10 text-primary'
                          }`}
                        >
                          <Icon className="size-4" />
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="grid gap-4 lg:grid-cols-3">
                <div className="rounded-xl border border-border bg-card p-5 lg:col-span-2">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-4">
                    <div>
                      <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                        {overviewPeriod === 'month' ? 'Month to date' : 'All time cumulative'}
                      </p>
                      <h2 className="text-lg font-semibold">Financial overview</h2>
                    </div>
                    <div className="inline-flex rounded-md border border-border bg-muted/50 p-0.5 text-xs">
                      <button
                        type="button"
                        onClick={() => setOverviewPeriod('month')}
                        className={`rounded px-2.5 py-1 font-medium cursor-pointer ${
                          overviewPeriod === 'month' ? 'bg-card text-foreground shadow-xs' : 'text-muted-foreground'
                        }`}
                      >
                        This Month
                      </button>
                      <button
                        type="button"
                        onClick={() => setOverviewPeriod('all')}
                        className={`rounded px-2.5 py-1 font-medium cursor-pointer ${
                          overviewPeriod === 'all' ? 'bg-card text-foreground shadow-xs' : 'text-muted-foreground'
                        }`}
                      >
                        All Time
                      </button>
                    </div>
                  </div>
                  <div className="mt-5 space-y-5">
                    {[
                      { label: 'Invoiced', value: invoicedDisplay, color: 'fill-chart-3' },
                      { label: 'Receipts', value: receiptsDisplay, color: 'fill-chart-1' },
                      { label: 'Expenses', value: expensesDisplay, color: 'fill-chart-2' },
                    ].map((bar) => (
                      <div key={bar.label} className="space-y-1.5">
                        <div className="flex justify-between text-sm">
                          <span className="text-muted-foreground">{bar.label}</span>
                          <span className="font-semibold tabular-nums">
                            {formatMoney(bar.value, biz.currency)}
                          </span>
                        </div>
                        <svg viewBox="0 0 600 14" className="h-3.5 w-full" preserveAspectRatio="none">
                          <rect width="600" height="14" rx="3" className="fill-muted" />
                          <rect
                            width={bar.value > 0 ? Math.max(8, (bar.value / maxBar) * 600) : 0}
                            height="14"
                            rx="3"
                            className={bar.color}
                          />
                        </svg>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="rounded-xl border border-primary/20 bg-primary/5 p-5">
                  <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                    Receipts less expenses
                  </p>
                  <h2 className="text-lg font-semibold">Net movement</h2>
                  <p
                    className={`mt-2 text-2xl font-bold tabular-nums ${
                      netMovement >= 0 ? 'text-primary' : 'text-destructive'
                    }`}
                  >
                    {formatMoney(netMovement, biz.currency)}
                  </p>
                  <div className="my-5 flex justify-center">
                    <svg viewBox="0 0 160 160" className="size-36">
                      <circle cx="80" cy="80" r="60" fill="none" strokeWidth="14" className="stroke-muted" />
                      {totalCashFlow > 0 && (
                        <>
                          <circle cx="80" cy="80" r="60" fill="none" strokeWidth="14" className="stroke-chart-2" />
                          <circle
                            cx="80"
                            cy="80"
                            r="60"
                            fill="none"
                            strokeWidth="14"
                            pathLength={100}
                            strokeDasharray={`${receiptsShare * 100} 100`}
                            transform="rotate(-90 80 80)"
                            className="stroke-chart-1"
                          />
                        </>
                      )}
                      <text x="80" y="78" textAnchor="middle" className="fill-foreground text-xl font-semibold">
                        {Math.round(receiptsShare * 100)}%
                      </text>
                      <text x="80" y="98" textAnchor="middle" className="fill-muted-foreground text-xs">
                        Receipts share
                      </text>
                    </svg>
                  </div>
                </div>
              </div>
            </>
            )
          ) : (
            /* Staff View: ONLY Debtors Balance, Branches & Departments */
            <div className="grid gap-4 sm:grid-cols-3">
              <div
                className={`rounded-xl border border-border border-t-2 bg-card p-5 ${
                  owed > 0 ? 'border-t-destructive' : 'border-t-primary'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-xs font-medium text-muted-foreground">Total Debtors Balance</div>
                    <div
                      className={`my-1.5 text-2xl font-bold tabular-nums ${
                        owed > 0 ? 'text-destructive' : 'text-foreground'
                      }`}
                    >
                      {formatMoney(owed, biz.currency)}
                    </div>
                    <div className="text-xs text-muted-foreground">{debtors.length} unpaid invoice(s)</div>
                  </div>
                  <span
                    className={`grid size-9 shrink-0 place-items-center rounded-lg ${
                      owed > 0 ? 'bg-destructive/10 text-destructive' : 'bg-primary/10 text-primary'
                    }`}
                  >
                    <HandCoins className="size-4" />
                  </span>
                </div>
              </div>

              <button
                type="button"
                onClick={() => selectTab('branches')}
                className="rounded-xl border border-border border-t-2 border-t-primary bg-card p-5 text-left hover:bg-muted/25 transition-colors cursor-pointer"
              >
                <div className="text-xs font-medium text-muted-foreground">Branches</div>
                <div className="my-1.5 text-2xl font-bold tabular-nums text-foreground">{branches.length}</div>
                <div className="text-xs text-primary font-medium">View branches →</div>
              </button>

              <button
                type="button"
                onClick={() => selectTab('departments')}
                className="rounded-xl border border-border border-t-2 border-t-primary bg-card p-5 text-left hover:bg-muted/25 transition-colors cursor-pointer"
              >
                <div className="text-xs font-medium text-muted-foreground">Departments</div>
                <div className="my-1.5 text-2xl font-bold tabular-nums text-foreground">{departments.length}</div>
                <div className="text-xs text-primary font-medium">View departments →</div>
              </button>
            </div>
          )}

          <div className={`grid gap-4 ${isCeo ? 'lg:grid-cols-3' : 'grid-cols-1'}`}>
            <div className={`min-w-0 rounded-xl border border-border bg-card overflow-hidden ${isCeo ? 'lg:col-span-2' : ''}`}>
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border p-4">
                <div>
                  <h3 className="font-semibold">{isCeo ? 'Top debtors' : 'Debtors list & balance'}</h3>
                  <p className="text-xs text-muted-foreground">
                    Customers with unpaid balances · Total {formatMoney(owed, biz.currency)}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => navigate('/sales/debtors')}
                  className="rounded-md border border-border px-3 py-1.5 text-xs font-medium hover:bg-secondary cursor-pointer"
                >
                  Open debtors →
                </button>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="bg-muted/50 text-xs text-muted-foreground">
                    <tr>
                      <th className="px-4 py-2.5 text-left font-medium">Invoice</th>
                      <th className="px-4 py-2.5 text-left font-medium">Customer</th>
                      <th className="px-4 py-2.5 text-left font-medium">Due</th>
                      <th className="px-4 py-2.5 text-right font-medium">Balance</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {groupedDebtors.length === 0 ? (
                      <tr>
                        <td colSpan={4} className="px-4 py-8 text-center text-muted-foreground">
                          Nobody owes this business right now.
                        </td>
                      </tr>
                    ) : (
                      (isCeo ? groupedDebtors.slice(0, 5) : groupedDebtors).map((d) => (
                        <tr
                          key={d.key}
                          onClick={() => navigate(`/sales/invoices/${d.latestInvoiceId}`)}
                          className="hover:bg-muted/30 cursor-pointer"
                        >
                          <td className="px-4 py-2.5 font-mono text-xs text-primary font-medium">
                            {d.invoiceNumbers.length === 1 ? (
                              d.invoiceNumbers[0]
                            ) : (
                              <div>
                                <span>{d.invoiceNumbers.length} invoices</span>
                                <div className="text-[11px] font-normal text-muted-foreground truncate max-w-[180px]">
                                  {d.invoiceNumbers.join(', ')}
                                </div>
                              </div>
                            )}
                          </td>
                          <td className="px-4 py-2.5 font-medium">{d.customerName}</td>
                          <td className="px-4 py-2.5 text-muted-foreground">{d.oldestDueDate}</td>
                          <td className="px-4 py-2.5 text-right font-semibold text-destructive tabular-nums">
                            {formatMoney(d.totalOwed, biz.currency)}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>

            {isCeo && (
              <div className="min-w-0 space-y-4">
                <div className="rounded-xl border border-border bg-card p-5 grid grid-cols-2 gap-4">
                  <div>
                    <div className="text-xs uppercase tracking-wide text-muted-foreground">Branches</div>
                    <div className="mt-1 text-2xl font-semibold tabular-nums">{branches.length}</div>
                  </div>
                  <div>
                    <div className="text-xs uppercase tracking-wide text-muted-foreground">Departments</div>
                    <div className="mt-1 text-2xl font-semibold tabular-nums">{departments.length}</div>
                  </div>
                </div>
                <div className="rounded-xl border border-border bg-card p-5 space-y-1.5 text-sm">
                  <div className="text-xs uppercase tracking-wide text-muted-foreground">Registration</div>
                  <div className="font-medium">{biz.registrationNumber || 'Not provided'}</div>
                  <div className="text-muted-foreground">TIN: {biz.taxId || '—'}</div>
                  <div className="text-muted-foreground font-mono">GPS: {biz.ghanaPostGps || '—'}</div>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 2: BRANCHES */}
      {tab === 'branches' && (
        <div className="space-y-4">
          {canCreateBusiness && (
            <form onSubmit={addBranch} className="rounded-xl border border-border bg-card p-4 grid gap-3 sm:grid-cols-6">
              <input
                required
                placeholder="Branch name"
                value={branchForm.name}
                onChange={(e) => setBranchForm({ ...branchForm, name: e.target.value })}
                className="h-10 rounded-md border border-input bg-background px-3 text-sm sm:col-span-2"
              />
              <input
                placeholder="Code (e.g. EKU-02)"
                value={branchForm.code}
                onChange={(e) => setBranchForm({ ...branchForm, code: e.target.value })}
                className="h-10 rounded-md border border-input bg-background px-3 text-sm"
              />
              <input
                placeholder="Manager"
                value={branchForm.managerName}
                onChange={(e) => setBranchForm({ ...branchForm, managerName: e.target.value })}
                className="h-10 rounded-md border border-input bg-background px-3 text-sm"
              />
              <input
                placeholder="GPS (CF-1003-1003)"
                value={branchForm.ghanaPostGps}
                onChange={(e) => setBranchForm({ ...branchForm, ghanaPostGps: e.target.value })}
                className="h-10 rounded-md border border-input bg-background px-3 text-sm font-mono"
              />
              <button
                type="submit"
                className="h-10 rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground cursor-pointer"
              >
                Add branch
              </button>
            </form>
          )}
          {branches.length === 0 ? (
            <EmptyState
              icon={GitBranch}
              title="No branches added yet"
              description="Add branch locations and managers to track operations across offices."
            />
          ) : (
            <div className="rounded-xl border border-border bg-card overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-muted/50 text-xs text-muted-foreground">
                  <tr>
                    <th className="px-4 py-2.5 text-left">Branch</th>
                    <th className="px-4 py-2.5 text-left">Code</th>
                    <th className="px-4 py-2.5 text-left">Manager</th>
                    <th className="px-4 py-2.5 text-left">GPS</th>
                    <th className="px-4 py-2.5 text-left">Status</th>
                    {canCreateBusiness && <th className="px-4 py-2.5 text-right">Actions</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {branches.map((br) => (
                    <tr key={br.id}>
                      <td className="px-4 py-2.5 font-medium">{br.name}</td>
                      <td className="px-4 py-2.5 font-mono text-xs">{br.code}</td>
                      <td className="px-4 py-2.5">{br.managerName || '—'}</td>
                      <td className="px-4 py-2.5 font-mono text-xs">{br.ghanaPostGps || '—'}</td>
                      <td className="px-4 py-2.5">
                        <StatusLabel status={br.status} />
                      </td>
                      {canCreateBusiness && (
                        <td className="px-4 py-2.5 text-right whitespace-nowrap space-x-2">
                          <button
                            type="button"
                            onClick={() => void toggleBranchStatus(br.id, br.status)}
                            className="text-xs font-medium text-primary underline cursor-pointer"
                          >
                            {br.status === 'active' ? 'Deactivate' : 'Activate'}
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setConfirmState({
                                title: 'Delete Branch?',
                                message: `Remove branch "${br.name}" (${br.code}) from ${biz.name}?`,
                                confirmLabel: 'Delete Branch',
                                tone: 'danger',
                                run: async () => {
                                  await api.deleteBranch(br.id);
                                  await refreshWorkspace();
                                  toast('Branch removed.');
                                },
                              })
                            }
                            aria-label={`Delete ${br.name}`}
                            className="inline-flex rounded-md p-1.5 text-muted-foreground hover:bg-destructive/10 hover:text-destructive cursor-pointer"
                          >
                            <Trash2 className="size-3.5" />
                          </button>
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* TAB 3: DEPARTMENTS */}
      {tab === 'departments' && (
        <div className="space-y-4">
          {canCreateBusiness && (
            <form onSubmit={addDepartment} className="rounded-xl border border-border bg-card p-4 grid gap-3 sm:grid-cols-4">
              <input
                required
                placeholder="Department name"
                value={deptForm.name}
                onChange={(e) => setDeptForm({ ...deptForm, name: e.target.value })}
                className="h-10 rounded-md border border-input bg-background px-3 text-sm"
              />
              <input
                placeholder="Code"
                value={deptForm.code}
                onChange={(e) => setDeptForm({ ...deptForm, code: e.target.value })}
                className="h-10 rounded-md border border-input bg-background px-3 text-sm"
              />
              <input
                placeholder="Department head"
                value={deptForm.headName}
                onChange={(e) => setDeptForm({ ...deptForm, headName: e.target.value })}
                className="h-10 rounded-md border border-input bg-background px-3 text-sm"
              />
              <button
                type="submit"
                className="h-10 rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground cursor-pointer"
              >
                Add department
              </button>
            </form>
          )}
          {departments.length === 0 ? (
            <EmptyState
              icon={Layers}
              title="No departments configured"
              description="Organize your subsidiary team into functional units like Pressroom, Design, or Front Desk."
            />
          ) : (
            <div className="rounded-xl border border-border bg-card overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-muted/50 text-xs text-muted-foreground">
                  <tr>
                    <th className="px-4 py-2.5 text-left">Department</th>
                    <th className="px-4 py-2.5 text-left">Code</th>
                    <th className="px-4 py-2.5 text-left">Head</th>
                    <th className="px-4 py-2.5 text-left">Status</th>
                    {canCreateBusiness && <th className="px-4 py-2.5 text-right">Action</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {departments.map((d) => (
                    <tr key={d.id}>
                      <td className="px-4 py-2.5 font-medium">{d.name}</td>
                      <td className="px-4 py-2.5 font-mono text-xs">{d.code}</td>
                      <td className="px-4 py-2.5">{d.headName || '—'}</td>
                      <td className="px-4 py-2.5">
                        <StatusLabel status={d.status} />
                      </td>
                      {canCreateBusiness && (
                        <td className="px-4 py-2.5 text-right">
                          <button
                            type="button"
                            onClick={() =>
                              setConfirmState({
                                title: 'Delete Department?',
                                message: `Remove department "${d.name}" (${d.code})?`,
                                confirmLabel: 'Delete Department',
                                tone: 'danger',
                                run: async () => {
                                  await api.deleteDepartment(d.id);
                                  await refreshWorkspace();
                                  toast('Department removed.');
                                },
                              })
                            }
                            aria-label={`Delete ${d.name}`}
                            className="inline-flex rounded-md p-1.5 text-muted-foreground hover:bg-destructive/10 hover:text-destructive cursor-pointer"
                          >
                            <Trash2 className="size-3.5" />
                          </button>
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* TAB 4: BANK & MOMO */}
      {isCeo && tab === 'accounts' && <BankAndMomoPanel businessId={biz.id} />}

      {/* TAB 5: LOANS */}
      {isCeo && tab === 'loans' && (
        <LoansManagementPanel businessId={biz.id} showPageHeader={false} />
      )}

      {/* TAB 6: PRODUCTION COST */}
      {isCeo && tab === 'production' && (
        <ProductionCostTab business={biz} readOnly={!canCreateBusiness} />
      )}

      {/* TAB 7: SETTINGS */}
      {isCeo && tab === 'settings' && (
        <EditBusinessForm business={biz} readOnly={!canCreateBusiness} />
      )}

      {/* TAB 8: SMS SETTINGS */}
      {isCeo && tab === 'sms' && (
        <SmsSettingsTab business={biz} readOnly={!canCreateBusiness} />
      )}

      {/* TAB 9: PAYMENT SETTINGS */}
      {isCeo && tab === 'payment' && (
        <PaymentSettingsTab business={biz} readOnly={!canCreateBusiness} />
      )}

      {/* TAB 10: TIME CLOCK INTEGRATION */}
      {isCeo && tab === 'clock' && (
        <ClockTimerSettingsPanel
          business={biz}
          employees={(workspace?.employees || []).filter(
            (e) => e.businessId === biz.id && e.status === 'active'
          )}
          readOnly={!canCreateBusiness}
        />
      )}

      <ConfirmDialog
        open={Boolean(confirmState)}
        title={confirmState?.title || ''}
        message={confirmState?.message || ''}
        confirmLabel={confirmState?.confirmLabel || 'Confirm'}
        tone={confirmState?.tone || 'danger'}
        busy={busy}
        onConfirm={() => void executeConfirm()}
        onCancel={() => setConfirmState(null)}
      />
    </div>
  );
}

function ProductionCostTab({ business, readOnly }: { business: Business; readOnly: boolean }) {
  const { workspace, user, refreshWorkspace, toast } = useApp();
  const isCeo = user?.role === 'ceo';
  const buildInitialSlices = (biz: Business): ProductionCostSlice[] =>
    biz.productionCostBreakdown?.length
      ? normalizeProductionCostSlices(biz.productionCostBreakdown)
      : getComprehensivePresetForIndustry(biz.industry);

  const [slices, setSlices] = useState<ProductionCostSlice[]>(() => buildInitialSlices(business));
  const [salaryReserveBankAccountId, setSalaryReserveBankAccountId] = useState<string>(
    business.salaryReserveBankAccountId || ''
  );
  const [categoryFilter, setCategoryFilter] = useState<'all' | ProductionCostCategory>('all');
  const [newCategory, setNewCategory] = useState<ProductionCostCategory>('materials');
  const [newName, setNewName] = useState('');
  const [newPct, setNewPct] = useState('5');
  const [newNotes, setNewNotes] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setSlices(buildInitialSlices(business));
    setSalaryReserveBankAccountId(business.salaryReserveBankAccountId || '');
  }, [business.id, business.productionCostBreakdown, business.productionCostPercent, business.industry, business.salaryReserveBankAccountId]);

  const bankAccounts = useMemo(
    () =>
      (workspace?.moneyAccounts || []).filter(
        (a) => a.businessId === business.id && a.kind === 'bank'
      ),
    [workspace?.moneyAccounts, business.id]
  );

  const totalPercent =
    Math.round(slices.reduce((s, item) => s + Math.max(0, Number(item.percent || 0)), 0) * 100) / 100;

  const categoryTotals = useMemo(() => {
    const map = new Map<ProductionCostCategory, number>();
    for (const c of PRODUCTION_COST_CATEGORIES) map.set(c.key, 0);
    for (const s of slices) {
      const cat = inferProductionCostCategory(s);
      map.set(cat, Math.round(((map.get(cat) || 0) + Math.max(0, Number(s.percent || 0))) * 100) / 100);
    }
    return map;
  }, [slices]);

  const labourPercent = getProductionLabourPercent({ productionCostBreakdown: slices });
  const extraSalaryPct = Math.max(
    0,
    Math.min(100 - labourPercent, SALARY_RESERVE_EXTRA_PERCENT)
  );
  const totalSalaryReservePct = Math.round(Math.min(100, labourPercent + extraSalaryPct) * 100) / 100;
  const remainingMarginPct = Math.round((100 - totalPercent) * 100) / 100;

  const visibleEntries = useMemo(
    () =>
      slices
        .map((slice, idx) => ({ slice, idx, category: inferProductionCostCategory(slice) }))
        .filter((entry) => categoryFilter === 'all' || entry.category === categoryFilter),
    [slices, categoryFilter]
  );

  const presetLabel =
    business.industry === 'laundry'
      ? 'Load Complete Laundry Preset'
      : business.industry === 'cold_store'
      ? 'Load Complete Cold Store Preset'
      : business.industry === 'construction_warehouse'
      ? 'Load Complete Warehouse Preset'
      : business.industry === 'sachet_water'
      ? 'Load Complete Sachet Water Preset'
      : 'Load Complete Production Preset';

  function addSlice() {
    if (!newName.trim()) return;
    setSlices((prev) => [
      ...prev,
      {
        name: newName.trim(),
        category: newCategory,
        percent: Math.max(0, Number(newPct || 0)),
        notes: newNotes.trim() || undefined,
      },
    ]);
    setNewName('');
    setNewPct('5');
    setNewNotes('');
  }

  async function saveAllocation(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      const normalized = normalizeProductionCostSlices(slices).map((s) => ({
        name: s.name.trim() || 'Cost Item',
        category: s.category,
        percent: Math.max(0, Number(s.percent || 0)),
        ...(s.notes?.trim() ? { notes: s.notes.trim() } : {}),
      }));
      const nextTotal =
        Math.round(normalized.reduce((sum, item) => sum + item.percent, 0) * 100) / 100;
      await api.updateBusiness(business.id, {
        productionCostBreakdown: normalized,
        productionCostPercent: nextTotal,
        ...(isCeo ? { salaryReserveBankAccountId: salaryReserveBankAccountId || '' } : {}),
      });
      await refreshWorkspace();
      toast('Production cost breakdown & salary reserve settings saved.');
    } catch (err) {
      toast((err as Error).message, 'error');
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={saveAllocation} className="rounded-xl border border-border bg-card p-5 sm:p-6 space-y-6 max-w-5xl">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-border pb-4">
        <div className="space-y-1">
          <h2 className="text-lg font-semibold">
            {business.industry === 'laundry'
              ? 'Complete Laundry Operating Cost Breakdown'
              : business.industry === 'cold_store'
              ? 'Complete Cold Store Operating Cost Breakdown'
              : business.industry === 'construction_warehouse'
              ? 'Complete Warehouse Operating Cost Breakdown'
              : 'Complete Production Cost Breakdown'}
          </h2>
          <p className="text-xs text-muted-foreground max-w-2xl">
            Captures everything that goes into production across all 8 cost categories — raw materials, direct labour, power &amp; fuel, machinery &amp; maintenance, finishing &amp; packaging, wastage &amp; QA, logistics, and overheads.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          {!readOnly && (
            <button
              type="button"
              onClick={() => {
                setSlices(getComprehensivePresetForIndustry(business.industry));
                setCategoryFilter('all');
                toast('Complete industry preset loaded. Review and click Save.');
              }}
              className="rounded-md border border-primary/40 bg-primary/10 px-3 py-1.5 text-xs font-semibold text-primary hover:bg-primary/15 cursor-pointer whitespace-nowrap"
            >
              {presetLabel}
            </button>
          )}
          <div className="text-right">
            <div className="text-xl font-bold text-primary tabular-nums leading-tight">
              {totalPercent}% total
            </div>
            <div
              className={`text-[11px] font-medium tabular-nums ${
                remainingMarginPct < 0 ? 'text-destructive' : 'text-muted-foreground'
              }`}
            >
              {remainingMarginPct < 0
                ? `${Math.abs(remainingMarginPct)}% over 100%`
                : `${remainingMarginPct}% gross margin headroom`}
            </div>
          </div>
        </div>
      </div>

      {/* Dedicated Employee Salary Reserve Policy & Bank Selector */}
      <div className="rounded-xl border border-primary/30 bg-primary/[0.04] p-4 space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <ShieldCheck className="size-4 text-primary shrink-0" />
              <h3 className="text-sm font-semibold text-foreground">
                Dedicated Salary Reserve Bank Rule
              </h3>
              <span className="inline-flex items-center rounded-md border border-primary/30 bg-primary/10 px-2 py-0.5 text-[11px] font-semibold text-primary tabular-nums">
                {labourPercent}% labour + {extraSalaryPct}% extra = {totalSalaryReservePct}% daily
              </span>
            </div>
            <p className="text-xs text-muted-foreground max-w-2xl">
              Every time sales are declared at daily closing, the system automatically reserves{' '}
              <strong className="text-foreground">{labourPercent}%</strong> (total of all Labour lines below) plus an extra{' '}
              <strong className="text-foreground">{SALARY_RESERVE_EXTRA_PERCENT}%</strong> of the day&apos;s declared sales into the selected bank account.
            </p>
          </div>
          <div className="flex flex-col gap-1 min-w-[240px]">
            <label className="text-[11px] font-medium text-muted-foreground" htmlFor="prod-salary-bank-select">
              Dedicated Salary Bank Account {isCeo ? '' : '(CEO only)'}
            </label>
            <select
              id="prod-salary-bank-select"
              disabled={readOnly || !isCeo}
              value={salaryReserveBankAccountId}
              onChange={(e) => setSalaryReserveBankAccountId(e.target.value)}
              className="h-9 rounded-md border border-input bg-card px-2.5 text-xs font-medium disabled:opacity-60"
            >
              <option value="">
                {bankAccounts.length === 0
                  ? 'No bank accounts configured yet'
                  : 'Select dedicated salary bank...'}
              </option>
              {bankAccounts.map((ba) => (
                <option key={ba.id} value={ba.id}>
                  {ba.name} ({ba.provider})
                </option>
              ))}
            </select>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-4 text-xs text-muted-foreground border-t border-primary/15 pt-2.5 tabular-nums">
          <span>
            Labour slice total: <strong className="text-foreground">{labourPercent}%</strong>
          </span>
          <span>
            Extra salary buffer: <strong className="text-foreground">+{extraSalaryPct}%</strong>
          </span>
          <span>
            Saved per GHS 1,000 sales:{' '}
            <strong className="text-primary">
              {formatMoney((1000 * totalSalaryReservePct) / 100, business.currency || 'GHS')}
            </strong>
          </span>
        </div>
      </div>

      {/* Visual Stacked Cost Bar + 8-Category Summary Grid */}
      <div className="space-y-3">
        <div className="flex items-center justify-between text-xs">
          <span className="font-semibold text-foreground">Category Distribution (All 8 Production Pillars)</span>
          {categoryFilter !== 'all' && (
            <button
              type="button"
              onClick={() => setCategoryFilter('all')}
              className="text-primary font-medium hover:underline cursor-pointer"
            >
              Show all categories
            </button>
          )}
        </div>
        <div className="flex h-3 w-full overflow-hidden rounded-full bg-muted">
          {PRODUCTION_COST_CATEGORIES.map((cat) => {
            const val = categoryTotals.get(cat.key) || 0;
            if (val <= 0) return null;
            const widthPct = totalPercent > 0 ? (val / Math.max(100, totalPercent)) * 100 : 0;
            return (
              <div
                key={cat.key}
                title={`${cat.label}: ${val}%`}
                className={`${cat.barClass} h-full transition-all`}
                style={{ width: `${widthPct}%` }}
              />
            );
          })}
        </div>
        <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
          {PRODUCTION_COST_CATEGORIES.map((cat) => {
            const val = categoryTotals.get(cat.key) || 0;
            const isSelected = categoryFilter === cat.key;
            const isLabour = cat.key === 'labour';
            return (
              <button
                key={cat.key}
                type="button"
                onClick={() => setCategoryFilter((cur) => (cur === cat.key ? 'all' : cat.key))}
                className={`rounded-lg border p-3 text-left transition-colors cursor-pointer ${
                  isSelected
                    ? 'border-primary bg-primary/5'
                    : isLabour
                    ? 'border-blue-500/35 bg-blue-500/[0.03] hover:border-blue-500/60'
                    : 'border-border bg-background hover:bg-muted/40'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-foreground">
                    <span className={`size-2 rounded-full ${cat.barClass}`} />
                    {cat.shortLabel}
                  </span>
                  <span className={`text-sm font-bold tabular-nums ${cat.colorClass}`}>{val}%</span>
                </div>
                <p className="mt-1 text-[11px] leading-snug text-muted-foreground line-clamp-2">
                  {cat.description}
                </p>
              </button>
            );
          })}
        </div>
      </div>

      {/* Editable Cost Items List */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-semibold text-foreground">
            Cost Line Items ({visibleEntries.length}
            {categoryFilter !== 'all' ? ` in ${PRODUCTION_COST_CATEGORY_MAP.get(categoryFilter)?.shortLabel}` : ''})
          </h3>
          <span className="text-[11px] text-muted-foreground">
            Tip: Click any category card above to filter items.
          </span>
        </div>

        <div className="space-y-2.5">
          {visibleEntries.map(({ slice, idx, category }) => {
            const meta = PRODUCTION_COST_CATEGORY_MAP.get(category);
            return (
              <div
                key={`slice-${idx}`}
                className="rounded-lg border border-border bg-background p-3 space-y-2"
              >
                <div className="grid gap-2 md:grid-cols-[170px_1fr_110px_auto] items-center">
                  <select
                    disabled={readOnly}
                    aria-label={`Category for ${slice.name}`}
                    value={category}
                    onChange={(e) =>
                      setSlices((prev) =>
                        prev.map((s, i) =>
                          i === idx
                            ? { ...s, category: e.target.value as ProductionCostCategory }
                            : s
                        )
                      )
                    }
                    className="h-9 rounded-md border border-input bg-card px-2 text-xs font-medium disabled:opacity-70"
                  >
                    {PRODUCTION_COST_CATEGORIES.map((c) => (
                      <option key={c.key} value={c.key}>
                        {c.shortLabel}
                      </option>
                    ))}
                  </select>

                  <input
                    disabled={readOnly}
                    value={slice.name}
                    onChange={(e) =>
                      setSlices((prev) =>
                        prev.map((s, i) => (i === idx ? { ...s, name: e.target.value } : s))
                      )
                    }
                    placeholder="Cost component name"
                    className="h-9 w-full rounded-md border border-input bg-card px-2.5 text-sm font-medium disabled:border-transparent disabled:bg-transparent disabled:px-0"
                  />

                  <div className="flex items-center gap-1.5">
                    <input
                      disabled={readOnly}
                      type="number"
                      step="0.5"
                      min="0"
                      max="100"
                      value={slice.percent}
                      onChange={(e) =>
                        setSlices((prev) =>
                          prev.map((s, i) =>
                            i === idx ? { ...s, percent: Number(e.target.value || 0) } : s
                          )
                        )
                      }
                      className="h-9 w-20 rounded-md border border-input bg-card px-2 text-right font-mono text-sm tabular-nums disabled:border-transparent disabled:bg-transparent"
                    />
                    <span className="text-xs text-muted-foreground">%</span>
                  </div>

                  {!readOnly && slices.length > 1 ? (
                    <button
                      type="button"
                      onClick={() => setSlices((prev) => prev.filter((_, i) => i !== idx))}
                      className="inline-flex h-9 w-9 items-center justify-center rounded-md text-muted-foreground hover:bg-destructive/10 hover:text-destructive cursor-pointer justify-self-end"
                      aria-label={`Remove ${slice.name}`}
                    >
                      <Trash2 className="size-3.5" />
                    </button>
                  ) : (
                    <span />
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-3">
                  <div className="h-1.5 flex-1 min-w-[120px] rounded-full bg-muted overflow-hidden">
                    <div
                      className={`h-full transition-all ${meta?.barClass || 'bg-primary'}`}
                      style={{ width: `${Math.min(100, Math.max(0, Number(slice.percent || 0) * 2.5))}%` }}
                    />
                  </div>
                  <input
                    disabled={readOnly}
                    value={slice.notes || ''}
                    onChange={(e) =>
                      setSlices((prev) =>
                        prev.map((s, i) => (i === idx ? { ...s, notes: e.target.value } : s))
                      )
                    }
                    placeholder="Optional notes (e.g. vendors, machines, allowances...)"
                    className="h-7 w-full sm:w-80 rounded border border-input/70 bg-card/60 px-2 text-[11px] text-muted-foreground focus:text-foreground disabled:border-transparent disabled:bg-transparent disabled:px-0"
                  />
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Add New Cost Item + Save */}
      {!readOnly && (
        <div className="border-t border-border pt-4 space-y-4">
          <div className="space-y-2">
            <div className="text-xs font-semibold text-foreground">Add Production Cost Item</div>
            <div className="grid gap-2 md:grid-cols-[160px_1fr_100px_1fr_auto] items-center">
              <select
                value={newCategory}
                onChange={(e) => setNewCategory(e.target.value as ProductionCostCategory)}
                className="h-9 rounded-md border border-input bg-background px-2 text-xs font-medium"
              >
                {PRODUCTION_COST_CATEGORIES.map((c) => (
                  <option key={c.key} value={c.key}>
                    {c.shortLabel}
                  </option>
                ))}
              </select>
              <input
                placeholder="Cost name (e.g. CTP Plates)"
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm"
              />
              <input
                type="number"
                step="0.5"
                min="0"
                max="100"
                value={newPct}
                onChange={(e) => setNewPct(e.target.value)}
                placeholder="%"
                className="h-9 w-full rounded-md border border-input bg-background px-2.5 text-sm font-mono tabular-nums text-right"
              />
              <input
                placeholder="Notes (optional)"
                value={newNotes}
                onChange={(e) => setNewNotes(e.target.value)}
                className="h-9 w-full rounded-md border border-input bg-background px-3 text-xs"
              />
              <button
                type="button"
                onClick={addSlice}
                className="inline-flex h-9 items-center justify-center gap-1 rounded-md border border-border bg-background px-3 text-xs font-medium hover:bg-secondary cursor-pointer whitespace-nowrap"
              >
                <Plus className="size-3.5" />
                Add Item
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <span className="text-xs text-muted-foreground">
              Labour lines sum to <strong className="text-foreground">{labourPercent}%</strong> — daily salary reserve will be{' '}
              <strong className="text-primary">{totalSalaryReservePct}%</strong> of declared sales.
            </span>
            <button
              type="submit"
              disabled={saving}
              className="min-h-[40px] rounded-md bg-primary px-5 text-sm font-semibold text-primary-foreground cursor-pointer disabled:opacity-50"
            >
              {saving ? 'Saving...' : 'Save Production Cost & Salary Rule'}
            </button>
          </div>
        </div>
      )}
    </form>
  );
}

function SmsSettingsTab({ business, readOnly }: { business: Business; readOnly: boolean }) {
  const { user, navigate, refreshWorkspace, toast } = useApp();
  const isCeo = user?.role === 'ceo';
  const scheduleReadOnly = readOnly || !isCeo;
  const buildDefaults = (): BusinessSmsSettings => ({
    enabled: business.smsSettings?.enabled ?? false,
    provider: business.smsSettings?.provider ?? 'arkesel',
    senderId: business.smsSettings?.senderId ?? 'GGAP',
    apiKeyHint: business.smsSettings?.apiKeyHint ?? '',
    hasApiKey: business.smsSettings?.hasApiKey ?? false,
    apiKeyMasked: business.smsSettings?.apiKeyMasked ?? '',
    lastTestedAt: business.smsSettings?.lastTestedAt,
    lastTestStatus: business.smsSettings?.lastTestStatus,
    sendInvoiceAlert: business.smsSettings?.sendInvoiceAlert ?? true,
    sendPaymentReceiptAlert: business.smsSettings?.sendPaymentReceiptAlert ?? true,
    sendDebtorReminderAlert: business.smsSettings?.sendDebtorReminderAlert ?? true,
    sendJobReadyAlert: business.smsSettings?.sendJobReadyAlert ?? true,
    autoDailyDebtorSms: business.smsSettings?.autoDailyDebtorSms ?? true,
    dailyDebtorSmsTime: business.smsSettings?.dailyDebtorSmsTime ?? '09:00',
    debtorSmsScope: business.smsSettings?.debtorSmsScope ?? 'all_unpaid',
    dailyDebtorSmsTimezoneOffsetMinutes: business.smsSettings?.dailyDebtorSmsTimezoneOffsetMinutes ?? 0,
    newYearSmsEnabled: business.smsSettings?.newYearSmsEnabled ?? true,
    accountingYearStartMonth: business.smsSettings?.accountingYearStartMonth ?? 1,
    accountingYearStartDay: business.smsSettings?.accountingYearStartDay ?? 1,
    newYearSmsSendTime: business.smsSettings?.newYearSmsSendTime ?? '08:00',
    newYearGreetingWindowDays: business.smsSettings?.newYearGreetingWindowDays ?? 14,
    newYearStaffSmsTemplate:
      business.smsSettings?.newYearStaffSmsTemplate || DEFAULT_NEW_YEAR_STAFF_SMS_TEMPLATE,
    newYearCustomerSmsTemplate:
      business.smsSettings?.newYearCustomerSmsTemplate || DEFAULT_NEW_YEAR_CUSTOMER_SMS_TEMPLATE,
  });

  const [form, setForm] = useState<BusinessSmsSettings>(buildDefaults);
  const [apiKeyInput, setApiKeyInput] = useState('');
  const [showKey, setShowKey] = useState(false);
  const [saving, setSaving] = useState(false);

  const [testPhone, setTestPhone] = useState(business.phone || '');
  const [testMessage, setTestMessage] = useState('');
  const [testingSms, setTestingSms] = useState(false);
  const [testResult, setTestResult] = useState<{ ok: boolean; detail: string; messageId?: string } | null>(null);

  const [showGreetingPreview, setShowGreetingPreview] = useState(false);
  const [nyAudience, setNyAudience] = useState<'all' | 'staff' | 'customers'>('all');
  const [nyCounts, setNyCounts] = useState<{ staffCount: number; customerCount: number; totalCount: number } | null>(null);
  const [nyConfirmOpen, setNyConfirmOpen] = useState(false);
  const [sendingNySms, setSendingNySms] = useState(false);
  const [nyLastResult, setNyLastResult] = useState<{ ok: boolean; summary: string } | null>(null);

  useEffect(() => {
    setForm(buildDefaults());
    setApiKeyInput('');
    setTestPhone(business.phone || '');
    setTestResult(null);
    setNyLastResult(null);
  }, [business.id, business.smsSettings]);

  useEffect(() => {
    if (!isCeo) return;
    let active = true;
    api
      .getNewYearSmsPreview(business.id)
      .then((res) => {
        if (!active) return;
        setNyCounts({
          staffCount: res.staffCount,
          customerCount: res.customerCount,
          totalCount: res.totalCount,
        });
      })
      .catch(() => {
        if (active) setNyCounts(null);
      });
    return () => {
      active = false;
    };
  }, [business.id, isCeo]);

  const isActivated = form.enabled && (Boolean(apiKeyInput.trim()) || Boolean(form.hasApiKey));

  async function save(e: React.FormEvent) {
    e.preventDefault();
    const cleanSender = form.senderId.trim().slice(0, 11);
    if (!cleanSender) {
      toast('Enter a Sender ID (1 to 11 characters).', 'error');
      return;
    }
    setSaving(true);
    try {
      const payload: Record<string, unknown> = {
        enabled: form.enabled,
        provider: form.provider,
        senderId: cleanSender,
        apiKeyHint: form.apiKeyHint || '',
        sendInvoiceAlert: form.sendInvoiceAlert,
        sendPaymentReceiptAlert: form.sendPaymentReceiptAlert,
        sendDebtorReminderAlert: form.sendDebtorReminderAlert,
        sendJobReadyAlert: form.sendJobReadyAlert,
      };
      if (isCeo) {
        payload.autoDailyDebtorSms = form.autoDailyDebtorSms !== false;
        payload.dailyDebtorSmsTime = form.dailyDebtorSmsTime || '09:00';
        payload.debtorSmsScope = form.debtorSmsScope || 'all_unpaid';
        payload.dailyDebtorSmsTimezoneOffsetMinutes = form.dailyDebtorSmsTimezoneOffsetMinutes ?? 0;
        payload.newYearSmsEnabled = form.newYearSmsEnabled !== false;
        payload.accountingYearStartMonth = form.accountingYearStartMonth ?? 1;
        payload.accountingYearStartDay = form.accountingYearStartDay ?? 1;
        payload.newYearSmsSendTime = form.newYearSmsSendTime || '08:00';
        payload.newYearGreetingWindowDays = form.newYearGreetingWindowDays ?? 14;
        payload.newYearStaffSmsTemplate =
          (form.newYearStaffSmsTemplate || '').trim() || DEFAULT_NEW_YEAR_STAFF_SMS_TEMPLATE;
        payload.newYearCustomerSmsTemplate =
          (form.newYearCustomerSmsTemplate || '').trim() || DEFAULT_NEW_YEAR_CUSTOMER_SMS_TEMPLATE;
      }
      if (apiKeyInput.trim()) {
        payload.apiKey = apiKeyInput.trim();
      }
      await api.updateBusiness(business.id, { smsSettings: payload });
      setApiKeyInput('');
      await refreshWorkspace();
      toast('SMS settings saved & updated.');
    } catch (err) {
      toast((err as Error).message, 'error');
    } finally {
      setSaving(false);
    }
  }

  async function runSmsTest() {
    if (!testPhone.trim()) {
      toast('Enter a phone number to send the test SMS.', 'error');
      return;
    }
    setTestingSms(true);
    setTestResult(null);
    try {
      const res = await api.testBusinessSms(business.id, {
        phone: testPhone.trim(),
        message:
          testMessage.trim() ||
          `[${(form.senderId || 'GGAP').slice(0, 11)}] Test SMS from ${business.name}. Your SMS Center is active!`,
        provider: form.provider,
        senderId: form.senderId.trim().slice(0, 11),
        apiKey: apiKeyInput.trim() || undefined,
      });
      setTestResult({ ok: true, detail: res.detail, messageId: res.messageId });
      toast('Test SMS dispatched successfully!');
      await refreshWorkspace();
    } catch (err) {
      const msg = (err as Error).message;
      setTestResult({ ok: false, detail: msg });
      toast(msg, 'error');
    } finally {
      setTestingSms(false);
    }
  }

  async function sendNewYearGreetingsNow() {
    setNyConfirmOpen(false);
    setSendingNySms(true);
    setNyLastResult(null);
    try {
      const res = await api.sendNewYearGreetingSms(business.id, {
        audience: nyAudience,
        force: true,
        staffTemplate: (form.newYearStaffSmsTemplate || '').trim() || undefined,
        customerTemplate: (form.newYearCustomerSmsTemplate || '').trim() || undefined,
      });
      setNyLastResult({ ok: res.totalFailed === 0 || res.totalSent > 0, summary: res.summary });
      toast(res.summary);
      await refreshWorkspace();
    } catch (err) {
      const msg = (err as Error).message;
      setNyLastResult({ ok: false, summary: msg });
      toast(msg, 'error');
    } finally {
      setSendingNySms(false);
    }
  }

  const accountingPeriod = computeAccountingPeriodState(form);
  const maxDayForSelectedMonth = getDaysInMonth(2026, form.accountingYearStartMonth ?? 1);

  return (
    <div className="space-y-6 max-w-3xl">
    <form onSubmit={save} className="rounded-xl border border-border bg-card p-5 sm:p-6 space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-3">
        <div className="flex items-center gap-2">
          <MessageSquare className="size-5 text-primary" />
          <div>
            <h2 className="text-lg font-semibold">SMS Notification Settings</h2>
            <p className="text-xs text-muted-foreground">
              Select your SMS gateway provider, enter Sender ID (max 11 chars) and API key to activate automated alerts.
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {isCeo && (
            <button
              type="button"
              onClick={() => navigate('/sales/messages')}
              className="inline-flex h-8 items-center gap-1.5 rounded-md border border-border bg-background px-2.5 text-xs font-medium hover:bg-secondary cursor-pointer"
            >
              <Send className="size-3.5" />
              Open Bulk Message Center
            </button>
          )}
          <StatusLabel
            status={isActivated ? 'active' : form.enabled ? 'pending' : 'inactive'}
            label={isActivated ? 'SMS Active' : form.enabled ? 'Needs API Key' : 'Disabled'}
          />
        </div>
      </div>

      <label className="flex items-center justify-between rounded-lg border border-border bg-muted/30 p-3.5 cursor-pointer">
        <div>
          <div className="text-sm font-semibold">Activate Automated SMS System</div>
          <div className="text-xs text-muted-foreground">
            Automatically send SMS notifications for {business.name} when triggers fire.
          </div>
        </div>
        <input
          disabled={readOnly}
          type="checkbox"
          checked={form.enabled}
          onChange={(e) => setForm({ ...form, enabled: e.target.checked })}
          className="size-4 accent-primary"
        />
      </label>

      <div className="grid gap-4 sm:grid-cols-3">
        <label className="block space-y-1 text-sm">
          <span className="font-medium">SMS Gateway Provider</span>
          <select
            disabled={readOnly}
            value={form.provider}
            onChange={(e) =>
              setForm({ ...form, provider: e.target.value as BusinessSmsSettings['provider'] })
            }
            className="h-10 w-full rounded-md border border-input bg-background px-3"
          >
            <option value="arkesel">Arkesel Ghana</option>
            <option value="hubtel">Hubtel SMS</option>
            <option value="mnotify">mNotify Ghana</option>
            <option value="twilio">Twilio</option>
          </select>
        </label>

        <label className="block space-y-1 text-sm">
          <div className="flex items-center justify-between">
            <span className="font-medium">Sender ID (max 11 chars)</span>
            <span className="text-[11px] font-mono text-muted-foreground">{form.senderId.length}/11</span>
          </div>
          <input
            disabled={readOnly}
            maxLength={11}
            value={form.senderId}
            onChange={(e) => setForm({ ...form, senderId: e.target.value.slice(0, 11) })}
            placeholder="GGAP"
            className="h-10 w-full rounded-md border border-input bg-background px-3 font-mono uppercase"
          />
        </label>

        <label className="block space-y-1 text-sm">
          <div className="flex items-center justify-between gap-2">
            <span className="font-medium">SMS API Key</span>
            {form.hasApiKey && (
              <span className="text-[11px] font-mono text-primary">Saved ({form.apiKeyMasked})</span>
            )}
          </div>
          <div className="relative flex items-center">
            <input
              disabled={readOnly}
              type={showKey ? 'text' : 'password'}
              autoComplete="off"
              value={apiKeyInput}
              onChange={(e) => {
                const v = e.target.value;
                setApiKeyInput(v);
                if (v.trim() && !form.enabled) {
                  setForm((prev) => ({ ...prev, enabled: true }));
                }
              }}
              placeholder={form.hasApiKey ? 'Enter new key to replace...' : 'Paste gateway API key'}
              className="h-10 w-full rounded-md border border-input bg-background pl-3 pr-9 font-mono text-xs"
            />
            <button
              type="button"
              onClick={() => setShowKey((s) => !s)}
              aria-label={showKey ? 'Hide API key' : 'Show API key'}
              className="absolute right-2 p-1 text-muted-foreground hover:text-foreground cursor-pointer"
            >
              {showKey ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
            </button>
          </div>
        </label>
      </div>

      {form.provider === 'hubtel' || form.provider === 'twilio' ? (
        <p className="text-xs text-muted-foreground -mt-2">
          {form.provider === 'hubtel'
            ? 'Tip: For Hubtel Basic Auth enter clientId:clientSecret as the API Key.'
            : 'Tip: For Twilio enter ACCOUNT_SID:AUTH_TOKEN:FROM_NUMBER as the API Key.'}
        </p>
      ) : null}

      <div className="space-y-2 border-t border-border pt-4">
        <div className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
          Notification Triggers
        </div>
        <div className="grid gap-2 sm:grid-cols-2">
          {[
            { key: 'sendInvoiceAlert', label: 'New invoice issued (includes payment link)' },
            { key: 'sendPaymentReceiptAlert', label: 'Payment receipt confirmation' },
            { key: 'sendDebtorReminderAlert', label: 'Overdue debtor balance reminders' },
            { key: 'sendJobReadyAlert', label: 'Print job / order ready for pickup' },
          ].map((item) => {
            const k = item.key as
              | 'sendInvoiceAlert'
              | 'sendPaymentReceiptAlert'
              | 'sendDebtorReminderAlert'
              | 'sendJobReadyAlert';
            return (
              <label
                key={k}
                className="flex items-center gap-2.5 rounded-lg border border-border p-3 text-sm cursor-pointer"
              >
                <input
                  disabled={readOnly}
                  type="checkbox"
                  checked={form[k]}
                  onChange={(e) => setForm({ ...form, [k]: e.target.checked })}
                  className="size-4 accent-primary"
                />
                <span>{item.label}</span>
              </label>
            );
          })}
        </div>
      </div>

      {/* Automatic Daily Debtor SMS Schedule */}
      <div className="rounded-xl border border-border bg-muted/25 p-4 space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <div className="text-sm font-semibold text-foreground">Automatic Daily Debtor SMS</div>
              {!isCeo && (
                <span className="text-[11px] font-medium text-muted-foreground">
                  (Schedule managed by CEO)
                </span>
              )}
            </div>
            <p className="text-xs text-muted-foreground">
              Automatically sends one daily SMS reminder with a direct online payment link to customers with unpaid balances at the time set by the CEO.
            </p>
          </div>
          <label className="inline-flex items-center gap-2 text-xs font-medium cursor-pointer">
            <input
              disabled={scheduleReadOnly}
              type="checkbox"
              checked={form.autoDailyDebtorSms !== false && form.sendDebtorReminderAlert}
              onChange={(e) =>
                setForm({
                  ...form,
                  sendDebtorReminderAlert: e.target.checked ? true : form.sendDebtorReminderAlert,
                  autoDailyDebtorSms: e.target.checked,
                })
              }
              className="size-4 accent-primary"
            />
            <span>Run daily</span>
          </label>
        </div>

        <div className="grid gap-3 sm:grid-cols-3">
          <label className="block space-y-1 text-xs font-medium">
            <span>CEO send time</span>
            <input
              disabled={scheduleReadOnly || form.autoDailyDebtorSms === false || !form.sendDebtorReminderAlert}
              type="time"
              value={form.dailyDebtorSmsTime || '09:00'}
              onChange={(e) => setForm({ ...form, dailyDebtorSmsTime: e.target.value || '09:00' })}
              className="h-9 w-full rounded-md border border-input bg-background px-3 text-xs tabular-nums disabled:opacity-50"
            />
          </label>
          <label className="block space-y-1 text-xs font-medium">
            <span>Target debtors</span>
            <select
              disabled={scheduleReadOnly || form.autoDailyDebtorSms === false || !form.sendDebtorReminderAlert}
              value={form.debtorSmsScope || 'all_unpaid'}
              onChange={(e) =>
                setForm({
                  ...form,
                  debtorSmsScope: e.target.value === 'overdue_only' ? 'overdue_only' : 'all_unpaid',
                })
              }
              className="h-9 w-full rounded-md border border-input bg-background px-2.5 text-xs disabled:opacity-50"
            >
              <option value="all_unpaid">All unpaid balances</option>
              <option value="overdue_only">Overdue invoices only</option>
            </select>
          </label>
          <label className="block space-y-1 text-xs font-medium">
            <span>Schedule timezone</span>
            <select
              disabled={scheduleReadOnly || form.autoDailyDebtorSms === false || !form.sendDebtorReminderAlert}
              value={String(form.dailyDebtorSmsTimezoneOffsetMinutes ?? 0)}
              onChange={(e) =>
                setForm({
                  ...form,
                  dailyDebtorSmsTimezoneOffsetMinutes: Number(e.target.value) || 0,
                })
              }
              className="h-9 w-full rounded-md border border-input bg-background px-2.5 text-xs disabled:opacity-50"
            >
              <option value="0">GMT / UTC+0 (Ghana)</option>
              <option value="60">WAT / UTC+1 (West Africa)</option>
              <option value="120">CAT / UTC+2</option>
              <option value="180">EAT / UTC+3</option>
              <option value="-300">EST / UTC-5</option>
            </select>
          </label>
        </div>

        {business.smsSettings?.lastDailyDebtorSmsAt && (
          <div className="text-[11px] text-muted-foreground">
            Last daily run: <strong>{formatDateTime(business.smsSettings.lastDailyDebtorSmsAt)}</strong> ·{' '}
            {business.smsSettings.lastDailyDebtorSmsSummary}
          </div>
        )}

        <div className="rounded-md border border-border bg-background/80 p-2.5 text-[11px] space-y-1">
          <div className="font-semibold text-muted-foreground">Daily Debtor SMS Preview (includes payment link)</div>
          <p className="font-mono text-foreground break-all">
            Customer Name, friendly reminder from {business.name}: your total debt is {business.currency} 250.00 for unpaid invoice INV-2026-001. View &amp; pay here:{' '}
            {(business.paymentSettings?.paymentLinkBaseUrl || window.location.origin).replace(/\/+$/, '')}/pay/INV-ID
          </p>
        </div>
      </div>

      {/* New Accounting Year / Period Greeting SMS & Interface */}
      <div className="rounded-xl border border-amber-500/30 bg-amber-50/40 dark:bg-amber-950/15 p-4 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-0.5">
            <div className="flex items-center gap-2">
              <Sparkles className="size-4 text-amber-600 dark:text-amber-400" />
              <div className="text-sm font-semibold text-foreground">
                New Accounting Year Greeting SMS &amp; Welcome Screen
              </div>
              {!isCeo && (
                <span className="text-[11px] font-medium text-muted-foreground">
                  (Managed by CEO)
                </span>
              )}
            </div>
            <p className="text-xs text-muted-foreground">
              Automatically greets all active staff and thanks all customers by SMS at the start of every accounting year/period, and shows a festive welcome screen in the app.
            </p>
          </div>
          <label className="inline-flex items-center gap-2 text-xs font-medium cursor-pointer">
            <input
              disabled={scheduleReadOnly}
              type="checkbox"
              checked={form.newYearSmsEnabled !== false}
              onChange={(e) => setForm({ ...form, newYearSmsEnabled: e.target.checked })}
              className="size-4 accent-primary"
            />
            <span>Auto-send annually</span>
          </label>
        </div>

        <div className="grid gap-3 sm:grid-cols-4">
          <label className="block space-y-1 text-xs font-medium">
            <span>Start month</span>
            <select
              disabled={scheduleReadOnly}
              value={String(form.accountingYearStartMonth ?? 1)}
              onChange={(e) => {
                const nextMonth = Number(e.target.value) || 1;
                const maxD = getDaysInMonth(2026, nextMonth);
                setForm({
                  ...form,
                  accountingYearStartMonth: nextMonth,
                  accountingYearStartDay: Math.min(form.accountingYearStartDay ?? 1, maxD),
                });
              }}
              className="h-9 w-full rounded-md border border-input bg-background px-2.5 text-xs disabled:opacity-50"
            >
              {ACCOUNTING_MONTH_OPTIONS.map((m) => (
                <option key={m.value} value={m.value}>
                  {m.label}
                </option>
              ))}
            </select>
          </label>
          <label className="block space-y-1 text-xs font-medium">
            <span>Start day</span>
            <input
              disabled={scheduleReadOnly}
              type="number"
              min={1}
              max={maxDayForSelectedMonth}
              value={form.accountingYearStartDay ?? 1}
              onChange={(e) =>
                setForm({
                  ...form,
                  accountingYearStartDay: Math.max(
                    1,
                    Math.min(maxDayForSelectedMonth, Number(e.target.value) || 1)
                  ),
                })
              }
              className="h-9 w-full rounded-md border border-input bg-background px-3 text-xs tabular-nums disabled:opacity-50"
            />
          </label>
          <label className="block space-y-1 text-xs font-medium">
            <span>Send time</span>
            <input
              disabled={scheduleReadOnly || form.newYearSmsEnabled === false}
              type="time"
              value={form.newYearSmsSendTime || '08:00'}
              onChange={(e) => setForm({ ...form, newYearSmsSendTime: e.target.value || '08:00' })}
              className="h-9 w-full rounded-md border border-input bg-background px-3 text-xs tabular-nums disabled:opacity-50"
            />
          </label>
          <label className="block space-y-1 text-xs font-medium">
            <span>Banner days</span>
            <input
              disabled={scheduleReadOnly}
              type="number"
              min={1}
              max={45}
              value={form.newYearGreetingWindowDays ?? 14}
              onChange={(e) =>
                setForm({
                  ...form,
                  newYearGreetingWindowDays: Math.max(1, Math.min(45, Number(e.target.value) || 14)),
                })
              }
              className="h-9 w-full rounded-md border border-input bg-background px-3 text-xs tabular-nums disabled:opacity-50"
            />
          </label>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <label className="block space-y-1 text-xs font-medium">
            <span>Staff Greeting SMS Template</span>
            <textarea
              disabled={scheduleReadOnly}
              rows={3}
              value={form.newYearStaffSmsTemplate || DEFAULT_NEW_YEAR_STAFF_SMS_TEMPLATE}
              onChange={(e) => setForm({ ...form, newYearStaffSmsTemplate: e.target.value })}
              className="w-full rounded-md border border-input bg-background px-3 py-2 text-xs leading-relaxed disabled:opacity-50"
            />
            <span className="block text-[11px] font-normal text-muted-foreground">
              Preview:{' '}
              {renderNewYearTemplate(
                form.newYearStaffSmsTemplate || DEFAULT_NEW_YEAR_STAFF_SMS_TEMPLATE,
                {
                  name: 'Ama Mensah',
                  business: business.name,
                  prevYear: accountingPeriod.prevYearLabel,
                  newYear: accountingPeriod.newYearLabel,
                  periodStart: accountingPeriod.periodDisplayLabel,
                }
              )}
            </span>
          </label>
          <label className="block space-y-1 text-xs font-medium">
            <span>Customer Greeting SMS Template</span>
            <textarea
              disabled={scheduleReadOnly}
              rows={3}
              value={form.newYearCustomerSmsTemplate || DEFAULT_NEW_YEAR_CUSTOMER_SMS_TEMPLATE}
              onChange={(e) => setForm({ ...form, newYearCustomerSmsTemplate: e.target.value })}
              className="w-full rounded-md border border-input bg-background px-3 py-2 text-xs leading-relaxed disabled:opacity-50"
            />
            <span className="block text-[11px] font-normal text-muted-foreground">
              Preview:{' '}
              {renderNewYearTemplate(
                form.newYearCustomerSmsTemplate || DEFAULT_NEW_YEAR_CUSTOMER_SMS_TEMPLATE,
                {
                  name: 'Kwame Asante',
                  business: business.name,
                  prevYear: accountingPeriod.prevYearLabel,
                  newYear: accountingPeriod.newYearLabel,
                  periodStart: accountingPeriod.periodDisplayLabel,
                }
              )}
            </span>
          </label>
        </div>

        <div className="text-[11px] text-muted-foreground space-y-1">
          <div>
            Placeholders: <code className="rounded bg-background px-1">{'{name}'}</code>,{' '}
            <code className="rounded bg-background px-1">{'{business}'}</code>,{' '}
            <code className="rounded bg-background px-1">{'{prevYear}'}</code>,{' '}
            <code className="rounded bg-background px-1">{'{newYear}'}</code>
          </div>
          <div>
            Current period: <strong>{accountingPeriod.periodDisplayLabel}</strong> ({accountingPeriod.prevYearLabel} → {accountingPeriod.newYearLabel}) · Next start:{' '}
            <strong>{accountingPeriod.nextPeriodDisplayLabel}</strong>
            {accountingPeriod.daysUntilNextPeriod > 0 ? ` (in ${accountingPeriod.daysUntilNextPeriod} day${accountingPeriod.daysUntilNextPeriod === 1 ? '' : 's'})` : ''}
          </div>
          {business.smsSettings?.lastNewYearSmsAt && (
            <div>
              Last sent: <strong>{formatDateTime(business.smsSettings.lastNewYearSmsAt)}</strong> ·{' '}
              {business.smsSettings.lastNewYearSmsSummary}
            </div>
          )}
          {nyCounts && isCeo && (
            <div>
              Recipients with valid phone numbers: <strong>{nyCounts.staffCount} staff</strong> ·{' '}
              <strong>{nyCounts.customerCount} customers</strong> ({nyCounts.totalCount} total)
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2.5 pt-1">
          <button
            type="button"
            onClick={() => setShowGreetingPreview(true)}
            className="inline-flex h-9 items-center gap-1.5 rounded-md border border-border bg-background px-3.5 text-xs font-medium text-foreground hover:bg-muted cursor-pointer"
          >
            <Eye className="size-3.5" />
            <span>Preview Greeting Interface</span>
          </button>
          {isCeo && !readOnly && (
            <>
              <select
                value={nyAudience}
                onChange={(e) =>
                  setNyAudience(
                    e.target.value === 'staff'
                      ? 'staff'
                      : e.target.value === 'customers'
                        ? 'customers'
                        : 'all'
                  )
                }
                className="h-9 rounded-md border border-input bg-background px-2.5 text-xs"
              >
                <option value="all">Send to All Staff &amp; Customers</option>
                <option value="staff">Send to Staff Only</option>
                <option value="customers">Send to Customers Only</option>
              </select>
              <button
                type="button"
                disabled={sendingNySms}
                onClick={() => setNyConfirmOpen(true)}
                className="inline-flex h-9 items-center gap-1.5 rounded-md bg-amber-600 px-3.5 text-xs font-semibold text-white hover:bg-amber-700 disabled:opacity-50 cursor-pointer"
              >
                <Send className="size-3.5" />
                <span>{sendingNySms ? 'Sending...' : 'Send Greetings Now'}</span>
              </button>
            </>
          )}
        </div>

        {nyLastResult && (
          <div
            className={`rounded-md border px-3 py-2 text-xs ${
              nyLastResult.ok
                ? 'border-emerald-300 bg-emerald-50 text-emerald-900 dark:border-emerald-900/50 dark:bg-emerald-950/30 dark:text-emerald-200'
                : 'border-destructive/40 bg-destructive/10 text-destructive'
            }`}
          >
            {nyLastResult.summary}
          </div>
        )}
      </div>

      <div className="rounded-lg border border-border bg-muted/40 p-3.5 text-xs space-y-1">
        <div className="font-semibold text-muted-foreground">Live Receipt SMS Preview</div>
        <p className="font-mono text-foreground">
          Customer Name, thank you! Your payment of {business.currency} 150.00 for order INV-2026-001 at {business.name} is confirmed. Balance: {business.currency} 0.00.
        </p>
      </div>

      {/* Test SMS Center */}
      <div className="rounded-xl border border-border bg-muted/20 p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold">Test SMS Center</h3>
            <p className="text-xs text-muted-foreground">
              Send a live test SMS via {form.provider.toUpperCase()} to confirm your Sender ID and API key work properly.
            </p>
          </div>
          {form.lastTestedAt && (
            <span className="text-[11px] text-muted-foreground">
              Last tested: {formatDateTime(form.lastTestedAt)} · {form.lastTestStatus}
            </span>
          )}
        </div>

        <div className="grid gap-3 sm:grid-cols-[1fr_1.6fr_auto] items-end">
          <label className="block space-y-1 text-xs font-medium">
            <span>Test Phone Number</span>
            <input
              disabled={readOnly}
              value={testPhone}
              onChange={(e) => setTestPhone(e.target.value)}
              placeholder="0556804408"
              className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm font-mono"
            />
          </label>
          <label className="block space-y-1 text-xs font-medium">
            <span>Test Message (optional)</span>
            <input
              disabled={readOnly}
              value={testMessage}
              onChange={(e) => setTestMessage(e.target.value)}
              placeholder={`[${form.senderId || 'GGAP'}] Test SMS from ${business.name}`}
              className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
            />
          </label>
          {!readOnly && (
            <button
              type="button"
              disabled={testingSms}
              onClick={() => void runSmsTest()}
              className="inline-flex h-10 items-center justify-center gap-2 rounded-md border border-primary bg-primary/10 px-4 text-xs font-semibold text-primary hover:bg-primary/20 cursor-pointer disabled:opacity-50"
            >
              <Send className="size-3.5" />
              {testingSms ? 'Testing SMS...' : 'Test SMS Center'}
            </button>
          )}
        </div>

        {testResult && (
          <div
            className={`rounded-lg border p-3 text-xs ${
              testResult.ok
                ? 'border-primary/30 bg-primary/10 text-foreground'
                : 'border-destructive/40 bg-destructive/10 text-destructive'
            }`}
          >
            <div className="font-semibold">
              {testResult.ok ? 'SMS Center Working' : 'SMS Gateway Test Failed'}
              {testResult.messageId ? ` · ID: ${testResult.messageId}` : ''}
            </div>
            <div className="mt-0.5">{testResult.detail}</div>
          </div>
        )}
      </div>

      {!readOnly && (
        <div className="flex flex-wrap items-center gap-3 pt-1">
          <button
            type="submit"
            disabled={saving}
            className="min-h-[40px] rounded-md bg-primary px-5 text-sm font-medium text-primary-foreground cursor-pointer disabled:opacity-50"
          >
            {saving ? 'Saving...' : 'Save SMS settings'}
          </button>
        </div>
      )}
    </form>

    <WhatsappLinkSettingsCard business={business} readOnly={readOnly} />

    {showGreetingPreview && (
      <NewYearGreetingModal
        business={business}
        overrideSettings={form}
        previewMode
        onClose={() => setShowGreetingPreview(false)}
      />
    )}

    <ConfirmDialog
      open={nyConfirmOpen}
      title="Send New Year Greeting SMS"
      message={
        nyAudience === 'all'
          ? `Send ${accountingPeriod.newYearLabel} greeting SMS now to all active staff (${nyCounts?.staffCount ?? '—'}) and customers (${nyCounts?.customerCount ?? '—'}) of ${business.name}?`
          : nyAudience === 'staff'
            ? `Send ${accountingPeriod.newYearLabel} greeting SMS now to all active staff (${nyCounts?.staffCount ?? '—'}) of ${business.name}?`
            : `Send ${accountingPeriod.newYearLabel} thank-you SMS now to all customers (${nyCounts?.customerCount ?? '—'}) of ${business.name}?`
      }
      confirmLabel="Send SMS now"
      tone="primary"
      busy={sendingNySms}
      onCancel={() => setNyConfirmOpen(false)}
      onConfirm={() => void sendNewYearGreetingsNow()}
    />
    </div>
  );
}

function PaymentSettingsTab({ business, readOnly }: { business: Business; readOnly: boolean }) {
  const { refreshWorkspace, toast } = useApp();
  const defaultOrigin =
    typeof window !== 'undefined' ? window.location.origin : 'https://g-gap-buz.app';

  const buildDefaults = (): BusinessPaymentSettings => ({
    acceptCash: business.paymentSettings?.acceptCash ?? true,
    acceptMomo: business.paymentSettings?.acceptMomo ?? true,
    acceptBankTransfer: business.paymentSettings?.acceptBankTransfer ?? true,
    acceptCard: business.paymentSettings?.acceptCard ?? false,
    momoMerchantNetwork: business.paymentSettings?.momoMerchantNetwork ?? 'MTN MoMo',
    momoMerchantNumber: business.paymentSettings?.momoMerchantNumber ?? business.phone ?? '',
    momoAccountName: business.paymentSettings?.momoAccountName ?? business.name,
    bankName: business.paymentSettings?.bankName ?? 'CAL Bank Limited',
    bankAccountNumber: business.paymentSettings?.bankAccountNumber ?? '',
    bankBranch: business.paymentSettings?.bankBranch ?? 'Central Region',
    paystackEnabled: business.paymentSettings?.paystackEnabled ?? false,
    paystackPublicKey: business.paymentSettings?.paystackPublicKey ?? '',
    hasPaystackSecretKey: business.paymentSettings?.hasPaystackSecretKey ?? false,
    paystackSecretKeyMasked: business.paymentSettings?.paystackSecretKeyMasked ?? '',
    paymentLinkBaseUrl: business.paymentSettings?.paymentLinkBaseUrl || defaultOrigin,
    serviceChargePercent: business.paymentSettings?.serviceChargePercent ?? 3,
    serviceChargeFixed: business.paymentSettings?.serviceChargeFixed ?? 0,
    acceptPaymentLinks: business.paymentSettings?.acceptPaymentLinks ?? true,
    lastPaystackTestAt: business.paymentSettings?.lastPaystackTestAt,
    lastPaystackTestStatus: business.paymentSettings?.lastPaystackTestStatus,
    momoSalaryEnabled: business.paymentSettings?.momoSalaryEnabled ?? false,
    momoSalaryProvider: business.paymentSettings?.momoSalaryProvider ?? 'MTN MoMo Disbursement API',
    momoSalaryAccountName: business.paymentSettings?.momoSalaryAccountName ?? business.name,
    momoSalaryMerchantNumber: business.paymentSettings?.momoSalaryMerchantNumber ?? business.phone ?? '',
    momoSalaryApiUser: business.paymentSettings?.momoSalaryApiUser ?? '',
    hasMomoSalaryApiKey: business.paymentSettings?.hasMomoSalaryApiKey ?? false,
    momoSalaryApiKeyMasked: business.paymentSettings?.momoSalaryApiKeyMasked ?? '',
    lastMomoSalaryTestAt: business.paymentSettings?.lastMomoSalaryTestAt,
    lastMomoSalaryTestStatus: business.paymentSettings?.lastMomoSalaryTestStatus,
    invoicePaymentInstructions:
      business.paymentSettings?.invoicePaymentInstructions ??
      'Pay via MTN MoMo Merchant or scan the QR code on this invoice for instant receipting.',
    qrAutoReceipt: business.paymentSettings?.qrAutoReceipt ?? true,
  });

  const [form, setForm] = useState<BusinessPaymentSettings>(buildDefaults);
  const [paystackSecretInput, setPaystackSecretInput] = useState('');
  const [showPaystackSecret, setShowPaystackSecret] = useState(false);
  const [momoSalaryKeyInput, setMomoSalaryKeyInput] = useState('');
  const [showMomoSalaryKey, setShowMomoSalaryKey] = useState(false);
  const [saving, setSaving] = useState(false);
  const [testingPaystack, setTestingPaystack] = useState(false);
  const [paystackTestBanner, setPaystackTestBanner] = useState<{ ok: boolean; detail: string } | null>(null);
  const [testingMomoSalary, setTestingMomoSalary] = useState(false);
  const [momoTestBanner, setMomoTestBanner] = useState<{ ok: boolean; detail: string } | null>(null);

  useEffect(() => {
    setForm(buildDefaults());
    setPaystackSecretInput('');
    setMomoSalaryKeyInput('');
    setPaystackTestBanner(null);
    setMomoTestBanner(null);
  }, [business.id, business.paymentSettings]);

  const cleanBaseUrl = (form.paymentLinkBaseUrl || defaultOrigin).trim().replace(/\/+$/, '');
  const webhookUrl = `${cleanBaseUrl}/api/public/paystack-webhook`;

  async function save(e: React.FormEvent) {
    e.preventDefault();
    const trimmedSecret = paystackSecretInput.trim();
    if (trimmedSecret && !/^sk_(test|live)_/.test(trimmedSecret)) {
      toast('Enter a valid Paystack Secret Key starting with sk_live_ or sk_test_ (not a public pk_ key).', 'error');
      return;
    }
    setSaving(true);
    try {
      const hasSecretAfterSave = Boolean(trimmedSecret || form.hasPaystackSecretKey);
      const payload: Record<string, unknown> = {
        acceptCash: form.acceptCash,
        acceptMomo: form.acceptMomo,
        acceptBankTransfer: form.acceptBankTransfer,
        acceptCard: form.acceptCard,
        momoMerchantNetwork: form.momoMerchantNetwork,
        momoMerchantNumber: form.momoMerchantNumber,
        momoAccountName: form.momoAccountName,
        bankName: form.bankName,
        bankAccountNumber: form.bankAccountNumber,
        bankBranch: form.bankBranch,
        paystackEnabled: hasSecretAfterSave || Boolean(form.paystackEnabled),
        paystackPublicKey: form.paystackPublicKey,
        paymentLinkBaseUrl: cleanBaseUrl,
        serviceChargePercent: Number(form.serviceChargePercent || 0),
        serviceChargeFixed: Number(form.serviceChargeFixed || 0),
        acceptPaymentLinks: form.acceptPaymentLinks !== false,
        momoSalaryEnabled: Boolean(form.momoSalaryEnabled),
        momoSalaryProvider: form.momoSalaryProvider,
        momoSalaryAccountName: form.momoSalaryAccountName,
        momoSalaryMerchantNumber: form.momoSalaryMerchantNumber,
        momoSalaryApiUser: form.momoSalaryApiUser,
        invoicePaymentInstructions: form.invoicePaymentInstructions,
        qrAutoReceipt: form.qrAutoReceipt,
      };
      if (paystackSecretInput.trim()) {
        payload.paystackSecretKey = paystackSecretInput.trim();
        payload.paystackEnabled = true;
      }
      if (momoSalaryKeyInput.trim()) {
        payload.momoSalaryApiKey = momoSalaryKeyInput.trim();
      }
      await api.updateBusiness(business.id, { paymentSettings: payload });
      setPaystackSecretInput('');
      setMomoSalaryKeyInput('');
      await refreshWorkspace();
      toast('Payment & checkout settings saved.');
    } catch (err) {
      toast((err as Error).message, 'error');
    } finally {
      setSaving(false);
    }
  }

  async function testPaystack() {
    setTestingPaystack(true);
    setPaystackTestBanner(null);
    try {
      const res = await api.testBusinessPayment(business.id, {
        channel: 'paystack',
        paystackSecretKey: paystackSecretInput.trim() || undefined,
      });
      setPaystackTestBanner({ ok: true, detail: res.detail });
      toast('Paystack connection verified!');
      await refreshWorkspace();
    } catch (err) {
      const msg = (err as Error).message;
      setPaystackTestBanner({ ok: false, detail: msg });
      toast(msg, 'error');
    } finally {
      setTestingPaystack(false);
    }
  }

  async function testMomoSalary() {
    setTestingMomoSalary(true);
    setMomoTestBanner(null);
    try {
      const res = await api.testBusinessPayment(business.id, {
        channel: 'momo_salary',
        momoSalaryMerchantNumber: form.momoSalaryMerchantNumber,
        momoSalaryApiUser: form.momoSalaryApiUser,
        momoSalaryApiKey: momoSalaryKeyInput.trim() || undefined,
      });
      setMomoTestBanner({ ok: true, detail: res.detail });
      toast('MTN MoMo salary configuration verified!');
      await refreshWorkspace();
    } catch (err) {
      const msg = (err as Error).message;
      setMomoTestBanner({ ok: false, detail: msg });
      toast(msg, 'error');
    } finally {
      setTestingMomoSalary(false);
    }
  }

  return (
    <form onSubmit={save} className="space-y-5 max-w-3xl">
      {/* Section 1: Mobile money payments (Paystack) */}
      <div className="rounded-xl border border-border bg-card p-5 sm:p-6 space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-2 border-b border-border pb-3">
          <div>
            <h2 className="text-lg font-semibold">Mobile money payments (Paystack)</h2>
            <p className="mt-1 text-xs text-muted-foreground leading-relaxed">
              Debtor reminder texts include a payment link. When the customer opens it, the invoice number is already
              filled in as the reference and they get a prompt on their phone to enter their MoMo PIN.
            </p>
          </div>
          <StatusLabel
            status={form.hasPaystackSecretKey || paystackSecretInput.trim() ? 'active' : 'pending'}
            label={form.hasPaystackSecretKey || paystackSecretInput.trim() ? 'Paystack Linked' : 'Setup Needed'}
          />
        </div>

        <div className="space-y-1.5 text-sm">
          <div className="flex items-center justify-between gap-2">
            <label htmlFor="paystack-secret-input" className="font-medium">
              Paystack secret key
            </label>
            {form.hasPaystackSecretKey && (
              <span className="text-[11px] font-mono text-primary">
                Configured ({form.paystackSecretKeyMasked}) — leave blank to keep current
              </span>
            )}
          </div>
          <div className="relative flex items-center">
            <input
              id="paystack-secret-input"
              disabled={readOnly}
              type={showPaystackSecret ? 'text' : 'password'}
              autoComplete="off"
              placeholder={form.hasPaystackSecretKey ? '••••••••••••••••••••••••••••••••' : 'sk_live_... or sk_test_...'}
              value={paystackSecretInput}
              onChange={(e) => setPaystackSecretInput(e.target.value)}
              className="h-10 w-full rounded-md border border-input bg-background pl-3 pr-10 font-mono text-xs"
            />
            <button
              type="button"
              onClick={() => setShowPaystackSecret((s) => !s)}
              aria-label={showPaystackSecret ? 'Hide Paystack secret key' : 'Show Paystack secret key'}
              className="absolute right-2 p-1 text-muted-foreground hover:text-foreground cursor-pointer"
            >
              {showPaystackSecret ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
            </button>
          </div>
          <p className="text-xs text-muted-foreground">
            Found in your Paystack dashboard under Settings → API Keys.
          </p>
        </div>

        <div className="space-y-1.5 text-sm">
          <label htmlFor="payment-link-base" className="font-medium block">
            Payment link website address
          </label>
          <input
            id="payment-link-base"
            disabled={readOnly}
            placeholder={defaultOrigin}
            value={form.paymentLinkBaseUrl || ''}
            onChange={(e) => setForm({ ...form, paymentLinkBaseUrl: e.target.value })}
            className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
          />
          <div className="space-y-1 text-xs text-muted-foreground">
            <div>Links look like {cleanBaseUrl}/pay/...</div>
            <div className="flex flex-wrap items-center gap-2">
              <span>
                In your Paystack account (Settings → API Keys &amp; Webhooks), set the Webhook URL to{' '}
                <span className="font-mono text-foreground">{webhookUrl}</span> so payments update invoices
                automatically.
              </span>
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard?.writeText(webhookUrl);
                  toast('Webhook URL copied!');
                }}
                className="inline-flex items-center gap-1 rounded border border-border px-2 py-0.5 text-[11px] font-medium text-foreground hover:bg-secondary cursor-pointer"
              >
                <Copy className="size-3" />
                Copy Webhook
              </button>
            </div>
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <label className="block space-y-1 text-sm">
            <span className="font-medium">Service charge (%)</span>
            <input
              disabled={readOnly}
              type="number"
              min="0"
              max="50"
              step="0.1"
              value={form.serviceChargePercent ?? 0}
              onChange={(e) =>
                setForm({ ...form, serviceChargePercent: Math.max(0, Number(e.target.value || 0)) })
              }
              className="h-10 w-full rounded-md border border-input bg-background px-3 tabular-nums"
            />
          </label>
          <label className="block space-y-1 text-sm">
            <span className="font-medium">Service charge (fixed amount, {business.currency || 'GHS'})</span>
            <input
              disabled={readOnly}
              type="number"
              min="0"
              step="0.01"
              value={form.serviceChargeFixed ?? 0}
              onChange={(e) =>
                setForm({ ...form, serviceChargeFixed: Math.max(0, Number(e.target.value || 0)) })
              }
              className="h-10 w-full rounded-md border border-input bg-background px-3 tabular-nums"
            />
          </label>
        </div>
        <p className="text-xs text-muted-foreground -mt-3">
          Added on top of what the customer owes when they pay through a link. Use either or both; leave 0 for no charge.
          It does not reduce any invoice.
        </p>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <button
            type="button"
            role="switch"
            aria-checked={form.acceptPaymentLinks !== false}
            disabled={readOnly}
            onClick={() =>
              setForm((prev) => ({ ...prev, acceptPaymentLinks: prev.acceptPaymentLinks === false }))
            }
            className="inline-flex items-center gap-3 text-sm font-medium cursor-pointer disabled:opacity-60"
          >
            <span
              className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors ${
                form.acceptPaymentLinks !== false ? 'bg-primary' : 'bg-muted'
              }`}
            >
              <span
                className={`inline-block size-4 transform rounded-full bg-white shadow transition-transform ${
                  form.acceptPaymentLinks !== false ? 'translate-x-6' : 'translate-x-1'
                }`}
              />
            </span>
            <span>Accept payments through links</span>
          </button>

          {!readOnly && (
            <button
              type="button"
              disabled={testingPaystack}
              onClick={() => void testPaystack()}
              className="inline-flex h-9 items-center gap-1.5 rounded-md border border-primary bg-primary/10 px-3.5 text-xs font-semibold text-primary hover:bg-primary/20 cursor-pointer disabled:opacity-50"
            >
              <ShieldCheck className="size-3.5" />
              {testingPaystack ? 'Testing...' : 'Test Paystack Connection'}
            </button>
          )}
        </div>

        {(paystackTestBanner || form.lastPaystackTestAt) && (
          <div
            className={`rounded-lg border p-3 text-xs ${
              paystackTestBanner
                ? paystackTestBanner.ok
                  ? 'border-primary/30 bg-primary/10 text-foreground'
                  : 'border-destructive/40 bg-destructive/10 text-destructive'
                : 'border-border bg-muted/40 text-muted-foreground'
            }`}
          >
            {paystackTestBanner ? (
              <>
                <div className="font-semibold">
                  {paystackTestBanner.ok ? 'Paystack Connection Active' : 'Paystack Verification Failed'}
                </div>
                <div className="mt-0.5">{paystackTestBanner.detail}</div>
              </>
            ) : (
              <div>
                Last verified: {formatDateTime(form.lastPaystackTestAt!)} · {form.lastPaystackTestStatus}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Section 2: MTN MoMo direct salary payments */}
      <div className="rounded-xl border border-border bg-card p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-3">
          <div>
            <h2 className="text-lg font-semibold">MTN MoMo direct salary payments</h2>
            <p className="text-xs text-muted-foreground">
              Configure MTN Mobile Money disbursement wallet credentials to push approved payroll salaries directly to staff MoMo wallets.
            </p>
          </div>
          <label className="inline-flex items-center gap-2 text-xs font-semibold cursor-pointer">
            <input
              disabled={readOnly}
              type="checkbox"
              checked={Boolean(form.momoSalaryEnabled)}
              onChange={(e) => setForm({ ...form, momoSalaryEnabled: e.target.checked })}
              className="size-4 accent-primary"
            />
            <span>{form.momoSalaryEnabled ? 'Enabled' : 'Disabled'}</span>
          </label>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <label className="block space-y-1 text-sm">
            <span className="font-medium">Disbursement Account / Wallet Name</span>
            <input
              disabled={readOnly}
              value={form.momoSalaryAccountName || ''}
              onChange={(e) => setForm({ ...form, momoSalaryAccountName: e.target.value })}
              placeholder={business.name}
              className="h-10 w-full rounded-md border border-input bg-background px-3"
            />
          </label>
          <label className="block space-y-1 text-sm">
            <span className="font-medium">MTN MoMo Disbursement Number</span>
            <input
              disabled={readOnly}
              value={form.momoSalaryMerchantNumber || ''}
              onChange={(e) => setForm({ ...form, momoSalaryMerchantNumber: e.target.value })}
              placeholder="0556804408"
              className="h-10 w-full rounded-md border border-input bg-background px-3 font-mono"
            />
          </label>
          <label className="block space-y-1 text-sm">
            <span className="font-medium">MTN MoMo API User ID</span>
            <input
              disabled={readOnly}
              value={form.momoSalaryApiUser || ''}
              onChange={(e) => setForm({ ...form, momoSalaryApiUser: e.target.value })}
              placeholder="UUID from MTN Developer Portal"
              className="h-10 w-full rounded-md border border-input bg-background px-3 font-mono text-xs"
            />
          </label>
          <label className="block space-y-1 text-sm">
            <div className="flex items-center justify-between gap-2">
              <span className="font-medium">Primary Subscription / API Key</span>
              {form.hasMomoSalaryApiKey && (
                <span className="text-[11px] font-mono text-primary">Saved ({form.momoSalaryApiKeyMasked})</span>
              )}
            </div>
            <div className="relative flex items-center">
              <input
                disabled={readOnly}
                type={showMomoSalaryKey ? 'text' : 'password'}
                autoComplete="off"
                value={momoSalaryKeyInput}
                onChange={(e) => setMomoSalaryKeyInput(e.target.value)}
                placeholder={form.hasMomoSalaryApiKey ? 'Enter new key to replace...' : 'Ocp-Apim-Subscription-Key'}
                className="h-10 w-full rounded-md border border-input bg-background pl-3 pr-9 font-mono text-xs"
              />
              <button
                type="button"
                onClick={() => setShowMomoSalaryKey((s) => !s)}
                aria-label={showMomoSalaryKey ? 'Hide MoMo API key' : 'Show MoMo API key'}
                className="absolute right-2 p-1 text-muted-foreground hover:text-foreground cursor-pointer"
              >
                {showMomoSalaryKey ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
              </button>
            </div>
          </label>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs text-muted-foreground">
            {form.lastMomoSalaryTestAt
              ? `Last verified: ${formatDateTime(form.lastMomoSalaryTestAt)} · ${form.lastMomoSalaryTestStatus}`
              : 'Verify MTN MoMo salary disbursement readiness before running payroll payouts.'}
          </span>
          {!readOnly && (
            <button
              type="button"
              disabled={testingMomoSalary}
              onClick={() => void testMomoSalary()}
              className="inline-flex h-9 items-center gap-1.5 rounded-md border border-border bg-background px-3.5 text-xs font-medium hover:bg-secondary cursor-pointer disabled:opacity-50"
            >
              <CheckCircle2 className="size-3.5 text-primary" />
              {testingMomoSalary ? 'Checking...' : 'Test MoMo Salary Setup'}
            </button>
          )}
        </div>

        {momoTestBanner && (
          <div
            className={`rounded-lg border p-3 text-xs ${
              momoTestBanner.ok
                ? 'border-primary/30 bg-primary/10 text-foreground'
                : 'border-destructive/40 bg-destructive/10 text-destructive'
            }`}
          >
            {momoTestBanner.detail}
          </div>
        )}
      </div>

      {/* Section 3: Channels, Direct Merchant MoMo, Bank Settlement & Invoice Rules */}
      <div className="rounded-xl border border-border bg-card p-5 sm:p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-3">
          <div className="flex items-center gap-2">
            <CreditCard className="size-5 text-primary" />
            <div>
              <h2 className="text-lg font-semibold">Merchant Channels, Bank Settlement &amp; QR Rules</h2>
              <p className="text-xs text-muted-foreground">
                Accepted desk channels, Mobile Money merchant number, bank settlement, and invoice QR receipt rules.
              </p>
            </div>
          </div>
          <StatusLabel
            status={form.qrAutoReceipt ? 'active' : 'pending'}
            label={form.qrAutoReceipt ? 'QR Auto-Receipt On' : 'Manual Receipt'}
          />
        </div>

        <div className="space-y-2">
          <div className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            Accepted Payment Channels
          </div>
          <div className="grid gap-2 sm:grid-cols-4">
            {[
              { key: 'acceptCash', label: 'Cash Desk' },
              { key: 'acceptMomo', label: 'Mobile Money' },
              { key: 'acceptBankTransfer', label: 'Bank Transfer' },
              { key: 'acceptCard', label: 'Card / Online' },
            ].map((ch) => {
              const k = ch.key as 'acceptCash' | 'acceptMomo' | 'acceptBankTransfer' | 'acceptCard';
              return (
                <label
                  key={k}
                  className="flex items-center gap-2 rounded-lg border border-border p-3 text-sm font-medium cursor-pointer"
                >
                  <input
                    disabled={readOnly}
                    type="checkbox"
                    checked={form[k]}
                    onChange={(e) => setForm({ ...form, [k]: e.target.checked })}
                    className="size-4 accent-primary"
                  />
                  <span>{ch.label}</span>
                </label>
              );
            })}
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-3 border-t border-border pt-4">
          <label className="block space-y-1 text-sm">
            <span className="font-medium">MoMo Merchant Network</span>
            <select
              disabled={readOnly}
              value={form.momoMerchantNetwork}
              onChange={(e) => setForm({ ...form, momoMerchantNetwork: e.target.value })}
              className="h-10 w-full rounded-md border border-input bg-background px-3"
            >
              <option>MTN MoMo</option>
              <option>Telecel Cash</option>
              <option>AT Money</option>
            </select>
          </label>
          <label className="block space-y-1 text-sm">
            <span className="font-medium">Merchant / Wallet Number</span>
            <input
              disabled={readOnly}
              value={form.momoMerchantNumber}
              onChange={(e) => setForm({ ...form, momoMerchantNumber: e.target.value })}
              className="h-10 w-full rounded-md border border-input bg-background px-3 font-mono"
            />
          </label>
          <label className="block space-y-1 text-sm">
            <span className="font-medium">MoMo Account Name</span>
            <input
              disabled={readOnly}
              value={form.momoAccountName}
              onChange={(e) => setForm({ ...form, momoAccountName: e.target.value })}
              className="h-10 w-full rounded-md border border-input bg-background px-3"
            />
          </label>
        </div>

        <div className="grid gap-4 sm:grid-cols-3 border-t border-border pt-4">
          <label className="block space-y-1 text-sm">
            <span className="font-medium">Settlement Bank Name</span>
            <input
              disabled={readOnly}
              value={form.bankName}
              onChange={(e) => setForm({ ...form, bankName: e.target.value })}
              className="h-10 w-full rounded-md border border-input bg-background px-3"
            />
          </label>
          <label className="block space-y-1 text-sm">
            <span className="font-medium">Bank Account Number</span>
            <input
              disabled={readOnly}
              value={form.bankAccountNumber}
              onChange={(e) => setForm({ ...form, bankAccountNumber: e.target.value })}
              className="h-10 w-full rounded-md border border-input bg-background px-3 font-mono"
            />
          </label>
          <label className="block space-y-1 text-sm">
            <span className="font-medium">Bank Branch</span>
            <input
              disabled={readOnly}
              value={form.bankBranch}
              onChange={(e) => setForm({ ...form, bankBranch: e.target.value })}
              className="h-10 w-full rounded-md border border-input bg-background px-3"
            />
          </label>
        </div>

        <div className="grid gap-4 sm:grid-cols-2 border-t border-border pt-4 items-center">
          <label className="flex items-center gap-2.5 text-sm font-medium cursor-pointer">
            <input
              disabled={readOnly}
              type="checkbox"
              checked={form.qrAutoReceipt}
              onChange={(e) => setForm({ ...form, qrAutoReceipt: e.target.checked })}
              className="size-4 accent-primary"
            />
            <span>Automatically issue digital receipt &amp; review link on QR Pay</span>
          </label>
          <label className="block space-y-1 text-sm">
            <span className="font-medium">Paystack Public Key (optional)</span>
            <input
              disabled={readOnly}
              placeholder="pk_live_..."
              value={form.paystackPublicKey}
              onChange={(e) =>
                setForm({
                  ...form,
                  paystackPublicKey: e.target.value,
                  paystackEnabled: Boolean(e.target.value.trim() || form.hasPaystackSecretKey),
                })
              }
              className="h-10 w-full rounded-md border border-input bg-background px-3 font-mono text-xs"
            />
          </label>
        </div>

        <label className="block space-y-1 text-sm">
          <span className="font-medium">Invoice Payment Instructions</span>
          <textarea
            disabled={readOnly}
            rows={2}
            value={form.invoicePaymentInstructions}
            onChange={(e) => setForm({ ...form, invoicePaymentInstructions: e.target.value })}
            className="w-full rounded-md border border-input bg-background p-2.5 text-sm"
          />
        </label>

        {!readOnly && (
          <button
            type="submit"
            disabled={saving}
            className="min-h-[40px] rounded-md bg-primary px-5 text-sm font-medium text-primary-foreground cursor-pointer disabled:opacity-50"
          >
            {saving ? 'Saving...' : 'Save payment settings'}
          </button>
        )}
      </div>
    </form>
  );
}

function EditBusinessForm({
  business,
  readOnly = false,
}: {
  business: Business;
  readOnly?: boolean;
}) {
  const { workspace, user, navigate, setActiveBusinessId, refreshWorkspace, refreshPublic, toast } = useApp();
  const isCeo = user?.role === 'ceo';
  const totalBusinesses = workspace?.businesses.length || 0;
  const [deleteModalOpen, setDeleteModalOpen] = useState(false);
  const buildForm = () => ({
    name: business.name,
    tradingName: business.tradingName,
    logoUrl: business.logoUrl || '',
    signatureUrl: business.signatureUrl || '',
    stampUrl: business.stampUrl || '',
    signatoryName: business.signatoryName || '',
    signatoryTitle: business.signatoryTitle || '',
    slogan: business.slogan,
    phone: business.phone,
    email: business.email || '',
    address: business.address,
    region: business.region || 'Central',
    district: business.district || 'Ekumfi District',
    ghanaPostGps: business.ghanaPostGps || '',
    taxId: business.taxId || '',
    registrationNumber: business.registrationNumber || '',
    website: business.website || '',
    currency: business.currency || 'GHS',
    financialYearStart: business.financialYearStart || '2026-01-01',
    description: business.description || '',
    status: business.status,
    missionStatement: business.missionStatement || '',
    visionStatement: business.visionStatement || '',
    debtLimit: String(business.debtLimit),
    savPricePerSqft: String(business.savPricePerSqft),
    flexyPricePerSqft: String(business.flexyPricePerSqft),
    savPricePerSqftDesigner: String(business.savPricePerSqftDesigner),
    flexyPricePerSqftDesigner: String(business.flexyPricePerSqftDesigner),
  });
  const [form, setForm] = useState(buildForm);
  const [saving, setSaving] = useState(false);
  const [confirmSuspendOpen, setConfirmSuspendOpen] = useState(false);

  useEffect(() => {
    setForm(buildForm());
  }, [business.id, business.logoUrl, business.signatureUrl, business.stampUrl]);

  async function performSave() {
    setSaving(true);
    try {
      await api.updateBusiness(business.id, {
        name: form.name,
        tradingName: form.tradingName,
        logoUrl: form.logoUrl,
        ...(isCeo
          ? {
              signatureUrl: form.signatureUrl,
              stampUrl: form.stampUrl,
              signatoryName: form.signatoryName,
              signatoryTitle: form.signatoryTitle,
            }
          : {}),
        slogan: form.slogan,
        phone: form.phone,
        email: form.email,
        address: form.address,
        region: form.region,
        district: form.district,
        ghanaPostGps: form.ghanaPostGps,
        taxId: form.taxId,
        registrationNumber: form.registrationNumber,
        website: form.website,
        currency: form.currency,
        financialYearStart: form.financialYearStart,
        description: form.description,
        status: form.status,
        missionStatement: form.missionStatement,
        visionStatement: form.visionStatement,
        debtLimit: Number(form.debtLimit),
        savPricePerSqft: Number(form.savPricePerSqft),
        flexyPricePerSqft: Number(form.flexyPricePerSqft),
        savPricePerSqftDesigner: Number(form.savPricePerSqftDesigner),
        flexyPricePerSqftDesigner: Number(form.flexyPricePerSqftDesigner),
      });
      await Promise.all([refreshWorkspace(), refreshPublic()]);
      toast('Business settings updated.');
    } catch (err) {
      toast((err as Error).message, 'error');
    } finally {
      setSaving(false);
      setConfirmSuspendOpen(false);
    }
  }

  function handleSave(e: React.FormEvent) {
    e.preventDefault();
    if (readOnly) return;
    if (business.status === 'active' && form.status === 'suspended') {
      setConfirmSuspendOpen(true);
      return;
    }
    void performSave();
  }

  return (
    <>
      <form onSubmit={handleSave} className="rounded-xl border border-border bg-card p-5 sm:p-6 space-y-4 max-w-3xl">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-3">
          <div>
            <h2 className="text-lg font-semibold">Business profile, registration &amp; pricing</h2>
            <p className="text-xs text-muted-foreground">
              Manage identity, Ghana statutory numbers, financial defaults, and service rates.
            </p>
          </div>
          <StatusLabel status={form.status} />
        </div>
        <BusinessLogoUploader
          value={form.logoUrl}
          businessName={form.name}
          disabled={readOnly}
          onChange={(next) => setForm({ ...form, logoUrl: next })}
          onError={(msg) => toast(msg, 'error')}
        />
        <OfficialSignatureStampSection
          signatureUrl={form.signatureUrl}
          stampUrl={form.stampUrl}
          signatoryName={form.signatoryName}
          signatoryTitle={form.signatoryTitle}
          canEdit={isCeo && !readOnly}
          scopeLabel={form.name || 'this business'}
          onChange={(patch) => setForm((prev) => ({ ...prev, ...patch }))}
          onError={(msg) => toast(msg, 'error')}
        />
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="block space-y-1 text-sm">
            <span className="font-medium">Business name</span>
            <input
              required
              disabled={readOnly}
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              className="h-10 w-full rounded-md border border-input bg-background px-3"
            />
          </label>
          <label className="block space-y-1 text-sm">
            <span className="font-medium">Trading name</span>
            <input
              disabled={readOnly}
              value={form.tradingName}
              onChange={(e) => setForm({ ...form, tradingName: e.target.value })}
              className="h-10 w-full rounded-md border border-input bg-background px-3"
            />
          </label>
          <label className="block space-y-1 text-sm">
            <span className="font-medium">Phone</span>
            <input
              disabled={readOnly}
              value={form.phone}
              onChange={(e) => setForm({ ...form, phone: e.target.value })}
              className="h-10 w-full rounded-md border border-input bg-background px-3"
            />
          </label>
          <label className="block space-y-1 text-sm">
            <span className="font-medium">Email</span>
            <input
              type="email"
              disabled={readOnly}
              value={form.email}
              onChange={(e) => setForm({ ...form, email: e.target.value })}
              className="h-10 w-full rounded-md border border-input bg-background px-3"
            />
          </label>
          <label className="block space-y-1 text-sm">
            <span className="font-medium">Address</span>
            <input
              disabled={readOnly}
              value={form.address}
              onChange={(e) => setForm({ ...form, address: e.target.value })}
              className="h-10 w-full rounded-md border border-input bg-background px-3"
            />
          </label>
          <label className="block space-y-1 text-sm">
            <span className="font-medium">Ghana Post GPS</span>
            <input
              disabled={readOnly}
              value={form.ghanaPostGps}
              onChange={(e) => setForm({ ...form, ghanaPostGps: e.target.value })}
              className="h-10 w-full rounded-md border border-input bg-background px-3 font-mono"
            />
          </label>
          <label className="block space-y-1 text-sm">
            <span className="font-medium">Ghana Region</span>
            <select
              disabled={readOnly}
              value={form.region}
              onChange={(e) => setForm({ ...form, region: e.target.value })}
              className="h-10 w-full rounded-md border border-input bg-background px-3"
            >
              {GHANA_REGIONS.map((reg) => (
                <option key={reg} value={reg}>
                  {reg}
                </option>
              ))}
            </select>
          </label>
          <label className="block space-y-1 text-sm">
            <span className="font-medium">District / Municipal</span>
            <input
              disabled={readOnly}
              value={form.district}
              onChange={(e) => setForm({ ...form, district: e.target.value })}
              className="h-10 w-full rounded-md border border-input bg-background px-3"
            />
          </label>
          <label className="block space-y-1 text-sm">
            <span className="font-medium">TIN / Tax ID</span>
            <input
              disabled={readOnly}
              value={form.taxId}
              onChange={(e) => setForm({ ...form, taxId: e.target.value })}
              className="h-10 w-full rounded-md border border-input bg-background px-3 font-mono"
            />
          </label>
          <label className="block space-y-1 text-sm">
            <span className="font-medium">RGD Registration No.</span>
            <input
              disabled={readOnly}
              value={form.registrationNumber}
              onChange={(e) => setForm({ ...form, registrationNumber: e.target.value })}
              className="h-10 w-full rounded-md border border-input bg-background px-3 font-mono"
            />
          </label>
          <label className="block space-y-1 text-sm">
            <span className="font-medium">Website URL</span>
            <input
              disabled={readOnly}
              value={form.website}
              onChange={(e) => setForm({ ...form, website: e.target.value })}
              placeholder="https://g-gap-buz.app"
              className="h-10 w-full rounded-md border border-input bg-background px-3"
            />
          </label>
          <label className="block space-y-1 text-sm">
            <span className="font-medium">Operating Status</span>
            <select
              disabled={readOnly}
              value={form.status}
              onChange={(e) => setForm({ ...form, status: e.target.value as 'active' | 'suspended' })}
              className="h-10 w-full rounded-md border border-input bg-background px-3"
            >
              <option value="active">Active</option>
              <option value="suspended">Suspended</option>
            </select>
          </label>
        </div>
        <div className="grid gap-4 sm:grid-cols-3">
          <label className="block space-y-1 text-sm">
            <span className="font-medium">Currency</span>
            <select
              disabled={readOnly}
              value={form.currency}
              onChange={(e) => setForm({ ...form, currency: e.target.value })}
              className="h-10 w-full rounded-md border border-input bg-background px-3"
            >
              <option value="GHS">GHS (GH₵)</option>
              <option value="USD">USD ($)</option>
              <option value="EUR">EUR (€)</option>
            </select>
          </label>
          <label className="block space-y-1 text-sm">
            <span className="font-medium">Financial Year Start</span>
            <input
              type="date"
              disabled={readOnly}
              value={form.financialYearStart}
              onChange={(e) => setForm({ ...form, financialYearStart: e.target.value })}
              className="h-10 w-full rounded-md border border-input bg-background px-3"
            />
          </label>
          <label className="block space-y-1 text-sm">
            <span className="font-medium">Debt limit ({form.currency})</span>
            <input
              type="number"
              disabled={readOnly}
              value={form.debtLimit}
              onChange={(e) => setForm({ ...form, debtLimit: e.target.value })}
              className="h-10 w-full rounded-md border border-input bg-background px-3 tabular-nums"
            />
          </label>
        </div>
        <label className="block space-y-1 text-sm">
          <span className="font-medium">Slogan</span>
          <input
            disabled={readOnly}
            value={form.slogan}
            onChange={(e) => setForm({ ...form, slogan: e.target.value })}
            className="h-10 w-full rounded-md border border-input bg-background px-3"
          />
        </label>
        <label className="block space-y-1 text-sm">
          <span className="font-medium">Business description</span>
          <textarea
            rows={2}
            disabled={readOnly}
            value={form.description}
            onChange={(e) => setForm({ ...form, description: e.target.value })}
            className="w-full rounded-md border border-input bg-background p-2.5 text-sm"
          />
        </label>
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="block space-y-1 text-sm">
            <span className="font-medium">Mission statement</span>
            <textarea
              rows={2}
              disabled={readOnly}
              value={form.missionStatement}
              onChange={(e) => setForm({ ...form, missionStatement: e.target.value })}
              className="w-full rounded-md border border-input bg-background p-2.5 text-sm"
            />
          </label>
          <label className="block space-y-1 text-sm">
            <span className="font-medium">Vision statement</span>
            <textarea
              rows={2}
              disabled={readOnly}
              value={form.visionStatement}
              onChange={(e) => setForm({ ...form, visionStatement: e.target.value })}
              className="w-full rounded-md border border-input bg-background p-2.5 text-sm"
            />
          </label>
        </div>
        {business.industry === 'printing_press' && (
          <div className="grid gap-4 sm:grid-cols-2 border-t border-border pt-4">
            <label className="block space-y-1 text-sm">
              <span className="font-medium">SAV Normal (GHS / sq.ft)</span>
              <input
                type="number"
                step="0.1"
                disabled={readOnly}
                value={form.savPricePerSqft}
                onChange={(e) => setForm({ ...form, savPricePerSqft: e.target.value })}
                className="h-10 w-full rounded-md border border-input bg-background px-3 tabular-nums"
              />
            </label>
            <label className="block space-y-1 text-sm">
              <span className="font-medium">Flexy Normal (GHS / sq.ft)</span>
              <input
                type="number"
                step="0.1"
                disabled={readOnly}
                value={form.flexyPricePerSqft}
                onChange={(e) => setForm({ ...form, flexyPricePerSqft: e.target.value })}
                className="h-10 w-full rounded-md border border-input bg-background px-3 tabular-nums"
              />
            </label>
            <label className="block space-y-1 text-sm">
              <span className="font-medium">SAV Designer (GHS / sq.ft)</span>
              <input
                type="number"
                step="0.1"
                disabled={readOnly}
                value={form.savPricePerSqftDesigner}
                onChange={(e) => setForm({ ...form, savPricePerSqftDesigner: e.target.value })}
                className="h-10 w-full rounded-md border border-input bg-background px-3 tabular-nums"
              />
            </label>
            <label className="block space-y-1 text-sm">
              <span className="font-medium">Flexy Designer (GHS / sq.ft)</span>
              <input
                type="number"
                step="0.1"
                disabled={readOnly}
                value={form.flexyPricePerSqftDesigner}
                onChange={(e) => setForm({ ...form, flexyPricePerSqftDesigner: e.target.value })}
                className="h-10 w-full rounded-md border border-input bg-background px-3 tabular-nums"
              />
            </label>
          </div>
        )}
        {!readOnly && (
          <button
            type="submit"
            disabled={saving}
            className="min-h-[40px] rounded-md bg-primary px-5 text-sm font-medium text-primary-foreground cursor-pointer disabled:opacity-50"
          >
            {saving ? 'Saving...' : 'Save settings'}
          </button>
        )}
      </form>

      <ConfirmDialog
        open={confirmSuspendOpen}
        title="Suspend business?"
        message={`Suspending "${business.name}" marks it inactive in your portfolio. Existing records and invoices stay preserved.`}
        confirmLabel="Suspend business"
        busy={saving}
        onConfirm={() => void performSave()}
        onCancel={() => setConfirmSuspendOpen(false)}
      />

      {isCeo && !readOnly && (
        <div className="mt-6 rounded-xl border border-destructive/35 bg-destructive/5 p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="space-y-1">
              <h3 className="text-sm font-semibold text-destructive">Danger zone — Delete business entity</h3>
              <p className="text-xs text-muted-foreground">
                Permanently remove <strong>{business.name}</strong> and all its branches, customers, invoices, payments, expenses, inventory, and payroll records. This cannot be undone.
              </p>
            </div>
            <button
              type="button"
              disabled={totalBusinesses <= 1}
              title={
                totalBusinesses <= 1
                  ? 'Register another business before deleting the last remaining entity'
                  : `Delete ${business.name}`
              }
              onClick={() => setDeleteModalOpen(true)}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-md bg-destructive px-4 text-sm font-medium text-destructive-foreground hover:bg-destructive/90 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer whitespace-nowrap shrink-0"
            >
              <Trash2 className="size-4" />
              Delete business
            </button>
          </div>
          {totalBusinesses <= 1 && (
            <p className="text-[11px] text-muted-foreground">
              You must have at least one registered business on the system. Create another business first if you want to remove this one.
            </p>
          )}
        </div>
      )}

      <DeleteBusinessModal
        business={deleteModalOpen ? business : null}
        onClose={() => setDeleteModalOpen(false)}
        onDeleted={async (nextBusinessId, deletedName) => {
          setDeleteModalOpen(false);
          if (nextBusinessId) setActiveBusinessId(nextBusinessId);
          await Promise.all([refreshWorkspace(), refreshPublic()]);
          toast(`"${deletedName}" has been permanently deleted.`);
          navigate('/businesses');
        }}
      />
    </>
  );
}

function DeleteBusinessModal({
  business,
  onClose,
  onDeleted,
}: {
  business: Business | null;
  onClose: () => void;
  onDeleted: (nextBusinessId: string | null, deletedName: string) => Promise<void>;
}) {
  const { toast } = useApp();
  const [typedName, setTypedName] = useState('');
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    setTypedName('');
    setDeleting(false);
  }, [business?.id]);

  if (!business) return null;

  const nameMatches = typedName.trim().toLowerCase() === business.name.trim().toLowerCase();

  async function handleConfirm(e: React.FormEvent) {
    e.preventDefault();
    if (!business || !nameMatches) return;
    setDeleting(true);
    try {
      const res = await api.deleteBusiness(business.id, typedName.trim());
      await onDeleted(res.nextBusinessId, res.deletedName);
    } catch (err) {
      toast((err as Error).message, 'error');
      setDeleting(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="delete-business-title"
    >
      <form
        onSubmit={handleConfirm}
        className="max-h-[90vh] w-full max-w-md overflow-y-auto rounded-xl border border-destructive/40 bg-card p-5 sm:p-6 shadow-xl space-y-4"
      >
        <div className="space-y-1.5">
          <div className="inline-flex size-10 items-center justify-center rounded-lg bg-destructive/10 text-destructive">
            <Trash2 className="size-5" />
          </div>
          <h2 id="delete-business-title" className="text-lg font-semibold text-foreground">
            Delete &ldquo;{business.name}&rdquo;?
          </h2>
          <p className="text-sm text-muted-foreground">
            This will permanently delete this business entity along with its branches, departments, customers, invoices, payments, expenses, print jobs, inventory, and payroll records. User accounts linked to it will be kept and reassigned.
          </p>
        </div>

        <label className="block space-y-1.5 text-sm">
          <span className="font-medium text-foreground">
            Type <span className="font-mono font-semibold text-destructive">{business.name}</span> to confirm:
          </span>
          <input
            type="text"
            autoFocus
            value={typedName}
            onChange={(e) => setTypedName(e.target.value)}
            placeholder={business.name}
            disabled={deleting}
            className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
          />
        </label>

        <div className="flex items-center justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={onClose}
            disabled={deleting}
            className="min-h-[40px] rounded-md border border-border px-4 text-sm font-medium hover:bg-secondary disabled:opacity-50 cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={!nameMatches || deleting}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-md bg-destructive px-4 text-sm font-medium text-destructive-foreground hover:bg-destructive/90 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
          >
            <Trash2 className="size-4" />
            {deleting ? 'Deleting...' : 'Delete permanently'}
          </button>
        </div>
      </form>
    </div>
  );
}


