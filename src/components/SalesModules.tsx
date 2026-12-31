import React, { useEffect, useMemo, useState } from 'react';
import QRCode from 'qrcode';
import {
  AlertTriangle,
  Calculator,
  Calendar,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Clock,
  Copy,
  Download,
  ExternalLink,
  FilePenLine,
  FileSpreadsheet,
  FileWarning,
  FolderPlus,
  Link2,
  Mail,
  MessageCircle,
  MessageSquare,
  Package,
  Pencil,
  Phone,
  Plus,
  Printer,
  QrCode,
  Receipt,
  RefreshCw,
  RotateCcw,
  Search,
  Send,
  ShieldAlert,
  Smartphone,
  Star,
  Trash2,
  Truck,
  Upload,
  Users,
  Wallet,
  X,
  XCircle,
} from 'lucide-react';
import { Ban, ShieldCheck } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { api, extractBlacklistAlert } from '../lib/api';
import {
  BLACKLIST_REASON_LABELS,
  findBlacklistedCustomerMatch,
  type BlacklistMatch,
} from '../lib/blacklist';
import { CatalogItemSearch, ItemDescriptionAutocomplete } from './CatalogItemSearch';
import { CustomerCreditModal } from './CustomerCreditModal';
import { CustomerSearchSelect } from './CustomerSearchSelect';
import {
  LARGE_FORMAT_CATEGORY,
  LARGE_FORMAT_SUBCATEGORIES,
  UI_CATALOG_CATEGORIES,
  calculateBulkLargeFormatRows,
  calculateLargeFormatPricing,
  downloadCatalogTemplateXlsx,
  getBusinessSqftRates,
  getDisplayCatalogCategory,
  getEffectiveItemPrice,
  getLargeFormatSubCategory,
  getLargeFormatSubCategoryLabel,
  isLargeFormatCategory,
  matchesCategoryAndSubCategory,
  normalizeDimensionUnit,
  parseCatalogExcelFile,
  subCategoryToMaterial,
  type ParsedCatalogRow,
} from '../lib/catalog';
import { computeCatalogItemPricing } from '../lib/catalogPricing';
import {
  downloadDebtorsTemplateXlsx,
  parseDebtorsSpreadsheetFile,
  type ParsedLegacyDebtorRow,
} from '../lib/debtorsImport';
import {
  downloadCustomersTemplateXlsx,
  parseCustomersSpreadsheetFile,
  type ParsedLegacyCustomerRow,
} from '../lib/customersImport';
import {
  downloadCounterQrPosterPdf,
  downloadFinancialReportPdf,
  downloadOfficialReceiptPdf,
} from '../lib/receiptPdf';
import {
  downloadBrandedInvoicePdf,
  downloadBrandedQuotationPdf,
} from '../lib/invoicePdf';
import {
  INDUSTRY_LABELS,
  computeGraLevies,
  exportCsv,
  formatDate,
  formatDateTime,
  formatMoney,
  safeExternalUrl,
  whatsappUrl,
} from '../lib/format';
import {
  BULK_SMS_CUSTOMER_PERIODS,
  buildCustomerActivityMap,
  collectBulkSmsDebtors,
  customerWorkedInPeriod,
  getCustomerPeriodBounds,
  normalizeSmsPhoneKey,
} from '../lib/bulkSmsAudience';
import type {
  BlacklistReasonType,
  BulkSmsAudienceGroup,
  BulkSmsCampaign,
  BulkSmsCustomerPeriod,
  CatalogCategory,
  CatalogItem,
  Customer,
  DimensionUnit,
  IndustryKey,
  InquiryReplyChannel,
  Invoice,
  InvoiceLine,
  LargeFormatMaterial,
  LargeFormatSubCategory,
  PublicInquiry,
  Quotation,
  Supplier,
  WhatsAppBroadcastGroupLink,
  WhatsappSessionStatus,
} from '../types/ggap';
import { BlacklistInlineWarning, BlacklistedCustomerModal } from './BlacklistedCustomerAlert';
import { CollectDebtorPaymentModal } from './CollectDebtorPaymentModal';
import { ConfirmDialog, EmptyState, FilterBar, StatusLabel } from './UiPrimitives';
import { WhatsappLinkSettingsCard } from './WhatsappLinkSettingsCard';
import {
  findWrittenOffDebtMatches,
  getInvoiceCollectibleBalance,
  getInvoiceNetPayable,
  getInvoiceWrittenOffAmount,
  getInvoiceWrittenOffOriginalAmount,
} from '../lib/writtenOffDebt';
import {
  PRINT_JOB_STATUS_LABELS,
  getDebtorCollectibleBalance,
  getInvoicePrintJobGate,
} from '../lib/invoiceJobGate';
import {
  RecoverWrittenOffDebtModal,
  WriteOffDebtModal,
  WrittenOffDebtInlineWarning,
  WrittenOffDebtProceedModal,
} from './WrittenOffDebtUi';
import { DebtorCommunicationCentre } from './DebtorCommunicationCentre';

export function CustomersPage() {
  const { workspace, activeBusiness, isAdmin, refreshWorkspace, toast } = useApp();
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState('all');
  const [sortBy, setSortBy] = useState('name');
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ name: '', partyType: 'individual', phone: '', email: '', address: '' });
  const [editing, setEditing] = useState<Customer | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Customer | null>(null);
  const [blacklistActionTarget, setBlacklistActionTarget] = useState<Customer | null>(null);
  const [blacklistReasonType, setBlacklistReasonType] = useState<BlacklistReasonType>('unpaid_job');
  const [blacklistReason, setBlacklistReason] = useState('');
  const [blacklistAlertMatch, setBlacklistAlertMatch] = useState<BlacklistMatch | null>(null);
  const [creditModalOpen, setCreditModalOpen] = useState(false);
  const [creditModalCustomer, setCreditModalCustomer] = useState<Customer | null>(null);
  const [busy, setBusy] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [importTab, setImportTab] = useState<'file' | 'manual'>('file');
  const [importFileName, setImportFileName] = useState('');
  const [importRows, setImportRows] = useState<ParsedLegacyCustomerRow[]>([]);
  const [importErrors, setImportErrors] = useState<string[]>([]);
  const [importMode, setImportMode] = useState<'skip' | 'update'>('skip');
  const [importAccountingMode, setImportAccountingMode] = useState<'opening_balance' | 'revenue'>(
    'opening_balance'
  );
  const [importSourceSystem, setImportSourceSystem] = useState('Old System');
  const [importBusy, setImportBusy] = useState(false);
  const [manualImportRows, setManualImportRows] = useState<
    Array<{
      customerName: string;
      customerType: string;
      phone: string;
      email: string;
      address: string;
      previousBalance: string;
      invoiceNumber: string;
    }>
  >([]);

  const bizId = activeBusiness?.id || '';
  const currency = activeBusiness?.currency || 'GHS';
  const bizCustomers = useMemo(
    () => (workspace?.customers || []).filter((c) => c.businessId === bizId),
    [workspace?.customers, bizId]
  );
  const blacklistedCount = useMemo(
    () => bizCustomers.filter((c) => c.isBlacklisted).length,
    [bizCustomers]
  );

  const addCustomerBlacklistMatch = useMemo(
    () =>
      findBlacklistedCustomerMatch({
        businessId: bizId,
        customers: workspace?.customers || [],
        invoices: workspace?.invoices || [],
        name: form.name,
        phone: form.phone,
        email: form.email,
      }),
    [bizId, workspace?.customers, workspace?.invoices, form.name, form.phone, form.email]
  );

  const customers = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = bizCustomers
      .filter((c) => {
        if (typeFilter === 'all') return true;
        if (typeFilter === 'blacklisted') return Boolean(c.isBlacklisted);
        const displayType =
          c.customerType && c.customerType !== 'Standard' ? c.customerType : c.partyType;
        return displayType === typeFilter || c.partyType === typeFilter;
      })
      .filter(
        (c) =>
          !q ||
          `${c.name} ${c.phone} ${c.address} ${c.email} ${c.blacklistReason || ''}`
            .toLowerCase()
            .includes(q)
      );
    if (sortBy === 'balance_desc') {
      return [...list].sort((a, b) => b.balance - a.balance);
    }
    return [...list].sort((a, b) => a.name.localeCompare(b.name));
  }, [bizCustomers, search, typeFilter, sortBy]);

  function openBlacklistModalForCustomer(c: Customer) {
    setBlacklistActionTarget(c);
    if (c.isBlacklisted) {
      setBlacklistReasonType(c.blacklistReasonType || 'unpaid_job');
      setBlacklistReason('');
    } else {
      const hasUnpaid = c.balance > 0.01;
      setBlacklistReasonType(hasUnpaid ? 'unpaid_job' : 'misconduct');
      setBlacklistReason(
        hasUnpaid ? `Unpaid job balance of ${formatMoney(c.balance, currency)}` : ''
      );
    }
  }

  async function submitBlacklistAction(e: React.FormEvent) {
    e.preventDefault();
    if (!blacklistActionTarget) return;
    const turningOn = !blacklistActionTarget.isBlacklisted;
    if (turningOn && blacklistReason.trim().length < 3) {
      toast('Enter a clear reason for blacklisting this customer.', 'error');
      return;
    }
    setBusy(true);
    try {
      await api.setCustomerBlacklist(blacklistActionTarget.id, {
        blacklisted: turningOn,
        ...(turningOn
          ? { reasonType: blacklistReasonType, reason: blacklistReason.trim() }
          : { note: blacklistReason.trim() || undefined }),
      });
      await refreshWorkspace();
      toast(
        turningOn
          ? `"${blacklistActionTarget.name}" has been blacklisted.`
          : `"${blacklistActionTarget.name}" removed from blacklist.`
      );
      setBlacklistActionTarget(null);
      setBlacklistReason('');
    } catch (err) {
      toast((err as Error).message, 'error');
    } finally {
      setBusy(false);
    }
  }

  async function addCustomer(e: React.FormEvent) {
    e.preventDefault();
    if (addCustomerBlacklistMatch) {
      setBlacklistAlertMatch(addCustomerBlacklistMatch);
      return;
    }
    setBusy(true);
    try {
      await api.createCustomer({ businessId: bizId, ...form });
      setForm({ name: '', partyType: 'individual', phone: '', email: '', address: '' });
      setOpen(false);
      await refreshWorkspace();
      toast('Customer added.');
    } catch (err) {
      const alertMatch = extractBlacklistAlert(err);
      if (alertMatch) {
        setBlacklistAlertMatch(alertMatch);
      } else {
        toast((err as Error).message, 'error');
      }
    } finally {
      setBusy(false);
    }
  }

  async function saveEdit(e: React.FormEvent) {
    e.preventDefault();
    if (!editing) return;
    setBusy(true);
    try {
      await api.updateCustomer(editing.id, {
        name: editing.name,
        partyType: editing.partyType,
        phone: editing.phone,
        email: editing.email,
        address: editing.address,
        debtLimit: editing.debtLimit,
      });
      setEditing(null);
      await refreshWorkspace();
      toast('Customer updated.');
    } catch (err) {
      const alertMatch = extractBlacklistAlert(err);
      if (alertMatch) {
        setBlacklistAlertMatch(alertMatch);
      } else {
        toast((err as Error).message, 'error');
      }
    } finally {
      setBusy(false);
    }
  }

  async function confirmDelete() {
    if (!deleteTarget) return;
    setBusy(true);
    try {
      await api.deleteCustomer(deleteTarget.id);
      setDeleteTarget(null);
      await refreshWorkspace();
      toast('Customer removed.');
    } catch (err) {
      toast((err as Error).message, 'error');
    } finally {
      setBusy(false);
    }
  }

  function createBlankManualCustomerRow() {
    return {
      customerName: '',
      customerType: 'individual',
      phone: '',
      email: '',
      address: '',
      previousBalance: '',
      invoiceNumber: '',
    };
  }

  function openCustomerListImport() {
    setImportTab('file');
    setImportFileName('');
    setImportRows([]);
    setImportErrors([]);
    setImportMode('skip');
    setImportAccountingMode('opening_balance');
    setImportSourceSystem('Old System');
    setManualImportRows([
      createBlankManualCustomerRow(),
      createBlankManualCustomerRow(),
      createBlankManualCustomerRow(),
    ]);
    setImportOpen(true);
  }

  async function handleImportCustomerFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setImportFileName(file.name);
    try {
      const parsed = await parseCustomersSpreadsheetFile(file, importSourceSystem);
      setImportRows(parsed.rows);
      setImportErrors(parsed.errors);
      if (parsed.rows.length === 0 && parsed.errors.length === 0) {
        toast('No customer rows found in that file.', 'error');
      }
    } catch (err) {
      setImportRows([]);
      setImportErrors([(err as Error).message]);
      toast((err as Error).message, 'error');
    }
  }

  const validManualRows = useMemo(
    () =>
      manualImportRows
        .map((r, i) => ({
          rowNumber: i + 1,
          customerName: r.customerName.trim(),
          customerType: r.customerType || 'individual',
          partyType: (r.customerType === 'individual' ? 'individual' : 'organization') as
            | 'individual'
            | 'organization',
          phone: r.phone.trim(),
          email: r.email.trim(),
          address: r.address.trim(),
          previousBalance: Math.max(
            0,
            Math.round((Number(r.previousBalance || 0) || 0) * 100) / 100
          ),
          invoiceNumber: r.invoiceNumber.trim(),
        }))
        .filter((r) => r.customerName.length > 0),
    [manualImportRows]
  );

  const activeImportList = importTab === 'file' ? importRows : validManualRows;
  const activeImportBalanceTotal = useMemo(
    () =>
      Math.round(
        activeImportList.reduce((s, r) => s + Number(r.previousBalance || 0), 0) * 100
      ) / 100,
    [activeImportList]
  );
  const activeImportWithBalanceCount = useMemo(
    () => activeImportList.filter((r) => Number(r.previousBalance || 0) > 0).length,
    [activeImportList]
  );

  async function submitCustomerListImport() {
    if (!bizId || activeImportList.length === 0) return;
    setImportBusy(true);
    try {
      const res = await api.bulkImportCustomers({
        businessId: bizId,
        mode: importMode,
        accountingMode: importAccountingMode,
        defaultSourceSystem: importSourceSystem.trim() || 'Old System',
        rows: activeImportList.map((r) => ({
          customerName: r.customerName,
          customerType: r.customerType,
          partyType: r.partyType,
          contactPerson: 'contactPerson' in r ? r.contactPerson : '',
          phone: r.phone,
          email: r.email,
          address: r.address,
          previousBalance: r.previousBalance,
          invoiceNumber: r.invoiceNumber,
          issueDate: 'issueDate' in r ? r.issueDate : undefined,
          dueDate: 'dueDate' in r ? r.dueDate : undefined,
          debtLimit: 'debtLimit' in r ? r.debtLimit : undefined,
          sourceSystem: 'sourceSystem' in r ? r.sourceSystem : importSourceSystem.trim() || 'Old System',
          description: 'description' in r ? r.description : undefined,
          notes: 'notes' in r ? r.notes : undefined,
        })),
      });
      await refreshWorkspace();
      setImportOpen(false);
      const totalImported = res.customersCreated + res.customersUpdated;
      const msg = `Imported ${res.customersCreated} new & updated ${res.customersUpdated} customer(s) (${res.balancesAddedCount} with previous balances totaling ${formatMoney(res.totalBalanceAdded, currency)}).`;
      if (res.errors.length > 0) {
        toast(`${msg} ${res.errors.length} row(s) had warnings.`, 'info');
      } else if (totalImported === 0 && res.skipped > 0) {
        toast(`Skipped ${res.skipped} existing customer(s). Switch duplicate action to Update if you want to add previous balances to existing customers.`, 'info');
      } else {
        toast(msg);
      }
    } catch (err) {
      toast((err as Error).message, 'error');
    } finally {
      setImportBusy(false);
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Customers</h1>
          <p className="text-sm text-muted-foreground">
            Client directory, debt limit monitoring ({formatMoney(activeBusiness?.debtLimit ?? 200, currency)} limit)
            {blacklistedCount > 0 ? ` · ${blacklistedCount} blacklisted` : ''}.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {blacklistedCount > 0 && (
            <button
              type="button"
              onClick={() =>
                setTypeFilter((prev) => (prev === 'blacklisted' ? 'all' : 'blacklisted'))
              }
              className={`inline-flex min-h-[40px] items-center gap-1.5 rounded-md border px-3 text-xs font-medium cursor-pointer ${
                typeFilter === 'blacklisted'
                  ? 'border-destructive bg-destructive text-destructive-foreground'
                  : 'border-destructive/40 bg-destructive/5 text-destructive hover:bg-destructive/10'
              }`}
            >
              <Ban className="size-3.5" />
              Blacklisted ({blacklistedCount})
            </button>
          )}
          {isAdmin && (
            <button
              type="button"
              onClick={openCustomerListImport}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-md border border-border bg-card px-3.5 text-sm font-medium text-foreground hover:bg-secondary cursor-pointer whitespace-nowrap shrink-0"
            >
              <Upload className="size-4" />
              Import Old Customer List
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              setCreditModalCustomer(null);
              setCreditModalOpen(true);
            }}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-md border border-emerald-600/40 bg-emerald-500/10 px-3.5 text-sm font-medium text-emerald-800 dark:text-emerald-300 hover:bg-emerald-500/20 cursor-pointer whitespace-nowrap shrink-0"
          >
            <Wallet className="size-4" />
            Add Upfront Credit
          </button>
          <button
            type="button"
            onClick={() => setOpen((v) => !v)}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground cursor-pointer whitespace-nowrap shrink-0"
          >
            <Plus className="size-4" />
            New customer
          </button>
        </div>
      </div>

      {open && (
        <form onSubmit={addCustomer} className="rounded-xl border border-border bg-card p-4 space-y-3">
          <div className="grid gap-3 sm:grid-cols-6">
            <input
              required
              placeholder="Full / church / company name"
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              className="h-10 rounded-md border border-input bg-background px-3 text-sm sm:col-span-2"
            />
            <select
              value={form.partyType}
              onChange={(e) => setForm({ ...form, partyType: e.target.value })}
              className="h-10 rounded-md border border-input bg-background px-3 text-sm"
            >
              <option value="individual">Individual</option>
              <option value="business">Business</option>
              <option value="church">Church</option>
              <option value="school">School</option>
              <option value="ngo">NGO</option>
              <option value="government">Government</option>
            </select>
            <input
              required
              placeholder="Phone (e.g. 024 000 0000)"
              value={form.phone}
              onChange={(e) => setForm({ ...form, phone: e.target.value })}
              className="h-10 rounded-md border border-input bg-background px-3 text-sm"
            />
            <input
              type="email"
              placeholder="Email (optional)"
              value={form.email}
              onChange={(e) => setForm({ ...form, email: e.target.value })}
              className="h-10 rounded-md border border-input bg-background px-3 text-sm"
            />
            <input
              placeholder="Town / Address"
              value={form.address}
              onChange={(e) => setForm({ ...form, address: e.target.value })}
              className="h-10 rounded-md border border-input bg-background px-3 text-sm"
            />
          </div>
          {addCustomerBlacklistMatch && (
            <BlacklistInlineWarning
              match={addCustomerBlacklistMatch}
              currency={currency}
              onReview={() => setBlacklistAlertMatch(addCustomerBlacklistMatch)}
            />
          )}
          <div className="flex justify-end">
            <button
              type="submit"
              disabled={busy}
              className="h-10 rounded-md bg-primary px-5 text-sm font-medium text-primary-foreground cursor-pointer"
            >
              Save customer
            </button>
          </div>
        </form>
      )}

      {editing && (
        <form onSubmit={saveEdit} className="rounded-xl border border-primary/30 bg-primary/5 p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold">Edit customer: {editing.name}</h2>
            <button
              type="button"
              onClick={() => setEditing(null)}
              className="text-xs text-muted-foreground underline cursor-pointer"
            >
              Cancel
            </button>
          </div>
          <div className="grid gap-3 sm:grid-cols-6">
            <input
              required
              value={editing.name}
              onChange={(e) => setEditing({ ...editing, name: e.target.value })}
              className="h-10 rounded-md border border-input bg-background px-3 text-sm sm:col-span-2"
            />
            <input
              value={editing.phone}
              onChange={(e) => setEditing({ ...editing, phone: e.target.value })}
              placeholder="Phone"
              className="h-10 rounded-md border border-input bg-background px-3 text-sm"
            />
            <input
              type="email"
              value={editing.email || ''}
              onChange={(e) => setEditing({ ...editing, email: e.target.value })}
              placeholder="Email"
              className="h-10 rounded-md border border-input bg-background px-3 text-sm"
            />
            <input
              value={editing.address}
              onChange={(e) => setEditing({ ...editing, address: e.target.value })}
              placeholder="Location"
              className="h-10 rounded-md border border-input bg-background px-3 text-sm"
            />
            <button
              type="submit"
              disabled={busy}
              className="h-10 rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground cursor-pointer"
            >
              Update
            </button>
          </div>
        </form>
      )}

      <FilterBar
        search={search}
        onSearchChange={setSearch}
        searchPlaceholder="Search customer name, phone, email, or blacklist reason..."
        filterValue={typeFilter}
        onFilterChange={setTypeFilter}
        filterOptions={[
          { value: 'all', label: 'All client types' },
          { value: 'blacklisted', label: `Blacklisted (${blacklistedCount})` },
          { value: 'individual', label: 'Individual' },
          { value: 'business', label: 'Business' },
          { value: 'church', label: 'Church' },
          { value: 'school', label: 'School' },
          { value: 'ngo', label: 'NGO' },
          { value: 'government', label: 'Government' },
        ]}
        sortValue={sortBy}
        onSortChange={setSortBy}
        sortOptions={[
          { value: 'name', label: 'Sort: Name (A-Z)' },
          { value: 'balance_desc', label: 'Sort: Highest Balance' },
        ]}
      />

      {customers.length === 0 ? (
        <EmptyState
          icon={Users}
          title="No customers found"
          description="Add your first customer or adjust your search filter to manage client balances."
          actionLabel="New customer"
          onAction={() => setOpen(true)}
        />
      ) : (
        <div className="rounded-xl border border-border bg-card overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-muted/50 text-xs text-muted-foreground">
              <tr>
                <th className="px-4 py-3 text-left font-medium">Customer</th>
                <th className="px-4 py-3 text-left font-medium">Type</th>
                <th className="px-4 py-3 text-left font-medium">Contact</th>
                <th className="px-4 py-3 text-left font-medium">Status</th>
                <th className="px-4 py-3 text-right font-medium">Balance</th>
                <th className="px-4 py-3 text-right font-medium">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {customers.map((c) => {
                const wa = whatsappUrl(c.phone, `Hello ${c.name}, greetings from ${activeBusiness?.name}.`);
                const matchForModal = c.isBlacklisted
                  ? findBlacklistedCustomerMatch({
                      businessId: bizId,
                      customers: workspace?.customers || [],
                      invoices: workspace?.invoices || [],
                      customerId: c.id,
                    })
                  : null;
                return (
                  <tr
                    key={c.id}
                    className={c.isBlacklisted ? 'bg-destructive/5 hover:bg-destructive/10' : 'hover:bg-muted/30'}
                  >
                    <td className="px-4 py-3">
                      <div className="font-medium flex items-center gap-1.5">
                        {c.isBlacklisted && <Ban className="size-3.5 text-destructive shrink-0" />}
                        <span>{c.name}</span>
                      </div>
                      {c.address && (
                        <div className="text-xs text-muted-foreground mt-0.5">{c.address}</div>
                      )}
                    </td>
                    <td className="px-4 py-3 capitalize text-muted-foreground">
                      {c.customerType && c.customerType !== 'Standard' ? c.customerType : c.partyType}
                    </td>
                    <td className="px-4 py-3 text-xs space-y-0.5">
                      <div className="font-mono">
                        {c.phone || '—'}
                        {wa && (
                          <a href={wa} target="_blank" rel="noreferrer" className="ml-2 text-primary underline">
                            WhatsApp
                          </a>
                        )}
                      </div>
                      {c.email && <div className="text-muted-foreground">{c.email}</div>}
                    </td>
                    <td className="px-4 py-3 text-xs max-w-[260px]">
                      {c.isBlacklisted ? (
                        <div className="space-y-0.5">
                          <div className="font-semibold text-destructive">
                            Blacklisted · {BLACKLIST_REASON_LABELS[c.blacklistReasonType || 'other']}
                          </div>
                          <div className="text-muted-foreground line-clamp-2" title={c.blacklistReason}>
                            {c.blacklistReason}
                          </div>
                          {matchForModal && (
                            <button
                              type="button"
                              onClick={() => setBlacklistAlertMatch(matchForModal)}
                              className="text-primary font-medium hover:underline cursor-pointer"
                            >
                              {matchForModal.isUnpaidJob && matchForModal.totalOwed > 0.01
                                ? 'Review & Collect Payment'
                                : 'Review details'}
                            </button>
                          )}
                        </div>
                      ) : (
                        <span className="text-muted-foreground">Active</span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums">
                      <div className={`font-semibold ${c.balance > 0 ? 'text-destructive' : ''}`}>
                        {formatMoney(c.balance, currency)}
                      </div>
                      {Number(c.creditBalance || 0) > 0.01 && (
                        <div className="text-[11px] font-medium text-emerald-600 dark:text-emerald-400">
                          Credit: {formatMoney(Number(c.creditBalance || 0), currency)}
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap space-x-1.5">
                      {isAdmin && (
                        <button
                          type="button"
                          onClick={() => openBlacklistModalForCustomer(c)}
                          className={`inline-flex items-center gap-1 rounded border px-2 py-1 text-xs cursor-pointer ${
                            c.isBlacklisted
                              ? 'border-emerald-600/40 text-emerald-700 hover:bg-emerald-500/10'
                              : 'border-destructive/40 text-destructive hover:bg-destructive/10'
                          }`}
                        >
                          {c.isBlacklisted ? (
                            <>
                              <ShieldCheck className="size-3" />
                              Unblacklist
                            </>
                          ) : (
                            <>
                              <Ban className="size-3" />
                              Blacklist
                            </>
                          )}
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          setCreditModalCustomer(c);
                          setCreditModalOpen(true);
                        }}
                        aria-label={`Credit ${c.name}'s account`}
                        className="inline-flex items-center gap-1 rounded border border-emerald-600/40 px-2 py-1 text-xs font-medium text-emerald-700 dark:text-emerald-400 hover:bg-emerald-500/10 cursor-pointer"
                      >
                        <Wallet className="size-3" />
                        Add Credit
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditing(c)}
                        aria-label={`Edit ${c.name}`}
                        className="inline-flex items-center gap-1 rounded border border-border px-2 py-1 text-xs hover:bg-secondary cursor-pointer"
                      >
                        <Pencil className="size-3" />
                        Edit
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeleteTarget(c)}
                        aria-label={`Delete ${c.name}`}
                        className="inline-flex items-center gap-1 rounded border border-destructive/30 px-2 py-1 text-xs text-destructive hover:bg-destructive/10 cursor-pointer"
                      >
                        <Trash2 className="size-3" />
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* Administrator Blacklist / Unblacklist Modal */}
      {blacklistActionTarget && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4"
          onClick={() => !busy && setBlacklistActionTarget(null)}
        >
          <form
            onSubmit={submitBlacklistAction}
            onClick={(e) => e.stopPropagation()}
            className="max-h-[90vh] w-full max-w-md overflow-y-auto rounded-xl border border-border bg-card p-5 sm:p-6 space-y-4 shadow-xl"
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <h2 className="text-lg font-semibold">
                  {blacklistActionTarget.isBlacklisted
                    ? `Unblacklist ${blacklistActionTarget.name}?`
                    : `Blacklist ${blacklistActionTarget.name}`}
                </h2>
                <p className="text-xs text-muted-foreground mt-0.5">
                  {blacklistActionTarget.isBlacklisted
                    ? 'Lifting this restriction allows this customer to place new orders again.'
                    : 'Blocks this customer (even if they try using a different name, phone, or email).'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setBlacklistActionTarget(null)}
                className="rounded p-1 text-muted-foreground hover:bg-secondary cursor-pointer"
              >
                <X className="size-4" />
              </button>
            </div>

            {!blacklistActionTarget.isBlacklisted ? (
              <div className="space-y-3">
                <label className="block space-y-1 text-xs font-medium">
                  <span>Blacklist Category</span>
                  <select
                    value={blacklistReasonType}
                    onChange={(e) => setBlacklistReasonType(e.target.value as BlacklistReasonType)}
                    className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
                  >
                    <option value="unpaid_job">{BLACKLIST_REASON_LABELS.unpaid_job}</option>
                    <option value="misconduct">{BLACKLIST_REASON_LABELS.misconduct}</option>
                    <option value="fraud_chargeback">{BLACKLIST_REASON_LABELS.fraud_chargeback}</option>
                    <option value="other">{BLACKLIST_REASON_LABELS.other}</option>
                  </select>
                </label>
                <label className="block space-y-1 text-xs font-medium">
                  <span>Detailed Reason *</span>
                  <textarea
                    required
                    rows={3}
                    placeholder={
                      blacklistReasonType === 'unpaid_job'
                        ? 'e.g. Refused to pay balance for banner printing INV-2026-0041'
                        : 'Explain why this customer is barred from patronizing the business...'
                    }
                    value={blacklistReason}
                    onChange={(e) => setBlacklistReason(e.target.value)}
                    className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                  />
                </label>
                {blacklistReasonType === 'unpaid_job' && (
                  <p className="text-[11px] text-muted-foreground">
                    If staff encounter this customer again, the system will display this reason and prompt them to collect the unpaid job payment on the spot before attending to their new job.
                  </p>
                )}
              </div>
            ) : (
              <div className="space-y-3">
                <div className="rounded-lg border border-border bg-muted/30 p-3 text-xs space-y-1">
                  <div className="font-semibold text-destructive">
                    Current Reason ({BLACKLIST_REASON_LABELS[blacklistActionTarget.blacklistReasonType || 'other']})
                  </div>
                  <p className="text-foreground">{blacklistActionTarget.blacklistReason || 'No reason noted'}</p>
                  {blacklistActionTarget.balance > 0.01 && (
                    <p className="font-semibold text-destructive tabular-nums">
                      Note: Customer still owes {formatMoney(blacklistActionTarget.balance, currency)}.
                    </p>
                  )}
                </div>
                <label className="block space-y-1 text-xs font-medium">
                  <span>Unblacklist Note (optional)</span>
                  <input
                    placeholder="e.g. Issue resolved with management"
                    value={blacklistReason}
                    onChange={(e) => setBlacklistReason(e.target.value)}
                    className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
                  />
                </label>
              </div>
            )}

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setBlacklistActionTarget(null)}
                className="min-h-[38px] rounded-md border border-border px-4 text-sm cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={busy}
                className={`min-h-[38px] rounded-md px-4 text-sm font-medium text-white cursor-pointer ${
                  blacklistActionTarget.isBlacklisted
                    ? 'bg-emerald-600 hover:bg-emerald-700'
                    : 'bg-destructive hover:bg-destructive/90'
                }`}
              >
                {busy
                  ? 'Saving...'
                  : blacklistActionTarget.isBlacklisted
                  ? 'Confirm Unblacklist'
                  : 'Confirm Blacklist'}
              </button>
            </div>
          </form>
        </div>
      )}

      <BlacklistedCustomerModal
        open={Boolean(blacklistAlertMatch)}
        initialMatch={blacklistAlertMatch}
        onClose={() => setBlacklistAlertMatch(null)}
      />

      <CustomerCreditModal
        open={creditModalOpen}
        businessId={bizId}
        currency={currency}
        customer={creditModalCustomer}
        onClose={() => {
          setCreditModalOpen(false);
          setCreditModalCustomer(null);
        }}
      />

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete customer?"
        message={`Remove "${deleteTarget?.name}" from the directory? Customers with unpaid invoices cannot be deleted.`}
        confirmLabel="Delete customer"
        busy={busy}
        onConfirm={() => void confirmDelete()}
        onCancel={() => setDeleteTarget(null)}
      />

      {/* CEO Old System Customer List + Previous Balances Import Modal */}
      {importOpen && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
          onClick={() => !importBusy && setImportOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-5xl max-h-[92vh] overflow-y-auto rounded-xl border border-border bg-card p-6 space-y-4 shadow-xl"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="text-lg font-semibold">Import Customer List from Old System</h2>
                <p className="text-xs text-muted-foreground mt-0.5">
                  Upload customers along with any previous unpaid balances from your previous system. Previous balances automatically appear in Customers, Debtors, Statements, and Debtor Payment Links.
                </p>
              </div>
              <button
                type="button"
                onClick={() => !importBusy && setImportOpen(false)}
                className="rounded p-1 text-muted-foreground hover:bg-secondary cursor-pointer"
                aria-label="Close"
              >
                <X className="size-4" />
              </button>
            </div>

            {/* Mode Switch */}
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-3">
              <div className="inline-flex rounded-lg bg-muted p-1 text-xs font-medium">
                <button
                  type="button"
                  onClick={() => setImportTab('file')}
                  className={`rounded-md px-3 py-1.5 cursor-pointer transition ${
                    importTab === 'file'
                      ? 'bg-background text-foreground shadow-sm'
                      : 'text-muted-foreground hover:text-foreground'
                  }`}
                >
                  Upload Excel / CSV File
                </button>
                <button
                  type="button"
                  onClick={() => setImportTab('manual')}
                  className={`rounded-md px-3 py-1.5 cursor-pointer transition ${
                    importTab === 'manual'
                      ? 'bg-background text-foreground shadow-sm'
                      : 'text-muted-foreground hover:text-foreground'
                  }`}
                >
                  Enter List Directly
                </button>
              </div>

              <button
                type="button"
                onClick={() => downloadCustomersTemplateXlsx(currency)}
                className="inline-flex h-8 items-center gap-1.5 rounded-md border border-border bg-background px-3 text-xs font-medium hover:bg-secondary cursor-pointer whitespace-nowrap shrink-0"
              >
                <FileSpreadsheet className="size-3.5 text-primary" />
                Download Customer Template (.xlsx)
              </button>
            </div>

            <div className="grid gap-3 sm:grid-cols-3">
              <label className="space-y-1 text-xs">
                <span className="font-medium text-foreground">If Customer Already Exists</span>
                <select
                  value={importMode}
                  onChange={(e) => setImportMode(e.target.value as 'skip' | 'update')}
                  className="h-9 w-full rounded-md border border-input bg-background px-3 text-xs"
                >
                  <option value="skip">Skip existing customers (no duplicates)</option>
                  <option value="update">Update contact &amp; add previous balance</option>
                </select>
              </label>
              <label className="space-y-1 text-xs">
                <span className="font-medium text-foreground">Balance Accounting Treatment</span>
                <select
                  value={importAccountingMode}
                  onChange={(e) =>
                    setImportAccountingMode(e.target.value as 'opening_balance' | 'revenue')
                  }
                  className="h-9 w-full rounded-md border border-input bg-background px-3 text-xs"
                >
                  <option value="opening_balance">Opening Balance (Equity — keeps current P&amp;L clean)</option>
                  <option value="revenue">Count in Sales Revenue (4000)</option>
                </select>
              </label>
              <label className="space-y-1 text-xs">
                <span className="font-medium text-foreground">Source System Label</span>
                <input
                  value={importSourceSystem}
                  onChange={(e) => setImportSourceSystem(e.target.value)}
                  placeholder="e.g. Old System, Tally, Excel Ledger"
                  className="h-9 w-full rounded-md border border-input bg-background px-3 text-xs"
                />
              </label>
            </div>

            {importTab === 'file' ? (
              <div className="space-y-3">
                <div className="rounded-lg border border-border bg-muted/20 p-4 space-y-2">
                  <label className="block space-y-1 text-xs">
                    <span className="font-medium text-foreground">
                      Select Excel (.xlsx) or CSV spreadsheet
                    </span>
                    <input
                      type="file"
                      accept=".xlsx,.csv"
                      onChange={(e) => void handleImportCustomerFile(e)}
                      className="block w-full rounded-md border border-input bg-background px-3 py-1.5 text-xs file:mr-3 file:rounded file:border-0 file:bg-primary/10 file:px-2.5 file:py-1 file:text-xs file:font-medium file:text-primary"
                    />
                  </label>
                  <p className="text-[11px] text-muted-foreground">
                    Columns supported: <strong>Customer Name</strong>, Customer Type, Phone, Email, Address, <strong>Previous Balance</strong> (0 if paid up), Old Invoice / Ref #, Debt Limit, Notes.
                  </p>
                  {importFileName && (
                    <div className="text-[11px] font-medium text-foreground">
                      Loaded file: {importFileName}
                    </div>
                  )}
                </div>

                {importErrors.length > 0 && (
                  <div className="rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-xs space-y-1">
                    <div className="font-semibold text-amber-800 dark:text-amber-300">
                      {importErrors.length} row issue{importErrors.length === 1 ? '' : 's'} detected:
                    </div>
                    <ul className="list-disc pl-4 space-y-0.5 text-amber-800/90 dark:text-amber-200 max-h-28 overflow-y-auto">
                      {importErrors.slice(0, 12).map((err, i) => (
                        <li key={i}>{err}</li>
                      ))}
                      {importErrors.length > 12 && <li>...and {importErrors.length - 12} more</li>}
                    </ul>
                  </div>
                )}

                {importRows.length > 0 && (
                  <div className="rounded-lg border border-border overflow-x-auto max-h-72 overflow-y-auto">
                    <table className="w-full text-xs">
                      <thead className="bg-muted/50 text-muted-foreground sticky top-0">
                        <tr>
                          <th className="px-3 py-2 text-left font-medium">Customer</th>
                          <th className="px-3 py-2 text-left font-medium">Type</th>
                          <th className="px-3 py-2 text-left font-medium">Phone / Email</th>
                          <th className="px-3 py-2 text-left font-medium">Old Ref #</th>
                          <th className="px-3 py-2 text-right font-medium">Previous Balance</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border">
                        {importRows.slice(0, 80).map((r) => (
                          <tr key={r.rowNumber}>
                            <td className="px-3 py-2 font-medium">
                              <div>{r.customerName}</div>
                              {r.address && (
                                <div className="text-[11px] font-normal text-muted-foreground">
                                  {r.address}
                                </div>
                              )}
                            </td>
                            <td className="px-3 py-2 capitalize text-muted-foreground">
                              {r.customerType}
                            </td>
                            <td className="px-3 py-2 text-muted-foreground">
                              <div className="font-mono">{r.phone || '—'}</div>
                              {r.email && <div className="text-[11px]">{r.email}</div>}
                            </td>
                            <td className="px-3 py-2 font-mono text-muted-foreground">
                              {r.invoiceNumber || (r.previousBalance > 0 ? 'Auto OLD-#' : '—')}
                            </td>
                            <td
                              className={`px-3 py-2 text-right font-semibold tabular-nums ${
                                r.previousBalance > 0 ? 'text-destructive' : 'text-muted-foreground'
                              }`}
                            >
                              {formatMoney(r.previousBalance, currency)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                    {importRows.length > 80 && (
                      <div className="border-t border-border bg-muted/30 px-3 py-1.5 text-[11px] text-muted-foreground">
                        Showing first 80 of {importRows.length} rows. All {importRows.length} rows will be imported.
                      </div>
                    )}
                  </div>
                )}
              </div>
            ) : (
              <div className="space-y-3">
                <div className="rounded-lg border border-border overflow-x-auto max-h-80 overflow-y-auto">
                  <table className="w-full text-xs">
                    <thead className="bg-muted/50 text-muted-foreground sticky top-0">
                      <tr>
                        <th className="px-2.5 py-2 text-left font-medium">Customer Name *</th>
                        <th className="px-2.5 py-2 text-left font-medium">Type</th>
                        <th className="px-2.5 py-2 text-left font-medium">Phone</th>
                        <th className="px-2.5 py-2 text-left font-medium">Address</th>
                        <th className="px-2.5 py-2 text-left font-medium">Old Ref #</th>
                        <th className="px-2.5 py-2 text-right font-medium">Previous Balance ({currency})</th>
                        <th className="px-2 py-2" />
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border">
                      {manualImportRows.map((row, idx) => (
                        <tr key={idx}>
                          <td className="p-1.5">
                            <input
                              value={row.customerName}
                              onChange={(e) =>
                                setManualImportRows((prev) =>
                                  prev.map((item, i) =>
                                    i === idx ? { ...item, customerName: e.target.value } : item
                                  )
                                )
                              }
                              placeholder="Customer / company name"
                              className="h-8 w-full min-w-[160px] rounded border border-input bg-background px-2 text-xs"
                            />
                          </td>
                          <td className="p-1.5">
                            <select
                              value={row.customerType}
                              onChange={(e) =>
                                setManualImportRows((prev) =>
                                  prev.map((item, i) =>
                                    i === idx ? { ...item, customerType: e.target.value } : item
                                  )
                                )
                              }
                              className="h-8 rounded border border-input bg-background px-2 text-xs"
                            >
                              <option value="individual">Individual</option>
                              <option value="business">Business</option>
                              <option value="church">Church</option>
                              <option value="school">School</option>
                              <option value="ngo">NGO</option>
                              <option value="government">Government</option>
                            </select>
                          </td>
                          <td className="p-1.5">
                            <input
                              value={row.phone}
                              onChange={(e) =>
                                setManualImportRows((prev) =>
                                  prev.map((item, i) =>
                                    i === idx ? { ...item, phone: e.target.value } : item
                                  )
                                )
                              }
                              placeholder="024 000 0000"
                              className="h-8 w-full min-w-[115px] rounded border border-input bg-background px-2 text-xs"
                            />
                          </td>
                          <td className="p-1.5">
                            <input
                              value={row.address}
                              onChange={(e) =>
                                setManualImportRows((prev) =>
                                  prev.map((item, i) =>
                                    i === idx ? { ...item, address: e.target.value } : item
                                  )
                                )
                              }
                              placeholder="Town / address"
                              className="h-8 w-full min-w-[120px] rounded border border-input bg-background px-2 text-xs"
                            />
                          </td>
                          <td className="p-1.5">
                            <input
                              value={row.invoiceNumber}
                              onChange={(e) =>
                                setManualImportRows((prev) =>
                                  prev.map((item, i) =>
                                    i === idx ? { ...item, invoiceNumber: e.target.value } : item
                                  )
                                )
                              }
                              placeholder="Optional"
                              className="h-8 w-24 rounded border border-input bg-background px-2 text-xs font-mono"
                            />
                          </td>
                          <td className="p-1.5">
                            <input
                              type="number"
                              min="0"
                              step="0.01"
                              value={row.previousBalance}
                              onChange={(e) =>
                                setManualImportRows((prev) =>
                                  prev.map((item, i) =>
                                    i === idx ? { ...item, previousBalance: e.target.value } : item
                                  )
                                )
                              }
                              placeholder="0.00"
                              className="h-8 w-28 rounded border border-input bg-background px-2 text-right text-xs tabular-nums"
                            />
                          </td>
                          <td className="p-1.5 text-right">
                            {manualImportRows.length > 1 && (
                              <button
                                type="button"
                                onClick={() =>
                                  setManualImportRows((prev) => prev.filter((_, i) => i !== idx))
                                }
                                className="rounded p-1 text-muted-foreground hover:text-destructive cursor-pointer"
                                aria-label="Remove row"
                              >
                                <Trash2 className="size-3.5" />
                              </button>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      setManualImportRows((prev) => [...prev, createBlankManualCustomerRow()])
                    }
                    className="inline-flex h-8 items-center gap-1 rounded border border-border px-2.5 text-xs font-medium hover:bg-secondary cursor-pointer"
                  >
                    <Plus className="size-3.5" />
                    Add Row
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setManualImportRows((prev) => [
                        ...prev,
                        createBlankManualCustomerRow(),
                        createBlankManualCustomerRow(),
                        createBlankManualCustomerRow(),
                        createBlankManualCustomerRow(),
                        createBlankManualCustomerRow(),
                      ])
                    }
                    className="inline-flex h-8 items-center gap-1 rounded border border-border px-2.5 text-xs font-medium hover:bg-secondary cursor-pointer"
                  >
                    + Add 5 Rows
                  </button>
                </div>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-3">
              <div className="text-xs text-muted-foreground tabular-nums">
                Ready: <strong className="text-foreground">{activeImportList.length}</strong> customer(s)
                {' · '}
                <strong className="text-foreground">{activeImportWithBalanceCount}</strong> with previous balance
                {' · '}
                Total previous balances:{' '}
                <strong className="text-destructive">{formatMoney(activeImportBalanceTotal, currency)}</strong>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={importBusy}
                  onClick={() => setImportOpen(false)}
                  className="h-9 rounded-md border border-border px-4 text-xs font-medium cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={importBusy || activeImportList.length === 0}
                  onClick={() => void submitCustomerListImport()}
                  className="h-9 rounded-md bg-primary px-5 text-xs font-semibold text-primary-foreground hover:opacity-90 disabled:opacity-50 cursor-pointer"
                >
                  {importBusy
                    ? 'Importing Customers...'
                    : `Import ${activeImportList.length} Customer${activeImportList.length === 1 ? '' : 's'}`}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export function SuppliersPage() {
  const { workspace, activeBusiness, navigate, refreshWorkspace, toast } = useApp();
  const [form, setForm] = useState({
    name: '',
    contactPerson: '',
    phone: '',
    momoNumber: '',
    momoNetwork: 'MTN MoMo',
    paymentAccountName: '',
    email: '',
    address: '',
    category: '',
  });
  const [showAdd, setShowAdd] = useState(false);
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [editing, setEditing] = useState<Supplier | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Supplier | null>(null);
  const [payTarget, setPayTarget] = useState<Supplier | null>(null);
  const [payForm, setPayForm] = useState({
    amount: '',
    itemsExpected: '',
    moneyAccountId: '',
    reference: '',
    momoNumber: '',
    paymentAccountName: '',
  });
  const [busy, setBusy] = useState(false);
  const bizId = activeBusiness?.id || '';
  const currency = activeBusiness?.currency || 'GHS';

  const allSuppliers = useMemo(
    () => (workspace?.suppliers || []).filter((s) => s.businessId === bizId),
    [workspace?.suppliers, bizId]
  );
  const supplierPayments = useMemo(
    () =>
      (workspace?.supplierPayments || [])
        .filter((p) => p.businessId === bizId)
        .sort((a, b) => (b.paidAt || '').localeCompare(a.paidAt || '')),
    [workspace?.supplierPayments, bizId]
  );
  const moneyAccounts = useMemo(
    () => (workspace?.moneyAccounts || []).filter((m) => m.businessId === bizId),
    [workspace?.moneyAccounts, bizId]
  );

  const categories = useMemo(() => {
    const set = new Set<string>();
    allSuppliers.forEach((s) => {
      if (s.category?.trim()) set.add(s.category.trim());
    });
    return Array.from(set).sort();
  }, [allSuppliers]);

  const suppliers = useMemo(() => {
    const q = search.trim().toLowerCase();
    return allSuppliers
      .filter((s) => categoryFilter === 'all' || (s.category || '').trim() === categoryFilter)
      .filter(
        (s) =>
          !q ||
          `${s.name} ${s.contactPerson} ${s.phone} ${s.momoNumber || ''} ${s.category} ${s.paymentAccountName || ''}`
            .toLowerCase()
            .includes(q)
      );
  }, [allSuppliers, search, categoryFilter]);

  const nowMs = Date.now();
  const totalPaid = supplierPayments.reduce((s, p) => s + Number(p.amount || 0), 0);
  const pendingReceipts = supplierPayments.filter((p) => !p.inventoryReceived);
  const overdueReceipts = pendingReceipts.filter(
    (p) => p.receiveAlertAt && new Date(p.receiveAlertAt).getTime() <= nowMs
  );

  function openPayModal(s: Supplier) {
    const cleanNum = (s.momoNumber || s.phone || '').replace(/[^\d]/g, '');
    const defaultAcct =
      moneyAccounts.find((m) => m.kind === 'momo')?.id || moneyAccounts[0]?.id || '';
    setPayTarget(s);
    setPayForm({
      amount: '',
      itemsExpected: '',
      moneyAccountId: defaultAcct,
      reference: '',
      momoNumber: cleanNum || s.momoNumber || s.phone || '',
      paymentAccountName: s.paymentAccountName || s.name,
    });
  }

  function buildSupplierUssd(rawPhone: string) {
    const digits = rawPhone.replace(/[^\d]/g, '');
    if (!digits) return '*171*3*2*1#';
    return `*171*3*2*1*${digits}*${digits}#`;
  }

  async function add(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      await api.createSupplier({ businessId: bizId, ...form });
      setForm({
        name: '',
        contactPerson: '',
        phone: '',
        momoNumber: '',
        momoNetwork: 'MTN MoMo',
        paymentAccountName: '',
        email: '',
        address: '',
        category: '',
      });
      setShowAdd(false);
      await refreshWorkspace();
      toast('Supplier saved.');
    } catch (err) {
      toast((err as Error).message, 'error');
    } finally {
      setBusy(false);
    }
  }

  async function saveEdit(e: React.FormEvent) {
    e.preventDefault();
    if (!editing) return;
    setBusy(true);
    try {
      await api.updateSupplier(editing.id, {
        name: editing.name,
        contactPerson: editing.contactPerson,
        phone: editing.phone,
        momoNumber: editing.momoNumber || '',
        momoNetwork: editing.momoNetwork || 'MTN MoMo',
        paymentAccountName: editing.paymentAccountName || '',
        email: editing.email || '',
        category: editing.category,
        address: editing.address,
      });
      setEditing(null);
      await refreshWorkspace();
      toast('Supplier updated.');
    } catch (err) {
      toast((err as Error).message, 'error');
    } finally {
      setBusy(false);
    }
  }

  async function submitSupplierPayment(e: React.FormEvent) {
    e.preventDefault();
    if (!payTarget) return;
    const amt = Number(payForm.amount || 0);
    if (!Number.isFinite(amt) || amt <= 0) {
      toast('Enter a valid payment amount greater than 0.', 'error');
      return;
    }
    setBusy(true);
    try {
      await api.paySupplier(payTarget.id, {
        amount: amt,
        itemsExpected: payForm.itemsExpected.trim() || `Materials from ${payTarget.name}`,
        moneyAccountId: payForm.moneyAccountId,
        reference: payForm.reference.trim(),
        momoNumber: payForm.momoNumber.trim(),
        paymentAccountName: payForm.paymentAccountName.trim() || payTarget.name,
        ussdCode: buildSupplierUssd(payForm.momoNumber || payTarget.momoNumber || payTarget.phone),
      });
      setPayTarget(null);
      await refreshWorkspace();
      toast('Supplier payment recorded as an expense. 12-hour inventory receipt alert scheduled.');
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
      await api.deleteSupplier(deleteTarget.id);
      setDeleteTarget(null);
      await refreshWorkspace();
      toast('Supplier deleted.');
    } catch (err) {
      toast((err as Error).message, 'error');
    } finally {
      setBusy(false);
    }
  }

  const paidBySupplier = useMemo(() => {
    const map = new Map<string, { total: number; pending: number }>();
    supplierPayments.forEach((p) => {
      const cur = map.get(p.supplierId) || { total: 0, pending: 0 };
      cur.total += Number(p.amount || 0);
      if (!p.inventoryReceived) cur.pending += 1;
      map.set(p.supplierId, cur);
    });
    return map;
  }, [supplierPayments]);

  const currentUssd = payTarget
    ? buildSupplierUssd(payForm.momoNumber || payTarget.momoNumber || payTarget.phone)
    : '';

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Suppliers</h1>
          <p className="text-sm text-muted-foreground">
            Manage approved vendors, initiate *171# MoMo supplier payouts, and track 12-hour inventory receipts.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() =>
              exportCsv(
                `suppliers-${activeBusiness?.name || 'ggap'}.csv`,
                ['Name', 'Category', 'Contact', 'Phone', 'MoMo Number', 'Network', 'Payment Account Name', 'Email', 'Address', 'Total Paid'],
                allSuppliers.map((s) => [
                  s.name,
                  s.category || '',
                  s.contactPerson || '',
                  s.phone || '',
                  s.momoNumber || s.phone || '',
                  s.momoNetwork || 'MTN MoMo',
                  s.paymentAccountName || s.name,
                  s.email || '',
                  s.address || '',
                  paidBySupplier.get(s.id)?.total || 0,
                ])
              )
            }
            className="inline-flex h-9 items-center gap-1.5 rounded-md border border-border bg-card px-3 text-xs font-medium hover:bg-secondary cursor-pointer"
          >
            <Download className="size-3.5" />
            Export CSV
          </button>
          <button
            type="button"
            onClick={() => setShowAdd((v) => !v)}
            className="inline-flex h-9 items-center gap-1.5 rounded-md bg-primary px-4 text-xs font-medium text-primary-foreground cursor-pointer"
          >
            <Plus className="size-3.5" />
            {showAdd ? 'Close form' : 'Add supplier'}
          </button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border border-border bg-card p-4">
          <div className="text-xs font-medium text-muted-foreground">Registered Suppliers</div>
          <div className="mt-1 text-2xl font-semibold tabular-nums">{allSuppliers.length}</div>
          <div className="mt-0.5 text-xs text-muted-foreground">{categories.length} vendor categories</div>
        </div>
        <div className="rounded-xl border border-border bg-card p-4">
          <div className="text-xs font-medium text-muted-foreground">Total Paid to Suppliers</div>
          <div className="mt-1 text-2xl font-semibold tabular-nums">{formatMoney(totalPaid, currency)}</div>
          <div className="mt-0.5 text-xs text-muted-foreground">{supplierPayments.length} recorded payouts</div>
        </div>
        <div className="rounded-xl border border-border bg-card p-4">
          <div className="text-xs font-medium text-muted-foreground">Awaiting Stock Receipt</div>
          <div className="mt-1 text-2xl font-semibold tabular-nums">{pendingReceipts.length}</div>
          <button
            type="button"
            onClick={() => navigate('/inventory/stock')}
            className="mt-0.5 text-xs font-medium text-primary hover:underline cursor-pointer"
          >
            Receive in Inventory →
          </button>
        </div>
        <div className="rounded-xl border border-border bg-card p-4">
          <div className="text-xs font-medium text-muted-foreground">12h Overdue Receipts</div>
          <div className={`mt-1 text-2xl font-semibold tabular-nums ${overdueReceipts.length > 0 ? 'text-destructive' : ''}`}>
            {overdueReceipts.length}
          </div>
          <div className="mt-0.5 text-xs text-muted-foreground">
            {overdueReceipts.length > 0 ? 'CEO alert active' : 'All receipts on schedule'}
          </div>
        </div>
      </div>

      {showAdd && (
        <form onSubmit={add} className="rounded-xl border border-border bg-card p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold">Register new supplier</h2>
            <button type="button" onClick={() => setShowAdd(false)} className="text-xs text-muted-foreground hover:underline cursor-pointer">
              Cancel
            </button>
          </div>
          <div className="grid gap-3 sm:grid-cols-3">
            <input
              required
              placeholder="Supplier / Company name *"
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              className="h-10 rounded-md border border-input bg-background px-3 text-sm"
            />
            <input
              placeholder="Category (e.g. Flexy Rolls, Inks, Paper)"
              value={form.category}
              onChange={(e) => setForm({ ...form, category: e.target.value })}
              className="h-10 rounded-md border border-input bg-background px-3 text-sm"
            />
            <input
              placeholder="Contact person"
              value={form.contactPerson}
              onChange={(e) => setForm({ ...form, contactPerson: e.target.value })}
              className="h-10 rounded-md border border-input bg-background px-3 text-sm"
            />
            <input
              required
              placeholder="Primary phone *"
              value={form.phone}
              onChange={(e) => setForm({ ...form, phone: e.target.value })}
              className="h-10 rounded-md border border-input bg-background px-3 text-sm"
            />
            <input
              placeholder="MoMo payout number (for *171#)"
              value={form.momoNumber}
              onChange={(e) => setForm({ ...form, momoNumber: e.target.value })}
              className="h-10 rounded-md border border-input bg-background px-3 text-sm font-mono"
            />
            <select
              value={form.momoNetwork}
              onChange={(e) => setForm({ ...form, momoNetwork: e.target.value })}
              className="h-10 rounded-md border border-input bg-background px-3 text-sm"
            >
              <option>MTN MoMo</option>
              <option>Telecel Cash</option>
              <option>AT Money</option>
            </select>
            <input
              placeholder="Registered MoMo account name"
              value={form.paymentAccountName}
              onChange={(e) => setForm({ ...form, paymentAccountName: e.target.value })}
              className="h-10 rounded-md border border-input bg-background px-3 text-sm"
            />
            <input
              type="email"
              placeholder="Email address"
              value={form.email}
              onChange={(e) => setForm({ ...form, email: e.target.value })}
              className="h-10 rounded-md border border-input bg-background px-3 text-sm"
            />
            <input
              placeholder="Location / Address"
              value={form.address}
              onChange={(e) => setForm({ ...form, address: e.target.value })}
              className="h-10 rounded-md border border-input bg-background px-3 text-sm"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setShowAdd(false)} className="h-9 rounded-md border border-border px-4 text-xs font-medium cursor-pointer">
              Cancel
            </button>
            <button type="submit" disabled={busy} className="h-9 rounded-md bg-primary px-5 text-xs font-medium text-primary-foreground cursor-pointer">
              Save supplier
            </button>
          </div>
        </form>
      )}

      {editing && (
        <form onSubmit={saveEdit} className="rounded-xl border border-primary/30 bg-primary/5 p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold">Edit supplier: {editing.name}</h2>
            <button type="button" onClick={() => setEditing(null)} className="text-xs text-muted-foreground underline cursor-pointer">
              Cancel
            </button>
          </div>
          <div className="grid gap-3 sm:grid-cols-3">
            <input
              required
              value={editing.name}
              onChange={(e) => setEditing({ ...editing, name: e.target.value })}
              placeholder="Supplier name"
              className="h-10 rounded-md border border-input bg-background px-3 text-sm"
            />
            <input
              value={editing.category}
              onChange={(e) => setEditing({ ...editing, category: e.target.value })}
              placeholder="Category"
              className="h-10 rounded-md border border-input bg-background px-3 text-sm"
            />
            <input
              value={editing.contactPerson}
              onChange={(e) => setEditing({ ...editing, contactPerson: e.target.value })}
              placeholder="Contact person"
              className="h-10 rounded-md border border-input bg-background px-3 text-sm"
            />
            <input
              value={editing.phone}
              onChange={(e) => setEditing({ ...editing, phone: e.target.value })}
              placeholder="Phone"
              className="h-10 rounded-md border border-input bg-background px-3 text-sm"
            />
            <input
              value={editing.momoNumber || ''}
              onChange={(e) => setEditing({ ...editing, momoNumber: e.target.value })}
              placeholder="MoMo payout number"
              className="h-10 rounded-md border border-input bg-background px-3 text-sm font-mono"
            />
            <input
              value={editing.paymentAccountName || ''}
              onChange={(e) => setEditing({ ...editing, paymentAccountName: e.target.value })}
              placeholder="Registered MoMo account name"
              className="h-10 rounded-md border border-input bg-background px-3 text-sm"
            />
            <select
              value={editing.momoNetwork || 'MTN MoMo'}
              onChange={(e) => setEditing({ ...editing, momoNetwork: e.target.value })}
              className="h-10 rounded-md border border-input bg-background px-3 text-sm"
            >
              <option>MTN MoMo</option>
              <option>Telecel Cash</option>
              <option>AT Money</option>
            </select>
            <input
              value={editing.address}
              onChange={(e) => setEditing({ ...editing, address: e.target.value })}
              placeholder="Address"
              className="h-10 rounded-md border border-input bg-background px-3 text-sm"
            />
            <button type="submit" disabled={busy} className="h-10 rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground cursor-pointer">
              Update supplier
            </button>
          </div>
        </form>
      )}

      <FilterBar
        search={search}
        onSearchChange={setSearch}
        searchPlaceholder="Search supplier, contact, MoMo number, or category..."
        filterValue={categoryFilter}
        onFilterChange={setCategoryFilter}
        filterOptions={[
          { value: 'all', label: 'All categories' },
          ...categories.map((c) => ({ value: c, label: c })),
        ]}
      />

      {suppliers.length === 0 ? (
        <EmptyState
          icon={Truck}
          title="No suppliers recorded"
          description="Add your approved vendors with their MoMo payout number to pay directly via *171# and track stock receipts."
          actionLabel="Add supplier"
          onAction={() => setShowAdd(true)}
        />
      ) : (
        <div className="rounded-xl border border-border bg-card overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-muted/50 text-xs text-muted-foreground">
              <tr>
                <th className="px-4 py-3 text-left font-medium">Supplier</th>
                <th className="px-4 py-3 text-left font-medium">Contact</th>
                <th className="px-4 py-3 text-left font-medium">MoMo Payout Details</th>
                <th className="px-4 py-3 text-right font-medium">Total Paid</th>
                <th className="px-4 py-3 text-right font-medium">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {suppliers.map((s) => {
                const stats = paidBySupplier.get(s.id) || { total: 0, pending: 0 };
                return (
                  <tr key={s.id} className="hover:bg-muted/30">
                    <td className="px-4 py-3">
                      <div className="font-semibold">{s.name}</div>
                      <div className="text-xs text-muted-foreground">
                        {s.category || 'General Vendor'}
                        {s.address ? ` · ${s.address}` : ''}
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <div>{s.contactPerson || '—'}</div>
                      <div className="text-xs text-muted-foreground font-mono">{s.phone || '—'}</div>
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-mono text-xs font-medium">
                        {s.momoNumber || s.phone || 'Not set'}
                        <span className="ml-1.5 text-muted-foreground font-sans">
                          ({s.momoNetwork || 'MTN MoMo'})
                        </span>
                      </div>
                      <div className="text-xs text-muted-foreground">
                        Acct: {s.paymentAccountName || s.name}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums">
                      <div className="font-semibold">{formatMoney(stats.total, currency)}</div>
                      {stats.pending > 0 && (
                        <div className="text-[11px] font-medium text-amber-700">
                          {stats.pending} pending receipt
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap space-x-1.5">
                      <button
                        type="button"
                        onClick={() => openPayModal(s)}
                        className="inline-flex items-center gap-1 rounded-md bg-primary px-2.5 py-1.5 text-xs font-medium text-primary-foreground hover:opacity-90 cursor-pointer"
                      >
                        <Smartphone className="size-3.5" />
                        Pay Supplier
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditing(s)}
                        className="inline-flex items-center gap-1 rounded border border-border px-2 py-1.5 text-xs hover:bg-secondary cursor-pointer"
                      >
                        <Pencil className="size-3" />
                        Edit
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeleteTarget(s)}
                        aria-label={`Delete ${s.name}`}
                        className="inline-flex items-center rounded border border-destructive/30 px-2 py-1.5 text-xs text-destructive hover:bg-destructive/10 cursor-pointer"
                      >
                        <Trash2 className="size-3" />
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* Recent Supplier Payouts & 12-Hour Inventory Receipt Tracking */}
      {supplierPayments.length > 0 && (
        <div className="rounded-xl border border-border bg-card overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-4 py-3">
            <div>
              <h2 className="text-sm font-semibold">Supplier Payouts &amp; 12-Hour Inventory Alerts</h2>
              <p className="text-xs text-muted-foreground">
                Every payout is logged immediately as an expense. Materials must be received under Inventory within 12 hours.
              </p>
            </div>
            <button
              type="button"
              onClick={() => navigate('/inventory/stock')}
              className="text-xs font-medium text-primary hover:underline cursor-pointer"
            >
              Open Inventory Receiving →
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-muted/50 text-xs text-muted-foreground">
                <tr>
                  <th className="px-4 py-2.5 text-left font-medium">Date</th>
                  <th className="px-4 py-2.5 text-left font-medium">Supplier</th>
                  <th className="px-4 py-2.5 text-left font-medium">Expected Materials</th>
                  <th className="px-4 py-2.5 text-left font-medium">Reference</th>
                  <th className="px-4 py-2.5 text-right font-medium">Amount</th>
                  <th className="px-4 py-2.5 text-left font-medium">Inventory Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {supplierPayments.slice(0, 15).map((p) => {
                  const isOverdue =
                    !p.inventoryReceived &&
                    p.receiveAlertAt &&
                    new Date(p.receiveAlertAt).getTime() <= nowMs;
                  const hoursLeft = p.receiveAlertAt
                    ? Math.max(0, Math.ceil((new Date(p.receiveAlertAt).getTime() - nowMs) / 3600000))
                    : 0;
                  return (
                    <tr key={p.id}>
                      <td className="px-4 py-2.5 text-xs text-muted-foreground whitespace-nowrap">
                        {formatDate(p.paymentDate)}
                      </td>
                      <td className="px-4 py-2.5">
                        <div className="font-medium">{p.supplierName}</div>
                        <div className="text-[11px] font-mono text-muted-foreground">{p.momoNumber}</div>
                      </td>
                      <td className="px-4 py-2.5 text-xs text-muted-foreground">{p.itemsExpected || '—'}</td>
                      <td className="px-4 py-2.5 font-mono text-xs text-muted-foreground">{p.reference || '—'}</td>
                      <td className="px-4 py-2.5 text-right font-semibold tabular-nums">
                        {formatMoney(p.amount, currency)}
                      </td>
                      <td className="px-4 py-2.5 text-xs">
                        {p.inventoryReceived ? (
                          <span className="inline-flex items-center gap-1 font-medium text-emerald-700">
                            <CheckCircle2 className="size-3.5" />
                            Received {p.receivedAt ? formatDate(p.receivedAt) : ''}
                          </span>
                        ) : isOverdue ? (
                          <button
                            type="button"
                            onClick={() => navigate('/inventory/stock')}
                            className="inline-flex items-center gap-1 font-semibold text-destructive hover:underline cursor-pointer"
                          >
                            <AlertTriangle className="size-3.5" />
                            Overdue (12h+) — Receive
                          </button>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-amber-700">
                            <Clock className="size-3.5" />
                            Pending ({hoursLeft}h left)
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Pay Supplier (*171#) USSD Modal */}
      {payTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-lg rounded-xl border border-border bg-card p-6 shadow-xl space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="text-xs font-semibold uppercase tracking-wide text-primary">
                  MTN MoMo Merchant Payout (*171#)
                </div>
                <h2 className="text-lg font-semibold">Pay {payTarget.name}</h2>
                <p className="text-xs text-muted-foreground">
                  Dial the preloaded *171# code on your merchant phone, confirm the supplier name &amp; enter PIN on your phone, then save the payout below.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPayTarget(null)}
                className="rounded p-1 text-muted-foreground hover:bg-secondary cursor-pointer"
              >
                <X className="size-4" />
              </button>
            </div>

            <div className="rounded-lg border border-primary/30 bg-primary/5 p-4 space-y-3">
              <div className="text-xs font-medium text-muted-foreground">Preloaded USSD Shortcut</div>
              <div className="font-mono text-base font-bold tracking-tight break-all text-foreground">
                {currentUssd}
              </div>
              <div className="text-xs text-muted-foreground space-y-1">
                <div>1. Dials <span className="font-mono font-medium">*171#</span> → Option 3 → Option 2 → Option 1</div>
                <div>2. Supplier MoMo preloaded twice: <span className="font-mono font-medium">{payForm.momoNumber || 'Enter number below'}</span></div>
                <div>3. Amount screen opens on your phone — enter amount, verify <span className="font-semibold text-foreground">{payForm.paymentAccountName || payTarget.name}</span>, and enter your MoMo PIN on your phone.</div>
              </div>
              <div className="flex flex-wrap gap-2 pt-1">
                <a
                  href={`tel:${encodeURIComponent(currentUssd)}`}
                  className="inline-flex h-9 items-center gap-1.5 rounded-md bg-primary px-3.5 text-xs font-medium text-primary-foreground"
                >
                  <Smartphone className="size-3.5" />
                  Dial *171# on Phone
                </a>
                <button
                  type="button"
                  onClick={() => {
                    void navigator.clipboard?.writeText(currentUssd);
                    toast('USSD code copied.');
                  }}
                  className="inline-flex h-9 items-center gap-1.5 rounded-md border border-border bg-card px-3 text-xs font-medium hover:bg-secondary cursor-pointer"
                >
                  <Copy className="size-3.5" />
                  Copy Code
                </button>
              </div>
            </div>

            <form onSubmit={submitSupplierPayment} className="space-y-3">
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="block space-y-1 text-xs font-medium">
                  <span>Supplier MoMo Number</span>
                  <input
                    required
                    value={payForm.momoNumber}
                    onChange={(e) => setPayForm({ ...payForm, momoNumber: e.target.value })}
                    className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm font-mono"
                  />
                </label>
                <label className="block space-y-1 text-xs font-medium">
                  <span>Confirm Account Name</span>
                  <input
                    required
                    value={payForm.paymentAccountName}
                    onChange={(e) => setPayForm({ ...payForm, paymentAccountName: e.target.value })}
                    className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
                  />
                </label>
                <label className="block space-y-1 text-xs font-medium">
                  <span>Amount Paid ({currency}) *</span>
                  <input
                    required
                    type="number"
                    step="0.01"
                    min="0.01"
                    placeholder="0.00"
                    value={payForm.amount}
                    onChange={(e) => setPayForm({ ...payForm, amount: e.target.value })}
                    className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm tabular-nums"
                  />
                </label>
                <label className="block space-y-1 text-xs font-medium">
                  <span>Deduct From Account</span>
                  <select
                    value={payForm.moneyAccountId}
                    onChange={(e) => setPayForm({ ...payForm, moneyAccountId: e.target.value })}
                    className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
                  >
                    {moneyAccounts.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.name} ({formatMoney(a.balance, currency)})
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              <label className="block space-y-1 text-xs font-medium">
                <span>Materials / Items Purchased *</span>
                <input
                  required
                  placeholder="e.g. 4 rolls 3.2m Flexy, 1 set CMYK eco-solvent ink"
                  value={payForm.itemsExpected}
                  onChange={(e) => setPayForm({ ...payForm, itemsExpected: e.target.value })}
                  className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
                />
              </label>
              <label className="block space-y-1 text-xs font-medium">
                <span>MoMo Transaction ID / Reference (optional)</span>
                <input
                  placeholder="e.g. TXN-88492014"
                  value={payForm.reference}
                  onChange={(e) => setPayForm({ ...payForm, reference: e.target.value })}
                  className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm font-mono"
                />
              </label>
              <p className="text-[11px] text-muted-foreground">
                For security, never enter your MoMo PIN in this app. Confirming below records the payout as an immediate Expense and sets a 12-hour alert to receive the materials into Inventory.
              </p>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setPayTarget(null)}
                  className="h-10 rounded-md border border-border px-4 text-sm cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={busy}
                  className="h-10 rounded-md bg-primary px-5 text-sm font-medium text-primary-foreground cursor-pointer"
                >
                  {busy ? 'Recording...' : 'Confirm & Record as Expense'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Remove supplier?"
        message={`Delete vendor "${deleteTarget?.name}" from this business?`}
        confirmLabel="Remove supplier"
        busy={busy}
        onConfirm={() => void confirmDelete()}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}

export function ItemsPage() {
  const { workspace, activeBusiness, navigate, refreshWorkspace, toast } = useApp();
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [subCategoryFilter, setSubCategoryFilter] = useState<'all' | LargeFormatSubCategory>('all');
  const [kindFilter, setKindFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [sortBy, setSortBy] = useState('name');
  const [showAdd, setShowAdd] = useState(false);
  const [form, setForm] = useState({
    name: '',
    code: '',
    category: 'General Printing' as CatalogCategory,
    subCategory: 'banner' as LargeFormatSubCategory,
    customSubCategory: '',
    material: 'banner' as LargeFormatMaterial,
    dimensionUnit: 'ft' as DimensionUnit,
    length: '',
    breadth: '',
    kind: 'service' as 'service' | 'product',
    unit: 'piece',
    unitPrice: '',
    designerUnitPrice: '',
    costPrice: '',
    taxRate: '0',
    status: 'active' as 'active' | 'inactive',
  });
  const [customSubFilter, setCustomSubFilter] = useState('all');
  const [editing, setEditing] = useState<CatalogItem | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<CatalogItem | null>(null);
  const [busy, setBusy] = useState(false);

  // CEO-only Category & Sub-Category Manager state
  const [catModalOpen, setCatModalOpen] = useState(false);
  const [newCatName, setNewCatName] = useState('');
  const [newCatSubsInput, setNewCatSubsInput] = useState('');
  const [subDraftByCat, setSubDraftByCat] = useState<Record<string, string>>({});
  const [renamingCatId, setRenamingCatId] = useState<string | null>(null);
  const [renameCatValue, setRenameCatValue] = useState('');
  const [catBusy, setCatBusy] = useState(false);

  // Bulk Excel upload state
  const [bulkOpen, setBulkOpen] = useState(false);
  const [bulkTab, setBulkTab] = useState<'preview' | 'calculate'>('preview');
  const [bulkFileName, setBulkFileName] = useState('');
  const [bulkMode, setBulkMode] = useState<'skip' | 'update'>('skip');
  const [bulkRows, setBulkRows] = useState<ParsedCatalogRow[]>([]);
  const [bulkErrors, setBulkErrors] = useState<string[]>([]);
  const [bulkBusy, setBulkBusy] = useState(false);

  // CEO / Administrator pricing calculator state
  const isCeo = workspace?.user.role === 'ceo';
  const [calcOpen, setCalcOpen] = useState(false);
  const [calcBusy, setCalcBusy] = useState(false);
  const [calcScope, setCalcScope] = useState<'all' | 'filtered'>('all');
  const [calcFlexyStd, setCalcFlexyStd] = useState('');
  const [calcFlexyDes, setCalcFlexyDes] = useState('');
  const [calcSavStd, setCalcSavStd] = useState('');
  const [calcSavDes, setCalcSavDes] = useState('');
  const [calcCostPct, setCalcCostPct] = useState('');
  const [calcDoLfPrices, setCalcDoLfPrices] = useState(true);
  const [calcDoCost, setCalcDoCost] = useState(true);
  const [calcOnlyMissingPrices, setCalcOnlyMissingPrices] = useState(false);
  const [calcOnlyMissingCost, setCalcOnlyMissingCost] = useState(false);
  const [calcSaveDefaults, setCalcSaveDefaults] = useState(true);
  const [calcShowAllRows, setCalcShowAllRows] = useState(false);

  const bizId = activeBusiness?.id || '';
  const currency = activeBusiness?.currency || 'GHS';
  const prodCostPct = activeBusiness?.productionCostPercent ?? 74;

  function openPricingCalculator() {
    setCalcFlexyStd(String(activeBusiness?.flexyPricePerSqft ?? 4));
    setCalcFlexyDes(String(activeBusiness?.flexyPricePerSqftDesigner ?? 3));
    setCalcSavStd(String(activeBusiness?.savPricePerSqft ?? 3.5));
    setCalcSavDes(String(activeBusiness?.savPricePerSqftDesigner ?? 2.6));
    setCalcCostPct(String(activeBusiness?.productionCostPercent ?? 74));
    setCalcScope('all');
    setCalcDoLfPrices(true);
    setCalcDoCost(true);
    setCalcOnlyMissingPrices(false);
    setCalcOnlyMissingCost(false);
    setCalcSaveDefaults(true);
    setCalcShowAllRows(false);
    setCalcOpen(true);
  }

  function applyAddFormCalc(next: typeof form): typeof form {
    if (!isLargeFormatCategory(next.category)) return next;
    const effectiveMat: LargeFormatMaterial = subCategoryToMaterial(next.subCategory);
    const normalized = effectiveMat === next.material ? next : { ...next, material: effectiveMat };
    const L = Number(normalized.length);
    const B = Number(normalized.breadth);
    if (normalized.length.trim() !== '' && normalized.breadth.trim() !== '' && L > 0 && B > 0) {
      const calc = calculateLargeFormatPricing({
        length: L,
        breadth: B,
        unit: normalized.dimensionUnit,
        material: effectiveMat,
        business: activeBusiness,
      });
      return {
        ...normalized,
        material: effectiveMat,
        unit: normalized.dimensionUnit,
        unitPrice: String(calc.nonDesignerPrice),
        designerUnitPrice: String(calc.designerPrice),
      };
    }
    return normalized;
  }

  function applyEditFormCalc(next: CatalogItem): CatalogItem {
    if (!isLargeFormatCategory(next.category)) return next;
    const sub: LargeFormatSubCategory = getLargeFormatSubCategory(next) || 'banner';
    const mat: LargeFormatMaterial = subCategoryToMaterial(sub);
    const L = Number(next.length || 0);
    const B = Number(next.breadth || 0);
    if (L > 0 && B > 0) {
      const dimUnit: DimensionUnit = next.dimensionUnit || normalizeDimensionUnit(next.unit);
      const calc = calculateLargeFormatPricing({
        length: L,
        breadth: B,
        unit: dimUnit,
        material: mat,
        business: activeBusiness,
      });
      return {
        ...next,
        subCategory: sub,
        material: mat,
        dimensionUnit: dimUnit,
        unit: dimUnit,
        unitPrice: calc.nonDesignerPrice,
        designerUnitPrice: calc.designerPrice,
        pricePerSqft: calc.nonDesignerRate,
        designerPricePerSqft: calc.designerRate,
      };
    }
    return mat === next.material && sub === next.subCategory
      ? next
      : { ...next, subCategory: sub, material: mat };
  }

  const allItems = useMemo(
    () => (workspace?.items || []).filter((i) => i.businessId === bizId),
    [workspace?.items, bizId]
  );

  const bizCategoryDefs = useMemo(
    () => (workspace?.catalogCategories || []).filter((c) => c.businessId === bizId),
    [workspace?.catalogCategories, bizId]
  );
  const getCategoryDefByName = (catName?: string | null) => {
    const key = String(catName || '').trim().toLowerCase();
    if (!key) return undefined;
    return bizCategoryDefs.find((c) => c.name.trim().toLowerCase() === key);
  };
  const getCustomSubsForCategory = (catName?: string | null): string[] => {
    return getCategoryDefByName(catName)?.subCategories || [];
  };
  const availableCategories = useMemo(() => {
    const seen = new Set<string>();
    const list: string[] = [];
    for (const c of UI_CATALOG_CATEGORIES) {
      seen.add(c.toLowerCase());
      list.push(c);
    }
    for (const def of bizCategoryDefs) {
      const k = def.name.trim().toLowerCase();
      if (k && !seen.has(k) && k !== 'labels') {
        seen.add(k);
        list.push(def.name);
      }
    }
    for (const itm of allItems) {
      const nm = String(itm.category || '').trim();
      const k = nm.toLowerCase();
      if (k && !seen.has(k) && k !== 'labels') {
        seen.add(k);
        list.push(nm);
      }
    }
    return list;
  }, [bizCategoryDefs, allItems]);

  const items = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = allItems
      .filter((i) => matchesCategoryAndSubCategory(i, categoryFilter, subCategoryFilter))
      .filter((i) => {
        if (customSubFilter === 'all') return true;
        return String(i.customSubCategory || '').trim().toLowerCase() === customSubFilter.toLowerCase();
      })
      .filter((i) => kindFilter === 'all' || (i.kind || 'service') === kindFilter)
      .filter((i) => statusFilter === 'all' || (i.status || 'active') === statusFilter)
      .filter((i) => {
        if (!q) return true;
        const subLbl = getLargeFormatSubCategoryLabel(getLargeFormatSubCategory(i));
        return `${i.name} ${i.code} ${i.unit} ${i.category || ''} ${subLbl} ${i.customSubCategory || ''}`
          .toLowerCase()
          .includes(q);
      });
    if (sortBy === 'price_desc') return [...list].sort((a, b) => b.unitPrice - a.unitPrice);
    if (sortBy === 'price_asc') return [...list].sort((a, b) => a.unitPrice - b.unitPrice);
    if (sortBy === 'margin_desc') {
      return [...list].sort((a, b) => {
        const ma = a.unitPrice > 0 ? (a.unitPrice - a.costPrice) / a.unitPrice : 0;
        const mb = b.unitPrice > 0 ? (b.unitPrice - b.costPrice) / b.unitPrice : 0;
        return mb - ma;
      });
    }
    return [...list].sort((a, b) => a.name.localeCompare(b.name));
  }, [allItems, search, categoryFilter, subCategoryFilter, customSubFilter, kindFilter, statusFilter, sortBy]);

  const activeCount = allItems.filter((i) => (i.status || 'active') === 'active').length;
  const serviceCount = allItems.filter((i) => (i.kind || 'service') === 'service').length;
  const productCount = allItems.length - serviceCount;
  const largeFormatCount = allItems.filter((i) => isLargeFormatCategory(i.category)).length;
  const avgPrice =
    allItems.length > 0 ? allItems.reduce((s, i) => s + Number(i.unitPrice || 0), 0) / allItems.length : 0;
  const avgMargin =
    allItems.length > 0
      ? allItems.reduce((s, i) => {
          const sell = Number(i.unitPrice || 0);
          const cost = Number(i.costPrice || 0);
          return s + (sell > 0 ? ((sell - cost) / sell) * 100 : 0);
        }, 0) / allItems.length
      : 0;

  async function addItem(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      const sell = Number(form.unitPrice || 0);
      const isLF = isLargeFormatCategory(form.category);
      const effectiveSub: LargeFormatSubCategory | undefined = isLF ? form.subCategory : undefined;
      const effectiveMat: LargeFormatMaterial = subCategoryToMaterial(effectiveSub);
      const lenNum = Number(form.length);
      const brdNum = Number(form.breadth);
      const hasDims = isLF && form.length.trim() !== '' && form.breadth.trim() !== '' && lenNum > 0 && brdNum > 0;
      const rates = isLF ? getBusinessSqftRates(effectiveMat, activeBusiness) : undefined;
      const designerPrice =
        isLF && form.designerUnitPrice.trim() !== '' ? Number(form.designerUnitPrice) : undefined;
      const cost =
        form.costPrice.trim() !== ''
          ? Number(form.costPrice)
          : Math.round(sell * (prodCostPct / 100) * 100) / 100;
      await api.createItem({
        businessId: bizId,
        name: form.name,
        code: form.code,
        category: form.category,
        ...(isLF && effectiveSub ? { subCategory: effectiveSub } : {}),
        ...(form.customSubCategory.trim() ? { customSubCategory: form.customSubCategory.trim() } : {}),
        kind: form.kind,
        unit: form.unit || (hasDims ? form.dimensionUnit : isLF ? 'sq.ft' : 'piece'),
        unitPrice: sell,
        ...(isLF
          ? {
              material: effectiveMat,
              ...(hasDims ? { length: lenNum, breadth: brdNum, dimensionUnit: form.dimensionUnit } : {}),
              ...(hasDims && rates
                ? { pricePerSqft: rates.nonDesignerRate, designerPricePerSqft: rates.designerRate }
                : {}),
              ...(designerPrice !== undefined ? { designerUnitPrice: designerPrice } : {}),
            }
          : {}),
        costPrice: cost,
        taxRate: Number(form.taxRate || 0),
        status: form.status,
      });
      setForm({
        name: '',
        code: '',
        category: 'General Printing',
        subCategory: 'banner',
        customSubCategory: '',
        material: 'banner',
        dimensionUnit: 'ft',
        length: '',
        breadth: '',
        kind: 'service',
        unit: 'piece',
        unitPrice: '',
        designerUnitPrice: '',
        costPrice: '',
        taxRate: '0',
        status: 'active',
      });
      setShowAdd(false);
      await refreshWorkspace();
      toast('Product/service added.');
    } catch (err) {
      toast((err as Error).message, 'error');
    } finally {
      setBusy(false);
    }
  }

  async function saveEdit(e: React.FormEvent) {
    e.preventDefault();
    if (!editing) return;
    setBusy(true);
    try {
      const isLF = isLargeFormatCategory(editing.category);
      const effectiveSub = isLF ? getLargeFormatSubCategory(editing) || 'banner' : undefined;
      const effectiveMat: LargeFormatMaterial = subCategoryToMaterial(effectiveSub);
      const hasDims = Boolean(isLF && editing.length && editing.breadth && editing.length > 0 && editing.breadth > 0);
      await api.updateItem(editing.id, {
        name: editing.name,
        code: editing.code,
        category: isLF ? LARGE_FORMAT_CATEGORY : editing.category || 'Others',
        subCategory: isLF ? effectiveSub : undefined,
        customSubCategory: editing.customSubCategory || '',
        kind: editing.kind || 'service',
        unit: editing.unit || (hasDims ? editing.dimensionUnit || 'ft' : isLF ? 'sq.ft' : 'piece'),
        unitPrice: Number(editing.unitPrice),
        ...(isLF
          ? {
              material: effectiveMat,
              length: editing.length ?? '',
              breadth: editing.breadth ?? '',
              dimensionUnit: editing.dimensionUnit || 'ft',
              pricePerSqft: editing.pricePerSqft,
              designerPricePerSqft: editing.designerPricePerSqft,
            }
          : {}),
        designerUnitPrice:
          isLF && editing.designerUnitPrice !== undefined && editing.designerUnitPrice !== null
            ? Number(editing.designerUnitPrice)
            : undefined,
        costPrice: Number(editing.costPrice),
        taxRate: Number(editing.taxRate || 0),
        status: editing.status || 'active',
      });
      setEditing(null);
      await refreshWorkspace();
      toast('Catalogue item updated.');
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
      await api.deleteItem(deleteTarget.id);
      setDeleteTarget(null);
      await refreshWorkspace();
      toast('Catalogue item removed.');
    } catch (err) {
      toast((err as Error).message, 'error');
    } finally {
      setBusy(false);
    }
  }

  async function handleBulkFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setBulkFileName(file.name);
    setBulkErrors([]);
    setBulkRows([]);
    setBulkTab('preview');
    try {
      const parsed = await parseCatalogExcelFile(file);
      setBulkRows(parsed.rows);
      setBulkErrors(parsed.errors);
    } catch (err) {
      setBulkErrors([(err as Error).message || 'Could not read the selected Excel file.']);
    }
  }

  function handleBulkCalculatePrices() {
    const { rows: nextRows, calculatedCount } = calculateBulkLargeFormatRows(bulkRows, activeBusiness);
    setBulkRows(nextRows);
    setBulkTab('calculate');
    if (calculatedCount > 0) {
      toast(`Calculated Non-Designer & Designer prices for ${calculatedCount} Large Format item${calculatedCount === 1 ? '' : 's'}.`);
    } else {
      toast('No Large Format rows with Length and Breadth found to calculate.', 'error');
    }
  }

  function updateBulkLargeFormatRow(
    rowNumber: number,
    patch: { subCategory?: LargeFormatSubCategory; material?: LargeFormatMaterial; dimensionUnit?: DimensionUnit }
  ) {
    setBulkRows((prev) =>
      prev.map((r) => {
        if (r.rowNumber !== rowNumber) return r;
        const subCategory = patch.subCategory ?? r.subCategory ?? (r.material === 'sav' ? 'sav' : 'banner');
        const material: LargeFormatMaterial = patch.subCategory
          ? subCategoryToMaterial(patch.subCategory)
          : patch.material ?? subCategoryToMaterial(subCategory);
        const dimensionUnit = patch.dimensionUnit ?? r.dimensionUnit ?? 'ft';
        if (r.length && r.breadth && r.length > 0 && r.breadth > 0) {
          const calc = calculateLargeFormatPricing({
            length: r.length,
            breadth: r.breadth,
            unit: dimensionUnit,
            material,
            business: activeBusiness,
          });
          return {
            ...r,
            subCategory,
            material,
            dimensionUnit,
            unit: dimensionUnit,
            areaSqft: calc.areaSqft,
            unitPrice: calc.nonDesignerPrice,
            designerUnitPrice: calc.designerPrice,
            pricePerSqft: calc.nonDesignerRate,
            designerPricePerSqft: calc.designerRate,
            priceCalculated: true,
          };
        }
        return { ...r, subCategory, material, dimensionUnit, unit: dimensionUnit };
      })
    );
  }

  const bulkLargeFormatRows = useMemo(
    () =>
      bulkRows.filter(
        (r) => isLargeFormatCategory(r.category) && r.length && r.breadth && r.length > 0 && r.breadth > 0
      ),
    [bulkRows]
  );
  const bulkUncalculatedCount = useMemo(
    () => bulkRows.filter((r) => r.unitPrice === null || r.unitPrice === undefined).length,
    [bulkRows]
  );

  async function runBulkImport() {
    if (bulkRows.length === 0) return;
    if (bulkUncalculatedCount > 0) {
      toast(
        `${bulkUncalculatedCount} Large Format row${bulkUncalculatedCount === 1 ? '' : 's'} need prices — click "Calculate Prices" first.`,
        'error'
      );
      setBulkTab('calculate');
      return;
    }
    setBulkBusy(true);
    try {
      const res = await api.bulkImportItems({
        businessId: bizId,
        mode: bulkMode,
        items: bulkRows.map((r) => ({
          code: r.code || undefined,
          name: r.name,
          category: r.category,
          ...(r.subCategory ? { subCategory: r.subCategory } : {}),
          kind: r.kind,
          unit: r.unit,
          unitPrice: Number(r.unitPrice ?? 0),
          designerUnitPrice: r.designerUnitPrice,
          pricePerSqft: r.pricePerSqft,
          designerPricePerSqft: r.designerPricePerSqft,
          material: r.subCategory ? subCategoryToMaterial(r.subCategory) : r.material,
          length: r.length,
          breadth: r.breadth,
          dimensionUnit: r.dimensionUnit,
          costPrice: r.costPrice,
          taxRate: r.taxRate,
          status: r.status,
        })),
      });
      await refreshWorkspace();
      setBulkOpen(false);
      setBulkRows([]);
      setBulkErrors([]);
      setBulkFileName('');
      setBulkTab('preview');
      const parts = [];
      if (res.created > 0) parts.push(`${res.created} created`);
      if (res.updated > 0) parts.push(`${res.updated} updated`);
      if (res.skipped > 0) parts.push(`${res.skipped} skipped`);
      toast(`Bulk import complete: ${parts.join(', ') || 'no changes'}.`);
    } catch (err) {
      toast((err as Error).message, 'error');
    } finally {
      setBulkBusy(false);
    }
  }

  const formIsLargeFormat = isLargeFormatCategory(form.category);
  const formLfCalc = useMemo(() => {
    if (!formIsLargeFormat) return null;
    const L = Number(form.length);
    const B = Number(form.breadth);
    if (form.length.trim() === '' || form.breadth.trim() === '' || L <= 0 || B <= 0) return null;
    return calculateLargeFormatPricing({
      length: L,
      breadth: B,
      unit: form.dimensionUnit,
      material: subCategoryToMaterial(form.subCategory),
      business: activeBusiness,
    });
  }, [formIsLargeFormat, form.length, form.breadth, form.dimensionUnit, form.subCategory, activeBusiness]);
  const editIsLargeFormat = editing ? isLargeFormatCategory(editing.category) : false;
  const editSubCategory: LargeFormatSubCategory = editing ? getLargeFormatSubCategory(editing) || 'banner' : 'banner';
  const editLfCalc = useMemo(() => {
    if (!editing || !editIsLargeFormat) return null;
    const L = Number(editing.length || 0);
    const B = Number(editing.breadth || 0);
    if (L <= 0 || B <= 0) return null;
    return calculateLargeFormatPricing({
      length: L,
      breadth: B,
      unit: editing.dimensionUnit || 'ft',
      material: subCategoryToMaterial(editSubCategory),
      business: activeBusiness,
    });
  }, [editing, editIsLargeFormat, editSubCategory, activeBusiness]);

  const calcSourceItems = useMemo(
    () => (calcScope === 'filtered' ? items : allItems),
    [calcScope, items, allItems]
  );

  const calcRates = useMemo(() => {
    const parseNonNeg = (raw: string, fallback: number) => {
      const n = Number(raw);
      return raw.trim() !== '' && Number.isFinite(n) && n >= 0 ? n : fallback;
    };
    const rawPct = Number(calcCostPct);
    return {
      flexyNonDesignerRate: parseNonNeg(calcFlexyStd, activeBusiness?.flexyPricePerSqft ?? 4),
      flexyDesignerRate: parseNonNeg(calcFlexyDes, activeBusiness?.flexyPricePerSqftDesigner ?? 3),
      savNonDesignerRate: parseNonNeg(calcSavStd, activeBusiness?.savPricePerSqft ?? 3.5),
      savDesignerRate: parseNonNeg(calcSavDes, activeBusiness?.savPricePerSqftDesigner ?? 2.6),
      productionCostPercent:
        calcCostPct.trim() !== '' && Number.isFinite(rawPct)
          ? Math.min(100, Math.max(0, rawPct))
          : (activeBusiness?.productionCostPercent ?? 74),
    };
  }, [calcFlexyStd, calcFlexyDes, calcSavStd, calcSavDes, calcCostPct, activeBusiness]);

  const calcPreview = useMemo(() => {
    if (!calcOpen) {
      return {
        rows: [],
        changedCount: 0,
        avgCost: 0,
        avgNonDesigner: 0,
        avgDesigner: 0,
        lfCount: 0,
        avgMargin: 0,
        avgDesignerMargin: 0,
      };
    }
    const rows = calcSourceItems.map((it) =>
      computeCatalogItemPricing(it, {
        ...calcRates,
        recalculateLargeFormatPrices: calcDoLfPrices,
        recalculateCost: calcDoCost,
        onlyMissingPrices: calcOnlyMissingPrices,
        onlyMissingCost: calcOnlyMissingCost,
      })
    );
    const changedCount = rows.filter((r) => r.changed).length;
    const avgCost = rows.length > 0 ? rows.reduce((s, r) => s + r.newCostPrice, 0) / rows.length : 0;
    const avgNonDesigner = rows.length > 0 ? rows.reduce((s, r) => s + r.newUnitPrice, 0) / rows.length : 0;
    const avgMargin = rows.length > 0 ? rows.reduce((s, r) => s + r.newMarginPercent, 0) / rows.length : 0;
    const lfWithDes = rows.filter((r) => r.isLargeFormat && r.newDesignerUnitPrice !== undefined);
    const avgDesigner =
      lfWithDes.length > 0
        ? lfWithDes.reduce((s, r) => s + (r.newDesignerUnitPrice ?? 0), 0) / lfWithDes.length
        : 0;
    const avgDesignerMargin =
      lfWithDes.length > 0
        ? lfWithDes.reduce((s, r) => s + (r.designerMarginPercent ?? 0), 0) / lfWithDes.length
        : 0;
    return {
      rows,
      changedCount,
      avgCost,
      avgNonDesigner,
      avgDesigner,
      lfCount: lfWithDes.length,
      avgMargin,
      avgDesignerMargin,
    };
  }, [calcOpen, calcSourceItems, calcRates, calcDoLfPrices, calcDoCost, calcOnlyMissingPrices, calcOnlyMissingCost]);

  async function applyPricingCalculation() {
    if (!isCeo || !bizId) return;
    setCalcBusy(true);
    try {
      const res = await api.recalculateItemsPricing({
        businessId: bizId,
        itemIds: calcScope === 'filtered' ? items.map((i) => i.id) : undefined,
        ...calcRates,
        recalculateLargeFormatPrices: calcDoLfPrices,
        recalculateCost: calcDoCost,
        onlyMissingPrices: calcOnlyMissingPrices,
        onlyMissingCost: calcOnlyMissingCost,
        updateBusinessDefaults: calcSaveDefaults,
      });
      await refreshWorkspace();
      setCalcOpen(false);
      toast(
        `Calculated & updated ${res.updatedCount} item${res.updatedCount === 1 ? '' : 's'}${res.businessUpdated ? ' and saved business defaults' : ''}.`
      );
    } catch (err) {
      toast((err as Error).message, 'error');
    } finally {
      setCalcBusy(false);
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Products &amp; Services</h1>
          <p className="text-sm text-muted-foreground">
            Internal catalogue pricing for quotations and invoices ({prodCostPct}% default cost ratio).
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {isCeo && (
            <>
              <button
                type="button"
                onClick={() => {
                  setNewCatName('');
                  setNewCatSubsInput('');
                  setRenamingCatId(null);
                  setCatModalOpen(true);
                }}
                className="inline-flex h-9 items-center gap-1.5 rounded-md border border-primary/35 bg-primary/8 px-3 text-xs font-semibold text-primary hover:bg-primary/15 cursor-pointer"
              >
                <FolderPlus className="size-3.5" />
                Categories &amp; Sub-categories
              </button>
              <button
                type="button"
                onClick={openPricingCalculator}
                className="inline-flex h-9 items-center gap-1.5 rounded-md border border-emerald-600/35 bg-emerald-500/10 px-3 text-xs font-semibold text-emerald-700 hover:bg-emerald-500/15 cursor-pointer"
              >
                <Calculator className="size-3.5" />
                Calculate Pricing
              </button>
            </>
          )}
          <button
            type="button"
            onClick={() => downloadCatalogTemplateXlsx(currency)}
            className="inline-flex h-9 items-center gap-1.5 rounded-md border border-border bg-card px-3 text-xs font-medium hover:bg-secondary cursor-pointer"
          >
            <FileSpreadsheet className="size-3.5" />
            Download Template (.xlsx)
          </button>
          <button
            type="button"
            onClick={() => {
              setBulkRows([]);
              setBulkErrors([]);
              setBulkFileName('');
              setBulkOpen(true);
            }}
            className="inline-flex h-9 items-center gap-1.5 rounded-md border border-border bg-card px-3 text-xs font-medium hover:bg-secondary cursor-pointer"
          >
            <Upload className="size-3.5" />
            Bulk Upload Excel
          </button>
          <button
            type="button"
            onClick={() =>
              exportCsv(
                `catalogue-${activeBusiness?.name || 'ggap'}.csv`,
                [
                  'SKU',
                  'Name',
                  'Category',
                  'Sub-Category',
                  'Kind',
                  'Unit',
                  'Cost Price',
                  'Non-Designer Price',
                  'Designer Price',
                  'Margin %',
                  'Tax %',
                  'Status',
                ],
                items.map((i) => {
                  const margin = i.unitPrice > 0 ? ((i.unitPrice - i.costPrice) / i.unitPrice) * 100 : 0;
                  const isLF = isLargeFormatCategory(i.category);
                  const subDisplay = [
                    isLF ? getLargeFormatSubCategoryLabel(getLargeFormatSubCategory(i)) : '',
                    i.customSubCategory || '',
                  ]
                    .filter(Boolean)
                    .join(' / ');
                  return [
                    i.code,
                    i.name,
                    i.category || 'Others',
                    subDisplay,
                    i.kind || 'service',
                    i.unit,
                    i.costPrice,
                    i.unitPrice,
                    isLF && i.designerUnitPrice !== undefined ? i.designerUnitPrice : '',
                    margin.toFixed(1),
                    i.taxRate || 0,
                    i.status || 'active',
                  ];
                })
              )
            }
            className="inline-flex h-9 items-center gap-1.5 rounded-md border border-border bg-card px-3 text-xs font-medium hover:bg-secondary cursor-pointer"
          >
            <Download className="size-3.5" />
            Export CSV
          </button>
          <button
            type="button"
            onClick={() => navigate('/sales/sample-prices/new')}
            className="inline-flex h-9 items-center gap-1.5 rounded-md border border-primary/35 bg-primary/10 px-3 text-xs font-semibold text-primary hover:bg-primary/15 cursor-pointer"
          >
            <Send className="size-3.5" />
            Send Sample Prices
          </button>
          <button
            type="button"
            onClick={() => setShowAdd((v) => !v)}
            className="inline-flex h-9 items-center gap-1.5 rounded-md bg-primary px-4 text-xs font-medium text-primary-foreground cursor-pointer"
          >
            <Plus className="size-3.5" />
            {showAdd ? 'Close form' : 'New product / service'}
          </button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border border-border bg-card p-4">
          <div className="text-xs font-medium text-muted-foreground">Catalogue Items</div>
          <div className="mt-1 text-2xl font-semibold tabular-nums">{allItems.length}</div>
          <div className="mt-0.5 text-xs text-muted-foreground">
            {serviceCount} services · {productCount} products · {largeFormatCount} large format
          </div>
        </div>
        <div className="rounded-xl border border-border bg-card p-4">
          <div className="text-xs font-medium text-muted-foreground">Active Items</div>
          <div className="mt-1 text-2xl font-semibold tabular-nums">{activeCount}</div>
          <div className="mt-0.5 text-xs text-muted-foreground">
            {allItems.length - activeCount} inactive
          </div>
        </div>
        <div className="rounded-xl border border-border bg-card p-4">
          <div className="text-xs font-medium text-muted-foreground">Average Selling Price</div>
          <div className="mt-1 text-2xl font-semibold tabular-nums">{formatMoney(avgPrice, currency)}</div>
          <div className="mt-0.5 text-xs text-muted-foreground">Non-designer base rate</div>
        </div>
        <div className="rounded-xl border border-border bg-card p-4">
          <div className="text-xs font-medium text-muted-foreground">Average Gross Margin</div>
          <div className="mt-1 text-2xl font-semibold tabular-nums text-emerald-700">
            {avgMargin.toFixed(1)}%
          </div>
          <div className="mt-0.5 text-xs text-muted-foreground">Default cost ratio: {prodCostPct}%</div>
        </div>
      </div>

      {/* Printing Press Large-Format Sq.ft Banner */}
      {activeBusiness?.industry === 'printing_press' && (
        <div className="rounded-xl border border-primary/20 bg-primary/5 px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2 font-semibold text-foreground">
            <Calculator className="size-4 text-primary" />
            Large Format Printing &amp; Labels — Default Sq.ft Reference (Labels always use SAV rates)
          </div>
          <div className="flex flex-wrap gap-4 tabular-nums text-muted-foreground">
            <span>
              Flexy Non-Designer: <strong className="text-foreground">{formatMoney(activeBusiness.flexyPricePerSqft ?? 4, currency)}/sq.ft</strong>
            </span>
            <span>
              Flexy Designer: <strong className="text-foreground">{formatMoney(activeBusiness.flexyPricePerSqftDesigner ?? 3, currency)}/sq.ft</strong>
            </span>
            <span>
              SAV Non-Designer: <strong className="text-foreground">{formatMoney(activeBusiness.savPricePerSqft ?? 3.5, currency)}/sq.ft</strong>
            </span>
            <span>
              SAV Designer: <strong className="text-foreground">{formatMoney(activeBusiness.savPricePerSqftDesigner ?? 2.6, currency)}/sq.ft</strong>
            </span>
          </div>
        </div>
      )}

      {showAdd && (
        <form onSubmit={addItem} className="rounded-xl border border-border bg-card p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold">Add product or service</h2>
            <button type="button" onClick={() => setShowAdd(false)} className="text-xs text-muted-foreground hover:underline cursor-pointer">
              Cancel
            </button>
          </div>
          <div className="grid gap-3 sm:grid-cols-4">
            <input
              required
              placeholder={
                formIsLargeFormat
                  ? form.subCategory === 'labels'
                    ? 'Item name (e.g. Product Label Sticker 3 x 2 in) *'
                    : form.subCategory === 'sav'
                      ? 'Item name (e.g. SAV Sticker 24 x 36 in) *'
                      : 'Item name (e.g. Flexy Banner 5 x 3 ft) *'
                  : 'Item name *'
              }
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              className="h-10 rounded-md border border-input bg-background px-3 text-sm sm:col-span-2"
            />
              <select
                value={form.category}
                onChange={(e) => {
                  const nextCat = e.target.value as CatalogCategory;
                  const nextIsLF = isLargeFormatCategory(nextCat);
                  setForm((prev) =>
                    applyAddFormCalc({
                      ...prev,
                      category: nextCat,
                      customSubCategory: '',
                      material: nextIsLF ? subCategoryToMaterial(prev.subCategory) : prev.material,
                      unit: nextIsLF ? prev.dimensionUnit : prev.unit === 'ft' || prev.unit === 'inches' || prev.unit === 'sq.ft' ? 'piece' : prev.unit,
                      designerUnitPrice: nextIsLF ? prev.designerUnitPrice : '',
                      length: nextIsLF ? prev.length : '',
                      breadth: nextIsLF ? prev.breadth : '',
                    })
                  );
                }}
                className="h-10 rounded-md border border-input bg-background px-3 text-sm"
              >
                {availableCategories.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
              <select
                value={form.kind}
                onChange={(e) => setForm({ ...form, kind: e.target.value as 'service' | 'product' })}
                className="h-10 rounded-md border border-input bg-background px-3 text-sm"
              >
                <option value="service">Service</option>
                <option value="product">Product</option>
              </select>
            </div>

          {(getCustomSubsForCategory(form.category).length > 0 || isCeo) && (
            <div className="flex flex-wrap items-center gap-2 text-xs">
              {getCustomSubsForCategory(form.category).length > 0 && (
                <label className="flex items-center gap-2">
                  <span className="font-medium text-muted-foreground whitespace-nowrap">Sub-category:</span>
                  <select
                    value={form.customSubCategory}
                    onChange={(e) => setForm({ ...form, customSubCategory: e.target.value })}
                    className="h-9 rounded-md border border-input bg-background px-3 text-xs"
                  >
                    <option value="">None / General</option>
                    {getCustomSubsForCategory(form.category).map((sc) => (
                      <option key={sc} value={sc}>
                        {sc}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              {isCeo && (
                <button
                  type="button"
                  onClick={() => setCatModalOpen(true)}
                  className="inline-flex h-8 items-center gap-1 rounded-md border border-dashed border-primary/45 px-2.5 text-[11px] font-medium text-primary hover:bg-primary/5 cursor-pointer"
                >
                  <Plus className="size-3" />
                  Add / manage categories &amp; sub-categories
                </button>
              )}
            </div>
          )}

          {formIsLargeFormat && (
            <div className="rounded-lg border border-primary/30 bg-primary/5 p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="inline-flex items-center gap-1.5 font-semibold text-foreground">
                  <Calculator className="size-3.5 text-primary" />
                  Large Format Sub-Category &amp; Size Calculator
                </span>
                <span className="text-muted-foreground">
                  {form.dimensionUnit === 'inches'
                    ? 'Formula: (L × B ÷ 144) × sq.ft rate'
                    : 'Formula: (L × B) × sq.ft rate'}
                </span>
              </div>
              <div className="grid gap-3 sm:grid-cols-4">
                <label className="space-y-1 text-xs">
                  <span className="font-medium text-muted-foreground">Sub-Category</span>
                  <select
                    value={form.subCategory}
                    onChange={(e) => {
                      const nextSub = e.target.value as LargeFormatSubCategory;
                      setForm((prev) =>
                        applyAddFormCalc({
                          ...prev,
                          subCategory: nextSub,
                          material: subCategoryToMaterial(nextSub),
                        })
                      );
                    }}
                    className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
                  >
                    {LARGE_FORMAT_SUBCATEGORIES.map((sc) => {
                      const rates = getBusinessSqftRates(sc.material, activeBusiness);
                      return (
                        <option key={sc.value} value={sc.value}>
                          {sc.label} ({formatMoney(rates.nonDesignerRate, currency)} / {formatMoney(rates.designerRate, currency)})
                        </option>
                      );
                    })}
                  </select>
                </label>
                <label className="space-y-1 text-xs">
                  <span className="font-medium text-muted-foreground">Size Unit</span>
                  <select
                    value={form.dimensionUnit}
                    onChange={(e) => {
                      const nextUnit = e.target.value as DimensionUnit;
                      setForm((prev) =>
                        applyAddFormCalc({ ...prev, dimensionUnit: nextUnit, unit: nextUnit })
                      );
                    }}
                    className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
                  >
                    <option value="ft">Feet (ft)</option>
                    <option value="inches">Inches (in)</option>
                  </select>
                </label>
                <label className="space-y-1 text-xs">
                  <span className="font-medium text-muted-foreground">
                    Length (L) in {form.dimensionUnit}
                  </span>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    placeholder={form.dimensionUnit === 'inches' ? 'e.g. 24' : 'e.g. 5'}
                    value={form.length}
                    onChange={(e) =>
                      setForm((prev) => applyAddFormCalc({ ...prev, length: e.target.value }))
                    }
                    className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm tabular-nums"
                  />
                </label>
                <label className="space-y-1 text-xs">
                  <span className="font-medium text-muted-foreground">
                    Breadth (B) in {form.dimensionUnit}
                  </span>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    placeholder={form.dimensionUnit === 'inches' ? 'e.g. 36' : 'e.g. 3'}
                    value={form.breadth}
                    onChange={(e) =>
                      setForm((prev) => applyAddFormCalc({ ...prev, breadth: e.target.value }))
                    }
                    className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm tabular-nums"
                  />
                </label>
              </div>
              {formLfCalc ? (
                <div className="grid gap-2 sm:grid-cols-3 rounded-md border border-primary/20 bg-background px-3 py-2.5 text-xs tabular-nums">
                  <div>
                    <div className="text-muted-foreground">Calculated Area</div>
                    <div className="text-sm font-semibold">{formLfCalc.areaSqft} sq.ft</div>
                    <div className="text-[11px] text-muted-foreground">
                      {form.dimensionUnit === 'inches'
                        ? `(${form.length} × ${form.breadth}) ÷ 144`
                        : `${form.length} × ${form.breadth} ft`}
                    </div>
                  </div>
                  <div>
                    <div className="text-muted-foreground">
                      Non-Designer Price ({formatMoney(formLfCalc.nonDesignerRate, currency)}/sq.ft)
                    </div>
                    <div className="text-sm font-semibold text-foreground">
                      {formatMoney(formLfCalc.nonDesignerPrice, currency)}
                    </div>
                  </div>
                  <div>
                    <div className="text-muted-foreground">
                      Designer Price ({formatMoney(formLfCalc.designerRate, currency)}/sq.ft)
                    </div>
                    <div className="text-sm font-semibold text-primary">
                      {formatMoney(formLfCalc.designerPrice, currency)}
                    </div>
                  </div>
                </div>
              ) : (
                <p className="text-[11px] text-muted-foreground">
                  Sub-category: <strong>{getLargeFormatSubCategoryLabel(form.subCategory)}</strong> (uses{' '}
                  <strong>{subCategoryToMaterial(form.subCategory) === 'sav' ? 'SAV / Sticker' : 'Banner / Flexy'}</strong> sq.ft rates). Enter Length and Breadth to auto-calculate, or enter prices manually below.
                </p>
              )}
            </div>
          )}

          <div className="grid gap-3 sm:grid-cols-4">
            <input
              placeholder="SKU / Code (auto if blank)"
              value={form.code}
              onChange={(e) => setForm({ ...form, code: e.target.value })}
              className="h-10 rounded-md border border-input bg-background px-3 text-sm font-mono"
            />
            <input
              placeholder={formIsLargeFormat ? 'Unit (ft, inches, sq.ft)' : 'Unit (piece, book, pack)'}
              value={form.unit}
              onChange={(e) => setForm({ ...form, unit: e.target.value })}
              className="h-10 rounded-md border border-input bg-background px-3 text-sm"
            />
            <input
              required
              type="number"
              step="0.01"
              min="0"
              placeholder={
                formIsLargeFormat
                  ? formLfCalc
                    ? `Non-Designer Price (${currency}) *`
                    : `Non-Designer Price / sq.ft (${currency}) *`
                  : `Selling price (${currency}) *`
              }
              value={form.unitPrice}
              onChange={(e) => setForm({ ...form, unitPrice: e.target.value })}
              className="h-10 rounded-md border border-input bg-background px-3 text-sm tabular-nums"
            />
            {formIsLargeFormat ? (
              <input
                type="number"
                step="0.01"
                min="0"
                placeholder={
                  formLfCalc
                    ? `Designer Price (${currency})`
                    : `Designer Price / sq.ft (${currency})`
                }
                value={form.designerUnitPrice}
                onChange={(e) => setForm({ ...form, designerUnitPrice: e.target.value })}
                className="h-10 rounded-md border border-primary/50 bg-primary/5 px-3 text-sm tabular-nums"
              />
            ) : (
              <input
                type="number"
                step="0.01"
                min="0"
                placeholder={`Cost price (auto ${prodCostPct}%)`}
                value={form.costPrice}
                onChange={(e) => setForm({ ...form, costPrice: e.target.value })}
                className="h-10 rounded-md border border-input bg-background px-3 text-sm tabular-nums"
              />
            )}
            {formIsLargeFormat && (
              <input
                type="number"
                step="0.01"
                min="0"
                placeholder={`Cost price (auto ${prodCostPct}%)`}
                value={form.costPrice}
                onChange={(e) => setForm({ ...form, costPrice: e.target.value })}
                className="h-10 rounded-md border border-input bg-background px-3 text-sm tabular-nums"
              />
            )}
            <input
              type="number"
              step="0.1"
              min="0"
              placeholder="Tax % (default 0)"
              value={form.taxRate}
              onChange={(e) => setForm({ ...form, taxRate: e.target.value })}
              className="h-10 rounded-md border border-input bg-background px-3 text-sm tabular-nums"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setShowAdd(false)} className="h-9 rounded-md border border-border px-4 text-xs font-medium cursor-pointer">
              Cancel
            </button>
            <button type="submit" disabled={busy} className="h-9 rounded-md bg-primary px-5 text-xs font-medium text-primary-foreground cursor-pointer">
              Add to catalogue
            </button>
          </div>
        </form>
      )}

      {editing && (
        <form onSubmit={saveEdit} className="rounded-xl border border-primary/30 bg-primary/5 p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold">Edit item: {editing.name}</h2>
            <button type="button" onClick={() => setEditing(null)} className="text-xs text-muted-foreground underline cursor-pointer">
              Cancel
            </button>
          </div>
          <div className="grid gap-3 sm:grid-cols-4">
            <input
              required
              value={editing.name}
              onChange={(e) => setEditing({ ...editing, name: e.target.value })}
              placeholder="Item name"
              className="h-10 rounded-md border border-input bg-background px-3 text-sm sm:col-span-2"
            />
            <select
              value={getDisplayCatalogCategory(editing.category)}
              onChange={(e) => {
                const nextCat = e.target.value as CatalogCategory;
                const nextIsLF = isLargeFormatCategory(nextCat);
                const nextSub = nextIsLF ? getLargeFormatSubCategory(editing) || 'banner' : undefined;
                setEditing(
                  applyEditFormCalc({
                    ...editing,
                    category: nextCat,
                    subCategory: nextSub,
                    customSubCategory: '',
                    unit: nextIsLF ? editing.dimensionUnit || 'ft' : editing.unit === 'sq.ft' || editing.unit === 'ft' || editing.unit === 'inches' ? 'piece' : editing.unit,
                    material: nextIsLF ? subCategoryToMaterial(nextSub) : undefined,
                    length: nextIsLF ? editing.length : undefined,
                    breadth: nextIsLF ? editing.breadth : undefined,
                    dimensionUnit: nextIsLF ? editing.dimensionUnit || 'ft' : undefined,
                    designerUnitPrice: nextIsLF ? editing.designerUnitPrice : undefined,
                  })
                );
              }}
              className="h-10 rounded-md border border-input bg-background px-3 text-sm"
            >
              {availableCategories.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>
            <select
              value={editing.kind || 'service'}
              onChange={(e) => setEditing({ ...editing, kind: e.target.value as 'service' | 'product' })}
              className="h-10 rounded-md border border-input bg-background px-3 text-sm"
            >
              <option value="service">Service</option>
              <option value="product">Product</option>
            </select>
          </div>

          {(getCustomSubsForCategory(getDisplayCatalogCategory(editing.category)).length > 0 ||
            editing.customSubCategory) && (
            <label className="flex items-center gap-2 text-xs">
              <span className="font-medium text-muted-foreground whitespace-nowrap">Sub-category:</span>
              <select
                value={editing.customSubCategory || ''}
                onChange={(e) => setEditing({ ...editing, customSubCategory: e.target.value || undefined })}
                className="h-9 rounded-md border border-input bg-background px-3 text-xs"
              >
                <option value="">None / General</option>
                {getCustomSubsForCategory(getDisplayCatalogCategory(editing.category)).map((sc) => (
                  <option key={sc} value={sc}>
                    {sc}
                  </option>
                ))}
                {editing.customSubCategory &&
                  !getCustomSubsForCategory(getDisplayCatalogCategory(editing.category)).some(
                    (s) => s.toLowerCase() === editing.customSubCategory!.toLowerCase()
                  ) && (
                    <option value={editing.customSubCategory}>{editing.customSubCategory}</option>
                  )}
              </select>
            </label>
          )}

          {editIsLargeFormat && (
            <div className="rounded-lg border border-primary/25 bg-background p-3 space-y-2">
              <div className="grid gap-2 sm:grid-cols-4 text-xs">
                <select
                  value={editSubCategory}
                  onChange={(e) => {
                    const nextSub = e.target.value as LargeFormatSubCategory;
                    setEditing(
                      applyEditFormCalc({
                        ...editing,
                        category: LARGE_FORMAT_CATEGORY,
                        subCategory: nextSub,
                        material: subCategoryToMaterial(nextSub),
                      })
                    );
                  }}
                  aria-label="Large Format Sub-Category"
                  className="h-9 rounded-md border border-input bg-background px-2.5 text-xs"
                >
                  {LARGE_FORMAT_SUBCATEGORIES.map((sc) => (
                    <option key={sc.value} value={sc.value}>
                      {sc.label}
                    </option>
                  ))}
                </select>
                <select
                  value={editing.dimensionUnit || 'ft'}
                  onChange={(e) =>
                    setEditing(applyEditFormCalc({ ...editing, dimensionUnit: e.target.value as DimensionUnit }))
                  }
                  className="h-9 rounded-md border border-input bg-background px-2.5 text-xs"
                >
                  <option value="ft">Feet (ft)</option>
                  <option value="inches">Inches (in)</option>
                </select>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  placeholder={`Length (${editing.dimensionUnit || 'ft'})`}
                  value={editing.length ?? ''}
                  onChange={(e) =>
                    setEditing(
                      applyEditFormCalc({
                        ...editing,
                        length: e.target.value === '' ? undefined : Number(e.target.value),
                      })
                    )
                  }
                  className="h-9 rounded-md border border-input bg-background px-2.5 text-xs tabular-nums"
                />
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  placeholder={`Breadth (${editing.dimensionUnit || 'ft'})`}
                  value={editing.breadth ?? ''}
                  onChange={(e) =>
                    setEditing(
                      applyEditFormCalc({
                        ...editing,
                        breadth: e.target.value === '' ? undefined : Number(e.target.value),
                      })
                    )
                  }
                  className="h-9 rounded-md border border-input bg-background px-2.5 text-xs tabular-nums"
                />
              </div>
              {editLfCalc && (
                <div className="flex flex-wrap gap-4 text-[11px] tabular-nums text-muted-foreground">
                  <span>
                    Area: <strong className="text-foreground">{editLfCalc.areaSqft} sq.ft</strong>
                  </span>
                  <span>
                    Non-Designer: <strong className="text-foreground">{formatMoney(editLfCalc.nonDesignerPrice, currency)}</strong>
                  </span>
                  <span>
                    Designer: <strong className="text-primary">{formatMoney(editLfCalc.designerPrice, currency)}</strong>
                  </span>
                </div>
              )}
            </div>
          )}

          <div className="grid gap-3 sm:grid-cols-4">
            <input
              value={editing.code}
              onChange={(e) => setEditing({ ...editing, code: e.target.value })}
              placeholder="SKU / Code"
              className="h-10 rounded-md border border-input bg-background px-3 text-sm font-mono"
            />
            <input
              value={editing.unit}
              onChange={(e) => setEditing({ ...editing, unit: e.target.value })}
              placeholder="Unit"
              className="h-10 rounded-md border border-input bg-background px-3 text-sm"
            />
            <input
              required
              type="number"
              step="0.01"
              value={editing.unitPrice}
              onChange={(e) => setEditing({ ...editing, unitPrice: Number(e.target.value) })}
              placeholder={editIsLargeFormat ? 'Non-Designer Price' : 'Selling price'}
              className="h-10 rounded-md border border-input bg-background px-3 text-sm tabular-nums"
            />
            {editIsLargeFormat && (
              <input
                type="number"
                step="0.01"
                min="0"
                value={editing.designerUnitPrice ?? ''}
                onChange={(e) =>
                  setEditing({
                    ...editing,
                    designerUnitPrice: e.target.value === '' ? undefined : Number(e.target.value),
                  })
                }
                placeholder="Designer Price"
                className="h-10 rounded-md border border-primary/50 bg-background px-3 text-sm tabular-nums"
              />
            )}
            <input
              type="number"
              step="0.01"
              value={editing.costPrice}
              onChange={(e) => setEditing({ ...editing, costPrice: Number(e.target.value) })}
              placeholder="Cost price"
              className="h-10 rounded-md border border-input bg-background px-3 text-sm tabular-nums"
            />
            <select
              value={editing.status || 'active'}
              onChange={(e) => setEditing({ ...editing, status: e.target.value as 'active' | 'inactive' })}
              className="h-10 rounded-md border border-input bg-background px-3 text-sm"
            >
              <option value="active">Active</option>
              <option value="inactive">Inactive</option>
            </select>
          </div>
          <div className="flex justify-end">
            <button type="submit" disabled={busy} className="h-9 rounded-md bg-primary px-5 text-xs font-medium text-primary-foreground cursor-pointer">
              Save changes
            </button>
          </div>
        </form>
      )}

      <div className="flex flex-wrap items-center gap-3">
        <div className="relative w-full flex-1 sm:min-w-[220px]">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search SKU, name, category, or unit..."
            className="h-9 w-full rounded-md border border-input bg-card pl-9 pr-3 text-sm"
          />
        </div>
        <select
          value={categoryFilter}
          onChange={(e) => {
            const nextCat = e.target.value;
            setCategoryFilter(nextCat);
            setCustomSubFilter('all');
            if (nextCat !== 'all' && nextCat !== LARGE_FORMAT_CATEGORY) {
              setSubCategoryFilter('all');
            }
          }}
          className="h-9 rounded-md border border-input bg-card px-3 text-xs font-medium"
        >
          <option value="all">All categories</option>
          {availableCategories.map((cat) => (
            <option key={cat} value={cat}>
              {cat}
            </option>
          ))}
        </select>
        {(categoryFilter === 'all' || categoryFilter === LARGE_FORMAT_CATEGORY) && (
          <select
            value={subCategoryFilter}
            onChange={(e) => setSubCategoryFilter(e.target.value as 'all' | LargeFormatSubCategory)}
            aria-label="Filter by Large Format sub-category"
            className="h-9 rounded-md border border-input bg-card px-3 text-xs font-medium"
          >
            <option value="all">All Large Format sub-categories</option>
            {LARGE_FORMAT_SUBCATEGORIES.map((sc) => (
              <option key={sc.value} value={sc.value}>
                {sc.label}
              </option>
            ))}
          </select>
        )}
        {categoryFilter !== 'all' && getCustomSubsForCategory(categoryFilter).length > 0 && (
          <select
            value={customSubFilter}
            onChange={(e) => setCustomSubFilter(e.target.value)}
            aria-label="Filter by custom sub-category"
            className="h-9 rounded-md border border-input bg-card px-3 text-xs font-medium"
          >
            <option value="all">All {categoryFilter} sub-categories</option>
            {getCustomSubsForCategory(categoryFilter).map((sc) => (
              <option key={sc} value={sc}>
                {sc}
              </option>
            ))}
          </select>
        )}
        <select
          value={kindFilter}
          onChange={(e) => setKindFilter(e.target.value)}
          className="h-9 rounded-md border border-input bg-card px-3 text-xs font-medium"
        >
          <option value="all">All types</option>
          <option value="service">Services only</option>
          <option value="product">Products only</option>
        </select>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="h-9 rounded-md border border-input bg-card px-3 text-xs font-medium"
        >
          <option value="all">All statuses</option>
          <option value="active">Active</option>
          <option value="inactive">Inactive</option>
        </select>
        <select
          value={sortBy}
          onChange={(e) => setSortBy(e.target.value)}
          className="h-9 rounded-md border border-input bg-card px-3 text-xs font-medium"
        >
          <option value="name">Sort: Name (A–Z)</option>
          <option value="price_desc">Sort: Highest Price</option>
          <option value="price_asc">Sort: Lowest Price</option>
          <option value="margin_desc">Sort: Highest Margin %</option>
        </select>
      </div>

      {items.length === 0 ? (
        <EmptyState
          icon={Package}
          title="No catalogue items found"
          description="Add a product or service above, or bulk-upload an Excel file using the downloadable template."
          actionLabel="New product / service"
          onAction={() => setShowAdd(true)}
        />
      ) : (
        <div className="rounded-xl border border-border bg-card overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-muted/50 text-xs text-muted-foreground">
              <tr>
                <th className="px-4 py-3 text-left font-medium">SKU</th>
                <th className="px-4 py-3 text-left font-medium">Name</th>
                <th className="px-4 py-3 text-left font-medium">Category</th>
                <th className="px-4 py-3 text-left font-medium">Kind</th>
                <th className="px-4 py-3 text-left font-medium">Unit</th>
                <th className="px-4 py-3 text-right font-medium">Cost</th>
                <th className="px-4 py-3 text-right font-medium">Non-Designer</th>
                <th className="px-4 py-3 text-right font-medium">Designer</th>
                <th className="px-4 py-3 text-right font-medium">Margin</th>
                <th className="px-4 py-3 text-left font-medium">Status</th>
                <th className="px-4 py-3 text-right font-medium">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {items.map((item) => {
                const marginPct =
                  item.unitPrice > 0 ? ((item.unitPrice - item.costPrice) / item.unitPrice) * 100 : 0;
                const isActive = (item.status || 'active') === 'active';
                const isLF = isLargeFormatCategory(item.category);
                const subCat = getLargeFormatSubCategory(item);
                const subLabel = getLargeFormatSubCategoryLabel(subCat);
                const hasDims = Boolean(isLF && item.length && item.breadth && item.length > 0 && item.breadth > 0);
                return (
                  <tr key={item.id} className="hover:bg-muted/30">
                    <td className="px-4 py-2.5 font-mono text-xs text-muted-foreground">{item.code}</td>
                    <td className="px-4 py-2.5 font-medium">
                      <div>{item.name}</div>
                      {hasDims && (
                        <div className="text-[11px] font-normal text-muted-foreground">
                          {item.length} × {item.breadth} {item.dimensionUnit || 'ft'} ·{' '}
                          {subLabel || (item.material === 'sav' ? 'SAV (Sticker)' : 'Banner (Flexy)')}
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-2.5 text-xs text-muted-foreground whitespace-nowrap">
                      <div className="inline-flex flex-wrap items-center gap-1">
                        <span
                          className={`inline-flex items-center rounded border px-1.5 py-0.5 text-[11px] font-medium ${
                            isLF
                              ? 'border-primary/30 bg-primary/10 text-primary'
                              : 'border-border bg-muted/40 text-muted-foreground'
                          }`}
                        >
                          {getDisplayCatalogCategory(item.category)}
                        </span>
                        {isLF && subLabel && (
                          <span className="inline-flex items-center rounded border border-border bg-background px-1.5 py-0.5 text-[10px] font-medium text-foreground">
                            {subLabel}
                          </span>
                        )}
                        {item.customSubCategory && (
                          <span className="inline-flex items-center rounded border border-primary/25 bg-primary/5 px-1.5 py-0.5 text-[10px] font-medium text-primary">
                            {item.customSubCategory}
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="px-4 py-2.5 text-xs capitalize text-muted-foreground">
                      {item.kind || 'service'}
                    </td>
                    <td className="px-4 py-2.5 text-xs text-muted-foreground">{item.unit}</td>
                    <td className="px-4 py-2.5 text-right tabular-nums text-muted-foreground">
                      {formatMoney(item.costPrice, currency)}
                    </td>
                    <td className="px-4 py-2.5 text-right font-semibold tabular-nums whitespace-nowrap">
                      {formatMoney(item.unitPrice, currency)}
                      {isLF && !hasDims && <span className="text-[11px] font-normal text-muted-foreground">/sq.ft</span>}
                    </td>
                    <td className="px-4 py-2.5 text-right tabular-nums whitespace-nowrap">
                      {isLF ? (
                        item.designerUnitPrice !== undefined && item.designerUnitPrice !== null ? (
                          <span className="font-semibold text-primary">
                            {formatMoney(item.designerUnitPrice, currency)}
                            {!hasDims && <span className="text-[11px] font-normal text-muted-foreground">/sq.ft</span>}
                          </span>
                        ) : (
                          <span className="text-xs text-muted-foreground">Same</span>
                        )
                      ) : (
                        <span className="text-xs text-muted-foreground">—</span>
                      )}
                    </td>
                    <td
                      className={`px-4 py-2.5 text-right text-xs font-semibold tabular-nums ${
                        marginPct >= 20
                          ? 'text-emerald-700'
                          : marginPct > 0
                            ? 'text-amber-700'
                            : 'text-destructive'
                      }`}
                    >
                      {marginPct.toFixed(1)}%
                    </td>
                    <td className="px-4 py-2.5 text-xs">
                      <StatusLabel
                        status={isActive ? 'active' : 'inactive'}
                        label={isActive ? 'Active' : 'Inactive'}
                      />
                    </td>
                    <td className="px-4 py-2.5 text-right whitespace-nowrap space-x-1.5">
                      <button
                        type="button"
                        onClick={() =>
                          setEditing({
                            ...item,
                            category: getDisplayCatalogCategory(item.category),
                            subCategory: getLargeFormatSubCategory(item) || undefined,
                          })
                        }
                        className="inline-flex items-center gap-1 rounded border border-border px-2 py-1 text-xs hover:bg-secondary cursor-pointer"
                      >
                        <Pencil className="size-3" />
                        Edit
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeleteTarget(item)}
                        aria-label={`Delete ${item.name}`}
                        className="inline-flex items-center rounded border border-destructive/30 px-2 py-1 text-xs text-destructive hover:bg-destructive/10 cursor-pointer"
                      >
                        <Trash2 className="size-3" />
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* Bulk Upload Excel Modal */}
      {bulkOpen && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
          onClick={() => !bulkBusy && setBulkOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-3xl max-h-[88vh] overflow-y-auto rounded-xl border border-border bg-card p-6 space-y-4 shadow-xl"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="text-lg font-semibold">Bulk Upload Products &amp; Services</h2>
                <p className="text-xs text-muted-foreground mt-0.5">
                  Upload an Excel (.xlsx / .xls) or CSV file matching the system template.
                </p>
              </div>
              <button
                type="button"
                onClick={() => !bulkBusy && setBulkOpen(false)}
                className="rounded p-1 text-muted-foreground hover:bg-secondary cursor-pointer"
              >
                <X className="size-4" />
              </button>
            </div>

            <div className="rounded-lg border border-border bg-muted/30 p-4 flex flex-wrap items-center justify-between gap-3">
              <div className="text-xs text-muted-foreground space-y-0.5">
                <div className="font-medium text-foreground">Need the expected column layout?</div>
                <div>
                  Valid categories: {UI_CATALOG_CATEGORIES.join(' · ')}. Large Format sub-categories:{' '}
                  <strong>Labels</strong>, <strong>Banner (Flexy)</strong>, <strong>SAV (Sticker)</strong>.
                </div>
              </div>
              <button
                type="button"
                onClick={() => downloadCatalogTemplateXlsx(currency)}
                className="inline-flex h-8 items-center gap-1.5 rounded-md border border-border bg-background px-3 text-xs font-medium hover:bg-secondary cursor-pointer shrink-0"
              >
                <FileSpreadsheet className="size-3.5 text-primary" />
                Download Template (.xlsx)
              </button>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <label className="space-y-1 text-xs">
                <span className="font-medium text-foreground">Select Excel or CSV file</span>
                <input
                  type="file"
                  accept=".xlsx,.xls,.csv"
                  onChange={(e) => void handleBulkFileChange(e)}
                  className="block w-full rounded-md border border-input bg-background px-3 py-2 text-xs file:mr-3 file:rounded file:border-0 file:bg-primary/10 file:px-2.5 file:py-1 file:text-xs file:font-medium file:text-primary"
                />
                {bulkFileName && (
                  <span className="block text-[11px] text-muted-foreground">Loaded: {bulkFileName}</span>
                )}
              </label>
              <label className="space-y-1 text-xs">
                <span className="font-medium text-foreground">If SKU or Name already exists</span>
                <select
                  value={bulkMode}
                  onChange={(e) => setBulkMode(e.target.value as 'skip' | 'update')}
                  className="h-9 w-full rounded-md border border-input bg-background px-3 text-xs"
                >
                  <option value="skip">Skip existing items</option>
                  <option value="update">Update existing items</option>
                </select>
              </label>
            </div>

            {bulkErrors.length > 0 && (
              <div className="rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-xs space-y-1">
                <div className="font-semibold text-amber-800 dark:text-amber-300">
                  {bulkErrors.length} row issue{bulkErrors.length === 1 ? '' : 's'} detected:
                </div>
                <ul className="list-disc pl-4 space-y-0.5 text-amber-800/90 dark:text-amber-200 max-h-28 overflow-y-auto">
                  {bulkErrors.slice(0, 10).map((err, i) => (
                    <li key={i}>{err}</li>
                  ))}
                  {bulkErrors.length > 10 && <li>...and {bulkErrors.length - 10} more</li>}
                </ul>
              </div>
            )}

            {bulkRows.length > 0 && (
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-2">
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setBulkTab('preview')}
                      className={`h-8 rounded-md px-3 text-xs font-medium cursor-pointer ${
                        bulkTab === 'preview'
                          ? 'bg-secondary text-foreground'
                          : 'text-muted-foreground hover:text-foreground'
                      }`}
                    >
                      All rows ({bulkRows.length})
                    </button>
                    <button
                      type="button"
                      onClick={handleBulkCalculatePrices}
                      className={`inline-flex h-8 items-center gap-1.5 rounded-md px-3 text-xs font-medium cursor-pointer ${
                        bulkTab === 'calculate'
                          ? 'bg-primary text-primary-foreground'
                          : bulkUncalculatedCount > 0
                            ? 'bg-primary/15 text-primary ring-1 ring-primary/40 hover:bg-primary/25'
                            : 'border border-border bg-background text-foreground hover:bg-secondary'
                      }`}
                    >
                      <Calculator className="size-3.5" />
                      Calculate Prices
                      {bulkLargeFormatRows.length > 0 && ` (${bulkLargeFormatRows.length} LF)`}
                    </button>
                  </div>
                  {bulkUncalculatedCount > 0 && (
                    <span className="text-[11px] font-medium text-amber-700 dark:text-amber-300">
                      {bulkUncalculatedCount} row{bulkUncalculatedCount === 1 ? '' : 's'} awaiting price calculation
                    </span>
                  )}
                </div>

                {bulkTab === 'calculate' && (
                  <div className="rounded-lg border border-primary/25 bg-primary/5 px-3 py-2 text-[11px] text-muted-foreground flex flex-wrap items-center justify-between gap-2">
                    <span>
                      Using business sq.ft rates — <strong>Banner:</strong>{' '}
                      {formatMoney(activeBusiness?.flexyPricePerSqft ?? 4, currency)} (Non-Designer) /{' '}
                      {formatMoney(activeBusiness?.flexyPricePerSqftDesigner ?? 3, currency)} (Designer) ·{' '}
                      <strong>SAV:</strong> {formatMoney(activeBusiness?.savPricePerSqft ?? 3.5, currency)} /{' '}
                      {formatMoney(activeBusiness?.savPricePerSqftDesigner ?? 2.6, currency)}.
                    </span>
                    <span>ft: L × B × rate · inches: (L × B ÷ 144) × rate</span>
                  </div>
                )}

                <div className="rounded-lg border border-border overflow-x-auto max-h-72 overflow-y-auto">
                  <table className="w-full text-xs">
                    <thead className="bg-muted/50 text-muted-foreground sticky top-0">
                      <tr>
                        <th className="px-2.5 py-2 text-left font-medium">Name</th>
                        <th className="px-2.5 py-2 text-left font-medium">Category</th>
                        <th className="px-2.5 py-2 text-left font-medium">Sub-Category</th>
                        <th className="px-2.5 py-2 text-left font-medium">Size (L × B)</th>
                        <th className="px-2.5 py-2 text-right font-medium">Area</th>
                        <th className="px-2.5 py-2 text-right font-medium">Non-Designer</th>
                        <th className="px-2.5 py-2 text-right font-medium">Designer</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border">
                      {(bulkTab === 'calculate' ? bulkLargeFormatRows : bulkRows).slice(0, 50).map((r) => {
                        const isLF = isLargeFormatCategory(r.category);
                        const hasDims = Boolean(isLF && r.length && r.breadth && r.length > 0 && r.breadth > 0);
                        return (
                          <tr key={r.rowNumber}>
                            <td className="px-2.5 py-1.5 font-medium">
                              <div>{r.name}</div>
                              {r.code && (
                                <span className="font-mono text-[10px] text-muted-foreground">{r.code}</span>
                              )}
                            </td>
                            <td className="px-2.5 py-1.5 whitespace-nowrap">{getDisplayCatalogCategory(r.category)}</td>
                            <td className="px-2.5 py-1.5">
                              {isLF ? (
                                <select
                                  value={r.subCategory || (r.material === 'sav' ? 'sav' : 'banner')}
                                  onChange={(e) =>
                                    updateBulkLargeFormatRow(r.rowNumber, {
                                      subCategory: e.target.value as LargeFormatSubCategory,
                                    })
                                  }
                                  className="h-7 rounded border border-input bg-background px-1.5 text-[11px]"
                                >
                                  {LARGE_FORMAT_SUBCATEGORIES.map((sc) => (
                                    <option key={sc.value} value={sc.value}>
                                      {sc.label}
                                    </option>
                                  ))}
                                </select>
                              ) : (
                                <span className="text-muted-foreground">—</span>
                              )}
                            </td>
                            <td className="px-2.5 py-1.5 whitespace-nowrap">
                              {hasDims ? (
                                <div className="inline-flex items-center gap-1 tabular-nums">
                                  <span>
                                    {r.length} × {r.breadth}
                                  </span>
                                  <select
                                    value={r.dimensionUnit || 'ft'}
                                    onChange={(e) =>
                                      updateBulkLargeFormatRow(r.rowNumber, {
                                        dimensionUnit: e.target.value as DimensionUnit,
                                      })
                                    }
                                    className="h-6 rounded border border-input bg-background px-1 text-[10px]"
                                  >
                                    <option value="ft">ft</option>
                                    <option value="inches">in</option>
                                  </select>
                                </div>
                              ) : (
                                <span className="text-muted-foreground">{r.unit}</span>
                              )}
                            </td>
                            <td className="px-2.5 py-1.5 text-right tabular-nums text-muted-foreground">
                              {r.areaSqft !== undefined ? `${r.areaSqft} sq.ft` : '—'}
                            </td>
                            <td className="px-2.5 py-1.5 text-right tabular-nums font-medium">
                              {r.unitPrice !== null ? (
                                formatMoney(r.unitPrice, currency)
                              ) : (
                                <span className="text-amber-700 dark:text-amber-300">Click Calculate</span>
                              )}
                            </td>
                            <td className="px-2.5 py-1.5 text-right tabular-nums text-primary font-medium">
                              {isLF ? (
                                r.designerUnitPrice !== undefined ? (
                                  formatMoney(r.designerUnitPrice, currency)
                                ) : r.unitPrice === null ? (
                                  <span className="text-amber-700 dark:text-amber-300">Pending</span>
                                ) : (
                                  'Same'
                                )
                              ) : (
                                <span className="text-muted-foreground font-normal">—</span>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                      {bulkTab === 'calculate' && bulkLargeFormatRows.length === 0 && (
                        <tr>
                          <td colSpan={7} className="px-3 py-6 text-center text-muted-foreground">
                            No Large Format rows with Length and Breadth found in this file.
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
                {(bulkTab === 'calculate' ? bulkLargeFormatRows.length : bulkRows.length) > 50 && (
                  <p className="text-[11px] text-muted-foreground">
                    Showing first 50 rows. All {bulkRows.length} rows will be imported.
                  </p>
                )}
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-border">
              <div className="text-[11px] text-muted-foreground">
                {bulkLargeFormatRows.length > 0 && bulkUncalculatedCount > 0
                  ? 'Click "Calculate Prices" above to compute Designer & Non-Designer prices before importing.'
                  : ''}
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  disabled={bulkBusy}
                  onClick={() => setBulkOpen(false)}
                  className="h-9 rounded-md border border-border px-4 text-xs font-medium cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={bulkBusy || bulkRows.length === 0 || bulkUncalculatedCount > 0}
                  onClick={() => void runBulkImport()}
                  className="h-9 rounded-md bg-primary px-5 text-xs font-medium text-primary-foreground disabled:opacity-50 cursor-pointer"
                >
                  {bulkBusy ? 'Importing...' : `Import ${bulkRows.length} item${bulkRows.length === 1 ? '' : 's'}`}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* CEO / Administrator Manage Categories & Sub-Categories Modal */}
      {isCeo && catModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
          onClick={() => !catBusy && setCatModalOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-2xl max-h-[88vh] overflow-y-auto rounded-xl border border-border bg-card p-6 space-y-5 shadow-xl"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="text-lg font-semibold flex items-center gap-2">
                  <FolderPlus className="size-5 text-primary" />
                  Manage Categories &amp; Sub-Categories
                </h2>
                <p className="text-xs text-muted-foreground mt-0.5">
                  CEO / Administrator only. Add new categories or add sub-categories under any built-in or custom category.
                </p>
              </div>
              <button
                type="button"
                disabled={catBusy}
                onClick={() => setCatModalOpen(false)}
                className="rounded-md p-1.5 text-muted-foreground hover:bg-secondary cursor-pointer"
              >
                <X className="size-4" />
              </button>
            </div>

            {/* Add New Category Form */}
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                const name = newCatName.trim();
                if (!name) return;
                const subCategories = newCatSubsInput
                  .split(',')
                  .map((s) => s.trim())
                  .filter(Boolean);
                setCatBusy(true);
                try {
                  await api.createCatalogCategory({ businessId: bizId, name, subCategories });
                  setNewCatName('');
                  setNewCatSubsInput('');
                  await refreshWorkspace();
                  toast(`Category "${name}" added.`);
                } catch (err) {
                  toast((err as Error).message, 'error');
                } finally {
                  setCatBusy(false);
                }
              }}
              className="rounded-lg border border-primary/25 bg-primary/5 p-4 space-y-3"
            >
              <div className="text-xs font-semibold text-foreground">Add New Category</div>
              <div className="grid gap-2.5 sm:grid-cols-2">
                <input
                  required
                  value={newCatName}
                  onChange={(e) => setNewCatName(e.target.value)}
                  placeholder="Category name (e.g. Graphic Design)"
                  className="h-9 rounded-md border border-input bg-background px-3 text-xs"
                />
                <input
                  value={newCatSubsInput}
                  onChange={(e) => setNewCatSubsInput(e.target.value)}
                  placeholder="Sub-categories, comma-separated (optional)"
                  className="h-9 rounded-md border border-input bg-background px-3 text-xs"
                />
              </div>
              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={catBusy || !newCatName.trim()}
                  className="inline-flex h-8 items-center gap-1.5 rounded-md bg-primary px-4 text-xs font-semibold text-primary-foreground disabled:opacity-50 cursor-pointer"
                >
                  <Plus className="size-3.5" />
                  {catBusy ? 'Adding...' : 'Add Category'}
                </button>
              </div>
            </form>

            {/* All Categories (Built-in + Custom) */}
            <div className="space-y-3">
              <div className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                Categories &amp; Sub-Categories ({availableCategories.length})
              </div>
              <div className="space-y-2.5">
                {availableCategories.map((catName) => {
                  const isBuiltIn = UI_CATALOG_CATEGORIES.some(
                    (c) => c.toLowerCase() === catName.toLowerCase()
                  );
                  const def = getCategoryDefByName(catName);
                  const subs = def?.subCategories || [];
                  const itemCount = allItems.filter(
                    (i) => (isBuiltIn && catName === LARGE_FORMAT_CATEGORY ? isLargeFormatCategory(i.category) : (i.category || 'Others').toLowerCase() === catName.toLowerCase())
                  ).length;
                  const draftVal = subDraftByCat[catName] || '';

                  return (
                    <div
                      key={catName}
                      className="rounded-lg border border-border bg-background p-3.5 space-y-2.5"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          {def && renamingCatId === def.id ? (
                            <form
                              onSubmit={async (e) => {
                                e.preventDefault();
                                const next = renameCatValue.trim();
                                if (!next) return;
                                setCatBusy(true);
                                try {
                                  await api.updateCatalogCategory(def.id, { name: next });
                                  setRenamingCatId(null);
                                  await refreshWorkspace();
                                  toast(`Category renamed to "${next}".`);
                                } catch (err) {
                                  toast((err as Error).message, 'error');
                                } finally {
                                  setCatBusy(false);
                                }
                              }}
                              className="flex items-center gap-1.5"
                            >
                              <input
                                autoFocus
                                value={renameCatValue}
                                onChange={(e) => setRenameCatValue(e.target.value)}
                                className="h-7 rounded border border-input bg-card px-2 text-xs font-semibold"
                              />
                              <button
                                type="submit"
                                disabled={catBusy}
                                className="h-7 rounded bg-primary px-2.5 text-[11px] font-semibold text-primary-foreground cursor-pointer"
                              >
                                Save
                              </button>
                              <button
                                type="button"
                                onClick={() => setRenamingCatId(null)}
                                className="h-7 rounded border border-border px-2 text-[11px] cursor-pointer"
                              >
                                Cancel
                              </button>
                            </form>
                          ) : (
                            <>
                              <span className="text-sm font-semibold text-foreground">{catName}</span>
                              <span className="rounded bg-muted px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground">
                                {isBuiltIn ? 'Built-in' : 'Custom'}
                              </span>
                              <span className="text-[11px] text-muted-foreground tabular-nums">
                                {itemCount} item{itemCount === 1 ? '' : 's'}
                              </span>
                            </>
                          )}
                        </div>
                        {!isBuiltIn && def && renamingCatId !== def.id && (
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => {
                                setRenamingCatId(def.id);
                                setRenameCatValue(def.name);
                              }}
                              className="inline-flex h-7 items-center gap-1 rounded border border-border px-2 text-[11px] font-medium hover:bg-muted cursor-pointer"
                            >
                              <Pencil className="size-3" />
                              Rename
                            </button>
                            <button
                              type="button"
                              disabled={catBusy}
                              onClick={async () => {
                                setCatBusy(true);
                                try {
                                  const res = await api.deleteCatalogCategory(def.id);
                                  await refreshWorkspace();
                                  toast(
                                    res.reassignedItems > 0
                                      ? `Deleted "${def.name}" and moved ${res.reassignedItems} item(s) to Others.`
                                      : `Deleted category "${def.name}".`
                                  );
                                } catch (err) {
                                  toast((err as Error).message, 'error');
                                } finally {
                                  setCatBusy(false);
                                }
                              }}
                              className="inline-flex h-7 items-center gap-1 rounded border border-destructive/35 px-2 text-[11px] font-medium text-destructive hover:bg-destructive/10 cursor-pointer"
                            >
                              <Trash2 className="size-3" />
                              Delete
                            </button>
                          </div>
                        )}
                      </div>

                      {/* Sub-category chips */}
                      <div className="flex flex-wrap items-center gap-1.5">
                        {isBuiltIn &&
                          catName === LARGE_FORMAT_CATEGORY &&
                          LARGE_FORMAT_SUBCATEGORIES.map((sc) => (
                            <span
                              key={`lf-${sc.value}`}
                              className="inline-flex items-center rounded border border-border bg-muted/40 px-2 py-0.5 text-[11px] text-muted-foreground"
                            >
                              {sc.label}
                            </span>
                          ))}
                        {subs.map((sc) => (
                          <span
                            key={sc}
                            className="inline-flex items-center gap-1 rounded border border-primary/30 bg-primary/8 px-2 py-0.5 text-[11px] font-medium text-primary"
                          >
                            {sc}
                            <button
                              type="button"
                              disabled={catBusy || !def}
                              title={`Remove sub-category ${sc}`}
                              onClick={async () => {
                                if (!def) return;
                                setCatBusy(true);
                                try {
                                  await api.updateCatalogCategory(def.id, {
                                    subCategories: subs.filter((x) => x !== sc),
                                  });
                                  await refreshWorkspace();
                                  toast(`Removed sub-category "${sc}".`);
                                } catch (err) {
                                  toast((err as Error).message, 'error');
                                } finally {
                                  setCatBusy(false);
                                }
                              }}
                              className="hover:text-destructive cursor-pointer"
                            >
                              <X className="size-3" />
                            </button>
                          </span>
                        ))}
                        {subs.length === 0 && !(isBuiltIn && catName === LARGE_FORMAT_CATEGORY) && (
                          <span className="text-[11px] text-muted-foreground">No sub-categories yet.</span>
                        )}
                      </div>

                      {/* Inline Add Sub-Category */}
                      <form
                        onSubmit={async (e) => {
                          e.preventDefault();
                          const nextSub = draftVal.trim();
                          if (!nextSub) return;
                          setCatBusy(true);
                          try {
                            if (def) {
                              await api.updateCatalogCategory(def.id, {
                                subCategories: [...subs, nextSub],
                              });
                            } else {
                              await api.createCatalogCategory({
                                businessId: bizId,
                                name: catName,
                                subCategories: [nextSub],
                              });
                            }
                            setSubDraftByCat((prev) => ({ ...prev, [catName]: '' }));
                            await refreshWorkspace();
                            toast(`Sub-category "${nextSub}" added under ${catName}.`);
                          } catch (err) {
                            toast((err as Error).message, 'error');
                          } finally {
                            setCatBusy(false);
                          }
                        }}
                        className="flex items-center gap-2 pt-1"
                      >
                        <input
                          value={draftVal}
                          onChange={(e) =>
                            setSubDraftByCat((prev) => ({ ...prev, [catName]: e.target.value }))
                          }
                          placeholder={`Add sub-category under ${catName}...`}
                          className="h-8 flex-1 rounded-md border border-input bg-card px-2.5 text-xs"
                        />
                        <button
                          type="submit"
                          disabled={catBusy || !draftVal.trim()}
                          className="inline-flex h-8 items-center gap-1 rounded-md border border-border bg-card px-3 text-xs font-medium hover:bg-secondary disabled:opacity-50 cursor-pointer whitespace-nowrap"
                        >
                          <Plus className="size-3" />
                          Add Sub-Category
                        </button>
                      </form>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* CEO / Administrator Pricing Calculator Modal */}
      {isCeo && calcOpen && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
          onClick={() => !calcBusy && setCalcOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-5xl max-h-[90vh] overflow-y-auto rounded-xl border border-border bg-card p-6 space-y-5 shadow-xl"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="text-lg font-semibold flex items-center gap-2">
                  <Calculator className="size-5 text-emerald-700" />
                  Calculate Cost, Non-Designer, Designer &amp; Margin
                </h2>
                <p className="text-xs text-muted-foreground mt-0.5">
                  CEO / Administrator tool. Large Format items (including Labels) recalculate Non-Designer &amp; Designer prices from sq.ft rates (Labels &amp; SAV use SAV rates). Cost is calculated as a % of Non-Designer selling price.
                </p>
              </div>
              <button
                type="button"
                onClick={() => !calcBusy && setCalcOpen(false)}
                aria-label="Close calculator"
                className="rounded p-1 text-muted-foreground hover:bg-secondary cursor-pointer"
              >
                <X className="size-4" />
              </button>
            </div>

            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
              <label className="space-y-1 text-xs">
                <span className="font-medium text-muted-foreground">Flexy Non-Designer ({currency}/sq.ft)</span>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  value={calcFlexyStd}
                  onChange={(e) => setCalcFlexyStd(e.target.value)}
                  className="h-9 w-full rounded-md border border-input bg-background px-2.5 text-sm tabular-nums"
                />
              </label>
              <label className="space-y-1 text-xs">
                <span className="font-medium text-muted-foreground">Flexy Designer ({currency}/sq.ft)</span>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  value={calcFlexyDes}
                  onChange={(e) => setCalcFlexyDes(e.target.value)}
                  className="h-9 w-full rounded-md border border-primary/40 bg-primary/5 px-2.5 text-sm tabular-nums"
                />
              </label>
              <label className="space-y-1 text-xs">
                <span className="font-medium text-muted-foreground">SAV / Label Non-Designer ({currency}/sq.ft)</span>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  value={calcSavStd}
                  onChange={(e) => setCalcSavStd(e.target.value)}
                  className="h-9 w-full rounded-md border border-input bg-background px-2.5 text-sm tabular-nums"
                />
              </label>
              <label className="space-y-1 text-xs">
                <span className="font-medium text-muted-foreground">SAV / Label Designer ({currency}/sq.ft)</span>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  value={calcSavDes}
                  onChange={(e) => setCalcSavDes(e.target.value)}
                  className="h-9 w-full rounded-md border border-primary/40 bg-primary/5 px-2.5 text-sm tabular-nums"
                />
              </label>
              <label className="space-y-1 text-xs">
                <span className="font-medium text-muted-foreground">Production Cost Ratio (%)</span>
                <input
                  type="number"
                  step="0.1"
                  min="0"
                  max="100"
                  value={calcCostPct}
                  onChange={(e) => setCalcCostPct(e.target.value)}
                  className="h-9 w-full rounded-md border border-input bg-background px-2.5 text-sm tabular-nums"
                />
              </label>
            </div>

            <div className="rounded-lg border border-border bg-muted/30 p-3.5 grid gap-3 sm:grid-cols-2 lg:grid-cols-3 text-xs">
              <div className="space-y-1.5">
                <span className="font-semibold text-foreground block">Scope</span>
                <div className="flex items-center gap-3">
                  <label className="inline-flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="radio"
                      name="calcScope"
                      checked={calcScope === 'all'}
                      onChange={() => setCalcScope('all')}
                    />
                    All items ({allItems.length})
                  </label>
                  <label className="inline-flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="radio"
                      name="calcScope"
                      checked={calcScope === 'filtered'}
                      onChange={() => setCalcScope('filtered')}
                    />
                    Filtered ({items.length})
                  </label>
                </div>
              </div>
              <div className="space-y-1.5">
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={calcDoLfPrices}
                    onChange={(e) => setCalcDoLfPrices(e.target.checked)}
                  />
                  <span>Recalculate Large Format prices</span>
                </label>
                <label className={`flex items-center gap-2 pl-5 ${calcDoLfPrices ? 'cursor-pointer' : 'opacity-50'}`}>
                  <input
                    type="checkbox"
                    disabled={!calcDoLfPrices}
                    checked={calcOnlyMissingPrices}
                    onChange={(e) => setCalcOnlyMissingPrices(e.target.checked)}
                  />
                  <span className="text-muted-foreground">Only fill missing / zero prices</span>
                </label>
              </div>
              <div className="space-y-1.5">
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={calcDoCost}
                    onChange={(e) => setCalcDoCost(e.target.checked)}
                  />
                  <span>Recalculate Cost from Non-Designer price</span>
                </label>
                <label className={`flex items-center gap-2 pl-5 ${calcDoCost ? 'cursor-pointer' : 'opacity-50'}`}>
                  <input
                    type="checkbox"
                    disabled={!calcDoCost}
                    checked={calcOnlyMissingCost}
                    onChange={(e) => setCalcOnlyMissingCost(e.target.checked)}
                  />
                  <span className="text-muted-foreground">Only fill missing / zero cost</span>
                </label>
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
              <div className="rounded-lg border border-border bg-background p-3">
                <div className="text-[11px] font-medium text-muted-foreground">Items to Update</div>
                <div className="mt-0.5 text-lg font-semibold tabular-nums">
                  {calcPreview.changedCount}{' '}
                  <span className="text-xs font-normal text-muted-foreground">/ {calcPreview.rows.length}</span>
                </div>
              </div>
              <div className="rounded-lg border border-border bg-background p-3">
                <div className="text-[11px] font-medium text-muted-foreground">Avg. Cost</div>
                <div className="mt-0.5 text-lg font-semibold tabular-nums">
                  {formatMoney(calcPreview.avgCost, currency)}
                </div>
              </div>
              <div className="rounded-lg border border-border bg-background p-3">
                <div className="text-[11px] font-medium text-muted-foreground">Avg. Non-Designer</div>
                <div className="mt-0.5 text-lg font-semibold tabular-nums">
                  {formatMoney(calcPreview.avgNonDesigner, currency)}
                </div>
              </div>
              <div className="rounded-lg border border-border bg-background p-3">
                <div className="text-[11px] font-medium text-muted-foreground">Avg. Designer (LF)</div>
                <div className="mt-0.5 text-lg font-semibold tabular-nums text-primary">
                  {calcPreview.lfCount > 0 ? formatMoney(calcPreview.avgDesigner, currency) : '—'}
                </div>
              </div>
              <div className="rounded-lg border border-border bg-background p-3">
                <div className="text-[11px] font-medium text-muted-foreground">Avg. Margin</div>
                <div
                  className={`mt-0.5 text-lg font-semibold tabular-nums ${
                    calcPreview.avgMargin >= 20
                      ? 'text-emerald-700'
                      : calcPreview.avgMargin > 0
                        ? 'text-amber-700'
                        : 'text-destructive'
                  }`}
                >
                  {calcPreview.avgMargin.toFixed(1)}%
                </div>
                {calcPreview.lfCount > 0 && (
                  <div className="text-[11px] text-muted-foreground tabular-nums">
                    Designer: {calcPreview.avgDesignerMargin.toFixed(1)}%
                  </div>
                )}
              </div>
            </div>

            <div className="rounded-lg border border-border overflow-x-auto max-h-[340px] overflow-y-auto">
              <table className="w-full text-xs">
                <thead className="sticky top-0 bg-muted text-muted-foreground z-10">
                  <tr>
                    <th className="px-3 py-2 text-left font-medium">Item</th>
                    <th className="px-3 py-2 text-right font-medium">Cost</th>
                    <th className="px-3 py-2 text-right font-medium">Non-Designer</th>
                    <th className="px-3 py-2 text-right font-medium">Designer</th>
                    <th className="px-3 py-2 text-right font-medium">Margin</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {(calcShowAllRows ? calcPreview.rows : calcPreview.rows.slice(0, 60)).map((r) => (
                    <tr key={r.id} className={r.changed ? 'bg-emerald-500/5' : 'opacity-65'}>
                      <td className="px-3 py-2">
                        <div className="font-medium text-foreground">{r.name}</div>
                        <div className="text-[11px] text-muted-foreground">
                          <span className="font-mono">{r.code}</span>
                          {r.isLargeFormat && r.hasDimensions && r.areaSqft !== undefined
                            ? ` · ${r.areaSqft} sq.ft (${r.material === 'sav' ? 'SAV' : 'Flexy'})`
                            : r.isLargeFormat
                              ? ` · per sq.ft (${r.material === 'sav' ? 'SAV' : 'Flexy'})`
                              : ''}
                        </div>
                      </td>
                      <td className="px-3 py-2 text-right tabular-nums whitespace-nowrap">
                        {r.oldCostPrice !== r.newCostPrice ? (
                          <>
                            <span className="line-through text-muted-foreground mr-1.5">
                              {formatMoney(r.oldCostPrice, currency)}
                            </span>
                            <span className="font-semibold text-foreground">
                              {formatMoney(r.newCostPrice, currency)}
                            </span>
                          </>
                        ) : (
                          formatMoney(r.newCostPrice, currency)
                        )}
                      </td>
                      <td className="px-3 py-2 text-right tabular-nums whitespace-nowrap">
                        {r.oldUnitPrice !== r.newUnitPrice ? (
                          <>
                            <span className="line-through text-muted-foreground mr-1.5">
                              {formatMoney(r.oldUnitPrice, currency)}
                            </span>
                            <span className="font-semibold text-foreground">
                              {formatMoney(r.newUnitPrice, currency)}
                            </span>
                          </>
                        ) : (
                          <span className="font-medium">{formatMoney(r.newUnitPrice, currency)}</span>
                        )}
                      </td>
                      <td className="px-3 py-2 text-right tabular-nums whitespace-nowrap">
                        {r.isLargeFormat ? (
                          r.oldDesignerUnitPrice !== r.newDesignerUnitPrice ? (
                            <>
                              {r.oldDesignerUnitPrice !== undefined && (
                                <span className="line-through text-muted-foreground mr-1.5">
                                  {formatMoney(r.oldDesignerUnitPrice, currency)}
                                </span>
                              )}
                              <span className="font-semibold text-primary">
                                {formatMoney(r.newDesignerUnitPrice ?? 0, currency)}
                              </span>
                            </>
                          ) : (
                            <span className="font-medium text-primary">
                              {r.newDesignerUnitPrice !== undefined
                                ? formatMoney(r.newDesignerUnitPrice, currency)
                                : '—'}
                            </span>
                          )
                        ) : (
                          <span className="text-muted-foreground">—</span>
                        )}
                      </td>
                      <td className="px-3 py-2 text-right tabular-nums whitespace-nowrap">
                        <span
                          className={`font-semibold ${
                            r.newMarginPercent >= 20
                              ? 'text-emerald-700'
                              : r.newMarginPercent > 0
                                ? 'text-amber-700'
                                : 'text-destructive'
                          }`}
                        >
                          {r.newMarginPercent.toFixed(1)}%
                        </span>
                        {r.isLargeFormat && r.designerMarginPercent !== undefined && (
                          <div className="text-[11px] text-muted-foreground">
                            Des: {r.designerMarginPercent.toFixed(1)}%
                          </div>
                        )}
                      </td>
                    </tr>
                  ))}
                  {calcPreview.rows.length === 0 && (
                    <tr>
                      <td colSpan={5} className="px-3 py-6 text-center text-muted-foreground">
                        No catalogue items in this scope.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>

            {calcPreview.rows.length > 60 && !calcShowAllRows && (
              <div className="flex items-center justify-between text-[11px] text-muted-foreground">
                <span>Showing first 60 of {calcPreview.rows.length} items. All matching items will be updated.</span>
                <button
                  type="button"
                  onClick={() => setCalcShowAllRows(true)}
                  className="text-primary underline cursor-pointer"
                >
                  Show all rows
                </button>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-border">
              <label className="inline-flex items-center gap-2 text-xs text-muted-foreground cursor-pointer">
                <input
                  type="checkbox"
                  checked={calcSaveDefaults}
                  onChange={(e) => setCalcSaveDefaults(e.target.checked)}
                />
                <span>Save these rates &amp; cost ratio as business defaults</span>
              </label>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={calcBusy}
                  onClick={() => setCalcOpen(false)}
                  className="h-9 rounded-md border border-border px-4 text-xs font-medium cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={calcBusy || (!calcDoLfPrices && !calcDoCost && !calcSaveDefaults)}
                  onClick={() => void applyPricingCalculation()}
                  className="inline-flex h-9 items-center gap-1.5 rounded-md bg-primary px-5 text-xs font-semibold text-primary-foreground disabled:opacity-50 cursor-pointer"
                >
                  <Calculator className="size-3.5" />
                  {calcBusy
                    ? 'Applying...'
                    : `Apply to ${calcPreview.changedCount} item${calcPreview.changedCount === 1 ? '' : 's'}`}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete catalogue item?"
        message={`Remove "${deleteTarget?.name}" from this business's catalogue?`}
        confirmLabel="Delete item"
        busy={busy}
        onConfirm={() => void confirmDelete()}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}

function getDocVocabulary(industry?: IndustryKey) {
  if (industry === 'printing_press') {
    return {
      industryTitle: 'Printing Press',
      docPrefix: 'Printing',
      customerLabel: 'Print customer',
      newCustomerLabel: 'New print customer',
      newItemLabel: 'New print product or service',
      qtyCol: 'COPIES / PIECES',
      priceCol: 'PRICE PER COPY / PIECE',
      workSectionTitle: 'Printing Press — work details',
      refLabel: 'Job / artwork reference',
      deliveryLabel: 'Required delivery date',
      statusLabel: 'Artwork status',
      subjectPlaceholder: 'e.g. Printing of 500 wedding programmes',
    };
  }
  const title = (industry && INDUSTRY_LABELS[industry]) || 'Business';
  return {
    industryTitle: title,
    docPrefix: title,
    customerLabel: 'Customer',
    newCustomerLabel: 'New customer',
    newItemLabel: 'New product or service',
    qtyCol: 'QTY / UNITS',
    priceCol: 'UNIT PRICE',
    workSectionTitle: `${title} — work details`,
    refLabel: 'Job / order reference',
    deliveryLabel: 'Required delivery date',
    statusLabel: 'Job status',
    subjectPlaceholder: 'e.g. Monthly service order or product supply',
  };
}

function addDaysIso(baseIso: string, days: number): string {
  const parsed = new Date(`${baseIso}T00:00:00`);
  if (Number.isNaN(parsed.getTime())) {
    return new Date(Date.now() + days * 86400000).toISOString().slice(0, 10);
  }
  parsed.setDate(parsed.getDate() + days);
  return parsed.toISOString().slice(0, 10);
}

function computeLineTotal(line: Pick<InvoiceLine, 'quantity' | 'unitPrice' | 'discount' | 'taxRate'>): number {
  const gross = Math.max(0, Number(line.quantity ?? 0)) * Math.max(0, Number(line.unitPrice || 0));
  const discount = Math.min(gross, Math.max(0, Number(line.discount || 0)));
  const net = Math.max(0, gross - discount);
  const tax = net * (Math.max(0, Number(line.taxRate || 0)) / 100);
  return Math.round((net + tax) * 100) / 100;
}

export function QuotationsPage() {
  const { workspace, activeBusiness, user, navigate, refreshWorkspace, toast } = useApp();
  const isCeo = user?.role === 'ceo';
  const bizId = activeBusiness?.id || '';
  const currency = activeBusiness?.currency || 'GHS';
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [sortBy, setSortBy] = useState('newest');
  const [deleteId, setDeleteId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [sendingSmsId, setSendingSmsId] = useState<string | null>(null);
  const [blacklistModalMatch, setBlacklistModalMatch] = useState<BlacklistMatch | null>(null);

  const quoteOrigin =
    activeBusiness?.paymentSettings?.paymentLinkBaseUrl?.replace(/\/+$/, '') || window.location.origin;

  const allQuotes = useMemo(
    () => (workspace?.quotations || []).filter((q) => q.businessId === bizId),
    [workspace?.quotations, bizId]
  );

  const bizInvoices = useMemo(
    () => (workspace?.invoices || []).filter((i) => i.businessId === bizId),
    [workspace?.invoices, bizId]
  );

  const hasLinkedInvoice = (qt: Quotation) =>
    bizInvoices.some(
      (i) =>
        i.id === qt.convertedInvoiceId ||
        i.convertedFromQuoteId === qt.id ||
        (qt.quoteNumber &&
          (i.notes || '').toLowerCase().includes(`converted from ${qt.quoteNumber.toLowerCase()}`))
    );

  const kpis = useMemo(() => {
    const totalQuoted = allQuotes.reduce((s, q) => s + Number(q.total || 0), 0);
    const activeValue = allQuotes
      .filter((q) => !(q.status === 'converted' && hasLinkedInvoice(q)))
      .reduce((s, q) => s + Number(q.total || 0), 0);
    const convertedValue = allQuotes
      .filter((q) => q.status === 'converted' && hasLinkedInvoice(q))
      .reduce((s, q) => s + Number(q.total || 0), 0);
    return { totalQuoted, activeValue, convertedValue };
  }, [allQuotes, bizInvoices]);

  const quotations = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = allQuotes
      .filter((qt) => !(qt.status === 'converted' && hasLinkedInvoice(qt)))
      .filter((qt) => statusFilter === 'all' || qt.status === statusFilter)
      .filter(
        (qt) =>
          !q ||
          `${qt.quoteNumber} ${qt.customerName} ${qt.subject || ''}`.toLowerCase().includes(q)
      );
    if (sortBy === 'total_desc') return [...list].sort((a, b) => b.total - a.total);
    if (sortBy === 'expiry_asc') return [...list].sort((a, b) => a.expiryDate.localeCompare(b.expiryDate));
    return list;
  }, [allQuotes, bizInvoices, search, statusFilter, sortBy]);

  async function convert(id: string) {
    try {
      const inv = await api.convertQuotation(id);
      await refreshWorkspace();
      toast(`Converted to invoice ${inv.invoiceNumber}`);
      navigate(`/sales/invoices/${inv.id}`);
    } catch (err) {
      const alertMatch = extractBlacklistAlert(err);
      if (alertMatch) {
        setBlacklistModalMatch(alertMatch);
      } else {
        toast((err as Error).message, 'error');
      }
    }
  }

  async function sendQuoteSmsRow(id: string) {
    setSendingSmsId(id);
    try {
      const res = await api.sendQuotationSms(id);
      await refreshWorkspace({ silent: true });
      toast(`Quotation sent by SMS to ${res.recipient}.`);
    } catch (err) {
      toast((err as Error).message, 'error');
    } finally {
      setSendingSmsId(null);
    }
  }

  async function confirmDeleteQuote() {
    if (!deleteId) return;
    setBusy(true);
    try {
      await api.deleteQuotation(deleteId);
      setDeleteId(null);
      await refreshWorkspace();
      toast('Quotation deleted.');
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
          <h1 className="text-2xl font-semibold tracking-tight">Quotations</h1>
          <p className="text-sm text-muted-foreground">
            Create, price and convert estimates for the selected business in {currency}.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() =>
              exportCsv(
                'ggap-quotations.csv',
                ['Quote #', 'Customer', 'Subject', 'Date', 'Expires', 'Total', 'Status'],
                quotations.map((q) => [
                  q.quoteNumber,
                  q.customerName,
                  q.subject || '',
                  q.quoteDate,
                  q.expiryDate,
                  q.total,
                  q.status,
                ])
              )
            }
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-md border border-border bg-card px-3 text-xs font-medium hover:bg-secondary cursor-pointer whitespace-nowrap shrink-0"
          >
            <Download className="size-3.5" />
            Export CSV
          </button>
          <button
            type="button"
            onClick={() => navigate('/sales/quotations/new')}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground hover:bg-primary/90 cursor-pointer whitespace-nowrap shrink-0"
          >
            <Plus className="size-4" />
            New quotation
          </button>
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        <div className="rounded-xl border border-border bg-card p-4 space-y-1">
          <div className="text-xs font-medium tracking-wide text-muted-foreground">Total quoted</div>
          <div className="text-2xl font-semibold tabular-nums">{formatMoney(kpis.totalQuoted, currency)}</div>
        </div>
        <div className="rounded-xl border border-border bg-card p-4 space-y-1">
          <div className="text-xs font-medium tracking-wide text-muted-foreground">Open estimates</div>
          <div className="text-2xl font-semibold tabular-nums">{formatMoney(kpis.activeValue, currency)}</div>
        </div>
        <button
          type="button"
          onClick={() => navigate('/sales/invoices')}
          className="text-left rounded-xl border border-border bg-card p-4 space-y-1 transition-colors hover:border-primary/40 hover:bg-muted/20 cursor-pointer"
        >
          <div className="text-xs font-medium tracking-wide text-muted-foreground">
            Moved to invoices (View →)
          </div>
          <div className="text-2xl font-semibold tabular-nums text-primary">
            {formatMoney(kpis.convertedValue, currency)}
          </div>
        </button>
      </div>

      {allQuotes.some((q) => q.status === 'accepted') && (
        <div className="rounded-xl border border-emerald-600/35 bg-emerald-500/10 p-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-start gap-2.5 text-sm">
            <CheckCircle2 className="size-5 shrink-0 text-emerald-600 mt-0.5" />
            <div>
              <div className="font-semibold text-emerald-900 dark:text-emerald-200">
                {allQuotes.filter((q) => q.status === 'accepted').length} quotation(s) accepted by customer
              </div>
              <p className="text-xs text-muted-foreground">
                Convert accepted quotations into invoices to bill the customer and record payment.
              </p>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            {allQuotes
              .filter((q) => q.status === 'accepted')
              .slice(0, 2)
              .map((aq) => (
                <button
                  key={aq.id}
                  type="button"
                  onClick={() => void convert(aq.id)}
                  className="inline-flex min-h-[36px] items-center gap-1.5 rounded-md bg-emerald-600 px-3 text-xs font-semibold text-white hover:bg-emerald-700 cursor-pointer"
                >
                  Convert {aq.quoteNumber} →
                </button>
              ))}
          </div>
        </div>
      )}

      <FilterBar
        search={search}
        onSearchChange={setSearch}
        searchPlaceholder="Search quote # or customer..."
        filterValue={statusFilter}
        onFilterChange={setStatusFilter}
        filterOptions={[
          { value: 'all', label: 'All statuses' },
          { value: 'draft', label: 'Draft' },
          { value: 'sent', label: 'Sent' },
          { value: 'accepted', label: 'Accepted' },
          { value: 'declined', label: 'Declined' },
        ]}
        sortValue={sortBy}
        onSortChange={setSortBy}
        sortOptions={[
          { value: 'newest', label: 'Sort: Newest first' },
          { value: 'total_desc', label: 'Sort: Highest total' },
          { value: 'expiry_asc', label: 'Sort: Expiring soon' },
        ]}
      />

      {quotations.length === 0 ? (
        <EmptyState
          icon={FilePenLine}
          title="No quotations found"
          description="Create a detailed price estimate with customer tier pricing, discounts, and work details."
          actionLabel="New quotation"
          onAction={() => navigate('/sales/quotations/new')}
        />
      ) : (
        <div className="rounded-xl border border-border bg-card overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-muted/50 text-xs text-muted-foreground">
              <tr>
                <th className="px-4 py-3 text-left font-medium">Number</th>
                <th className="px-4 py-3 text-left font-medium">Customer</th>
                <th className="px-4 py-3 text-left font-medium">Issued</th>
                <th className="px-4 py-3 text-left font-medium">Expires</th>
                <th className="px-4 py-3 text-right font-medium">Total</th>
                <th className="px-4 py-3 text-left font-medium">Status</th>
                <th className="px-4 py-3 text-right font-medium">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {quotations.map((q) => {
                const cust = workspace?.customers.find((c) => c.id === q.customerId);
                const quoteLink = `${quoteOrigin}/quote/${q.id}`;
                const msg = `Hello ${q.customerName}, your quotation ${q.quoteNumber} from ${activeBusiness?.name || "G'GAP"} (${formatMoney(q.total, currency)}) is ready. Review and tap Accept or Decline here: ${quoteLink}`;
                const waHref =
                  whatsappUrl(cust?.phone, msg) || `https://wa.me/?text=${encodeURIComponent(msg)}`;
                return (
                  <tr key={q.id} className="hover:bg-muted/30">
                    <td
                      onClick={() => navigate(`/sales/quotations/${q.id}`)}
                      className="px-4 py-3 font-mono font-semibold text-primary cursor-pointer hover:underline whitespace-nowrap"
                    >
                      {q.quoteNumber}
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-medium">{q.customerName}</div>
                      {q.subject && <div className="text-xs text-muted-foreground truncate max-w-[240px]">{q.subject}</div>}
                    </td>
                    <td className="px-4 py-3 text-muted-foreground whitespace-nowrap">{q.quoteDate}</td>
                    <td className="px-4 py-3 text-muted-foreground whitespace-nowrap">{q.expiryDate}</td>
                    <td className="px-4 py-3 text-right font-semibold tabular-nums whitespace-nowrap">
                      {formatMoney(q.total, currency)}
                    </td>
                    <td className="px-4 py-3">
                      <StatusLabel status={q.status} />
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap">
                      <div className="inline-flex items-center justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => navigate(`/sales/quotations/${q.id}`)}
                          className="text-xs font-medium text-foreground hover:text-primary hover:underline cursor-pointer px-1"
                        >
                          Open
                        </button>
                        {q.status !== 'converted' && (
                          <>
                            <a
                              href={waHref}
                              target="_blank"
                              rel="noreferrer"
                              onClick={() => {
                                if (q.status === 'draft') {
                                  void api
                                    .updateQuotation(q.id, {
                                      status: 'sent',
                                      whatsappSentAt: new Date().toISOString(),
                                    })
                                    .then(() => refreshWorkspace({ silent: true }))
                                    .catch(() => {});
                                }
                              }}
                              className="inline-flex items-center gap-1 rounded border border-emerald-600/35 bg-emerald-500/10 px-2 py-1 text-[11px] font-medium text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/20"
                            >
                              <Send className="size-3" />
                              WhatsApp
                            </a>
                            <button
                              type="button"
                              disabled={sendingSmsId === q.id}
                              onClick={() => void sendQuoteSmsRow(q.id)}
                              className="inline-flex items-center gap-1 rounded border border-primary/35 bg-primary/10 px-2 py-1 text-[11px] font-medium text-primary hover:bg-primary/15 disabled:opacity-50 cursor-pointer"
                            >
                              <MessageSquare className="size-3" />
                              {sendingSmsId === q.id ? 'Sending…' : 'SMS'}
                            </button>
                            <button
                              type="button"
                              onClick={() => void convert(q.id)}
                              className="text-xs font-medium text-primary hover:underline cursor-pointer px-1"
                            >
                              Convert →
                            </button>
                          </>
                        )}
                        {isCeo && q.status !== 'converted' && (
                          <button
                            type="button"
                            onClick={() => navigate(`/sales/quotations/${q.id}/edit`)}
                            title={`Edit ${q.quoteNumber}`}
                            className="inline-flex items-center gap-1 rounded border border-border px-2 py-1 text-[11px] font-medium text-foreground hover:bg-secondary cursor-pointer"
                          >
                            <Pencil className="size-3" />
                            Edit
                          </button>
                        )}
                        {(isCeo || (q.status !== 'accepted' && q.status !== 'converted')) && (
                          <button
                            type="button"
                            onClick={() => setDeleteId(q.id)}
                            aria-label={`Delete ${q.quoteNumber}`}
                            title={`Delete ${q.quoteNumber}`}
                            className="inline-flex items-center rounded border border-destructive/30 px-2 py-1 text-xs text-destructive hover:bg-destructive/10 cursor-pointer"
                          >
                            <Trash2 className="size-3" />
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

      {(() => {
        const target = deleteId ? allQuotes.find((q) => q.id === deleteId) : null;
        const msg =
          target?.status === 'converted'
            ? `Delete ${target.quoteNumber}? This quotation was already converted to an invoice — removing it from the quotations list keeps your created invoice intact.`
            : target?.status === 'accepted'
              ? `Delete accepted quotation ${target.quoteNumber} (${target.customerName}) permanently from the list?`
              : 'This will permanently remove the selected quotation.';
        return (
          <ConfirmDialog
            open={Boolean(deleteId)}
            title={`Delete quotation${target ? ` ${target.quoteNumber}` : ''}?`}
            message={msg}
            confirmLabel="Delete quotation"
            busy={busy}
            onConfirm={() => void confirmDeleteQuote()}
            onCancel={() => setDeleteId(null)}
          />
        );
      })()}
      <BlacklistedCustomerModal
        open={Boolean(blacklistModalMatch)}
        initialMatch={blacklistModalMatch}
        onClose={() => setBlacklistModalMatch(null)}
      />
    </div>
  );
}

export function QuotationDetailPage({ quoteId }: { quoteId: string }) {
  const { workspace, activeBusiness, user, navigate, refreshWorkspace, toast } = useApp();
  const isCeo = user?.role === 'ceo';
  const qt = workspace?.quotations.find((q) => q.id === quoteId);
  const cust = workspace?.customers.find((c) => c.id === qt?.customerId);
  const [busy, setBusy] = useState(false);
  const [sendingSms, setSendingSms] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [recipientPhone, setRecipientPhone] = useState(cust?.phone || '');
  const [blacklistModalMatch, setBlacklistModalMatch] = useState<BlacklistMatch | null>(null);

  useEffect(() => {
    if (cust?.phone) setRecipientPhone(cust.phone);
  }, [cust?.phone, qt?.id]);

  if (!qt) {
    return (
      <div className="rounded-xl border border-border bg-card p-8 text-center text-sm text-muted-foreground">
        Quotation not found.
      </div>
    );
  }

  const currency = activeBusiness?.currency || 'GHS';
  const subtotal = qt.subtotal ?? qt.lines.reduce((s, l) => s + l.quantity * l.unitPrice, 0);
  const discountTotal = qt.discountTotal ?? qt.lines.reduce((s, l) => s + (l.discount || 0), 0);
  const taxAmount = qt.taxAmount ?? Math.max(0, qt.total - (subtotal - discountTotal));
  const quoteOrigin =
    activeBusiness?.paymentSettings?.paymentLinkBaseUrl?.replace(/\/+$/, '') || window.location.origin;
  const quoteLink = `${quoteOrigin}/quote/${qt.id}`;
  const quoteShareMessage = `Hello ${qt.customerName}, your quotation ${qt.quoteNumber} from ${activeBusiness?.name || "G'GAP"} (${formatMoney(qt.total, currency)}) is ready${qt.subject ? ` for ${qt.subject}` : ''}. Review the quote and tap Accept or Decline here: ${quoteLink}`;
  const effectivePhone = recipientPhone.trim() || cust?.phone || '';
  const waQuoteHref =
    whatsappUrl(effectivePhone, quoteShareMessage) ||
    `https://wa.me/?text=${encodeURIComponent(quoteShareMessage)}`;

  async function convert() {
    setBusy(true);
    try {
      const inv = await api.convertQuotation(qt!.id);
      await refreshWorkspace();
      toast(`Converted to invoice ${inv.invoiceNumber}`);
      navigate(`/sales/invoices/${inv.id}`);
    } catch (err) {
      const alertMatch = extractBlacklistAlert(err);
      if (alertMatch) {
        setBlacklistModalMatch(alertMatch);
      } else {
        toast((err as Error).message, 'error');
      }
    } finally {
      setBusy(false);
    }
  }

  async function markStatus(status: 'sent' | 'accepted') {
    setBusy(true);
    try {
      await api.updateQuotation(qt!.id, { status });
      await refreshWorkspace();
      toast(`Quotation marked as ${status}.`);
    } catch (err) {
      toast((err as Error).message, 'error');
    } finally {
      setBusy(false);
    }
  }

  async function handleSendBySms() {
    setSendingSms(true);
    try {
      const res = await api.sendQuotationSms(qt!.id, {
        phone: effectivePhone || undefined,
      });
      await refreshWorkspace({ silent: true });
      toast(`Quotation sent by SMS to ${res.recipient}.`);
    } catch (err) {
      toast((err as Error).message, 'error');
    } finally {
      setSendingSms(false);
    }
  }

  function handleWhatsappClick() {
    if (qt!.status === 'draft') {
      void api
        .updateQuotation(qt!.id, { status: 'sent', whatsappSentAt: new Date().toISOString() })
        .then(() => refreshWorkspace({ silent: true }))
        .catch(() => {});
    } else {
      void api
        .updateQuotation(qt!.id, { whatsappSentAt: new Date().toISOString() })
        .then(() => refreshWorkspace({ silent: true }))
        .catch(() => {});
    }
    toast('Opening WhatsApp with customer quotation link.');
  }

  return (
    <div className="max-w-4xl space-y-5">
      <div className="no-print flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={() => navigate('/sales/quotations')}
          className="text-sm text-muted-foreground hover:text-foreground cursor-pointer"
        >
          ← Back to quotations
        </button>
        <div className="flex flex-wrap gap-2">
          <a
            href={waQuoteHref}
            target="_blank"
            rel="noreferrer"
            onClick={handleWhatsappClick}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-md border border-emerald-600/35 bg-emerald-500/10 px-3.5 text-xs font-semibold text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/20"
          >
            <Send className="size-3.5" />
            Send by WhatsApp
          </a>
          <button
            type="button"
            disabled={sendingSms}
            onClick={() => void handleSendBySms()}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-md border border-primary/35 bg-primary/10 px-3.5 text-xs font-semibold text-primary hover:bg-primary/15 disabled:opacity-50 cursor-pointer"
          >
            <MessageSquare className="size-3.5" />
            {sendingSms ? 'Sending SMS...' : 'Send by SMS'}
          </button>
          <button
            type="button"
            onClick={() => {
              void downloadBrandedQuotationPdf({
                quotation: qt,
                business: activeBusiness,
                allBusinesses: workspace?.businesses,
                customer: cust,
                issuerName: user?.fullName,
                issuerRole: user?.role ? user.role.replace(/_/g, ' ').toUpperCase() : undefined,
              }).catch((err) =>
                toast((err as Error).message || 'Could not download quotation PDF.', 'error')
              );
            }}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-md bg-primary px-3 text-xs font-semibold text-primary-foreground cursor-pointer"
          >
            <Download className="size-3.5" />
            Download PDF
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-md border border-border bg-card px-3 text-xs font-medium cursor-pointer"
          >
            <Printer className="size-3.5" />
            Print quote
          </button>
          {qt.status === 'draft' && (
            <button
              type="button"
              disabled={busy}
              onClick={() => void markStatus('sent')}
              className="min-h-[38px] rounded-md border border-border bg-card px-3 text-xs font-medium hover:bg-secondary cursor-pointer"
            >
              Mark as sent
            </button>
          )}
          {(qt.status === 'draft' || qt.status === 'sent' || qt.status === 'declined') && (
            <button
              type="button"
              disabled={busy}
              onClick={() => void markStatus('accepted')}
              className="min-h-[38px] rounded-md border border-primary/30 bg-primary/10 px-3 text-xs font-medium text-primary hover:bg-primary/15 cursor-pointer"
            >
              Mark accepted
            </button>
          )}
          {qt.status !== 'converted' ? (
            <button
              type="button"
              disabled={busy}
              onClick={() => void convert()}
              className="min-h-[38px] rounded-md bg-primary px-4 text-xs font-medium text-primary-foreground hover:bg-primary/90 cursor-pointer"
            >
              Convert to invoice →
            </button>
          ) : (
            <button
              type="button"
              onClick={() => {
                const matchInv = (workspace?.invoices || []).find(
                  (i) =>
                    i.businessId === qt.businessId &&
                    (i.id === qt.convertedInvoiceId ||
                      i.convertedFromQuoteId === qt.id ||
                      (i.notes || '').includes(`Converted from ${qt.quoteNumber}`))
                );
                navigate(matchInv ? `/sales/invoices/${matchInv.id}` : '/sales/invoices');
              }}
              className="min-h-[38px] rounded-md bg-primary px-4 text-xs font-medium text-primary-foreground hover:bg-primary/90 cursor-pointer"
            >
              Open invoice →
            </button>
          )}
          {isCeo && qt.status !== 'converted' && (
            <button
              type="button"
              onClick={() => navigate(`/sales/quotations/${qt.id}/edit`)}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-md border border-border bg-card px-3 text-xs font-medium hover:bg-secondary cursor-pointer"
            >
              <Pencil className="size-3.5" />
              Edit quotation
            </button>
          )}
          {(isCeo || (qt.status !== 'accepted' && qt.status !== 'converted')) && (
            <button
              type="button"
              disabled={busy}
              onClick={() => setConfirmDelete(true)}
              className="inline-flex min-h-[38px] items-center gap-1 rounded-md border border-destructive/35 px-3 text-xs font-medium text-destructive hover:bg-destructive/10 cursor-pointer"
            >
              <Trash2 className="size-3.5" />
              Delete
            </button>
          )}
        </div>
      </div>

      {qt.status === 'accepted' && (
        <div className="no-print rounded-xl border border-emerald-600/35 bg-emerald-500/10 p-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-start gap-2.5 text-sm">
            <CheckCircle2 className="size-5 shrink-0 text-emerald-600 mt-0.5" />
            <div>
              <div className="font-semibold text-emerald-900 dark:text-emerald-200">
                Customer accepted this quotation{qt.respondedAt ? ` · ${formatDateTime(qt.respondedAt)}` : ''}
              </div>
              <p className="text-xs text-muted-foreground">
                Convert this quotation to an invoice to bill the customer and record payment.
              </p>
              {qt.customerResponseNote && (
                <p className="text-xs text-foreground mt-1">Customer note: “{qt.customerResponseNote}”</p>
              )}
            </div>
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={() => void convert()}
            className="min-h-[38px] rounded-md bg-emerald-600 px-4 text-xs font-semibold text-white hover:bg-emerald-700 cursor-pointer"
          >
            Convert to Invoice Now →
          </button>
        </div>
      )}

      {qt.status === 'declined' && (
        <div className="no-print rounded-xl border border-destructive/30 bg-destructive/10 p-4 flex items-start gap-2.5 text-sm">
          <XCircle className="size-5 shrink-0 text-destructive mt-0.5" />
          <div>
            <div className="font-semibold text-destructive">
              Customer declined this quotation{qt.respondedAt ? ` · ${formatDateTime(qt.respondedAt)}` : ''}
            </div>
            {qt.customerResponseNote ? (
              <p className="text-xs text-foreground mt-1">Customer feedback: “{qt.customerResponseNote}”</p>
            ) : (
              <p className="text-xs text-muted-foreground">You can revise terms or send a new quotation.</p>
            )}
          </div>
        </div>
      )}

      <div className="no-print rounded-xl border border-border bg-card p-4 flex flex-wrap items-center justify-between gap-3 text-xs">
        <div className="space-y-1 min-w-0">
          <div className="font-semibold text-foreground">Customer Acceptance Link</div>
          <div className="text-muted-foreground font-mono truncate max-w-md">/quote/{qt.id}</div>
          <div className="flex flex-wrap gap-3 text-[11px] text-muted-foreground">
            {qt.smsSentAt && <span>SMS sent {formatDateTime(qt.smsSentAt)}</span>}
            {qt.whatsappSentAt && <span>WhatsApp opened {formatDateTime(qt.whatsappSentAt)}</span>}
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <input
            type="tel"
            value={recipientPhone}
            onChange={(e) => setRecipientPhone(e.target.value)}
            placeholder="Customer phone (e.g. 024...)"
            aria-label="Customer phone for WhatsApp or SMS"
            className="h-[36px] w-44 rounded-md border border-input bg-background px-2.5 text-xs"
          />
          <button
            type="button"
            onClick={() => {
              navigator.clipboard?.writeText(quoteLink);
              toast('Customer quotation link copied!');
            }}
            className="inline-flex min-h-[36px] items-center gap-1 rounded-md border border-border px-2.5 font-medium hover:bg-secondary cursor-pointer"
          >
            <Copy className="size-3.5" />
            Copy Link
          </button>
          <button
            type="button"
            onClick={() => navigate(`/quote/${qt.id}`)}
            className="inline-flex min-h-[36px] items-center gap-1 rounded-md border border-border px-2.5 font-medium hover:bg-secondary cursor-pointer"
          >
            <ExternalLink className="size-3.5" />
            Customer View
          </button>
        </div>
      </div>

      <div className="rounded-xl border border-border bg-card p-6 space-y-5">
        <div className="flex flex-wrap justify-between gap-4 border-b border-border pb-4">
          <div className="flex items-start gap-3.5">
            {activeBusiness?.logoUrl && (
              <img
                src={activeBusiness.logoUrl}
                alt={`${activeBusiness.name} logo`}
                className="size-14 shrink-0 rounded-lg border border-border bg-white p-1 object-contain"
              />
            )}
            <div className="space-y-1">
              <p className="text-xs font-semibold uppercase tracking-wider text-primary">{activeBusiness?.name}</p>
              <h1 className="text-2xl font-semibold font-mono">{qt.quoteNumber}</h1>
              <p className="text-sm text-muted-foreground">Prepared for {qt.customerName}</p>
              {qt.subject && <p className="text-sm font-medium text-foreground pt-1">{qt.subject}</p>}
            </div>
          </div>
          <div className="text-right text-sm space-y-1">
            <div>Date: {qt.quoteDate}</div>
            <div>Expires: {qt.expiryDate}</div>
            {qt.branchName && <div className="text-xs text-muted-foreground">Branch: {qt.branchName}</div>}
            {qt.pricingTier && (
              <div className="text-xs text-muted-foreground">
                Pricing: {qt.pricingTier === 'designer' ? 'Designer prices' : 'Non-Designer prices'}
              </div>
            )}
            <div className="pt-1 flex justify-end">
              <StatusLabel status={qt.status} />
            </div>
          </div>
        </div>

        {(qt.jobReference || qt.deliveryDate || qt.artworkStatus) && (
          <div className="grid gap-3 sm:grid-cols-3 rounded-lg bg-muted/40 p-3.5 text-xs">
            <div>
              <span className="text-muted-foreground">Job / artwork reference: </span>
              <span className="font-medium">{qt.jobReference || '—'}</span>
            </div>
            <div>
              <span className="text-muted-foreground">Delivery date: </span>
              <span className="font-medium">{qt.deliveryDate || '—'}</span>
            </div>
            <div>
              <span className="text-muted-foreground">Artwork status: </span>
              <span className="font-medium">{qt.artworkStatus || 'Not specified'}</span>
            </div>
          </div>
        )}

        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="border-b border-border text-xs text-muted-foreground">
              <tr>
                <th className="py-2 text-left">Description</th>
                <th className="py-2 text-right">Qty</th>
                <th className="py-2 text-right">Unit price</th>
                <th className="py-2 text-right">Discount</th>
                <th className="py-2 text-right">Tax %</th>
                <th className="py-2 text-right">Amount</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/60">
              {qt.lines.map((l, idx) => (
                <tr key={idx}>
                  <td className="py-2.5">{l.description}</td>
                  <td className="py-2.5 text-right tabular-nums">{l.quantity}</td>
                  <td className="py-2.5 text-right tabular-nums">{formatMoney(l.unitPrice, currency)}</td>
                  <td className="py-2.5 text-right tabular-nums text-muted-foreground">
                    {formatMoney(l.discount || 0, currency)}
                  </td>
                  <td className="py-2.5 text-right tabular-nums text-muted-foreground">{l.taxRate || 0}%</td>
                  <td className="py-2.5 text-right font-medium tabular-nums">{formatMoney(l.total, currency)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="flex flex-wrap justify-between gap-4 border-t border-border pt-4">
          <div className="text-xs text-muted-foreground max-w-md">{qt.notes}</div>
          <div className="w-full sm:w-64 space-y-1.5 text-sm tabular-nums">
            <div className="flex justify-between">
              <span className="text-muted-foreground">Sub Total</span>
              <span>{formatMoney(subtotal, currency)}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-muted-foreground">
                {qt.discountType === 'percent' && Number(qt.discountValue || 0) > 0
                  ? `Discount (${qt.discountValue}%)`
                  : 'Discount'}
              </span>
              <span>- {formatMoney(discountTotal, currency)}</span>
            </div>
            {qt.leviesApplied && (
              <>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">NHIL ({qt.nhilRate ?? 2.5}%)</span>
                  <span>{formatMoney(Number(qt.nhilAmount || 0), currency)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">GETFund ({qt.getfundRate ?? 2.5}%)</span>
                  <span>{formatMoney(Number(qt.getfundAmount || 0), currency)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">COVID-19 Levy ({qt.covidRate ?? 1.0}%)</span>
                  <span>{formatMoney(Number(qt.covidAmount || 0), currency)}</span>
                </div>
              </>
            )}
            {qt.vatApplied && (
              <div className="flex justify-between">
                <span className="text-muted-foreground">VAT ({qt.vatRate ?? 15.0}%)</span>
                <span>{formatMoney(Number(qt.vatAmount || 0), currency)}</span>
              </div>
            )}
            {(qt.customTaxes || []).map((ct) => (
              <div key={ct.id || ct.name} className="flex justify-between">
                <span className="text-muted-foreground">
                  {ct.name} ({ct.rate}%)
                </span>
                <span>{formatMoney(Number(ct.amount || 0), currency)}</span>
              </div>
            ))}
            {(() => {
              const customTaxSum = (qt.customTaxes || []).reduce((s, t) => s + Number(t.amount || 0), 0);
              const graSum =
                Number(qt.nhilAmount || 0) +
                Number(qt.getfundAmount || 0) +
                Number(qt.covidAmount || 0) +
                Number(qt.vatAmount || 0) +
                customTaxSum;
              const extraLineTax = Math.max(0, Math.round((taxAmount - graSum) * 100) / 100);
              if (qt.leviesApplied || qt.vatApplied || (qt.customTaxes?.length || 0) > 0) {
                return extraLineTax > 0 ? (
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Item Tax</span>
                    <span>{formatMoney(extraLineTax, currency)}</span>
                  </div>
                ) : null;
              }
              return (
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Tax</span>
                  <span>{formatMoney(taxAmount, currency)}</span>
                </div>
              );
            })()}
            <div className="flex justify-between border-t border-border pt-2 text-base font-semibold">
              <span>Total ({currency})</span>
              <span>{formatMoney(qt.total, currency)}</span>
            </div>
          </div>
        </div>
      </div>

      <ConfirmDialog
        open={confirmDelete}
        title={`Delete ${qt.quoteNumber}?`}
        message={
          qt.status === 'converted'
            ? `Permanently delete ${qt.quoteNumber} from quotations? Any invoice already created from it will remain intact.`
            : qt.status === 'accepted'
              ? `This quotation has been accepted by ${qt.customerName}. Permanently delete it?`
              : `Permanently delete quotation ${qt.quoteNumber}?`
        }
        confirmLabel="Delete quotation"
        busy={busy}
        onCancel={() => setConfirmDelete(false)}
        onConfirm={async () => {
          setBusy(true);
          try {
            await api.deleteQuotation(qt.id);
            setConfirmDelete(false);
            await refreshWorkspace();
            toast(`Deleted quotation ${qt.quoteNumber}.`);
            navigate('/sales/quotations', { replace: true });
          } catch (err) {
            toast((err as Error).message, 'error');
          } finally {
            setBusy(false);
          }
        }}
      />
      <BlacklistedCustomerModal
        open={Boolean(blacklistModalMatch)}
        initialMatch={blacklistModalMatch}
        onClose={() => setBlacklistModalMatch(null)}
      />
    </div>
  );
}

export function InvoicesPage() {
  const { workspace, activeBusiness, user, navigate, refreshWorkspace, toast } = useApp();
  const isCeo = user?.role === 'ceo';
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [sortBy, setSortBy] = useState('newest');
  const [voidTarget, setVoidTarget] = useState<Invoice | null>(null);
  const [busy, setBusy] = useState(false);
  const [blacklistModalMatch, setBlacklistModalMatch] = useState<BlacklistMatch | null>(null);

  const bizId = activeBusiness?.id || '';
  const currency = activeBusiness?.currency || 'GHS';

  const allInvoices = useMemo(
    () => (workspace?.invoices || []).filter((i) => i.businessId === bizId),
    [workspace?.invoices, bizId]
  );

  const kpis = useMemo(() => {
    const active = allInvoices.filter((i) => i.status !== 'draft');
    const billed = active.reduce((s, i) => s + Number(i.total || 0), 0);
    const received = active.reduce((s, i) => s + Number(i.paidAmount || 0), 0);
    const outstanding = active.reduce((s, i) => s + getInvoiceCollectibleBalance(i), 0);
    return { billed, received, outstanding };
  }, [allInvoices]);

  const isFromQuotation = (i: Invoice) =>
    Boolean(
      i.convertedFromQuoteId ||
        i.convertedFromQuoteNumber ||
        /converted from [a-z0-9-]+/i.test(i.notes || '')
    );

  const invoices = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = allInvoices
      .filter((i) =>
        statusFilter === 'all'
          ? true
          : statusFilter === 'from_quote'
          ? isFromQuotation(i)
          : i.status === statusFilter
      )
      .filter(
        (i) =>
          !q ||
          `${i.invoiceNumber} ${i.customerName} ${i.subject || ''} ${i.convertedFromQuoteNumber || ''} ${i.notes || ''}`
            .toLowerCase()
            .includes(q)
      );
    if (sortBy === 'balance_desc') {
      return [...list].sort(
        (a, b) => getInvoiceCollectibleBalance(b) - getInvoiceCollectibleBalance(a)
      );
    }
    if (sortBy === 'due_asc') {
      return [...list].sort((a, b) => a.dueDate.localeCompare(b.dueDate));
    }
    return [...list].sort((a, b) => {
      const aKey = `${a.createdAt || a.issueDate || ''}`;
      const bKey = `${b.createdAt || b.issueDate || ''}`;
      return bKey.localeCompare(aKey);
    });
  }, [allInvoices, search, statusFilter, sortBy]);

  const pendingRequests = (workspace?.invoiceRequests || []).filter(
    (r) => r.businessId === bizId && r.status === 'pending'
  );

  async function convertReq(id: string) {
    try {
      const inv = await api.convertInvoiceRequest(id);
      await refreshWorkspace();
      toast(`Converted request into ${inv.invoiceNumber}!`);
      navigate(`/sales/invoices/${inv.id}`);
    } catch (err) {
      const alertMatch = extractBlacklistAlert(err);
      if (alertMatch) {
        setBlacklistModalMatch(alertMatch);
      } else {
        toast((err as Error).message, 'error');
      }
    }
  }

  async function confirmVoid() {
    if (!voidTarget) return;
    setBusy(true);
    try {
      await api.voidInvoice(voidTarget.id);
      setVoidTarget(null);
      await refreshWorkspace();
      toast(`Invoice ${voidTarget.invoiceNumber} voided.`);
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
          <h1 className="text-2xl font-semibold tracking-tight">Invoices</h1>
          <p className="text-sm text-muted-foreground">
            Create, track and settle invoices for the selected business in {currency}.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() =>
              exportCsv(
                'ggap-invoices.csv',
                ['Number', 'Customer', 'Subject', 'Issued', 'Due', 'Total', 'Paid', 'Balance', 'Status'],
                invoices.map((i) => [
                  i.invoiceNumber,
                  i.customerName,
                  i.subject || '',
                  i.issueDate,
                  i.dueDate,
                  i.total,
                  i.paidAmount,
                  getInvoiceCollectibleBalance(i),
                  i.status,
                ])
              )
            }
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-md border border-border bg-card px-3 text-xs font-medium hover:bg-secondary cursor-pointer whitespace-nowrap shrink-0"
          >
            <Download className="size-3.5" />
            Export CSV
          </button>
          <button
            type="button"
            onClick={() => navigate('/sales/invoices/new')}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground hover:bg-primary/90 cursor-pointer whitespace-nowrap shrink-0"
          >
            <Plus className="size-4" />
            New invoice
          </button>
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        <div className="rounded-xl border border-border bg-card p-4 space-y-1">
          <div className="text-xs font-medium tracking-wide text-muted-foreground">Total billed</div>
          <div className="text-2xl font-semibold tabular-nums">{formatMoney(kpis.billed, currency)}</div>
        </div>
        <div className="rounded-xl border border-border bg-card p-4 space-y-1">
          <div className="text-xs font-medium tracking-wide text-muted-foreground">Total received</div>
          <div className="text-2xl font-semibold tabular-nums text-primary">{formatMoney(kpis.received, currency)}</div>
        </div>
        <div className="rounded-xl border border-border bg-card p-4 space-y-1">
          <div className="text-xs font-medium tracking-wide text-muted-foreground">Outstanding</div>
          <div className="text-2xl font-semibold tabular-nums">{formatMoney(kpis.outstanding, currency)}</div>
        </div>
      </div>

      {pendingRequests.length > 0 && (
        <div className="rounded-xl border border-primary/30 bg-primary/5 p-4 space-y-3">
          <div className="text-sm font-semibold text-primary">
            Incoming Customer Invoice Requests ({pendingRequests.length})
          </div>
          <div className="divide-y divide-border/70">
            {pendingRequests.map((req) => (
              <div key={req.id} className="flex flex-wrap items-center justify-between gap-3 py-2.5 text-sm">
                <div>
                  <span className="font-semibold">{req.customerName}</span> · {req.customerPhone}
                  <div className="text-xs text-muted-foreground">
                    {req.lines.length} item(s) · Total {formatMoney(req.total, currency)}
                    {req.notes ? ` · "${req.notes}"` : ''}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => void convertReq(req.id)}
                  className="min-h-[36px] rounded-md bg-primary px-3.5 text-xs font-medium text-primary-foreground cursor-pointer"
                >
                  Convert to Invoice →
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      <FilterBar
        search={search}
        onSearchChange={setSearch}
        searchPlaceholder="Search invoice #, quote #, or customer..."
        filterValue={statusFilter}
        onFilterChange={setStatusFilter}
        filterOptions={[
          { value: 'all', label: 'All statuses' },
          { value: 'from_quote', label: 'Converted from quote' },
          { value: 'draft', label: 'Draft' },
          { value: 'sent', label: 'Sent / Unpaid' },
          { value: 'partial', label: 'Partially Paid' },
          { value: 'paid', label: 'Paid' },
          { value: 'overdue', label: 'Overdue' },
          { value: 'written_off', label: 'Written Off' },
        ]}
        sortValue={sortBy}
        onSortChange={setSortBy}
        sortOptions={[
          { value: 'newest', label: 'Sort: Newest first' },
          { value: 'balance_desc', label: 'Sort: Highest balance' },
          { value: 'due_asc', label: 'Sort: Earliest due date' },
        ]}
      />

      {invoices.length === 0 ? (
        <EmptyState
          icon={FileSpreadsheet}
          title="No invoices found"
          description="Create a new invoice or adjust your status filter."
          actionLabel="New invoice"
          onAction={() => navigate('/sales/invoices/new')}
        />
      ) : (
        <div className="rounded-xl border border-border bg-card overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-muted/50 text-xs text-muted-foreground">
              <tr>
                <th className="px-4 py-3 text-left font-medium">Number</th>
                <th className="px-4 py-3 text-left font-medium">Customer</th>
                <th className="px-4 py-3 text-left font-medium">Issued</th>
                <th className="px-4 py-3 text-left font-medium">Due</th>
                <th className="px-4 py-3 text-right font-medium">Total</th>
                <th className="px-4 py-3 text-right font-medium">Balance</th>
                <th className="px-4 py-3 text-left font-medium">Status</th>
                <th className="px-4 py-3 text-right font-medium">Open</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {invoices.map((inv) => {
                const bal = getInvoiceCollectibleBalance(inv);
                return (
                  <tr
                    key={inv.id}
                    onClick={() => navigate(`/sales/invoices/${inv.id}`)}
                    className="hover:bg-muted/40 cursor-pointer"
                  >
                    <td className="px-4 py-3 font-mono font-semibold text-primary whitespace-nowrap">
                      <div>{inv.invoiceNumber}</div>
                      {(() => {
                        const fromQuote =
                          inv.convertedFromQuoteNumber ||
                          inv.notes?.match(/Converted from ([A-Z0-9-]+)/i)?.[1];
                        return fromQuote ? (
                          <div className="mt-0.5 inline-flex items-center rounded border border-primary/25 bg-primary/10 px-1.5 py-0.5 text-[10px] font-medium text-primary">
                            From {fromQuote}
                          </div>
                        ) : null;
                      })()}
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-medium">{inv.customerName}</div>
                      {inv.subject && (
                        <div className="text-xs text-muted-foreground truncate max-w-[240px]">{inv.subject}</div>
                      )}
                    </td>
                    <td className="px-4 py-3 text-muted-foreground whitespace-nowrap">{inv.issueDate}</td>
                    <td className="px-4 py-3 text-muted-foreground whitespace-nowrap">{inv.dueDate}</td>
                    <td className="px-4 py-3 text-right tabular-nums whitespace-nowrap">
                      {formatMoney(inv.total, currency)}
                    </td>
                    <td
                      className={`px-4 py-3 text-right font-semibold tabular-nums whitespace-nowrap ${
                        bal > 0 && inv.status !== 'draft' ? 'text-destructive' : 'text-foreground'
                      }`}
                    >
                      {formatMoney(bal, currency)}
                    </td>
                    <td className="px-4 py-3">
                      <StatusLabel status={inv.status} />
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap space-x-2" onClick={(e) => e.stopPropagation()}>
                      <button
                        type="button"
                        onClick={() => navigate(`/sales/invoices/${inv.id}`)}
                        className="text-xs font-medium text-foreground hover:text-primary hover:underline cursor-pointer"
                      >
                        Open
                      </button>
                      {isCeo && inv.status !== 'written_off' && (
                        <button
                          type="button"
                          onClick={() => navigate(`/sales/invoices/${inv.id}/edit`)}
                          title={`Edit ${inv.invoiceNumber}`}
                          className="inline-flex items-center gap-1 rounded border border-border px-2 py-1 text-[11px] font-medium text-foreground hover:bg-secondary cursor-pointer"
                        >
                          <Pencil className="size-3" />
                          Edit
                        </button>
                      )}
                      {inv.paidAmount === 0 && inv.status !== 'written_off' && (
                        <button
                          type="button"
                          onClick={() => setVoidTarget(inv)}
                          aria-label={`Void ${inv.invoiceNumber}`}
                          className="inline-flex items-center rounded border border-destructive/30 px-2 py-1 text-xs text-destructive hover:bg-destructive/10 cursor-pointer"
                        >
                          <Trash2 className="size-3" />
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(voidTarget)}
        title={`Void invoice ${voidTarget?.invoiceNumber}?`}
        message={`This will permanently remove unpaid invoice ${voidTarget?.invoiceNumber} and reverse any billed balance for ${voidTarget?.customerName}.`}
        confirmLabel="Void invoice"
        busy={busy}
        onConfirm={() => void confirmVoid()}
        onCancel={() => setVoidTarget(null)}
      />
      <BlacklistedCustomerModal
        open={Boolean(blacklistModalMatch)}
        initialMatch={blacklistModalMatch}
        onClose={() => setBlacklistModalMatch(null)}
      />
    </div>
  );
}

interface BuilderLine extends InvoiceLine {
  quantityInput?: string;
  calcOpen?: boolean;
  category?: CatalogCategory;
  lfSubCategory?: LargeFormatSubCategory;
  designerUnitPrice?: number;
  nonDesignerUnitPrice?: number;
  dimUnit?: DimensionUnit;
  lfMaterial?: LargeFormatMaterial;
}

function DocumentBuilderPage({ mode, editId }: { mode: 'invoice' | 'quotation'; editId?: string }) {
  const { workspace, activeBusiness, user, navigate, refreshWorkspace, toast } = useApp();
  const isCeo = user?.role === 'ceo';
  const bizId = activeBusiness?.id || '';
  const currency = activeBusiness?.currency || 'GHS';
  const vocab = getDocVocabulary(activeBusiness?.industry);
  const isInvoice = mode === 'invoice';
  const isEditing = Boolean(editId);
  const defaultTermDays = isInvoice ? 5 : 14;

  const existingInv = isInvoice && editId
    ? (workspace?.invoices || []).find((i) => i.id === editId)
    : undefined;
  const existingQt = !isInvoice && editId
    ? (workspace?.quotations || []).find((q) => q.id === editId)
    : undefined;
  const existingDoc = isInvoice ? existingInv : existingQt;

  const customers = useMemo(
    () =>
      (workspace?.customers || [])
        .filter((c) => c.businessId === bizId)
        .sort((a, b) => a.name.localeCompare(b.name)),
    [workspace?.customers, bizId]
  );
  const items = useMemo(
    () => (workspace?.items || []).filter((i) => i.businessId === bizId && i.status === 'active'),
    [workspace?.items, bizId]
  );
  const branches = useMemo(
    () => (workspace?.branches || []).filter((b) => b.businessId === bizId && b.status === 'active'),
    [workspace?.branches, bizId]
  );
  const moneyAccounts = useMemo(
    () => (workspace?.moneyAccounts || []).filter((m) => m.businessId === bizId),
    [workspace?.moneyAccounts, bizId]
  );

  const todayIso = new Date().toISOString().slice(0, 10);
  const [hydratedId, setHydratedId] = useState<string | null>(null);
  const [customerId, setCustomerId] = useState<string>('walk-in');
  const [newCustInline, setNewCustInline] = useState({
    name: '',
    partyType: 'individual',
    phone: '',
    email: '',
    address: '',
  });
  const [pricingTier, setPricingTier] = useState<'standard' | 'designer'>('standard');
  const [branchId, setBranchId] = useState<string>(branches[0]?.id || '');
  const [docDate, setDocDate] = useState<string>(todayIso);
  const [endDate, setEndDate] = useState<string>(addDaysIso(todayIso, defaultTermDays));
  const [endDateManual, setEndDateManual] = useState(false);
  const [subject, setSubject] = useState('');
  const [jobReference, setJobReference] = useState('');
  const [deliveryDate, setDeliveryDate] = useState('');
  const [artworkStatus, setArtworkStatus] = useState('Not specified');
  const [quoteStatusEdit, setQuoteStatusEdit] = useState<'draft' | 'sent' | 'accepted' | 'declined'>('sent');
  const [notes, setNotes] = useState(
    activeBusiness?.paymentSettings?.invoicePaymentInstructions || ''
  );
  const [overrideDebtLimit, setOverrideDebtLimit] = useState(false);

  // Deposit & Print Job options
  const pickAccountIdForMethod = (
    accts: { id: string; kind: string }[],
    pm: 'mobile_money' | 'cash' | 'bank_transfer' | 'card'
  ) => {
    const desiredKind = pm === 'cash' ? 'cash' : pm === 'mobile_money' ? 'momo' : 'bank';
    return accts.find((a) => a.kind === desiredKind)?.id || accts[0]?.id || '';
  };
  const [recordDeposit, setRecordDeposit] = useState(false);
  const [depositAmount, setDepositAmount] = useState('');
  const [depositMethod, setDepositMethod] = useState<'mobile_money' | 'cash' | 'bank_transfer' | 'card'>('mobile_money');
  const [depositAccountId, setDepositAccountId] = useState(() =>
    pickAccountIdForMethod(moneyAccounts, 'mobile_money')
  );
  const [depositReference, setDepositReference] = useState('');
  const [keepDepositChangeAsCredit, setKeepDepositChangeAsCredit] = useState(true);
  const [createPrintJobToo, setCreatePrintJobToo] = useState(
    () => activeBusiness?.industry === 'printing_press'
  );

  const activeCustomTaxRules = useMemo(
    () =>
      (activeBusiness?.taxSettings?.customTaxes || []).filter(
        (t) => t.active && t.name.trim() && Number(t.rate) >= 0
      ),
    [activeBusiness?.taxSettings?.customTaxes]
  );
  const [discountType, setDiscountType] = useState<'flat' | 'percent'>('flat');
  const [discountInput, setDiscountInput] = useState<string>('0');
  const [applyTaxes, setApplyTaxes] = useState<boolean>(() => {
    const ts = activeBusiness?.taxSettings;
    const hasStatutory = Boolean(ts?.leviesEnabled || ts?.vatEnabled);
    const hasDefaultCustom = (ts?.customTaxes || []).some((t) => t.active && t.applyByDefault !== false);
    return hasStatutory || hasDefaultCustom;
  });
  const [selectedCustomTaxIds, setSelectedCustomTaxIds] = useState<string[]>(() =>
    (activeBusiness?.taxSettings?.customTaxes || [])
      .filter((t) => t.active && t.applyByDefault !== false)
      .map((t) => t.id)
  );
  const [customTaxesBizSynced, setCustomTaxesBizSynced] = useState<string>(bizId);

  useEffect(() => {
    if (isEditing || hydratedId) return;
    if (customTaxesBizSynced !== bizId) {
      setCustomTaxesBizSynced(bizId);
      const ts = activeBusiness?.taxSettings;
      const defaultCustomIds = (ts?.customTaxes || [])
        .filter((t) => t.active && t.applyByDefault !== false)
        .map((t) => t.id);
      setSelectedCustomTaxIds(defaultCustomIds);
      setApplyTaxes(Boolean(ts?.leviesEnabled || ts?.vatEnabled || defaultCustomIds.length > 0));
    }
  }, [bizId, customTaxesBizSynced, isEditing, hydratedId, activeBusiness?.taxSettings]);

  useEffect(() => {
    if (moneyAccounts.length === 0) return;
    if (!depositAccountId || !moneyAccounts.some((m) => m.id === depositAccountId)) {
      setDepositAccountId(pickAccountIdForMethod(moneyAccounts, depositMethod));
    }
  }, [moneyAccounts, depositAccountId, depositMethod]);

  const [lines, setLines] = useState<BuilderLine[]>([
    {
      itemId: null,
      mode: 'free_text',
      category: 'General Printing',
      description: '',
      quantity: isInvoice ? 0 : 1,
      quantityInput: isInvoice ? '0' : '1',
      unitPrice: 0,
      discount: 0,
      taxRate: 0,
      material: 'flexy',
      widthFt: 3,
      heightFt: 2,
      total: 0,
      calcOpen: false,
    },
  ]);

  // Quick-create modals
  const [customerSearchDraft, setCustomerSearchDraft] = useState('');
  const [custModalOpen, setCustModalOpen] = useState(false);
  const [custForm, setCustForm] = useState({ name: '', partyType: 'individual', phone: '', email: '', address: '' });
  const [custBusy, setCustBusy] = useState(false);

  function openNewCustomerModal(prefillName?: string) {
    const candidateName = (prefillName ?? customerSearchDraft).trim();
    setCustForm((prev) => ({
      ...prev,
      name: candidateName,
    }));
    setCustModalOpen(true);
  }

  const [itemModalIdx, setItemModalIdx] = useState<number | null>(null);
  const [itemForm, setItemForm] = useState({
    name: '',
    code: '',
    category: 'General Printing' as CatalogCategory,
    subCategory: 'banner' as LargeFormatSubCategory,
    material: 'banner' as LargeFormatMaterial,
    dimensionUnit: 'ft' as DimensionUnit,
    length: '',
    breadth: '',
    kind: 'service',
    unit: 'piece',
    unitPrice: '',
    designerUnitPrice: '',
    taxRate: '0',
  });
  const [itemBusy, setItemBusy] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!editId || !existingDoc) return;
    if (hydratedId === existingDoc.id) return;
    setHydratedId(existingDoc.id);
    const hasCust = existingDoc.customerId && existingDoc.customerId !== 'walk-in';
    setCustomerId(hasCust ? existingDoc.customerId : 'walk-in');
    setPricingTier(existingDoc.pricingTier === 'designer' ? 'designer' : 'standard');
    setBranchId(existingDoc.branchId || branches[0]?.id || '');
    setDocDate(
      isInvoice
        ? (existingDoc as Invoice).issueDate || todayIso
        : (existingDoc as Quotation).quoteDate || todayIso
    );
    setEndDate(
      isInvoice
        ? (existingDoc as Invoice).dueDate || addDaysIso(todayIso, defaultTermDays)
        : (existingDoc as Quotation).expiryDate || addDaysIso(todayIso, defaultTermDays)
    );
    setEndDateManual(true);
    setSubject(existingDoc.subject || '');
    setJobReference(existingDoc.jobReference || '');
    setDeliveryDate(existingDoc.deliveryDate || '');
    setArtworkStatus(existingDoc.artworkStatus || 'Not specified');
    setNotes(existingDoc.notes || '');
    const legacyLineDiscSum = (existingDoc.lines || []).reduce((s, l) => s + Math.max(0, Number(l.discount || 0)), 0);
    if (existingDoc.discountType === 'percent' || existingDoc.discountType === 'flat') {
      setDiscountType(existingDoc.discountType);
      setDiscountInput(String(Math.max(0, Number(existingDoc.discountValue ?? 0))));
    } else if (Number(existingDoc.discountTotal || 0) > 0) {
      setDiscountType('flat');
      setDiscountInput(String(Math.round(Number(existingDoc.discountTotal) * 100) / 100));
    } else if (legacyLineDiscSum > 0) {
      setDiscountType('flat');
      setDiscountInput(String(Math.round(legacyLineDiscSum * 100) / 100));
    } else {
      setDiscountType('flat');
      setDiscountInput('0');
    }
    const docCustomIds = (existingDoc.customTaxes || []).map((t) => t.id);
    setSelectedCustomTaxIds(docCustomIds);
    const hasDocTaxes = Boolean(
      existingDoc.leviesApplied || existingDoc.vatApplied || docCustomIds.length > 0
    );
    setApplyTaxes(existingDoc.applyTaxes !== undefined ? Boolean(existingDoc.applyTaxes) : hasDocTaxes);
    if (!isInvoice) {
      const st = (existingDoc as Quotation).status;
      if (st === 'draft' || st === 'sent' || st === 'accepted' || st === 'declined') {
        setQuoteStatusEdit(st);
      }
    }
    const hydratedLines: BuilderLine[] =
      existingDoc.lines && existingDoc.lines.length > 0
        ? existingDoc.lines.map((l) => {
            const matched = l.itemId ? items.find((i) => i.id === l.itemId) : undefined;
            const hasDims = Boolean(l.widthFt && l.heightFt);
            const rawCat: CatalogCategory = matched?.category
              ? matched.category
              : l.material === 'sav' || hasDims
              ? 'Large Format Printing'
              : 'General Printing';
            const inferredCat = getDisplayCatalogCategory(rawCat);
            const inferredSub = isLargeFormatCategory(rawCat)
              ? getLargeFormatSubCategory({
                  category: rawCat,
                  subCategory: matched?.subCategory,
                  material: l.material === 'sav' ? 'sav' : matched?.material,
                  name: matched?.name || l.description,
                }) || 'banner'
              : undefined;
            const mapped: BuilderLine = {
              itemId: l.itemId || null,
              mode: l.mode || (l.itemId ? 'catalog' : 'free_text'),
              category: inferredCat,
              lfSubCategory: inferredSub,
              description: l.description || '',
              quantity: Math.max(1, Number(l.quantity || 1)),
              quantityInput: String(Math.max(1, Number(l.quantity || 1))),
              unitPrice: Math.max(0, Number(l.unitPrice || 0)),
              discount: 0,
              taxRate: 0,
              material: l.material || 'flexy',
              lfMaterial: inferredSub ? subCategoryToMaterial(inferredSub) : l.material === 'sav' ? 'sav' : 'banner',
              dimUnit: 'ft',
              widthFt: l.widthFt,
              heightFt: l.heightFt,
              total: Number(l.total || 0),
              calcOpen: hasDims,
            };
            mapped.total = computeLineTotal(mapped);
            return mapped;
          })
        : [
            {
              itemId: null,
              mode: 'free_text',
              category: 'General Printing',
              description: '',
              quantity: isInvoice ? 0 : 1,
              quantityInput: isInvoice ? '0' : '1',
              unitPrice: 0,
              discount: 0,
              taxRate: 0,
              material: 'flexy',
              widthFt: 3,
              heightFt: 2,
              total: 0,
              calcOpen: false,
            },
          ];
    setLines(hydratedLines);
  }, [editId, existingDoc, hydratedId, branches, items, isInvoice, todayIso, defaultTermDays]);

  function applyQuickItemCalc(next: typeof itemForm): typeof itemForm {
    if (!isLargeFormatCategory(next.category)) return next;
    const enforcedMat: LargeFormatMaterial = subCategoryToMaterial(next.subCategory);
    const normalized = enforcedMat === next.material ? next : { ...next, material: enforcedMat };
    const L = Number(normalized.length);
    const B = Number(normalized.breadth);
    if (normalized.length.trim() !== '' && normalized.breadth.trim() !== '' && L > 0 && B > 0) {
      const calc = calculateLargeFormatPricing({
        length: L,
        breadth: B,
        unit: normalized.dimensionUnit,
        material: enforcedMat,
        business: activeBusiness,
      });
      return {
        ...normalized,
        material: enforcedMat,
        unit: normalized.dimensionUnit,
        unitPrice: String(calc.nonDesignerPrice),
        designerUnitPrice: String(calc.designerPrice),
      };
    }
    return normalized;
  }

  const quickItemIsLF = isLargeFormatCategory(itemForm.category);
  const quickItemLfCalc = useMemo(() => {
    if (!quickItemIsLF) return null;
    const L = Number(itemForm.length);
    const B = Number(itemForm.breadth);
    if (itemForm.length.trim() === '' || itemForm.breadth.trim() === '' || L <= 0 || B <= 0) return null;
    return calculateLargeFormatPricing({
      length: L,
      breadth: B,
      unit: itemForm.dimensionUnit,
      material: subCategoryToMaterial(itemForm.subCategory),
      business: activeBusiness,
    });
  }, [quickItemIsLF, itemForm.length, itemForm.breadth, itemForm.dimensionUnit, itemForm.subCategory, activeBusiness]);

  function handleDocDateChange(nextIso: string) {
    setDocDate(nextIso);
    if (!endDateManual && nextIso) {
      setEndDate(addDaysIso(nextIso, defaultTermDays));
    }
  }

  function handlePricingTierChange(nextTier: 'standard' | 'designer') {
    setPricingTier(nextTier);
    setLines((prev) =>
      prev.map((l) => {
        const matched = l.itemId ? items.find((i) => i.id === l.itemId) : undefined;
        const cat = matched?.category || l.category || 'Others';
        if (!isLargeFormatCategory(cat)) return l;

        if (l.calcOpen && l.widthFt && l.heightFt) {
          const lfSub: LargeFormatSubCategory =
            l.lfSubCategory ||
            getLargeFormatSubCategory({
              category: cat,
              subCategory: matched?.subCategory,
              material: l.lfMaterial || (l.material === 'sav' ? 'sav' : matched?.material),
              name: matched?.name || l.description,
            }) ||
            'banner';
          const lfMat: LargeFormatMaterial = subCategoryToMaterial(lfSub);
          const dimUnit: DimensionUnit = l.dimUnit || matched?.dimensionUnit || 'ft';
          const calc = calculateLargeFormatPricing({
            length: l.widthFt,
            breadth: l.heightFt,
            unit: dimUnit,
            material: lfMat,
            business: activeBusiness,
          });
          const unitPrice = nextTier === 'designer' ? calc.designerPrice : calc.nonDesignerPrice;
          const label = matched ? matched.name : lfSub === 'labels' ? 'LABEL (SAV)' : lfMat === 'sav' ? 'SAV' : 'BANNER';
          const unitLbl = dimUnit === 'inches' ? 'in' : 'ft';
          const next: BuilderLine = {
            ...l,
            lfSubCategory: lfSub,
            lfMaterial: lfMat,
            dimUnit,
            unitPrice,
            nonDesignerUnitPrice: calc.nonDesignerPrice,
            designerUnitPrice: calc.designerPrice,
            description: `${label} ${l.widthFt} x ${l.heightFt} ${unitLbl} (${calc.areaSqft} sq.ft)`,
          };
          next.total = computeLineTotal(next);
          return next;
        }

        if (matched) {
          const unitPrice = getEffectiveItemPrice(matched, nextTier);
          const next: BuilderLine = { ...l, unitPrice };
          next.total = computeLineTotal(next);
          return next;
        }

        return l;
      })
    );
  }

  function updateLine(idx: number, patch: Partial<BuilderLine>) {
    setLines((prev) =>
      prev.map((l, i) => {
        if (i !== idx) return l;
        const next: BuilderLine = { ...l, ...patch };
        next.total = computeLineTotal(next);
        return next;
      })
    );
  }

  function applySqftCalc(
    idx: number,
    lfSubOrMat: LargeFormatSubCategory | LargeFormatMaterial,
    lengthVal: number,
    breadthVal: number,
    dimUnit: DimensionUnit = 'ft',
    categoryOverride?: CatalogCategory
  ) {
    const L = Math.max(0, Number(lengthVal || 0));
    const B = Math.max(0, Number(breadthVal || 0));
    const current = lines[idx];
    const matched = current?.itemId ? items.find((i) => i.id === current.itemId) : undefined;
    const rawCat = categoryOverride || matched?.category || current?.category || LARGE_FORMAT_CATEGORY;
    const activeCat: CatalogCategory = isLargeFormatCategory(rawCat) ? LARGE_FORMAT_CATEGORY : (rawCat as CatalogCategory);
    const lfSub: LargeFormatSubCategory =
      lfSubOrMat === 'labels' || lfSubOrMat === 'banner' || lfSubOrMat === 'sav'
        ? lfSubOrMat
        : current?.lfSubCategory || 'banner';
    const effectiveMaterial: LargeFormatMaterial = subCategoryToMaterial(lfSub);
    const calc = calculateLargeFormatPricing({
      length: L,
      breadth: B,
      unit: dimUnit,
      material: effectiveMaterial,
      business: activeBusiness,
    });
    const unitPrice = pricingTier === 'designer' ? calc.designerPrice : calc.nonDesignerPrice;
    const label = matched ? matched.name : lfSub === 'labels' ? 'LABEL (SAV)' : effectiveMaterial === 'sav' ? 'SAV' : 'BANNER';
    const unitLbl = dimUnit === 'inches' ? 'in' : 'ft';
    updateLine(idx, {
      category: activeCat,
      lfSubCategory: lfSub,
      lfMaterial: effectiveMaterial,
      material: effectiveMaterial === 'sav' ? 'sav' : 'flexy',
      dimUnit,
      widthFt: L,
      heightFt: B,
      unitPrice,
      nonDesignerUnitPrice: calc.nonDesignerPrice,
      designerUnitPrice: calc.designerPrice,
      ...(L > 0 && B > 0
        ? { description: `${label} ${L} x ${B} ${unitLbl} (${calc.areaSqft} sq.ft)` }
        : {}),
    });
  }

  function selectCatalogItem(idx: number, selectedItemId: string) {
    if (!selectedItemId) {
      updateLine(idx, { itemId: null, mode: 'free_text' });
      return;
    }
    const itm = items.find((i) => i.id === selectedItemId);
    if (!itm) return;
    const cat = getDisplayCatalogCategory(itm.category);
    const isLF = isLargeFormatCategory(itm.category);
    const lfSub = isLF ? getLargeFormatSubCategory(itm) || 'banner' : undefined;
    const enforcedMat: LargeFormatMaterial | undefined = isLF ? subCategoryToMaterial(lfSub) : undefined;
    updateLine(idx, {
      itemId: itm.id,
      mode: 'catalog',
      category: cat,
      lfSubCategory: lfSub,
      description: itm.name,
      unitPrice: getEffectiveItemPrice(itm, pricingTier),
      nonDesignerUnitPrice: isLF ? itm.unitPrice : undefined,
      designerUnitPrice: isLF ? itm.designerUnitPrice : undefined,
      lfMaterial: enforcedMat,
      material: isLF && enforcedMat === 'sav' ? 'sav' : 'flexy',
      dimUnit: isLF ? itm.dimensionUnit || 'ft' : undefined,
      widthFt: isLF && itm.length ? itm.length : lines[idx]?.widthFt,
      heightFt: isLF && itm.breadth ? itm.breadth : lines[idx]?.heightFt,
      taxRate: 0,
      calcOpen: isLF ? lines[idx]?.calcOpen : false,
    });
  }

  function addLine() {
    setLines((prev) => [
      ...prev,
      {
        itemId: null,
        mode: 'free_text',
        category: 'General Printing',
        description: '',
        quantity: isInvoice ? 0 : 1,
        quantityInput: isInvoice ? '0' : '1',
        unitPrice: 0,
        discount: 0,
        taxRate: 0,
        material: 'flexy',
        lfMaterial: 'banner',
        dimUnit: 'ft',
        widthFt: 0,
        heightFt: 0,
        total: 0,
        calcOpen: false,
      },
    ]);
  }

  function removeLine(idx: number) {
    if (lines.length <= 1) return;
    setLines((prev) => prev.filter((_, i) => i !== idx));
  }

  const totals = useMemo(() => {
    const subtotal = Math.round(
      lines.reduce((s, l) => s + Math.max(0, Number(l.quantity ?? 0)) * Math.max(0, Number(l.unitPrice || 0)), 0) * 100
    ) / 100;
    const rawDiscNum = Math.max(0, Number(discountInput || 0));
    const safeDiscNum = Number.isFinite(rawDiscNum) ? rawDiscNum : 0;
    const discountValue = discountType === 'percent' ? Math.min(100, safeDiscNum) : safeDiscNum;
    const discountTotal =
      discountType === 'percent'
        ? Math.round(subtotal * (discountValue / 100) * 100) / 100
        : Math.min(subtotal, Math.round(discountValue * 100) / 100);
    const taxableBase = Math.max(0, Math.round((subtotal - discountTotal) * 100) / 100);
    const gra = computeGraLevies(taxableBase, activeBusiness?.taxSettings, {
      selectedCustomTaxIds,
      applyTaxes,
    });
    const lineTaxTotal = 0;
    const taxTotal = applyTaxes ? Math.round(gra.totalGraTax * 100) / 100 : 0;
    const grandTotal = Math.round(Math.max(0, taxableBase + taxTotal) * 100) / 100;
    return { subtotal, discountValue, discountTotal, lineTaxTotal, gra, taxTotal, grandTotal };
  }, [lines, discountType, discountInput, activeBusiness?.taxSettings, selectedCustomTaxIds, applyTaxes]);

  const selectedCustomer =
    customerId === 'walk-in' || customerId === 'new-inline'
      ? undefined
      : customers.find((c) => c.id === customerId);
  const custLimit = selectedCustomer?.debtLimit || activeBusiness?.debtLimit || 200;
  const availableCustCredit =
    !isEditing && isInvoice && selectedCustomer
      ? Math.max(0, Math.round(Number(selectedCustomer.creditBalance || 0) * 100) / 100)
      : 0;
  const creditAppliedPreview = Math.min(totals.grandTotal, availableCustCredit);
  const billPayablePreview = Math.max(
    0,
    Math.round((totals.grandTotal - creditAppliedPreview) * 100) / 100
  );
  const depositNow =
    !isEditing && isInvoice && recordDeposit
      ? Math.max(0, Math.round(Number(depositAmount || 0) * 100) / 100)
      : 0;
  const depositAppliedPreview = Math.min(billPayablePreview, depositNow);
  const depositOverpaymentPreview = Math.max(
    0,
    Math.round((depositNow - billPayablePreview) * 100) / 100
  );
  const editDeltaExposure =
    isEditing && isInvoice && existingInv
      ? existingInv.status !== 'draft' && existingInv.customerId === selectedCustomer?.id
        ? Math.max(0, totals.grandTotal - Number(existingInv.total || 0))
        : Math.max(
            0,
            totals.grandTotal - Number(existingInv.creditApplied || 0) - Number(existingInv.paidAmount || 0)
          )
      : Math.max(0, billPayablePreview - depositAppliedPreview);
  const exceedsDebtLimit = Boolean(
    isInvoice &&
      selectedCustomer &&
      editDeltaExposure > 0 &&
      selectedCustomer.balance + editDeltaExposure > custLimit
  );

  const [blacklistModalMatch, setBlacklistModalMatch] = useState<BlacklistMatch | null>(null);
  const liveBlacklistMatch = useMemo(
    () =>
      findBlacklistedCustomerMatch({
        businessId: bizId,
        customers: workspace?.customers || [],
        invoices: workspace?.invoices || [],
        customerId: customerId === 'walk-in' || customerId === 'new-inline' ? undefined : customerId,
        name: customerId === 'new-inline' ? newCustInline.name : selectedCustomer?.name,
        phone: customerId === 'new-inline' ? newCustInline.phone : selectedCustomer?.phone,
        email: customerId === 'new-inline' ? newCustInline.email : selectedCustomer?.email,
      }),
    [
      bizId,
      workspace?.customers,
      workspace?.invoices,
      customerId,
      newCustInline.name,
      newCustInline.phone,
      newCustInline.email,
      selectedCustomer,
    ]
  );

  const quickCustBlacklistMatch = useMemo(
    () =>
      findBlacklistedCustomerMatch({
        businessId: bizId,
        customers: workspace?.customers || [],
        invoices: workspace?.invoices || [],
        name: custForm.name,
        phone: custForm.phone,
        email: custForm.email,
      }),
    [bizId, workspace?.customers, workspace?.invoices, custForm.name, custForm.phone, custForm.email]
  );

  const [writtenOffAcknowledged, setWrittenOffAcknowledged] = useState(false);
  const [writtenOffConfirmOpen, setWrittenOffConfirmOpen] = useState(false);
  const [pendingSubmitTarget, setPendingSubmitTarget] = useState<'draft' | 'sent' | 'preserve' | null>(null);

  const liveWrittenOffMatch = useMemo(() => {
    if (!isInvoice) return null;
    return findWrittenOffDebtMatches({
      businessId: bizId,
      customers: workspace?.customers || [],
      invoices: workspace?.invoices || [],
      customerId: customerId === 'walk-in' || customerId === 'new-inline' ? undefined : customerId,
      phone: customerId === 'new-inline' ? newCustInline.phone : selectedCustomer?.phone,
    });
  }, [
    isInvoice,
    bizId,
    workspace?.customers,
    workspace?.invoices,
    customerId,
    newCustInline.phone,
    selectedCustomer?.phone,
  ]);

  const quickCustWrittenOffMatch = useMemo(() => {
    if (!isInvoice) return null;
    return findWrittenOffDebtMatches({
      businessId: bizId,
      customers: workspace?.customers || [],
      invoices: workspace?.invoices || [],
      phone: custForm.phone,
    });
  }, [isInvoice, bizId, workspace?.customers, workspace?.invoices, custForm.phone]);

  useEffect(() => {
    setWrittenOffAcknowledged(false);
  }, [customerId, newCustInline.phone, selectedCustomer?.phone]);

  async function saveQuickCustomer(e: React.FormEvent) {
    e.preventDefault();
    if (quickCustBlacklistMatch) {
      setBlacklistModalMatch(quickCustBlacklistMatch);
      return;
    }
    setCustBusy(true);
    try {
      const created = await api.createCustomer({ businessId: bizId, ...custForm });
      await refreshWorkspace();
      setCustomerId(created.id);
      setCustomerSearchDraft('');
      setCustForm({ name: '', partyType: 'individual', phone: '', email: '', address: '' });
      setCustModalOpen(false);
      toast(`Customer "${created.name}" created and selected.`);
    } catch (err) {
      const alertMatch = extractBlacklistAlert(err);
      if (alertMatch) {
        setBlacklistModalMatch(alertMatch);
      } else {
        toast((err as Error).message, 'error');
      }
    } finally {
      setCustBusy(false);
    }
  }

  async function saveQuickItem(e: React.FormEvent) {
    e.preventDefault();
    if (itemModalIdx === null) return;
    setItemBusy(true);
    try {
      const isLF = isLargeFormatCategory(itemForm.category);
      const effectiveSub = isLF ? itemForm.subCategory : undefined;
      const effectiveMat: LargeFormatMaterial = subCategoryToMaterial(effectiveSub);
      const lenNum = Number(itemForm.length);
      const brdNum = Number(itemForm.breadth);
      const hasDims = isLF && itemForm.length.trim() !== '' && itemForm.breadth.trim() !== '' && lenNum > 0 && brdNum > 0;
      const rates = isLF ? getBusinessSqftRates(effectiveMat, activeBusiness) : undefined;
      const designerVal =
        isLF && itemForm.designerUnitPrice.trim() !== '' ? Number(itemForm.designerUnitPrice) : undefined;
      const created = await api.createItem({
        businessId: bizId,
        name: itemForm.name,
        code: itemForm.code,
        category: itemForm.category,
        ...(isLF && effectiveSub ? { subCategory: effectiveSub } : {}),
        kind: itemForm.kind,
        unit: itemForm.unit || (hasDims ? itemForm.dimensionUnit : isLF ? 'sq.ft' : 'piece'),
        unitPrice: Number(itemForm.unitPrice || 0),
        ...(isLF
          ? {
              material: effectiveMat,
              ...(hasDims ? { length: lenNum, breadth: brdNum, dimensionUnit: itemForm.dimensionUnit } : {}),
              ...(hasDims && rates
                ? { pricePerSqft: rates.nonDesignerRate, designerPricePerSqft: rates.designerRate }
                : {}),
              ...(designerVal !== undefined ? { designerUnitPrice: designerVal } : {}),
            }
          : {}),
        taxRate: Number(itemForm.taxRate || 0),
      });
      await refreshWorkspace();
      const createdSub = isLF ? getLargeFormatSubCategory(created) || effectiveSub || 'banner' : undefined;
      updateLine(itemModalIdx, {
        itemId: created.id,
        mode: 'catalog',
        category: getDisplayCatalogCategory(created.category || itemForm.category),
        lfSubCategory: createdSub,
        description: created.name,
        unitPrice: getEffectiveItemPrice(created, pricingTier),
        nonDesignerUnitPrice: isLF ? created.unitPrice : undefined,
        designerUnitPrice: isLF ? created.designerUnitPrice : undefined,
        lfMaterial: isLF ? subCategoryToMaterial(createdSub) : undefined,
        material: isLF && subCategoryToMaterial(createdSub) === 'sav' ? 'sav' : 'flexy',
        dimUnit: isLF ? created.dimensionUnit || itemForm.dimensionUnit : undefined,
        widthFt: hasDims ? lenNum : undefined,
        heightFt: hasDims ? brdNum : undefined,
        taxRate: created.taxRate || 0,
        calcOpen: false,
      });
      setItemForm({
        name: '',
        code: '',
        category: 'General Printing',
        subCategory: 'banner',
        material: 'banner',
        dimensionUnit: 'ft',
        length: '',
        breadth: '',
        kind: 'service',
        unit: 'piece',
        unitPrice: '',
        designerUnitPrice: '',
        taxRate: '0',
      });
      setItemModalIdx(null);
      toast(`Catalogue item "${created.name}" added.`);
    } catch (err) {
      toast((err as Error).message, 'error');
    } finally {
      setItemBusy(false);
    }
  }

  async function submitDocument(
    targetStatus: 'draft' | 'sent' | 'preserve',
    opts?: { skipWrittenOffAck?: boolean }
  ) {
    if (!subject.trim()) {
      toast('Please enter a subject for this document.', 'error');
      return;
    }
    if (customerId === 'new-inline' && !newCustInline.name.trim()) {
      toast('Please enter the new customer name.', 'error');
      return;
    }
    if (!isEditing || !isInvoice || existingInv?.status === 'draft') {
      if (liveBlacklistMatch) {
        setBlacklistModalMatch(liveBlacklistMatch);
        return;
      }
      if (
        isInvoice &&
        liveWrittenOffMatch &&
        !writtenOffAcknowledged &&
        !opts?.skipWrittenOffAck &&
        targetStatus !== 'draft'
      ) {
        setPendingSubmitTarget(targetStatus);
        setWrittenOffConfirmOpen(true);
        return;
      }
    }
    if (isEditing && isInvoice && existingInv && totals.grandTotal < Number(existingInv.paidAmount || 0) - 0.01) {
      toast(
        `Invoice total (${formatMoney(totals.grandTotal, currency)}) cannot be less than already paid (${formatMoney(existingInv.paidAmount, currency)}).`,
        'error'
      );
      return;
    }

    const cleanLines = lines
      .map((l) => {
        const matched = l.itemId ? items.find((i) => i.id === l.itemId) : undefined;
        const cat = getDisplayCatalogCategory(matched?.category || l.category || 'General Printing');
        const isLF = isLargeFormatCategory(cat);
        const subCategory = isLF ? l.lfSubCategory || getLargeFormatSubCategory(matched) || 'banner' : undefined;
        const dimUnit: DimensionUnit = l.dimUnit || matched?.dimensionUnit || 'ft';
        const hasDims = Boolean(l.calcOpen && isLF && l.widthFt && l.heightFt && l.widthFt > 0 && l.heightFt > 0);
        return {
          itemId: l.itemId,
          mode: l.mode || 'free_text',
          category: cat,
          ...(isLF && subCategory ? { subCategory } : {}),
          unit: matched?.unit || (hasDims ? dimUnit : isLF ? 'sq.ft' : 'piece'),
          ...(isLF && l.designerUnitPrice !== undefined ? { designerUnitPrice: l.designerUnitPrice } : {}),
          description: l.description.trim() || subject.trim(),
          quantity: isInvoice ? Math.max(0, Number(l.quantity ?? 0)) : Math.max(1, Number(l.quantity || 1)),
          unitPrice: Math.max(0, Number(l.unitPrice || 0)),
          discount: 0,
          taxRate: 0,
          material: hasDims ? (subCategoryToMaterial(subCategory) === 'sav' ? 'sav' : 'flexy') : undefined,
          widthFt: hasDims ? (dimUnit === 'inches' ? Math.round(((l.widthFt || 0) / 12) * 100) / 100 : l.widthFt) : undefined,
          heightFt: hasDims ? (dimUnit === 'inches' ? Math.round(((l.heightFt || 0) / 12) * 100) / 100 : l.heightFt) : undefined,
          total: l.total,
        };
      })
      .filter((l) => l.description.length > 0);

    if (cleanLines.length === 0) {
      toast('Add at least one line item.', 'error');
      return;
    }

    if (isInvoice && cleanLines.some((l) => !(l.quantity > 0))) {
      toast(`Enter a valid ${vocab.qtyCol.toLowerCase()} (greater than 0) for each item.`, 'error');
      return;
    }

    const isInlineNewCust = customerId === 'new-inline';
    const effectiveCustomerId = isInlineNewCust ? 'walk-in' : customerId;
    const effectiveCustomerName = isInlineNewCust
      ? newCustInline.name.trim()
      : selectedCustomer?.name || 'Walk-in customer';
    const newCustomerPayload = isInlineNewCust
      ? {
          name: newCustInline.name.trim(),
          partyType: newCustInline.partyType,
          phone: newCustInline.phone.trim(),
          email: newCustInline.email.trim(),
          address: newCustInline.address.trim(),
        }
      : undefined;

    const chosenBranch = branches.find((b) => b.id === branchId);
    setSubmitting(true);
    try {
      if (isEditing && editId && existingDoc) {
        if (isInvoice) {
          const updated = await api.updateInvoice(editId, {
            customerId: effectiveCustomerId,
            customerName: effectiveCustomerName,
            ...(newCustomerPayload ? { newCustomer: newCustomerPayload } : {}),
            pricingTier,
            branchId: chosenBranch?.id || '',
            branchName: chosenBranch?.name || 'Head office',
            subject: subject.trim(),
            jobReference: jobReference.trim(),
            deliveryDate: deliveryDate || '',
            artworkStatus,
            issueDate: docDate,
            dueDate: endDate,
            ...(targetStatus === 'draft' || targetStatus === 'sent' ? { status: targetStatus } : {}),
            notes,
            overrideDebtLimit,
            discountType,
            discountValue: totals.discountValue,
            applyTaxes,
            selectedCustomTaxIds: applyTaxes ? selectedCustomTaxIds : [],
            lines: cleanLines,
          });
          await refreshWorkspace();
          toast(`Invoice ${updated.invoiceNumber} updated!`);
          navigate(`/sales/invoices/${updated.id}`);
        } else {
          const updated = await api.updateQuotation(editId, {
            customerId: effectiveCustomerId,
            customerName: effectiveCustomerName,
            ...(newCustomerPayload ? { newCustomer: newCustomerPayload } : {}),
            pricingTier,
            branchId: chosenBranch?.id || '',
            branchName: chosenBranch?.name || 'Head office',
            subject: subject.trim(),
            jobReference: jobReference.trim(),
            deliveryDate: deliveryDate || '',
            artworkStatus,
            quoteDate: docDate,
            expiryDate: endDate,
            status: targetStatus === 'draft' || targetStatus === 'sent' ? targetStatus : quoteStatusEdit,
            notes,
            discountType,
            discountValue: totals.discountValue,
            applyTaxes,
            selectedCustomTaxIds: applyTaxes ? selectedCustomTaxIds : [],
            lines: cleanLines,
          });
          await refreshWorkspace();
          toast(`Quotation ${updated.quoteNumber} updated!`);
          navigate(`/sales/quotations/${updated.id}`);
        }
      } else if (isInvoice) {
        const resolvedStatus = targetStatus === 'draft' ? 'draft' : 'sent';
        const created = await api.createInvoice({
          businessId: bizId,
          customerId: effectiveCustomerId,
          customerName: effectiveCustomerName,
          ...(newCustomerPayload ? { newCustomer: newCustomerPayload } : {}),
          pricingTier,
          branchId: chosenBranch?.id,
          branchName: chosenBranch?.name || 'Head office',
          subject: subject.trim(),
          jobReference: jobReference.trim() || undefined,
          deliveryDate: deliveryDate || undefined,
          artworkStatus,
          issueDate: docDate,
          dueDate: endDate,
          status: resolvedStatus,
          notes,
          overrideDebtLimit,
          applyCustomerCredit: true,
          discountType,
          discountValue: totals.discountValue,
          applyTaxes,
          selectedCustomTaxIds: applyTaxes ? selectedCustomTaxIds : [],
          lines: cleanLines,
          ...(resolvedStatus !== 'draft' && recordDeposit && depositNow > 0
            ? {
                initialPayment: {
                  amount: depositNow,
                  method: depositMethod,
                  moneyAccountId: depositAccountId || moneyAccounts[0]?.id,
                  reference: depositReference.trim(),
                  keepChangeAsCredit: keepDepositChangeAsCredit,
                },
              }
            : {}),
        });

        if (resolvedStatus !== 'draft' && createPrintJobToo && activeBusiness?.industry === 'printing_press') {
          const firstCalc = lines.find((l) => l.calcOpen && isLargeFormatCategory(l.category));
          await api.createPrintJob({
            businessId: bizId,
            title: subject.trim(),
            customerId: created.customerId === 'walk-in' ? null : created.customerId,
            customerName: created.customerName || effectiveCustomerName,
            material: firstCalc?.material || 'flexy',
            widthFt: firstCalc?.widthFt || 3,
            heightFt: firstCalc?.heightFt || 2,
            quantity: cleanLines[0]?.quantity || 1,
            isDesignerRate: pricingTier === 'designer',
            baseAmount: Math.max(0, Number(created.subtotal || 0) - Number(created.discountTotal || 0)),
            quotedAmount: Math.max(0, Number(created.subtotal || 0) - Number(created.discountTotal || 0)),
            dueDate: deliveryDate || endDate,
            invoiceId: created.id,
            invoiceNumber: created.invoiceNumber,
            notes: `Linked to ${created.invoiceNumber}${jobReference ? ` · Ref: ${jobReference}` : ''}`,
          });
        }

        await refreshWorkspace();
        toast(
          resolvedStatus === 'draft'
            ? `Draft invoice ${created.invoiceNumber} saved.`
            : Number(created.creditApplied || 0) > 0
            ? `Invoice ${created.invoiceNumber} issued! ${formatMoney(Number(created.creditApplied || 0), currency)} account credit deducted automatically.`
            : `Invoice ${created.invoiceNumber} issued!`
        );
        navigate(`/sales/invoices/${created.id}`);
      } else {
        const resolvedStatus = targetStatus === 'draft' ? 'draft' : 'sent';
        const created = await api.createQuotation({
          businessId: bizId,
          customerId: effectiveCustomerId,
          customerName: effectiveCustomerName,
          ...(newCustomerPayload ? { newCustomer: newCustomerPayload } : {}),
          pricingTier,
          branchId: chosenBranch?.id,
          branchName: chosenBranch?.name || 'Head office',
          subject: subject.trim(),
          jobReference: jobReference.trim() || undefined,
          deliveryDate: deliveryDate || undefined,
          artworkStatus,
          quoteDate: docDate,
          expiryDate: endDate,
          status: resolvedStatus,
          notes,
          discountType,
          discountValue: totals.discountValue,
          applyTaxes,
          selectedCustomTaxIds: applyTaxes ? selectedCustomTaxIds : [],
          lines: cleanLines,
        });
        await refreshWorkspace();
        toast(
          resolvedStatus === 'draft'
            ? `Draft quotation ${created.quoteNumber} saved.`
            : `Quotation ${created.quoteNumber} created!`
        );
        navigate(`/sales/quotations/${created.id}`);
      }
    } catch (err) {
      const alertMatch = extractBlacklistAlert(err);
      if (alertMatch) {
        setBlacklistModalMatch(alertMatch);
      } else {
        toast((err as Error).message, 'error');
      }
    } finally {
      setSubmitting(false);
    }
  }

  if (isEditing && !isCeo) {
    return (
      <div className="max-w-xl rounded-xl border border-border bg-card p-6 text-center space-y-3">
        <ShieldAlert className="mx-auto size-8 text-destructive" />
        <h2 className="text-lg font-semibold">CEO Access Only</h2>
        <p className="text-sm text-muted-foreground">
          Only the CEO can edit created {isInvoice ? 'invoices' : 'quotations'}.
        </p>
        <button
          type="button"
          onClick={() => navigate(isInvoice ? `/sales/invoices/${editId}` : `/sales/quotations/${editId}`)}
          className="rounded-md bg-primary px-4 py-2 text-xs font-medium text-primary-foreground cursor-pointer"
        >
          Back to {isInvoice ? 'Invoice' : 'Quotation'}
        </button>
      </div>
    );
  }

  if (isEditing && !existingDoc) {
    return (
      <div className="max-w-xl rounded-xl border border-border bg-card p-6 text-center space-y-3">
        <h2 className="text-lg font-semibold">{isInvoice ? 'Invoice' : 'Quotation'} not found</h2>
        <button
          type="button"
          onClick={() => navigate(isInvoice ? '/sales/invoices' : '/sales/quotations')}
          className="rounded-md bg-primary px-4 py-2 text-xs font-medium text-primary-foreground cursor-pointer"
        >
          Back to {isInvoice ? 'Invoices' : 'Quotations'}
        </button>
      </div>
    );
  }

  if (isEditing && !isInvoice && existingQt?.status === 'converted') {
    return (
      <div className="max-w-xl rounded-xl border border-border bg-card p-6 text-center space-y-3">
        <h2 className="text-lg font-semibold">Converted Quotation Locked</h2>
        <p className="text-sm text-muted-foreground">
          Quotation {existingQt.quoteNumber} has already been converted to an invoice and cannot be edited.
        </p>
        <button
          type="button"
          onClick={() => navigate(`/sales/quotations/${existingQt.id}`)}
          className="rounded-md bg-primary px-4 py-2 text-xs font-medium text-primary-foreground cursor-pointer"
        >
          Back to Quotation
        </button>
      </div>
    );
  }

  const customerLockedForPaidInvoice = Boolean(
    isEditing && isInvoice && existingInv && existingInv.status !== 'draft' && Number(existingInv.paidAmount || 0) > 0.01
  );

  return (
    <div className="w-full min-w-0 max-w-5xl space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={() =>
            navigate(
              isEditing && editId
                ? isInvoice
                  ? `/sales/invoices/${editId}`
                  : `/sales/quotations/${editId}`
                : isInvoice
                ? '/sales/invoices'
                : '/sales/quotations'
            )
          }
          className="text-sm text-muted-foreground hover:text-foreground cursor-pointer"
        >
          ← Back to {isEditing ? (isInvoice ? existingInv?.invoiceNumber || 'invoice' : existingQt?.quoteNumber || 'quotation') : isInvoice ? 'invoices' : 'quotations'}
        </button>
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          void submitDocument(
            isEditing
              ? isInvoice && existingInv?.status === 'draft'
                ? 'draft'
                : 'preserve'
              : 'sent'
          );
        }}
        className="rounded-xl border border-border bg-card overflow-hidden"
      >
        <div className="border-b border-border px-4 py-3.5 sm:px-6 sm:py-4 flex flex-wrap items-center justify-between gap-2">
          <h1 className="text-xl font-semibold tracking-tight">
            {isEditing
              ? `Edit ${isInvoice ? `Invoice ${existingInv?.invoiceNumber || ''}` : `Quotation ${existingQt?.quoteNumber || ''}`}`
              : `Add ${vocab.docPrefix} ${isInvoice ? 'invoice' : 'quotation'}`}
          </h1>
          {isEditing && !isInvoice && (
            <div className="flex items-center gap-2 text-xs">
              <span className="text-muted-foreground font-medium">Status:</span>
              <select
                value={quoteStatusEdit}
                onChange={(e) =>
                  setQuoteStatusEdit(e.target.value as 'draft' | 'sent' | 'accepted' | 'declined')
                }
                className="h-8 rounded-md border border-input bg-background px-2.5 text-xs font-medium"
              >
                <option value="draft">Draft</option>
                <option value="sent">Sent</option>
                <option value="accepted">Accepted</option>
                <option value="declined">Declined</option>
              </select>
            </div>
          )}
        </div>

        <div className="p-4 sm:p-6 space-y-6">
          {exceedsDebtLimit && (
            <div className="rounded-lg border border-amber-500/40 bg-amber-500/10 p-3.5 text-xs space-y-2">
              <div className="flex items-center gap-2 font-semibold text-amber-700 dark:text-amber-400">
                <ShieldAlert className="size-4 shrink-0" />
                Customer debt limit ({formatMoney(custLimit, currency)}) would be exceeded (current balance:{' '}
                {formatMoney(selectedCustomer?.balance || 0, currency)}).
              </div>
              <label className="flex items-center gap-2 cursor-pointer font-medium">
                <input
                  type="checkbox"
                  checked={overrideDebtLimit}
                  onChange={(e) => setOverrideDebtLimit(e.target.checked)}
                  className="size-4 accent-primary"
                />
                Manager override: approve credit above limit
              </label>
            </div>
          )}

          {/* Customer & Pricing Tier */}
          <div className="grid gap-5 md:grid-cols-2">
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <label className="text-sm font-medium text-destructive">
                  {vocab.customerLabel}*
                </label>
                <button
                  type="button"
                  disabled={customerLockedForPaidInvoice}
                  onClick={() => openNewCustomerModal()}
                  className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline cursor-pointer whitespace-nowrap disabled:opacity-50"
                >
                  <Plus className="size-3.5" />
                  {vocab.newCustomerLabel}
                </button>
              </div>
              <CustomerSearchSelect
                customers={customers}
                value={customerId}
                disabled={customerLockedForPaidInvoice}
                allowNewInline={!customerLockedForPaidInvoice}
                walkInLabel="Walk-in customer"
                walkInSubLabel={`One-off ${isInvoice ? 'invoice' : 'quotation'} without saving to directory`}
                newCustomerLabel={vocab.newCustomerLabel}
                onSearchTextChange={setCustomerSearchDraft}
                onCreateWithName={(typed) => openNewCustomerModal(typed)}
                onChange={(next) => {
                  setCustomerId(next);
                  if (next === 'new-inline' && customerSearchDraft.trim() && !newCustInline.name.trim()) {
                    setNewCustInline((prev) => ({ ...prev, name: customerSearchDraft.trim() }));
                  }
                }}
              />
              {customerLockedForPaidInvoice && existingInv && (
                <p className="text-[11px] text-muted-foreground">
                  Customer is locked because {formatMoney(existingInv.paidAmount, currency)} in payments is already recorded.
                </p>
              )}
              {customerId === 'new-inline' && (
                <div className="mt-2 rounded-lg border border-primary/30 bg-primary/5 p-3 space-y-2">
                  <div className="grid gap-2 sm:grid-cols-2">
                    <input
                      required
                      placeholder="Customer full name / company *"
                      value={newCustInline.name}
                      onChange={(e) => setNewCustInline({ ...newCustInline, name: e.target.value })}
                      className="h-9 rounded-md border border-input bg-background px-2.5 text-xs sm:col-span-2"
                    />
                    <input
                      placeholder="Phone number"
                      value={newCustInline.phone}
                      onChange={(e) => setNewCustInline({ ...newCustInline, phone: e.target.value })}
                      className="h-9 rounded-md border border-input bg-background px-2.5 text-xs"
                    />
                    <input
                      type="email"
                      placeholder="Email address"
                      value={newCustInline.email}
                      onChange={(e) => setNewCustInline({ ...newCustInline, email: e.target.value })}
                      className="h-9 rounded-md border border-input bg-background px-2.5 text-xs"
                    />
                    <input
                      placeholder="Address (optional)"
                      value={newCustInline.address}
                      onChange={(e) => setNewCustInline({ ...newCustInline, address: e.target.value })}
                      className="h-9 rounded-md border border-input bg-background px-2.5 text-xs sm:col-span-2"
                    />
                  </div>
                  <p className="text-[11px] text-muted-foreground">
                    This customer will automatically be saved to your Customers list when you save this{' '}
                    {isInvoice ? 'invoice' : 'quotation'}.
                  </p>
                </div>
              )}
              {liveBlacklistMatch && (
                <div className="mt-2">
                  <BlacklistInlineWarning
                    match={liveBlacklistMatch}
                    currency={currency}
                    onReview={() => setBlacklistModalMatch(liveBlacklistMatch)}
                  />
                </div>
              )}
              {liveWrittenOffMatch && (
                <div className="mt-2">
                  <WrittenOffDebtInlineWarning
                    summary={liveWrittenOffMatch}
                    currency={currency}
                    acknowledged={writtenOffAcknowledged}
                    onToggleAcknowledge={setWrittenOffAcknowledged}
                    onOpenInvoice={(invId) => navigate(`/sales/invoices/${invId}`)}
                  />
                </div>
              )}
            </div>

            <div className="space-y-1.5">
              <label className="block text-sm font-medium">Customer type (pricing)</label>
              <select
                value={pricingTier}
                onChange={(e) => handlePricingTierChange(e.target.value as 'standard' | 'designer')}
                className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
              >
                <option value="standard">Non-Designer prices</option>
                <option value="designer">Designer prices</option>
              </select>
              <p className="text-xs text-muted-foreground">
                Designer vs Non-Designer pricing applies to Large Format Printing &amp; Labels (SAV only) items.
              </p>
            </div>
          </div>

          {/* Document #, Branch, Dates */}
          <div className="grid gap-5 md:grid-cols-2 border-t border-border/60 pt-5">
            <div className="space-y-1.5">
              <label className="block text-sm font-medium text-destructive">
                {vocab.docPrefix} {isInvoice ? 'invoice' : 'quotation'}#*
              </label>
              <input
                readOnly
                value={
                  isEditing
                    ? isInvoice
                      ? existingInv?.invoiceNumber || ''
                      : existingQt?.quoteNumber || ''
                    : 'Generated automatically on save'
                }
                className="h-10 w-full rounded-md border border-input bg-muted/40 px-3 text-sm font-mono text-muted-foreground"
              />
            </div>

            <div className="space-y-1.5">
              <label className="block text-sm font-medium">Branch</label>
              <select
                value={branchId}
                onChange={(e) => setBranchId(e.target.value)}
                className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
              >
                {branches.length === 0 ? (
                  <option value="">Head office</option>
                ) : (
                  branches.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name}
                    </option>
                  ))
                )}
              </select>
            </div>

            <div className="space-y-1.5">
              <label className="block text-sm font-medium text-destructive">
                {vocab.docPrefix} {isInvoice ? 'invoice' : 'quotation'} Date*
              </label>
              <input
                type="date"
                required
                value={docDate}
                onChange={(e) => handleDocDateChange(e.target.value)}
                className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
              />
            </div>

            <div className="space-y-1.5">
              <label className="block text-sm font-medium">{isInvoice ? 'Due Date' : 'Expiry Date'}</label>
              <input
                type="date"
                value={endDate}
                onChange={(e) => {
                  setEndDateManual(true);
                  setEndDate(e.target.value);
                }}
                className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
              />
              <p className="text-xs text-muted-foreground">
                Set automatically to {defaultTermDays} days after the {isInvoice ? 'invoice' : 'quotation'} date.
              </p>
            </div>

            <div className="md:col-span-2 space-y-1.5">
              <label className="block text-sm font-medium text-destructive">Subject*</label>
              <input
                required
                placeholder={vocab.subjectPlaceholder}
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
              />
            </div>
          </div>

          {/* Work Details */}
          <div className="border-t border-border/60 pt-5 space-y-4">
            <h2 className="text-sm font-semibold">{vocab.workSectionTitle}</h2>
            <div className="grid gap-4 md:grid-cols-3">
              <div className="space-y-1.5">
                <label className="block text-sm font-medium">{vocab.refLabel}</label>
                <input
                  placeholder="Optional ref or artwork name"
                  value={jobReference}
                  onChange={(e) => setJobReference(e.target.value)}
                  className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
                />
              </div>
              <div className="space-y-1.5">
                <label className="block text-sm font-medium">{vocab.deliveryLabel}</label>
                <input
                  type="date"
                  value={deliveryDate}
                  onChange={(e) => setDeliveryDate(e.target.value)}
                  className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
                />
              </div>
              <div className="space-y-1.5">
                <label className="block text-sm font-medium">{vocab.statusLabel}</label>
                <select
                  value={artworkStatus}
                  onChange={(e) => setArtworkStatus(e.target.value)}
                  className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
                >
                  <option value="Not specified">Not specified</option>
                  <option value="Client supplied">Client supplied</option>
                  <option value="Needs design">Needs design</option>
                  <option value="Design in progress">Design in progress</option>
                  <option value="Approved for print">Approved for print</option>
                </select>
              </div>
            </div>
          </div>

          {/* Line Items Table (Desktop) */}
          <div className="space-y-3 border-t border-border/60 pt-5">
            <div className="hidden lg:block rounded-lg border border-border overflow-visible">
              <table className="w-full text-sm border-collapse">
                <thead className="bg-primary/5 text-[11px] font-semibold uppercase tracking-wide text-foreground rounded-t-lg">
                  <tr className="border-b border-border">
                    <th className="px-3 py-3 text-left min-w-[320px]">Item details</th>
                    <th className="px-3 py-3 text-left w-28">{vocab.qtyCol}</th>
                    <th className="px-3 py-3 text-left w-32">{vocab.priceCol}</th>
                    <th className="px-3 py-3 text-right w-32">Amount</th>
                    <th className="px-2 py-3 w-10" />
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {lines.map((line, idx) => {
                    const matchedItem = line.itemId ? items.find((i) => i.id === line.itemId) : undefined;
                    const lineCategory = (matchedItem?.category || line.category || 'General Printing') as CatalogCategory;
                    const lineIsLF = isLargeFormatCategory(lineCategory);
                    return (
                    <tr key={idx} className="align-top">
                      <td className="p-3 space-y-2 border-r border-border/60">
                        <div className="flex flex-wrap items-center gap-2">
                          <select
                            value={line.mode || 'free_text'}
                            onChange={(e) => {
                              const nextMode = e.target.value as 'free_text' | 'catalog';
                              if (nextMode === 'free_text') {
                                updateLine(idx, { mode: 'free_text', itemId: null });
                              } else {
                                updateLine(idx, {
                                  mode: 'catalog',
                                  itemId: null,
                                  calcOpen: false,
                                });
                              }
                            }}
                            className="h-9 rounded-md border border-input bg-background px-2.5 text-xs font-medium"
                          >
                            <option value="free_text">Free text</option>
                            <option value="catalog">Catalog item</option>
                          </select>
                          {line.mode !== 'catalog' && (
                            <>
                              <select
                                value={getDisplayCatalogCategory(lineCategory)}
                                onChange={(e) => {
                                  const nextCat = e.target.value as CatalogCategory;
                                  const nextIsLF = isLargeFormatCategory(nextCat);
                                  const nextSub = line.lfSubCategory || 'banner';
                                  const nextMat = subCategoryToMaterial(nextSub);
                                  updateLine(idx, {
                                    category: nextCat,
                                    calcOpen: nextIsLF,
                                    ...(nextIsLF
                                      ? {
                                          lfSubCategory: nextSub,
                                          lfMaterial: nextMat,
                                          material: nextMat === 'sav' ? 'sav' : 'flexy',
                                          dimUnit: line.dimUnit || 'ft',
                                        }
                                      : {}),
                                  });
                                }}
                                aria-label="Item category"
                                className="h-9 rounded-md border border-input bg-background px-2 text-xs"
                              >
                                {UI_CATALOG_CATEGORIES.map((cat) => (
                                  <option key={cat} value={cat}>
                                    {cat}
                                  </option>
                                ))}
                              </select>
                              {lineIsLF && (
                                <select
                                  value={line.lfSubCategory || 'banner'}
                                  onChange={(e) => {
                                    const nextSub = e.target.value as LargeFormatSubCategory;
                                    const L = Number(line.widthFt || 0);
                                    const B = Number(line.heightFt || 0);
                                    if (L > 0 && B > 0) {
                                      applySqftCalc(idx, nextSub, L, B, line.dimUnit || 'ft', LARGE_FORMAT_CATEGORY);
                                    } else {
                                      const mat = subCategoryToMaterial(nextSub);
                                      updateLine(idx, {
                                        lfSubCategory: nextSub,
                                        lfMaterial: mat,
                                        material: mat === 'sav' ? 'sav' : 'flexy',
                                      });
                                    }
                                  }}
                                  aria-label="Large Format Sub-Category"
                                  className="h-9 rounded-md border border-input bg-background px-2 text-xs"
                                >
                                  {LARGE_FORMAT_SUBCATEGORIES.map((sc) => (
                                    <option key={sc.value} value={sc.value}>
                                      {sc.label}
                                    </option>
                                  ))}
                                </select>
                              )}
                            </>
                          )}
                          <button
                            type="button"
                            onClick={() => setItemModalIdx(idx)}
                            className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline cursor-pointer whitespace-nowrap"
                          >
                            <Plus className="size-3.5" />
                            {vocab.newItemLabel}
                          </button>
                          {lineIsLF && (
                            <button
                              type="button"
                              onClick={() => updateLine(idx, { calcOpen: !line.calcOpen })}
                              className={`inline-flex items-center gap-1 rounded px-2 py-1 text-xs cursor-pointer whitespace-nowrap ${
                                line.calcOpen
                                  ? 'bg-primary text-primary-foreground'
                                  : 'bg-muted text-muted-foreground hover:text-foreground'
                              }`}
                            >
                              <Calculator className="size-3" />
                              Size Calc
                            </button>
                          )}
                        </div>

                        {line.mode === 'catalog' && (
                          <CatalogItemSearch
                            items={items}
                            selectedItemId={line.itemId}
                            pricingTier={pricingTier}
                            currency={currency}
                            onSelect={(id) => selectCatalogItem(idx, id)}
                            onCreateNew={() => setItemModalIdx(idx)}
                            newItemLabel={vocab.newItemLabel}
                            placeholder="Search product or service by name, code, or category..."
                            compact
                          />
                        )}

                        <ItemDescriptionAutocomplete
                          required
                          enableSuggestions={line.mode !== 'catalog'}
                          items={items}
                          pricingTier={pricingTier}
                          currency={currency}
                          onSelectCatalogItem={(id) => selectCatalogItem(idx, id)}
                          placeholder={
                            line.mode === 'catalog'
                              ? 'Item description (auto-filled when you pick an item)'
                              : 'Type item name to search or enter custom item...'
                          }
                          value={line.description}
                          onChange={(val) => updateLine(idx, { description: val })}
                          className="h-9 w-full rounded-md border border-input bg-background px-2.5 text-sm"
                        />
                        {line.mode !== 'catalog' && (
                          <p className="text-[11px] text-muted-foreground">
                            Auto-saved to Products &amp; Services under{' '}
                            <strong>
                              {getDisplayCatalogCategory(lineCategory)}
                              {lineIsLF ? ` (${getLargeFormatSubCategoryLabel(line.lfSubCategory || 'banner')})` : ''}
                            </strong>{' '}
                            on save.
                          </p>
                        )}

                        {line.calcOpen && lineIsLF && (() => {
                          const lfSub: LargeFormatSubCategory =
                            line.lfSubCategory ||
                            getLargeFormatSubCategory({
                              category: lineCategory,
                              subCategory: matchedItem?.subCategory,
                              material: line.lfMaterial || (line.material === 'sav' ? 'sav' : matchedItem?.material),
                              name: matchedItem?.name || line.description,
                            }) ||
                            'banner';
                          const lfMat: LargeFormatMaterial = subCategoryToMaterial(lfSub);
                          const dimUnit: DimensionUnit = line.dimUnit || 'ft';
                          const L = Number(line.widthFt || 0);
                          const B = Number(line.heightFt || 0);
                          const calc =
                            L > 0 && B > 0
                              ? calculateLargeFormatPricing({
                                  length: L,
                                  breadth: B,
                                  unit: dimUnit,
                                  material: lfMat,
                                  business: activeBusiness,
                                })
                              : null;
                          return (
                            <div className="rounded-md border border-primary/25 bg-primary/5 p-2.5 space-y-2 text-xs">
                              <div className="grid grid-cols-4 gap-1.5">
                                <select
                                  value={lfSub}
                                  onChange={(e) =>
                                    applySqftCalc(idx, e.target.value as LargeFormatSubCategory, L, B, dimUnit, LARGE_FORMAT_CATEGORY)
                                  }
                                  aria-label="Sub-Category"
                                  className="h-8 rounded border border-input bg-background px-1.5"
                                >
                                  {LARGE_FORMAT_SUBCATEGORIES.map((sc) => (
                                    <option key={sc.value} value={sc.value}>
                                      {sc.label}
                                    </option>
                                  ))}
                                </select>
                                <select
                                  value={dimUnit}
                                  onChange={(e) =>
                                    applySqftCalc(idx, lfSub, L, B, e.target.value as DimensionUnit)
                                  }
                                  aria-label="Unit"
                                  className="h-8 rounded border border-input bg-background px-1.5"
                                >
                                  <option value="ft">ft</option>
                                  <option value="inches">inches</option>
                                </select>
                                <input
                                  type="number"
                                  step="0.01"
                                  min="0"
                                  placeholder={`L (${dimUnit === 'inches' ? 'in' : 'ft'})`}
                                  value={line.widthFt || ''}
                                  onChange={(e) =>
                                    applySqftCalc(idx, lfSub, Number(e.target.value || 0), B, dimUnit)
                                  }
                                  className="h-8 rounded border border-input bg-background px-2 tabular-nums"
                                />
                                <input
                                  type="number"
                                  step="0.01"
                                  min="0"
                                  placeholder={`B (${dimUnit === 'inches' ? 'in' : 'ft'})`}
                                  value={line.heightFt || ''}
                                  onChange={(e) =>
                                    applySqftCalc(idx, lfSub, L, Number(e.target.value || 0), dimUnit)
                                  }
                                  className="h-8 rounded border border-input bg-background px-2 tabular-nums"
                                />
                              </div>
                              {calc ? (
                                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] tabular-nums text-muted-foreground">
                                  <span>
                                    {calc.areaSqft} sq.ft ({dimUnit === 'inches' ? '(L×B)÷144' : 'L×B'})
                                  </span>
                                  <div className="flex flex-wrap gap-3">
                                    <span className={pricingTier === 'standard' ? 'font-semibold text-foreground' : ''}>
                                      Non-Designer: {formatMoney(calc.nonDesignerPrice, currency)}
                                    </span>
                                    <span className={pricingTier === 'designer' ? 'font-semibold text-primary' : 'text-primary/80'}>
                                      Designer: {formatMoney(calc.designerPrice, currency)}
                                    </span>
                                  </div>
                                </div>
                              ) : (
                                <div className="text-[11px] text-muted-foreground">
                                  Enter Length &amp; Breadth to calculate both Non-Designer &amp; Designer prices.
                                </div>
                              )}
                            </div>
                          );
                        })()}
                      </td>
                      <td className="p-3 border-r border-border/60">
                        <input
                          type="text"
                          inputMode="decimal"
                          value={line.quantityInput ?? String(line.quantity)}
                          onFocus={() => {
                            const currentStr = line.quantityInput ?? String(line.quantity);
                            if (currentStr === '0') {
                              updateLine(idx, { quantityInput: '', quantity: 0 });
                            }
                          }}
                          onChange={(e) => {
                            const cleaned = e.target.value.replace(/[^\d.]/g, '');
                            const parts = cleaned.split('.');
                            const normalized =
                              parts.length > 2 ? `${parts[0]}.${parts.slice(1).join('')}` : cleaned;
                            const parsed = normalized === '' ? 0 : Number(normalized);
                            updateLine(idx, {
                              quantityInput: normalized,
                              quantity: Number.isFinite(parsed) ? parsed : 0,
                            });
                          }}
                          onBlur={() => {
                            const currentStr = (line.quantityInput ?? String(line.quantity)).trim();
                            if (!currentStr || !Number.isFinite(Number(currentStr))) {
                              updateLine(idx, { quantityInput: '0', quantity: 0 });
                            } else {
                              updateLine(idx, {
                                quantityInput: String(Number(currentStr)),
                                quantity: Math.max(0, Number(currentStr)),
                              });
                            }
                          }}
                          aria-label={vocab.qtyCol}
                          className="h-9 w-full rounded-md border border-input bg-background px-2 text-center text-sm tabular-nums"
                        />
                      </td>
                      <td className="p-3 border-r border-border/60">
                        <input
                          type="number"
                          step="0.01"
                          min={0}
                          value={line.unitPrice}
                          onChange={(e) => updateLine(idx, { unitPrice: Number(e.target.value || 0) })}
                          className="h-9 w-full rounded-md border border-input bg-background px-2 text-right text-sm tabular-nums"
                        />
                      </td>
                      <td className="p-3 text-right font-semibold tabular-nums border-r border-border/60">
                        {formatMoney(line.total, currency)}
                      </td>
                      <td className="p-3 text-center">
                        <button
                          type="button"
                          disabled={lines.length <= 1}
                          onClick={() => removeLine(idx)}
                          aria-label="Remove line item"
                          className="rounded p-1.5 text-muted-foreground hover:bg-destructive/10 hover:text-destructive disabled:opacity-30 cursor-pointer"
                        >
                          <Trash2 className="size-4" />
                        </button>
                      </td>
                    </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Mobile Line Item Cards */}
            <div className="lg:hidden space-y-3">
              {lines.map((line, idx) => {
                const matchedItem = line.itemId ? items.find((i) => i.id === line.itemId) : undefined;
                const lineCategory = (matchedItem?.category || line.category || 'General Printing') as CatalogCategory;
                const lineIsLF = isLargeFormatCategory(lineCategory);
                return (
                <div key={idx} className="rounded-lg border border-border p-4 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <select
                        value={line.mode || 'free_text'}
                        onChange={(e) => {
                          const nextMode = e.target.value as 'free_text' | 'catalog';
                          if (nextMode === 'free_text') {
                            updateLine(idx, { mode: 'free_text', itemId: null });
                          } else {
                            updateLine(idx, {
                              mode: 'catalog',
                              itemId: null,
                              calcOpen: false,
                            });
                          }
                        }}
                        className="h-9 rounded-md border border-input bg-background px-2 text-xs"
                      >
                        <option value="free_text">Free text</option>
                        <option value="catalog">Catalog item</option>
                      </select>
                      <button
                        type="button"
                        onClick={() => setItemModalIdx(idx)}
                        className="text-xs font-medium text-primary underline cursor-pointer"
                      >
                        + {vocab.newItemLabel}
                      </button>
                      {lineIsLF && (
                        <button
                          type="button"
                          onClick={() => updateLine(idx, { calcOpen: !line.calcOpen })}
                          className={`inline-flex items-center gap-1 rounded px-2 py-1 text-xs cursor-pointer ${
                            line.calcOpen
                              ? 'bg-primary text-primary-foreground'
                              : 'bg-muted text-muted-foreground'
                          }`}
                        >
                          <Calculator className="size-3" />
                          Sq.Ft
                        </button>
                      )}
                    </div>
                    <button
                      type="button"
                      disabled={lines.length <= 1}
                      onClick={() => removeLine(idx)}
                      className="rounded p-1.5 text-destructive disabled:opacity-30 cursor-pointer"
                    >
                      <Trash2 className="size-4" />
                    </button>
                  </div>
                  {line.mode !== 'catalog' && (
                    <div className="flex flex-wrap gap-2">
                      <select
                        value={getDisplayCatalogCategory(lineCategory)}
                        onChange={(e) => {
                          const nextCat = e.target.value as CatalogCategory;
                          const nextIsLF = isLargeFormatCategory(nextCat);
                          const nextSub = line.lfSubCategory || 'banner';
                          const nextMat = subCategoryToMaterial(nextSub);
                          updateLine(idx, {
                            category: nextCat,
                            calcOpen: nextIsLF,
                            ...(nextIsLF
                              ? {
                                  lfSubCategory: nextSub,
                                  lfMaterial: nextMat,
                                  material: nextMat === 'sav' ? 'sav' : 'flexy',
                                  dimUnit: line.dimUnit || 'ft',
                                }
                              : {}),
                          });
                        }}
                        className="h-10 flex-1 rounded-md border border-input bg-background px-2.5 text-xs"
                      >
                        {UI_CATALOG_CATEGORIES.map((cat) => (
                          <option key={cat} value={cat}>
                            {cat}
                          </option>
                        ))}
                      </select>
                      {lineIsLF && (
                        <select
                          value={line.lfSubCategory || 'banner'}
                          onChange={(e) => {
                            const nextSub = e.target.value as LargeFormatSubCategory;
                            const L = Number(line.widthFt || 0);
                            const B = Number(line.heightFt || 0);
                            if (L > 0 && B > 0) {
                              applySqftCalc(idx, nextSub, L, B, line.dimUnit || 'ft', LARGE_FORMAT_CATEGORY);
                            } else {
                              const mat = subCategoryToMaterial(nextSub);
                              updateLine(idx, {
                                lfSubCategory: nextSub,
                                lfMaterial: mat,
                                material: mat === 'sav' ? 'sav' : 'flexy',
                              });
                            }
                          }}
                          className="h-10 rounded-md border border-input bg-background px-2.5 text-xs"
                        >
                          {LARGE_FORMAT_SUBCATEGORIES.map((sc) => (
                            <option key={sc.value} value={sc.value}>
                              {sc.label}
                            </option>
                          ))}
                        </select>
                      )}
                    </div>
                  )}
                  {line.mode === 'catalog' && (
                    <CatalogItemSearch
                      items={items}
                      selectedItemId={line.itemId}
                      pricingTier={pricingTier}
                      currency={currency}
                      onSelect={(id) => selectCatalogItem(idx, id)}
                      onCreateNew={() => setItemModalIdx(idx)}
                      newItemLabel={vocab.newItemLabel}
                      placeholder="Search product or service by name..."
                    />
                  )}
                  <ItemDescriptionAutocomplete
                    required
                    enableSuggestions={line.mode !== 'catalog'}
                    items={items}
                    pricingTier={pricingTier}
                    currency={currency}
                    onSelectCatalogItem={(id) => selectCatalogItem(idx, id)}
                    placeholder={
                      line.mode === 'catalog'
                        ? 'Item description'
                        : 'Type item name to search or enter custom item...'
                    }
                    value={line.description}
                    onChange={(val) => updateLine(idx, { description: val })}
                    className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
                  />
                  {line.mode !== 'catalog' && (
                    <p className="text-[11px] text-muted-foreground">
                      Auto-saved to Products &amp; Services on save.
                    </p>
                  )}
                  {line.calcOpen && lineIsLF && (() => {
                    const lfSub: LargeFormatSubCategory =
                      line.lfSubCategory ||
                      getLargeFormatSubCategory({
                        category: lineCategory,
                        subCategory: matchedItem?.subCategory,
                        material: line.lfMaterial || (line.material === 'sav' ? 'sav' : matchedItem?.material),
                        name: matchedItem?.name || line.description,
                      }) ||
                      'banner';
                    const lfMat: LargeFormatMaterial = subCategoryToMaterial(lfSub);
                    const dimUnit: DimensionUnit = line.dimUnit || 'ft';
                    const L = Number(line.widthFt || 0);
                    const B = Number(line.heightFt || 0);
                    const calc =
                      L > 0 && B > 0
                        ? calculateLargeFormatPricing({
                            length: L,
                            breadth: B,
                            unit: dimUnit,
                            material: lfMat,
                            business: activeBusiness,
                          })
                        : null;
                    return (
                      <div className="rounded-md border border-primary/25 bg-primary/5 p-2.5 space-y-2 text-xs">
                        <div className="grid grid-cols-2 gap-2">
                          <select
                            value={lfSub}
                            onChange={(e) =>
                              applySqftCalc(idx, e.target.value as LargeFormatSubCategory, L, B, dimUnit, LARGE_FORMAT_CATEGORY)
                            }
                            className="h-9 rounded border border-input bg-background px-2"
                          >
                            {LARGE_FORMAT_SUBCATEGORIES.map((sc) => (
                              <option key={sc.value} value={sc.value}>
                                {sc.label}
                              </option>
                            ))}
                          </select>
                          <select
                            value={dimUnit}
                            onChange={(e) =>
                              applySqftCalc(idx, lfSub, L, B, e.target.value as DimensionUnit)
                            }
                            className="h-9 rounded border border-input bg-background px-2"
                          >
                            <option value="ft">Feet (ft)</option>
                            <option value="inches">Inches (in)</option>
                          </select>
                          <input
                            type="number"
                            step="0.01"
                            min="0"
                            placeholder={`Length (${dimUnit})`}
                            value={line.widthFt || ''}
                            onChange={(e) =>
                              applySqftCalc(idx, lfSub, Number(e.target.value || 0), B, dimUnit)
                            }
                            className="h-9 rounded border border-input bg-background px-2 tabular-nums"
                          />
                          <input
                            type="number"
                            step="0.01"
                            min="0"
                            placeholder={`Breadth (${dimUnit})`}
                            value={line.heightFt || ''}
                            onChange={(e) =>
                              applySqftCalc(idx, lfSub, L, Number(e.target.value || 0), dimUnit)
                            }
                            className="h-9 rounded border border-input bg-background px-2 tabular-nums"
                          />
                        </div>
                        {calc && (
                          <div className="flex flex-wrap justify-between gap-2 text-[11px] tabular-nums">
                            <span className="text-muted-foreground">{calc.areaSqft} sq.ft</span>
                            <span>Non-Des: <strong>{formatMoney(calc.nonDesignerPrice, currency)}</strong></span>
                            <span className="text-primary">Des: <strong>{formatMoney(calc.designerPrice, currency)}</strong></span>
                          </div>
                        )}
                      </div>
                    );
                  })()}
                  <div className="grid grid-cols-2 gap-2">
                    <label className="text-xs space-y-1">
                      <span className="text-muted-foreground">{vocab.qtyCol}</span>
                      <input
                        type="text"
                        inputMode="decimal"
                        value={line.quantityInput ?? String(line.quantity)}
                        onFocus={() => {
                          const currentStr = line.quantityInput ?? String(line.quantity);
                          if (currentStr === '0') {
                            updateLine(idx, { quantityInput: '', quantity: 0 });
                          }
                        }}
                        onChange={(e) => {
                          const cleaned = e.target.value.replace(/[^\d.]/g, '');
                          const parts = cleaned.split('.');
                          const normalized =
                            parts.length > 2 ? `${parts[0]}.${parts.slice(1).join('')}` : cleaned;
                          const parsed = normalized === '' ? 0 : Number(normalized);
                          updateLine(idx, {
                            quantityInput: normalized,
                            quantity: Number.isFinite(parsed) ? parsed : 0,
                          });
                        }}
                        onBlur={() => {
                          const currentStr = (line.quantityInput ?? String(line.quantity)).trim();
                          if (!currentStr || !Number.isFinite(Number(currentStr))) {
                            updateLine(idx, { quantityInput: '0', quantity: 0 });
                          } else {
                            updateLine(idx, {
                              quantityInput: String(Number(currentStr)),
                              quantity: Math.max(0, Number(currentStr)),
                            });
                          }
                        }}
                        className="h-10 w-full rounded-md border border-input bg-background px-2.5 text-sm tabular-nums"
                      />
                    </label>
                    <label className="text-xs space-y-1">
                      <span className="text-muted-foreground">{vocab.priceCol}</span>
                      <input
                        type="number"
                        step="0.01"
                        min={0}
                        value={line.unitPrice}
                        onChange={(e) => updateLine(idx, { unitPrice: Number(e.target.value || 0) })}
                        className="h-10 w-full rounded-md border border-input bg-background px-2.5 text-sm tabular-nums"
                      />
                    </label>
                  </div>
                  <div className="flex justify-between items-center pt-1 border-t border-border/60 text-sm">
                    <span className="text-muted-foreground">Line Amount</span>
                    <span className="font-semibold tabular-nums">{formatMoney(line.total, currency)}</span>
                  </div>
                </div>
                );
              })}
            </div>

            <button
              type="button"
              onClick={addLine}
              className="inline-flex min-h-[40px] items-center gap-2 rounded-full border border-primary/30 bg-background px-4 text-sm font-medium text-primary hover:bg-primary/5 cursor-pointer"
            >
              <Plus className="size-4" />
              Add New Line Item
            </button>
          </div>

          {/* Notes / Options & Totals */}
          <div className="grid gap-6 lg:grid-cols-12 border-t border-border/60 pt-5">
            <div className="lg:col-span-7 space-y-4">
              <div className="rounded-lg border border-border bg-secondary/20 p-4 space-y-3">
                <div className="space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-sm font-medium text-foreground">Discount</span>
                    {totals.discountTotal > 0 && (
                      <span className="text-xs font-medium text-destructive tabular-nums">
                        - {formatMoney(totals.discountTotal, currency)}
                      </span>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <select
                      aria-label="Discount type"
                      value={discountType}
                      onChange={(e) => {
                        const nextType = e.target.value === 'percent' ? 'percent' : 'flat';
                        setDiscountType(nextType);
                        if (nextType === 'percent' && Number(discountInput || 0) > 100) {
                          setDiscountInput('100');
                        }
                      }}
                      className="h-9 rounded-md border border-input bg-background px-2.5 text-sm"
                    >
                      <option value="flat">Flat rate ({currency})</option>
                      <option value="percent">Percentage (%)</option>
                    </select>
                    <input
                      type="text"
                      inputMode="decimal"
                      aria-label={discountType === 'percent' ? 'Discount percentage' : 'Discount amount'}
                      placeholder={discountType === 'percent' ? '0' : '0.00'}
                      value={discountInput}
                      onFocus={() => {
                        if (discountInput === '0' || discountInput === '0.00') {
                          setDiscountInput('');
                        }
                      }}
                      onChange={(e) => {
                        const cleaned = e.target.value.replace(/[^\d.]/g, '');
                        const parts = cleaned.split('.');
                        const normalized =
                          parts.length > 2 ? `${parts[0]}.${parts.slice(1).join('')}` : cleaned;
                        if (discountType === 'percent' && normalized !== '' && Number(normalized) > 100) {
                          setDiscountInput('100');
                        } else {
                          setDiscountInput(normalized);
                        }
                      }}
                      onBlur={() => {
                        const trimmed = discountInput.trim();
                        if (!trimmed || !Number.isFinite(Number(trimmed))) {
                          setDiscountInput('0');
                        } else {
                          const clamped =
                            discountType === 'percent'
                              ? Math.min(100, Math.max(0, Number(trimmed)))
                              : Math.max(0, Number(trimmed));
                          setDiscountInput(String(clamped));
                        }
                      }}
                      className="h-9 w-36 rounded-md border border-input bg-background px-2.5 text-sm text-right tabular-nums"
                    />
                    <span className="text-xs text-muted-foreground">
                      {discountType === 'percent' ? '%' : currency}
                    </span>
                  </div>
                </div>

                <label className="flex items-center gap-2 pt-2.5 border-t border-border/60 text-sm font-medium cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={applyTaxes}
                    onChange={(e) => {
                      const nextChecked = e.target.checked;
                      setApplyTaxes(nextChecked);
                      if (nextChecked && selectedCustomTaxIds.length === 0 && activeCustomTaxRules.length > 0) {
                        const defaults = activeCustomTaxRules
                          .filter((t) => t.applyByDefault !== false)
                          .map((t) => t.id);
                        setSelectedCustomTaxIds(
                          defaults.length > 0 ? defaults : activeCustomTaxRules.map((t) => t.id)
                        );
                      }
                    }}
                    className="size-4 accent-primary"
                  />
                  <span>Apply taxes</span>
                </label>
              </div>

              <div className="space-y-1.5">
                <label className="block text-sm font-medium">Notes / Payment instructions</label>
                <textarea
                  rows={3}
                  placeholder="Optional customer notes, MoMo merchant instructions, or delivery terms..."
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                />
              </div>

              {isInvoice && isEditing && existingInv && existingInv.status !== 'draft' && (
                <div className="rounded-lg border border-border bg-muted/30 p-4 space-y-1 text-xs">
                  <div className="font-semibold text-foreground">Payment &amp; Balance Adjustment</div>
                  <p className="text-muted-foreground">
                    Already paid: <span className="font-semibold text-foreground">{formatMoney(existingInv.paidAmount, currency)}</span>
                    {' · '}
                    New balance due after saving:{' '}
                    <span className="font-semibold text-primary">
                      {formatMoney(Math.max(0, totals.grandTotal - existingInv.paidAmount), currency)}
                    </span>
                  </p>
                  {totals.grandTotal < existingInv.paidAmount - 0.01 && (
                    <p className="text-destructive font-medium">
                      New total cannot be less than {formatMoney(existingInv.paidAmount, currency)} already paid.
                    </p>
                  )}
                </div>
              )}

              {isInvoice && (!isEditing || existingInv?.status === 'draft') && (
                <div className="space-y-3 rounded-lg border border-border p-4">
                  <label className="flex items-center gap-2 text-sm font-medium cursor-pointer">
                    <input
                      type="checkbox"
                      checked={recordDeposit}
                      onChange={(e) => {
                        setRecordDeposit(e.target.checked);
                        if (e.target.checked && !depositAmount) {
                          setDepositAmount(String(billPayablePreview || ''));
                        }
                      }}
                      className="size-4 accent-primary"
                    />
                    <Wallet className="size-4 text-primary" />
                    Record immediate payment or deposit on save
                  </label>

                  {recordDeposit && (
                    <div className="space-y-3 pt-2 border-t border-border/60">
                      <div className="grid gap-3 sm:grid-cols-2">
                        <div className="space-y-1">
                          <div className="flex justify-between text-xs">
                            <span className="text-muted-foreground">Amount paid now ({currency})</span>
                            <button
                              type="button"
                              onClick={() => setDepositAmount(String(billPayablePreview))}
                              className="text-primary underline cursor-pointer"
                            >
                              {creditAppliedPreview > 0 ? 'Full bill payable' : 'Full total'}
                            </button>
                          </div>
                          <input
                            type="number"
                            step="0.01"
                            min={0}
                            value={depositAmount}
                            onChange={(e) => setDepositAmount(e.target.value)}
                            className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm tabular-nums"
                          />
                        </div>
                      <div className="space-y-1">
                        <span className="text-xs text-muted-foreground">Payment method</span>
                        <select
                          value={depositMethod}
                          onChange={(e) => {
                            const nextMethod = e.target.value as typeof depositMethod;
                            setDepositMethod(nextMethod);
                            setDepositAccountId(pickAccountIdForMethod(moneyAccounts, nextMethod));
                          }}
                          className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm"
                        >
                          <option value="mobile_money">Mobile Money (MoMo)</option>
                          <option value="cash">Cash</option>
                          <option value="bank_transfer">Bank Transfer</option>
                          <option value="card">Card</option>
                        </select>
                      </div>
                      <div className="space-y-1">
                        <span className="text-xs text-muted-foreground">Deposit account</span>
                        <select
                          value={depositAccountId || pickAccountIdForMethod(moneyAccounts, depositMethod)}
                          onChange={(e) => setDepositAccountId(e.target.value)}
                          className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm"
                        >
                          {moneyAccounts.map((m) => (
                            <option key={m.id} value={m.id}>
                              {m.name}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div className="space-y-1">
                        <span className="text-xs text-muted-foreground">Reference / MoMo ID</span>
                        <input
                          placeholder="Optional ref"
                          value={depositReference}
                          onChange={(e) => setDepositReference(e.target.value)}
                          className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm font-mono"
                        />
                      </div>
                      </div>
                      {depositOverpaymentPreview > 0.01 && (
                        <div className="rounded-md border border-emerald-500/40 bg-emerald-500/10 p-3 text-xs text-emerald-900 dark:text-emerald-200 space-y-2 tabular-nums">
                          <label className="flex items-start gap-2 cursor-pointer select-none font-medium">
                            <input
                              type="checkbox"
                              checked={keepDepositChangeAsCredit}
                              onChange={(e) => setKeepDepositChangeAsCredit(e.target.checked)}
                              className="size-4 mt-0.5 accent-emerald-600 shrink-0"
                            />
                            <span>
                              Customer did not take change — credit{' '}
                              <strong>{formatMoney(depositOverpaymentPreview, currency)}</strong> to{' '}
                              {selectedCustomer?.name || newCustInline.name || 'the customer'}&apos;s
                              account (deducted automatically from their next invoice).
                            </span>
                          </label>
                          {!keepDepositChangeAsCredit && (
                            <p className="text-[11px] text-amber-800 dark:text-amber-300 pl-6">
                              Hand back <strong>{formatMoney(depositOverpaymentPreview, currency)}</strong>{' '}
                              change. Only <strong>{formatMoney(billPayablePreview, currency)}</strong> will
                              be recorded as received.
                            </p>
                          )}
                        </div>
                      )}
                    </div>
                  )}

                  {activeBusiness?.industry === 'printing_press' && (
                    <label className="flex items-center gap-2 text-sm font-medium cursor-pointer pt-2 border-t border-border/60">
                      <input
                        type="checkbox"
                        checked={createPrintJobToo}
                        onChange={(e) => setCreatePrintJobToo(e.target.checked)}
                        className="size-4 accent-primary"
                      />
                      Also create linked Print Job in the production queue
                    </label>
                  )}
                </div>
              )}
            </div>

            <div className="lg:col-span-5 space-y-4">
              <div className="space-y-2.5 text-sm tabular-nums">
                <div className="flex items-center justify-between px-2">
                  <span className="font-medium">Sub Total</span>
                  <span className="font-semibold">{formatMoney(totals.subtotal, currency)}</span>
                </div>
                <div className="flex items-center justify-between px-2 text-muted-foreground">
                  <span>
                    {discountType === 'percent' && totals.discountValue > 0
                      ? `Discount (${totals.discountValue}%)`
                      : 'Discount'}
                  </span>
                  <span>- {formatMoney(totals.discountTotal, currency)}</span>
                </div>
                {applyTaxes && (
                  <div className="space-y-1.5 border-t border-border/60 pt-2">
                    {totals.gra.leviesApplied && (
                      <>
                        <div className="flex items-center justify-between px-2 text-muted-foreground">
                          <span>NHIL ({totals.gra.nhilRate}%)</span>
                          <span>{formatMoney(totals.gra.nhilAmount, currency)}</span>
                        </div>
                        <div className="flex items-center justify-between px-2 text-muted-foreground">
                          <span>GETFund ({totals.gra.getfundRate}%)</span>
                          <span>{formatMoney(totals.gra.getfundAmount, currency)}</span>
                        </div>
                        <div className="flex items-center justify-between px-2 text-muted-foreground">
                          <span>COVID-19 Levy ({totals.gra.covidRate}%)</span>
                          <span>{formatMoney(totals.gra.covidAmount, currency)}</span>
                        </div>
                      </>
                    )}
                    {totals.gra.vatApplied && (
                      <div className="flex items-center justify-between px-2 text-muted-foreground">
                        <span>VAT ({totals.gra.vatRate}%)</span>
                        <span>{formatMoney(totals.gra.vatAmount, currency)}</span>
                      </div>
                    )}
                    {activeCustomTaxRules.map((rule) => {
                      const checked = selectedCustomTaxIds.includes(rule.id);
                      const applied = totals.gra.customTaxes.find((ct) => ct.id === rule.id);
                      return (
                        <div key={rule.id} className="flex items-center justify-between gap-2 px-2 text-muted-foreground">
                          <label className="inline-flex items-center gap-1.5 cursor-pointer select-none">
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={(e) => {
                                const nextChecked = e.target.checked;
                                setSelectedCustomTaxIds((prev) =>
                                  nextChecked
                                    ? Array.from(new Set([...prev, rule.id]))
                                    : prev.filter((id) => id !== rule.id)
                                );
                              }}
                              className="size-3.5 accent-primary"
                            />
                            <span className={checked ? 'text-foreground' : 'line-through opacity-70'}>
                              {rule.name} ({rule.rate}%)
                            </span>
                          </label>
                          <span className={checked ? 'text-foreground' : 'opacity-60'}>
                            {formatMoney(checked ? (applied?.amount ?? 0) : 0, currency)}
                          </span>
                        </div>
                      );
                    })}
                    {!totals.gra.leviesApplied &&
                      !totals.gra.vatApplied &&
                      activeCustomTaxRules.length === 0 && (
                        <div className="px-2 text-xs text-muted-foreground">
                          No taxes are configured yet. The CEO can add taxes under Taxes.
                        </div>
                      )}
                  </div>
                )}
                <div className="flex items-center justify-between rounded-lg border border-primary/25 bg-primary/5 px-4 py-3 text-base font-bold">
                  <span>{creditAppliedPreview > 0 ? `Invoice Total ( ${currency} )` : `Total ( ${currency} )`}</span>
                  <span>{formatMoney(totals.grandTotal, currency)}</span>
                </div>
                {creditAppliedPreview > 0 && (
                  <>
                    <div className="flex items-center justify-between px-2 text-emerald-700 dark:text-emerald-400 font-medium">
                      <span>Less Account Credit Available</span>
                      <span>- {formatMoney(creditAppliedPreview, currency)}</span>
                    </div>
                    <div className="flex items-center justify-between rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-4 py-3 text-base font-bold text-emerald-900 dark:text-emerald-200">
                      <span>Bill Payable ( {currency} )</span>
                      <span>{formatMoney(billPayablePreview, currency)}</span>
                    </div>
                  </>
                )}
              </div>

              <div className="flex flex-wrap justify-end gap-2 pt-2">
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() =>
                    navigate(
                      isEditing && editId
                        ? isInvoice
                          ? `/sales/invoices/${editId}`
                          : `/sales/quotations/${editId}`
                        : isInvoice
                        ? '/sales/invoices'
                        : '/sales/quotations'
                    )
                  }
                  className="min-h-[42px] rounded-md border border-border px-4 text-sm font-medium hover:bg-secondary cursor-pointer"
                >
                  Cancel
                </button>
                {(!isEditing || (isInvoice && existingInv?.status === 'draft')) && (
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={() => void submitDocument('draft')}
                    className="min-h-[42px] rounded-md border border-border bg-card px-4 text-sm font-medium hover:bg-secondary cursor-pointer"
                  >
                    {isEditing ? 'Save Draft Changes' : 'Save Draft'}
                  </button>
                )}
                {isEditing && isInvoice && existingInv?.status === 'draft' ? (
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={() => void submitDocument('sent')}
                    className="min-h-[42px] rounded-md bg-primary px-5 text-sm font-medium text-primary-foreground hover:bg-primary/90 disabled:opacity-50 cursor-pointer"
                  >
                    {submitting ? 'Saving...' : 'Save & Issue Invoice'}
                  </button>
                ) : (
                  <button
                    type="submit"
                    disabled={submitting}
                    className="min-h-[42px] rounded-md bg-primary px-5 text-sm font-medium text-primary-foreground hover:bg-primary/90 disabled:opacity-50 cursor-pointer"
                  >
                    {submitting
                      ? 'Saving...'
                      : isEditing
                      ? isInvoice
                        ? 'Save Invoice Changes'
                        : 'Save Quotation Changes'
                      : isInvoice
                      ? 'Save & Issue Invoice'
                      : 'Save Quotation'}
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      </form>

      {/* Quick Create Customer Modal */}
      {custModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
          onClick={() => !custBusy && setCustModalOpen(false)}
        >
          <form
            onSubmit={saveQuickCustomer}
            onClick={(e) => e.stopPropagation()}
            className="max-h-[90vh] w-full max-w-md overflow-y-auto rounded-xl border border-border bg-card p-5 sm:p-6 space-y-4 shadow-xl"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-semibold">{vocab.newCustomerLabel}</h2>
              <button
                type="button"
                onClick={() => setCustModalOpen(false)}
                className="rounded p-1 text-muted-foreground hover:bg-secondary cursor-pointer"
              >
                <X className="size-4" />
              </button>
            </div>
            <div className="space-y-3">
              <input
                required
                placeholder="Customer / Organization name*"
                value={custForm.name}
                onChange={(e) => setCustForm({ ...custForm, name: e.target.value })}
                className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
              />
              <div className="grid grid-cols-2 gap-3">
                <select
                  value={custForm.partyType}
                  onChange={(e) => setCustForm({ ...custForm, partyType: e.target.value })}
                  className="h-10 rounded-md border border-input bg-background px-3 text-sm"
                >
                  <option value="individual">Individual</option>
                  <option value="organization">Organization</option>
                </select>
                <input
                  required
                  placeholder="Phone*"
                  value={custForm.phone}
                  onChange={(e) => setCustForm({ ...custForm, phone: e.target.value })}
                  className="h-10 rounded-md border border-input bg-background px-3 text-sm"
                />
              </div>
              <input
                type="email"
                placeholder="Email (optional)"
                value={custForm.email}
                onChange={(e) => setCustForm({ ...custForm, email: e.target.value })}
                className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
              />
              <input
                placeholder="Town / Address"
                value={custForm.address}
                onChange={(e) => setCustForm({ ...custForm, address: e.target.value })}
                className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
              />
            </div>
            {quickCustBlacklistMatch && (
              <BlacklistInlineWarning
                match={quickCustBlacklistMatch}
                currency={currency}
                onReview={() => setBlacklistModalMatch(quickCustBlacklistMatch)}
              />
            )}
            {quickCustWrittenOffMatch && (
              <WrittenOffDebtInlineWarning
                summary={quickCustWrittenOffMatch}
                currency={currency}
                compact
              />
            )}
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setCustModalOpen(false)}
                className="min-h-[38px] rounded-md border border-border px-4 text-sm cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={custBusy}
                className="min-h-[38px] rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground cursor-pointer"
              >
                {custBusy ? 'Saving...' : 'Create & Select'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Quick Create Catalog Item Modal */}
      {itemModalIdx !== null && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
          onClick={() => !itemBusy && setItemModalIdx(null)}
        >
          <form
            onSubmit={saveQuickItem}
            onClick={(e) => e.stopPropagation()}
            className="max-h-[90vh] w-full max-w-md overflow-y-auto rounded-xl border border-border bg-card p-5 sm:p-6 space-y-4 shadow-xl"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-semibold">{vocab.newItemLabel}</h2>
              <button
                type="button"
                onClick={() => setItemModalIdx(null)}
                className="rounded p-1 text-muted-foreground hover:bg-secondary cursor-pointer"
              >
                <X className="size-4" />
              </button>
            </div>
            <div className="space-y-3">
              <input
                required
                placeholder={
                  quickItemIsLF
                    ? itemForm.subCategory === 'labels'
                      ? 'Item name (e.g. Product Label Sticker 3 x 2 in)*'
                      : itemForm.subCategory === 'sav'
                        ? 'Item name (e.g. SAV Sticker 24 x 36 in)*'
                        : 'Item name (e.g. Flexy Banner 5 x 3 ft)*'
                    : 'Product or service name*'
                }
                value={itemForm.name}
                onChange={(e) => setItemForm({ ...itemForm, name: e.target.value })}
                className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
              />
              <select
                value={itemForm.category}
                onChange={(e) => {
                  const nextCat = e.target.value as CatalogCategory;
                  const nextIsLF = isLargeFormatCategory(nextCat);
                  setItemForm((prev) =>
                    applyQuickItemCalc({
                      ...prev,
                      category: nextCat,
                      material: nextIsLF ? subCategoryToMaterial(prev.subCategory) : prev.material,
                      unit: nextIsLF ? prev.dimensionUnit : prev.unit === 'ft' || prev.unit === 'inches' || prev.unit === 'sq.ft' ? 'piece' : prev.unit,
                      designerUnitPrice: nextIsLF ? prev.designerUnitPrice : '',
                      length: nextIsLF ? prev.length : '',
                      breadth: nextIsLF ? prev.breadth : '',
                    })
                  );
                }}
                className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
              >
                {UI_CATALOG_CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>

              {quickItemIsLF && (
                <div className="rounded-lg border border-primary/30 bg-primary/5 p-3 space-y-2.5 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1 font-semibold text-foreground">
                      <Calculator className="size-3.5 text-primary" />
                      Sub-Category &amp; Size Calculator
                    </span>
                    <span className="text-[11px] text-muted-foreground">
                      {itemForm.dimensionUnit === 'inches' ? '(L × B ÷ 144) × rate' : '(L × B) × rate'}
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <select
                      value={itemForm.subCategory}
                      onChange={(e) => {
                        const nextSub = e.target.value as LargeFormatSubCategory;
                        setItemForm((prev) =>
                          applyQuickItemCalc({
                            ...prev,
                            subCategory: nextSub,
                            material: subCategoryToMaterial(nextSub),
                          })
                        );
                      }}
                      className="h-9 rounded-md border border-input bg-background px-2 text-xs"
                    >
                      {LARGE_FORMAT_SUBCATEGORIES.map((sc) => (
                        <option key={sc.value} value={sc.value}>
                          {sc.label}
                        </option>
                      ))}
                    </select>
                    <select
                      value={itemForm.dimensionUnit}
                      onChange={(e) => {
                        const nextUnit = e.target.value as DimensionUnit;
                        setItemForm((prev) =>
                          applyQuickItemCalc({ ...prev, dimensionUnit: nextUnit, unit: nextUnit })
                        );
                      }}
                      className="h-9 rounded-md border border-input bg-background px-2 text-xs"
                    >
                      <option value="ft">Feet (ft)</option>
                      <option value="inches">Inches (in)</option>
                    </select>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      placeholder={`Length (${itemForm.dimensionUnit})`}
                      value={itemForm.length}
                      onChange={(e) =>
                        setItemForm((prev) => applyQuickItemCalc({ ...prev, length: e.target.value }))
                      }
                      className="h-9 rounded-md border border-input bg-background px-2.5 text-xs tabular-nums"
                    />
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      placeholder={`Breadth (${itemForm.dimensionUnit})`}
                      value={itemForm.breadth}
                      onChange={(e) =>
                        setItemForm((prev) => applyQuickItemCalc({ ...prev, breadth: e.target.value }))
                      }
                      className="h-9 rounded-md border border-input bg-background px-2.5 text-xs tabular-nums"
                    />
                  </div>
                  {quickItemLfCalc && (
                    <div className="rounded border border-primary/20 bg-background px-2.5 py-2 grid grid-cols-1 sm:grid-cols-3 gap-2 text-[11px] tabular-nums">
                      <div>
                        <div className="text-muted-foreground">Area</div>
                        <div className="font-semibold">{quickItemLfCalc.areaSqft} sq.ft</div>
                      </div>
                      <div>
                        <div className="text-muted-foreground">Non-Designer</div>
                        <div className="font-semibold">{formatMoney(quickItemLfCalc.nonDesignerPrice, currency)}</div>
                      </div>
                      <div>
                        <div className="text-muted-foreground">Designer</div>
                        <div className="font-semibold text-primary">{formatMoney(quickItemLfCalc.designerPrice, currency)}</div>
                      </div>
                    </div>
                  )}
                </div>
              )}

              <div className="grid grid-cols-2 gap-3">
                <select
                  value={itemForm.kind}
                  onChange={(e) => setItemForm({ ...itemForm, kind: e.target.value })}
                  className="h-10 rounded-md border border-input bg-background px-3 text-sm"
                >
                  <option value="service">Service</option>
                  <option value="product">Product</option>
                </select>
                <input
                  placeholder={quickItemIsLF ? 'Unit (ft, inches, sq.ft)' : 'Unit (piece, pack)'}
                  value={itemForm.unit}
                  onChange={(e) => setItemForm({ ...itemForm, unit: e.target.value })}
                  className="h-10 rounded-md border border-input bg-background px-3 text-sm"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <input
                  required
                  type="number"
                  step="0.01"
                  min="0"
                  placeholder={
                    quickItemIsLF
                      ? quickItemLfCalc
                        ? `Non-Designer (${currency})*`
                        : `Non-Designer / sq.ft (${currency})*`
                      : `Selling price (${currency})*`
                  }
                  value={itemForm.unitPrice}
                  onChange={(e) => setItemForm({ ...itemForm, unitPrice: e.target.value })}
                  className="h-10 rounded-md border border-input bg-background px-3 text-sm tabular-nums"
                />
                {quickItemIsLF ? (
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    placeholder={
                      quickItemLfCalc
                        ? `Designer (${currency})`
                        : `Designer / sq.ft (${currency})`
                    }
                    value={itemForm.designerUnitPrice}
                    onChange={(e) => setItemForm({ ...itemForm, designerUnitPrice: e.target.value })}
                    className="h-10 rounded-md border border-primary/50 bg-primary/5 px-3 text-sm tabular-nums"
                  />
                ) : (
                  <input
                    type="number"
                    step="0.1"
                    min="0"
                    placeholder="Default Tax %"
                    value={itemForm.taxRate}
                    onChange={(e) => setItemForm({ ...itemForm, taxRate: e.target.value })}
                    className="h-10 rounded-md border border-input bg-background px-3 text-sm tabular-nums"
                  />
                )}
              </div>
              {quickItemIsLF && (
                <input
                  type="number"
                  step="0.1"
                  min="0"
                  placeholder="Default Tax %"
                  value={itemForm.taxRate}
                  onChange={(e) => setItemForm({ ...itemForm, taxRate: e.target.value })}
                  className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm tabular-nums"
                />
              )}
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setItemModalIdx(null)}
                className="min-h-[38px] rounded-md border border-border px-4 text-sm cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={itemBusy}
                className="min-h-[38px] rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground cursor-pointer"
              >
                {itemBusy ? 'Saving...' : 'Add & Attach'}
              </button>
            </div>
          </form>
        </div>
      )}
      <BlacklistedCustomerModal
        open={Boolean(blacklistModalMatch)}
        initialMatch={blacklistModalMatch}
        onClose={() => setBlacklistModalMatch(null)}
      />
      <WrittenOffDebtProceedModal
        open={writtenOffConfirmOpen}
        summary={liveWrittenOffMatch}
        currency={currency}
        busy={submitting}
        onCancel={() => {
          setWrittenOffConfirmOpen(false);
          setPendingSubmitTarget(null);
        }}
        onConfirm={() => {
          const target = pendingSubmitTarget || 'sent';
          setWrittenOffAcknowledged(true);
          setWrittenOffConfirmOpen(false);
          setPendingSubmitTarget(null);
          void submitDocument(target, { skipWrittenOffAck: true });
        }}
      />
    </div>
  );
}

export function NewInvoicePage() {
  return <DocumentBuilderPage mode="invoice" />;
}

export function NewQuotationPage() {
  return <DocumentBuilderPage mode="quotation" />;
}

export function EditInvoicePage({ invoiceId }: { invoiceId: string }) {
  return <DocumentBuilderPage mode="invoice" editId={invoiceId} />;
}

export function EditQuotationPage({ quoteId }: { quoteId: string }) {
  return <DocumentBuilderPage mode="quotation" editId={quoteId} />;
}

export function InvoiceDetailPage({ invoiceId }: { invoiceId: string }) {
  const { workspace, activeBusiness, user, navigate, refreshWorkspace, toast } = useApp();
  const isCeo = user?.role === 'ceo';
  const inv: Invoice | undefined = workspace?.invoices.find((i) => i.id === invoiceId);
  const moneyAccounts = (workspace?.moneyAccounts || []).filter(
    (m) => m.businessId === inv?.businessId
  );

  const pickInvoicePayAccountId = (
    accts: { id: string; kind: string }[],
    pm: 'mobile_money' | 'cash' | 'bank_transfer'
  ) => {
    const desiredKind = pm === 'cash' ? 'cash' : pm === 'mobile_money' ? 'momo' : 'bank';
    return accts.find((a) => a.kind === desiredKind)?.id || accts[0]?.id || '';
  };

  const [payAmount, setPayAmount] = useState('');
  const [method, setMethod] = useState<'mobile_money' | 'cash' | 'bank_transfer'>('mobile_money');
  const [accountId, setAccountId] = useState(() =>
    pickInvoicePayAccountId(moneyAccounts, 'mobile_money')
  );
  const [reference, setReference] = useState('');
  const [keepChangeAsCredit, setKeepChangeAsCredit] = useState(true);
  const [allocateOtherUnpaid, setAllocateOtherUnpaid] = useState(true);

  useEffect(() => {
    if (moneyAccounts.length === 0) return;
    if (!accountId || !moneyAccounts.some((m) => m.id === accountId)) {
      setAccountId(pickInvoicePayAccountId(moneyAccounts, method));
    }
  }, [moneyAccounts, accountId, method]);
  const [voidOpen, setVoidOpen] = useState(false);
  const [voiding, setVoiding] = useState(false);
  const [writeOffOpen, setWriteOffOpen] = useState(false);
  const [recoverOpen, setRecoverOpen] = useState(false);
  const [issuingDraft, setIssuingDraft] = useState(false);
  const [blacklistModalMatch, setBlacklistModalMatch] = useState<BlacklistMatch | null>(null);
  const [lastPaymentLinks, setLastPaymentLinks] = useState<{
    receiptNumber: string;
    amount: number;
    creditedAmount?: number;
    receiptUrl: string;
    reviewUrl: string;
    smsSent: boolean;
  } | null>(null);

  if (!inv) {
    return (
      <div className="rounded-xl border border-border bg-card p-8 text-center text-sm text-muted-foreground">
        Invoice not found.
      </div>
    );
  }

  const currency = activeBusiness?.currency || 'GHS';
  const balance = getInvoiceCollectibleBalance(inv);
  const canWriteOff =
    ['ceo', 'business_manager', 'accountant'].includes(user?.role || '') &&
    inv.status !== 'draft' &&
    inv.status !== 'written_off' &&
    balance > 0.01;
  const cust = workspace?.customers.find((c) => c.id === inv.customerId);
  const qrToken = inv.qrToken || inv.invoiceNumber;
  const reviewToken = inv.reviewToken || inv.invoiceNumber;
  const payOrigin =
    activeBusiness?.paymentSettings?.paymentLinkBaseUrl?.replace(/\/+$/, '') || window.location.origin;
  const payLink = `${payOrigin}/pay/${inv.id}`;
  const allPrintJobs = workspace?.printJobs || [];
  const jobGate = getInvoicePrintJobGate(inv, allPrintJobs);
  const otherUnpaidInvoices = (workspace?.invoices || []).filter(
    (other) =>
      other.id !== inv.id &&
      other.businessId === inv.businessId &&
      other.customerId === inv.customerId &&
      getDebtorCollectibleBalance(other, allPrintJobs) > 0.01
  );
  const previousDebtTotal =
    Math.round(
      otherUnpaidInvoices.reduce((s, o) => s + getDebtorCollectibleBalance(o, allPrintJobs), 0) * 100
    ) / 100;
  const combinedDebtTotal = Math.round((previousDebtTotal + balance) * 100) / 100;
  const prevInvNums = otherUnpaidInvoices.map((o) => o.invoiceNumber);
  const prevInvList =
    prevInvNums.length > 4
      ? `${prevInvNums.slice(0, 4).join(', ')} +${prevInvNums.length - 4} more`
      : prevInvNums.join(', ');
  const creditUsedOnInv = Number(inv.creditApplied || 0);
  const creditReminderNote =
    creditUsedOnInv > 0.01
      ? ` (Old credit deducted: -${formatMoney(creditUsedOnInv, currency)}, bill payable: ${formatMoney(getInvoiceNetPayable(inv), currency)})`
      : '';
  const invoiceReminderMessage =
    previousDebtTotal > 0.01 && balance > 0.01
      ? `${inv.customerName}, your new invoice (${inv.invoiceNumber}) at ${activeBusiness?.name} is ${formatMoney(inv.total, currency)}${creditReminderNote} (balance: ${formatMoney(balance, currency)}). You also have an unpaid previous debt of ${formatMoney(previousDebtTotal, currency)} (${prevInvList}). Total debt now: ${formatMoney(combinedDebtTotal, currency)}. Kindly pay both your old and new balances. Pay here: ${payLink}`
      : previousDebtTotal > 0.01
      ? `${inv.customerName}, thank you! Invoice ${inv.invoiceNumber} at ${activeBusiness?.name} is paid in full${creditReminderNote}. Reminder: you still have an unpaid previous debt of ${formatMoney(previousDebtTotal, currency)} (${prevInvList}). Kindly pay your old balance.`
      : `${inv.customerName}, your order (${inv.invoiceNumber}) at ${activeBusiness?.name}${creditReminderNote} has a balance of ${formatMoney(balance, currency)}. Pay here: ${payLink}`;
  const waReminder = whatsappUrl(cust?.phone, invoiceReminderMessage);
  const discountTotal = inv.discountTotal ?? inv.lines.reduce((s, l) => s + (l.discount || 0), 0);

  async function recordPay(e: React.FormEvent) {
    e.preventDefault();
    try {
      const hasOtherUnpaid = otherUnpaidInvoices.length > 0;
      const shouldAllocateMulti = hasOtherUnpaid && allocateOtherUnpaid && Number(payAmount || balance) > balance + 0.01;
      const res = await api.recordPayment({
        invoiceId: inv!.id,
        amount: Number(payAmount || balance),
        method,
        moneyAccountId: accountId,
        reference,
        keepChangeAsCredit,
        ...(shouldAllocateMulti
          ? {
              allocateAcrossUnpaid: true,
              targetInvoiceIds: [
                inv!.id,
                ...otherUnpaidInvoices
                  .slice()
                  .sort((a, b) =>
                    String(a.dueDate || a.issueDate || '').localeCompare(String(b.dueDate || b.issueDate || ''))
                  )
                  .map((o) => o.id),
              ],
            }
          : {}),
      });
      const recordedAmt = Number(res.payment?.amount || payAmount || balance);
      const totalAmt = Number(res.totalApplied ?? res.appliedAmount ?? recordedAmt);
      const creditedAmt = Number(res.creditedAmount || 0);
      const changeBack = Number(res.changeReturned || 0);
      const settledCount = res.settledInvoices?.length || 1;
      setPayAmount('');
      setReference('');
      setKeepChangeAsCredit(true);
      setAllocateOtherUnpaid(true);
      const fallbackReviewUrl = `${payOrigin}/review/${res.invoice?.reviewToken || reviewToken}`;
      const fallbackReceiptUrl = `${payOrigin}/receipt/${res.payment.id}`;
      setLastPaymentLinks({
        receiptNumber: res.payment.receiptNumber,
        amount: settledCount > 1 ? Number(payAmount || totalAmt) : recordedAmt,
        creditedAmount: creditedAmt,
        receiptUrl: res.receiptUrl || fallbackReceiptUrl,
        reviewUrl: res.reviewUrl || fallbackReviewUrl,
        smsSent: Boolean(res.smsSent),
      });
      await refreshWorkspace();
      toast(
        settledCount > 1
          ? `Recorded ${formatMoney(totalAmt, currency)} across ${settledCount} invoices!${creditedAmt > 0.01 ? ` Excess ${formatMoney(creditedAmt, currency)} credited to account.` : ''}`
          : creditedAmt > 0.01
          ? `Receipt ${res.payment.receiptNumber} recorded! Change of ${formatMoney(creditedAmt, currency)} credited to ${inv!.customerName}'s account.`
          : changeBack > 0.01
          ? `Receipt ${res.payment.receiptNumber} recorded (${formatMoney(recordedAmt, currency)}). Return ${formatMoney(changeBack, currency)} change to customer.`
          : res.smsSent
          ? `Receipt ${res.payment.receiptNumber} recorded! SMS sent with receipt & review link.`
          : `Receipt ${res.payment.receiptNumber} recorded! Review link is ready to share.`
      );
    } catch (err) {
      toast((err as Error).message, 'error');
    }
  }

  async function issueDraft() {
    setIssuingDraft(true);
    try {
      await api.updateInvoice(inv!.id, { status: 'sent' });
      await refreshWorkspace();
      toast(`Invoice ${inv!.invoiceNumber} issued!`);
    } catch (err) {
      const alertMatch = extractBlacklistAlert(err);
      if (alertMatch) {
        setBlacklistModalMatch(alertMatch);
      } else {
        toast((err as Error).message, 'error');
      }
    } finally {
      setIssuingDraft(false);
    }
  }

  async function voidCurrentInvoice() {
    if (!inv) return;
    setVoiding(true);
    try {
      await api.voidInvoice(inv.id);
      setVoidOpen(false);
      await refreshWorkspace();
      toast(`Invoice ${inv.invoiceNumber} voided.`);
      navigate('/sales/invoices');
    } catch (err) {
      toast((err as Error).message, 'error');
    } finally {
      setVoiding(false);
    }
  }

  return (
    <div className="max-w-4xl space-y-6">
      <div className="no-print flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={() => navigate('/sales/invoices')}
          className="text-sm text-muted-foreground hover:text-foreground cursor-pointer"
        >
          ← Back to invoices
        </button>
        <div className="flex flex-wrap gap-2">
          {inv.status === 'draft' && (
            <button
              type="button"
              disabled={issuingDraft}
              onClick={() => void issueDraft()}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-md bg-primary px-4 text-xs font-medium text-primary-foreground cursor-pointer"
            >
              {issuingDraft ? 'Issuing...' : 'Issue Draft Invoice'}
            </button>
          )}
          <button
            type="button"
            onClick={() => navigate(`/pay/${inv.id}`)}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-md border border-border bg-card px-3 text-xs font-medium cursor-pointer"
          >
            <ExternalLink className="size-3.5" />
            Customer pay link
          </button>
          <button
            type="button"
            onClick={() => navigate(`/qr-pay/${qrToken}`)}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-md border border-border bg-card px-3 text-xs font-medium cursor-pointer"
          >
            <QrCode className="size-3.5" />
            QR Pay Checkout
          </button>
          {inv.paidAmount > 0 && (
            <button
              type="button"
              onClick={() => navigate(`/pay/${inv.id}/receipt`)}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-md border border-border bg-card px-3 text-xs font-medium cursor-pointer"
            >
              <Receipt className="size-3.5" />
              Official Receipt
            </button>
          )}
          {isCeo && inv.status !== 'written_off' && (
            <button
              type="button"
              onClick={() => navigate(`/sales/invoices/${inv.id}/edit`)}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-md border border-border bg-card px-3 text-xs font-medium hover:bg-secondary cursor-pointer"
            >
              <Pencil className="size-3.5" />
              Edit invoice
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              const biz = (workspace?.businesses || []).find((b) => b.id === inv.businessId) || activeBusiness;
              const cust = (workspace?.customers || []).find((c) => c.id === inv.customerId);
              const invPayments = (workspace?.payments || []).filter((p) => p.invoiceId === inv.id);
              void downloadBrandedInvoicePdf({
                invoice: inv,
                business: biz,
                allBusinesses: workspace?.businesses,
                customer: cust,
                payments: invPayments,
                issuerName: user?.fullName,
                issuerRole: user?.role ? user.role.replace(/_/g, ' ').toUpperCase() : undefined,
              }).catch((err) =>
                toast((err as Error).message || 'Could not download invoice PDF.', 'error')
              );
            }}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-md bg-primary px-3 text-xs font-semibold text-primary-foreground cursor-pointer"
          >
            <Download className="size-3.5" />
            Download PDF
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-md border border-border bg-card px-3 text-xs font-medium cursor-pointer"
          >
            <Printer className="size-3.5" />
            Print invoice
          </button>
          {canWriteOff && (
            <button
              type="button"
              onClick={() => setWriteOffOpen(true)}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-md border border-amber-500/40 bg-amber-500/10 px-3 text-xs font-semibold text-amber-800 dark:text-amber-300 hover:bg-amber-500/20 cursor-pointer"
            >
              <FileWarning className="size-3.5" />
              Write Off Debt
            </button>
          )}
          {inv.paidAmount === 0 && inv.status !== 'written_off' && (
            <button
              type="button"
              onClick={() => setVoidOpen(true)}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-md border border-destructive/30 bg-card px-3 text-xs font-medium text-destructive hover:bg-destructive/10 cursor-pointer"
            >
              <Trash2 className="size-3.5" />
              Void invoice
            </button>
          )}
        </div>
      </div>

      {inv.status === 'written_off' && (
        <div className="rounded-xl border border-destructive/40 bg-destructive/10 p-4 text-xs space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 font-semibold text-destructive text-sm">
              <FileWarning className="size-4" />
              Debt Written Off — Remaining: {formatMoney(getInvoiceWrittenOffAmount(inv), currency)}
            </span>
            <div className="flex flex-wrap items-center gap-2">
              {inv.writtenOffAt && (
                <span className="text-muted-foreground">
                  Written off on {formatDateTime(inv.writtenOffAt)}
                  {inv.writtenOffBy ? ` by ${inv.writtenOffBy}` : ''}
                </span>
              )}
              {getInvoiceWrittenOffAmount(inv) > 0.01 && (
                <button
                  type="button"
                  onClick={() => setRecoverOpen(true)}
                  className="no-print inline-flex min-h-[34px] items-center gap-1.5 rounded-md bg-emerald-600 px-3 text-xs font-semibold text-white hover:bg-emerald-700 cursor-pointer"
                >
                  <Wallet className="size-3.5" />
                  Record Recovery Payment
                </button>
              )}
            </div>
          </div>
          {Number(inv.recoveredAmount || 0) > 0.01 && (
            <div className="text-emerald-800 dark:text-emerald-300 font-medium tabular-nums">
              Original written off: {formatMoney(getInvoiceWrittenOffOriginalAmount(inv), currency)} · Recovered so far: {formatMoney(Number(inv.recoveredAmount || 0), currency)}
            </div>
          )}
          {inv.writeOffReason && (
            <p className="text-foreground">
              <span className="font-medium">Reason:</span> {inv.writeOffReason}
            </p>
          )}
          <p className="text-muted-foreground">
            If the customer returns to pay off this written-off debt, click <strong>Record Recovery Payment</strong> above. Any overpayment above the remaining balance is automatically credited to their account and statement.
          </p>
        </div>
      )}

      {inv.status !== 'written_off' && Number(inv.writtenOffAmount || 0) > 0.01 && Number(inv.recoveredAmount || 0) > 0.01 && (
        <div className="rounded-xl border border-emerald-500/40 bg-emerald-500/10 p-4 text-xs space-y-1 text-emerald-900 dark:text-emerald-200">
          <div className="font-semibold text-sm flex items-center gap-1.5">
            <CheckCircle2 className="size-4 text-emerald-600" />
            Previously Written-Off Debt Recovered in Full ({formatMoney(Number(inv.recoveredAmount || 0), currency)})
          </div>
          <p className="text-muted-foreground">
            Originally written off on {inv.writtenOffAt ? formatDate(inv.writtenOffAt) : '—'}
            {inv.recoveredAt ? ` · Fully recovered on ${formatDate(inv.recoveredAt)}` : ''}
            {inv.recoveredBy ? ` by ${inv.recoveredBy}` : ''}.
          </p>
        </div>
      )}

      {inv.status !== 'draft' && inv.status !== 'written_off' && (
        <div className="no-print rounded-xl border border-border bg-card p-4 flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="space-y-1">
            <div className="font-semibold text-foreground">Shareable QR Payment &amp; Post-Payment Feedback Links</div>
            <div className="text-muted-foreground font-mono">/qr-pay/{qrToken} · /review/{reviewToken}</div>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => {
                navigator.clipboard?.writeText(payLink);
                toast('Customer payment link copied!');
              }}
              className="inline-flex min-h-[34px] items-center gap-1 rounded-md border border-border px-2.5 font-medium cursor-pointer"
            >
              <Copy className="size-3.5" />
              Copy Pay Link
            </button>
            <button
              type="button"
              onClick={() => navigate(`/review/${reviewToken}`)}
              className="inline-flex min-h-[34px] items-center gap-1 rounded-md border border-border px-2.5 font-medium cursor-pointer"
            >
              <Star className="size-3.5 text-accent" />
              Feedback Form
            </button>
            {cust?.phone && activeBusiness?.smsSettings?.enabled && (
              <button
                type="button"
                onClick={() => {
                  void api
                    .sendBusinessSms(activeBusiness.id, {
                      phone: cust.phone,
                      kind: 'invoice',
                      invoiceId: inv.id,
                      message: invoiceReminderMessage,
                    })
                    .then((res) => toast(res.detail))
                    .catch((err) => toast((err as Error).message, 'error'));
                }}
                className="inline-flex min-h-[34px] items-center gap-1 rounded-md bg-primary px-2.5 font-medium text-primary-foreground cursor-pointer"
              >
                <MessageSquare className="size-3.5" />
                Send SMS Link
              </button>
            )}
            {waReminder && (
              <a
                href={waReminder}
                target="_blank"
                rel="noreferrer"
                className="inline-flex min-h-[34px] items-center gap-1 rounded-md bg-primary/10 px-2.5 font-medium text-primary"
              >
                Send via WhatsApp
              </a>
            )}
          </div>
        </div>
      )}

      <div className="rounded-xl border border-border bg-card p-6 space-y-6">
        <div className="flex flex-wrap justify-between gap-4 border-b border-border pb-4">
          <div className="flex items-start gap-3.5">
            {activeBusiness?.logoUrl && (
              <img
                src={activeBusiness.logoUrl}
                alt={`${activeBusiness.name} logo`}
                className="size-14 shrink-0 rounded-lg border border-border bg-white p-1 object-contain"
              />
            )}
            <div className="space-y-1">
              <p className="text-xs uppercase tracking-wider text-primary font-semibold">
                {activeBusiness?.name}
              </p>
              <h1 className="text-2xl font-semibold font-mono">{inv.invoiceNumber}</h1>
              <p className="text-sm text-muted-foreground">Billed to {inv.customerName}</p>
              {inv.subject && <p className="text-sm font-medium text-foreground pt-1">{inv.subject}</p>}
            </div>
          </div>
          <div className="text-right text-sm space-y-1">
            <div>Issue date: {inv.issueDate}</div>
            <div>Due date: {inv.dueDate}</div>
            {inv.branchName && <div className="text-xs text-muted-foreground">Branch: {inv.branchName}</div>}
            {inv.pricingTier && (
              <div className="text-xs text-muted-foreground">
                Pricing: {inv.pricingTier === 'designer' ? 'Designer prices' : 'Non-Designer prices'}
              </div>
            )}
            <div className="pt-1 flex justify-end">
              <StatusLabel status={inv.status} />
            </div>
          </div>
        </div>

        {(inv.jobReference || inv.deliveryDate || inv.artworkStatus) && (
          <div className="grid gap-3 sm:grid-cols-3 rounded-lg bg-muted/40 p-3.5 text-xs">
            <div>
              <span className="text-muted-foreground">Job / artwork reference: </span>
              <span className="font-medium">{inv.jobReference || '—'}</span>
            </div>
            <div>
              <span className="text-muted-foreground">Delivery date: </span>
              <span className="font-medium">{inv.deliveryDate || '—'}</span>
            </div>
            <div>
              <span className="text-muted-foreground">Artwork status: </span>
              <span className="font-medium">{inv.artworkStatus || 'Not specified'}</span>
            </div>
          </div>
        )}

        {(jobGate.linkedJobs.length > 0 ||
          (activeBusiness?.industry === 'printing_press' && !inv.isOpeningBalance && inv.status !== 'draft')) && (
          <div
            className={`flex flex-wrap items-center justify-between gap-3 rounded-lg border px-4 py-3 text-xs ${
              jobGate.linkedJobs.length === 0
                ? 'border-border bg-muted/30'
                : jobGate.eligibleForDebtors
                ? 'border-emerald-500/35 bg-emerald-500/10 text-emerald-900 dark:text-emerald-200'
                : 'border-amber-500/40 bg-amber-500/10 text-amber-900 dark:text-amber-200'
            }`}
          >
            {jobGate.linkedJobs.length === 0 ? (
              <>
                <span className="text-muted-foreground">
                  No Print Job card is linked to this invoice yet. Link one if this order still needs production &amp; delivery so it stays out of Debtors until delivered.
                </span>
                <button
                  type="button"
                  onClick={async () => {
                    try {
                      const createdJob = await api.createPrintJob({
                        businessId: inv.businessId,
                        title: inv.subject || inv.lines[0]?.description || `Order ${inv.invoiceNumber}`,
                        customerId: inv.customerId === 'walk-in' ? null : inv.customerId,
                        customerName: inv.customerName,
                        quantity: inv.lines[0]?.quantity || 1,
                        isDesignerRate: inv.pricingTier === 'designer',
                        baseAmount: Math.max(0, Number(inv.subtotal || 0) - Number(inv.discountTotal || 0)),
                        quotedAmount: Math.max(0, Number(inv.subtotal || 0) - Number(inv.discountTotal || 0)),
                        dueDate: inv.deliveryDate || inv.dueDate,
                        invoiceId: inv.id,
                        invoiceNumber: inv.invoiceNumber,
                        notes: `Linked to ${inv.invoiceNumber}${inv.jobReference ? ` · Ref: ${inv.jobReference}` : ''}`,
                      });
                      await refreshWorkspace();
                      toast(`Created & linked print job ${createdJob.jobNumber}. Held from Debtors until Delivered.`);
                    } catch (err) {
                      toast((err as Error).message, 'error');
                    }
                  }}
                  className="rounded-md bg-primary px-3 py-1.5 font-semibold text-primary-foreground cursor-pointer shrink-0"
                >
                  Create &amp; Link Print Job
                </button>
              </>
            ) : (
              <>
                <div className="space-y-0.5">
                  <div className="font-semibold">
                    Linked Print Job{jobGate.linkedJobs.length > 1 ? 's' : ''}:{' '}
                    {jobGate.linkedJobs
                      .map((j) => `${j.jobNumber} (${PRINT_JOB_STATUS_LABELS[j.status] || j.status})`)
                      .join(', ')}
                  </div>
                  <div className="opacity-90">
                    {jobGate.eligibleForDebtors
                      ? 'Completed and delivered — eligible for Debtors and debt recovery.'
                      : `${jobGate.reason} Held from Debtors and debt recovery SMS until delivered.`}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => navigate('/industry/print-jobs')}
                  className="rounded-md border border-current/25 bg-card/80 px-3 py-1.5 font-semibold hover:bg-card cursor-pointer shrink-0 text-foreground"
                >
                  Open Print Jobs →
                </button>
              </>
            )}
          </div>
        )}

        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="border-b border-border text-xs text-muted-foreground">
              <tr>
                <th className="py-2 text-left">Description</th>
                <th className="py-2 text-right">Qty</th>
                <th className="py-2 text-right">Unit price</th>
                <th className="py-2 text-right">Discount</th>
                <th className="py-2 text-right">Tax %</th>
                <th className="py-2 text-right">Amount</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/60">
              {inv.lines.map((l, idx) => (
                <tr key={idx}>
                  <td className="py-2.5">{l.description}</td>
                  <td className="py-2.5 text-right tabular-nums">{l.quantity}</td>
                  <td className="py-2.5 text-right tabular-nums">{formatMoney(l.unitPrice, currency)}</td>
                  <td className="py-2.5 text-right tabular-nums text-muted-foreground">
                    {formatMoney(l.discount || 0, currency)}
                  </td>
                  <td className="py-2.5 text-right tabular-nums text-muted-foreground">{l.taxRate || 0}%</td>
                  <td className="py-2.5 text-right font-medium tabular-nums">
                    {formatMoney(l.total, currency)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="flex flex-wrap justify-between gap-4 border-t border-border pt-4">
          <div className="text-xs text-muted-foreground max-w-md">{inv.notes}</div>
          <div className="w-full sm:w-64 space-y-1.5 text-sm tabular-nums">
            <div className="flex justify-between">
              <span className="text-muted-foreground">Sub Total</span>
              <span>{formatMoney(inv.subtotal, currency)}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-muted-foreground">
                {inv.discountType === 'percent' && Number(inv.discountValue || 0) > 0
                  ? `Discount (${inv.discountValue}%)`
                  : 'Discount'}
              </span>
              <span>- {formatMoney(discountTotal, currency)}</span>
            </div>
            {inv.leviesApplied && (
              <>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">NHIL ({inv.nhilRate ?? 2.5}%)</span>
                  <span>{formatMoney(Number(inv.nhilAmount || 0), currency)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">GETFund ({inv.getfundRate ?? 2.5}%)</span>
                  <span>{formatMoney(Number(inv.getfundAmount || 0), currency)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">COVID-19 Levy ({inv.covidRate ?? 1.0}%)</span>
                  <span>{formatMoney(Number(inv.covidAmount || 0), currency)}</span>
                </div>
              </>
            )}
            {inv.vatApplied && (
              <div className="flex justify-between">
                <span className="text-muted-foreground">VAT ({inv.vatRate ?? 15.0}%)</span>
                <span>{formatMoney(Number(inv.vatAmount || 0), currency)}</span>
              </div>
            )}
            {(inv.customTaxes || []).map((ct) => (
              <div key={ct.id || ct.name} className="flex justify-between">
                <span className="text-muted-foreground">
                  {ct.name} ({ct.rate}%)
                </span>
                <span>{formatMoney(Number(ct.amount || 0), currency)}</span>
              </div>
            ))}
            {(() => {
              const customTaxSum = (inv.customTaxes || []).reduce((s, t) => s + Number(t.amount || 0), 0);
              const graSum =
                Number(inv.nhilAmount || 0) +
                Number(inv.getfundAmount || 0) +
                Number(inv.covidAmount || 0) +
                Number(inv.vatAmount || 0) +
                customTaxSum;
              const extraLineTax = Math.max(0, Math.round((Number(inv.taxAmount || 0) - graSum) * 100) / 100);
              if (inv.leviesApplied || inv.vatApplied || (inv.customTaxes?.length || 0) > 0) {
                return extraLineTax > 0 ? (
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Item Tax</span>
                    <span>{formatMoney(extraLineTax, currency)}</span>
                  </div>
                ) : null;
              }
              return (
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Tax</span>
                  <span>{formatMoney(inv.taxAmount, currency)}</span>
                </div>
              );
            })()}
            <div className="flex justify-between font-medium border-t border-border/60 pt-1.5">
              <span>{Number(inv.creditApplied || 0) > 0 ? 'Invoice Total' : 'Total'}</span>
              <span>{formatMoney(inv.total, currency)}</span>
            </div>
            {Number(inv.creditApplied || 0) > 0 && (
              <>
                <div className="flex justify-between text-emerald-700 dark:text-emerald-400">
                  <span>Less Account Credit</span>
                  <span>- {formatMoney(Number(inv.creditApplied || 0), currency)}</span>
                </div>
                <div className="flex justify-between font-semibold border-t border-border/60 pt-1">
                  <span>Bill Payable</span>
                  <span>{formatMoney(getInvoiceNetPayable(inv), currency)}</span>
                </div>
              </>
            )}
            <div className="flex justify-between text-primary">
              <span>Paid</span>
              <span>{formatMoney(inv.paidAmount, currency)}</span>
            </div>
            {inv.status === 'written_off' && (
              <div className="flex justify-between text-destructive">
                <span>Written Off (Remaining)</span>
                <span>- {formatMoney(getInvoiceWrittenOffAmount(inv), currency)}</span>
              </div>
            )}
            <div className="flex justify-between border-t border-border pt-2 text-base font-semibold">
              <span>Balance due</span>
              <span>{formatMoney(balance, currency)}</span>
            </div>
          </div>
        </div>
      </div>

      {lastPaymentLinks && (
        <div className="no-print rounded-xl border border-emerald-500/35 bg-emerald-500/10 p-4 space-y-3 text-sm">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <div className="font-semibold text-emerald-900 dark:text-emerald-200">
                Payment Recorded — {lastPaymentLinks.receiptNumber} ({formatMoney(lastPaymentLinks.amount, currency)})
              </div>
              {Number(lastPaymentLinks.creditedAmount || 0) > 0.01 && (
                <p className="text-xs font-medium text-emerald-800 dark:text-emerald-300 mt-0.5 tabular-nums">
                  Excess {formatMoney(Number(lastPaymentLinks.creditedAmount || 0), currency)} credited to {inv.customerName}&apos;s account and will be deducted automatically from their next invoice.
                </p>
              )}
              <p className="text-xs text-muted-foreground mt-0.5">
                {lastPaymentLinks.smsSent
                  ? 'Customer was automatically sent an SMS with both their official receipt and Service Review link.'
                  : 'Share the Service Review link below so the customer can rate service rendered.'}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setLastPaymentLinks(null)}
              className="text-xs text-muted-foreground hover:text-foreground cursor-pointer"
            >
              Dismiss
            </button>
          </div>
          <div className="flex flex-wrap gap-2 text-xs">
            <button
              type="button"
              onClick={() => {
                navigator.clipboard?.writeText(lastPaymentLinks.reviewUrl);
                toast('Service review link copied!');
              }}
              className="inline-flex min-h-[34px] items-center gap-1.5 rounded-md bg-primary px-3 font-medium text-primary-foreground cursor-pointer"
            >
              <Copy className="size-3.5" />
              Copy Service Review Link
            </button>
            <button
              type="button"
              onClick={() => navigate(`/review/${inv.reviewToken || reviewToken}`)}
              className="inline-flex min-h-[34px] items-center gap-1.5 rounded-md border border-border bg-card px-3 font-medium cursor-pointer"
            >
              <Star className="size-3.5 text-amber-500" />
              Open Review Form
            </button>
            {(() => {
              const postPayWa = whatsappUrl(
                cust?.phone,
                `Thank you ${inv.customerName} for paying ${formatMoney(lastPaymentLinks.amount, currency)} on ${inv.invoiceNumber} at ${activeBusiness?.name}. Official Receipt: ${lastPaymentLinks.receiptUrl} · Please rate our service: ${lastPaymentLinks.reviewUrl}`
              );
              return postPayWa ? (
                <a
                  href={postPayWa}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex min-h-[34px] items-center gap-1.5 rounded-md bg-emerald-600 px-3 font-medium text-white hover:bg-emerald-700"
                >
                  Send Review Link on WhatsApp
                </a>
              ) : null;
            })()}
          </div>
        </div>
      )}

      {inv.status !== 'draft' && balance > 0 && (
        <form onSubmit={recordPay} className="no-print rounded-xl border border-border bg-card p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-base font-semibold">Record payment</h2>
            <span className="text-xs text-muted-foreground tabular-nums">
              Balance due: <strong className="text-foreground">{formatMoney(balance, currency)}</strong>
            </span>
          </div>
          <div className="grid gap-3 sm:grid-cols-4">
            <input
              type="number"
              step="0.01"
              min="0.01"
              required
              placeholder={`Amount (due ${balance})`}
              value={payAmount}
              onChange={(e) => setPayAmount(e.target.value)}
              className="h-10 rounded-md border border-input bg-background px-3 text-sm tabular-nums"
            />
            <select
              value={method}
              onChange={(e) => {
                const nextMethod = e.target.value as typeof method;
                setMethod(nextMethod);
                setAccountId(pickInvoicePayAccountId(moneyAccounts, nextMethod));
              }}
              className="h-10 rounded-md border border-input bg-background px-3 text-sm"
            >
              <option value="mobile_money">Mobile Money (MoMo)</option>
              <option value="cash">Cash</option>
              <option value="bank_transfer">Bank Transfer</option>
            </select>
            <select
              value={accountId || pickInvoicePayAccountId(moneyAccounts, method)}
              onChange={(e) => setAccountId(e.target.value)}
              className="h-10 rounded-md border border-input bg-background px-3 text-sm"
            >
              {moneyAccounts.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
            </select>
            <input
              placeholder="MoMo / Ref ID"
              value={reference}
              onChange={(e) => setReference(e.target.value)}
              className="h-10 rounded-md border border-input bg-background px-3 text-sm font-mono"
            />
          </div>
          {Number(payAmount || 0) > balance + 0.01 && (() => {
            const extraBeyondThis = Math.round((Number(payAmount) - balance) * 100) / 100;
            const otherDebtApplied = allocateOtherUnpaid
              ? Math.min(extraBeyondThis, previousDebtTotal)
              : 0;
            const trueExcess = Math.max(0, Math.round((extraBeyondThis - otherDebtApplied) * 100) / 100);
            return (
              <div className="rounded-lg border border-emerald-500/40 bg-emerald-500/10 p-3 text-xs text-emerald-900 dark:text-emerald-200 space-y-2 tabular-nums">
                {otherUnpaidInvoices.length > 0 && (
                  <label className="flex items-start gap-2 cursor-pointer select-none font-medium">
                    <input
                      type="checkbox"
                      checked={allocateOtherUnpaid}
                      onChange={(e) => setAllocateOtherUnpaid(e.target.checked)}
                      className="size-4 mt-0.5 accent-primary shrink-0"
                    />
                    <span>
                      Apply the extra <strong>{formatMoney(Math.min(extraBeyondThis, previousDebtTotal), currency)}</strong> to{' '}
                      <strong>{inv.customerName}</strong>&apos;s {otherUnpaidInvoices.length} other unpaid invoice{otherUnpaidInvoices.length === 1 ? '' : 's'} (total other debt: {formatMoney(previousDebtTotal, currency)}, oldest first).
                    </span>
                  </label>
                )}
                {trueExcess > 0.01 && (
                  <>
                    <label className="flex items-start gap-2 cursor-pointer select-none font-medium">
                      <input
                        type="checkbox"
                        checked={keepChangeAsCredit}
                        onChange={(e) => setKeepChangeAsCredit(e.target.checked)}
                        className="size-4 mt-0.5 accent-emerald-600 shrink-0"
                      />
                      <span>
                        Customer did not take change — credit{' '}
                        <strong>{formatMoney(trueExcess, currency)}</strong>{' '}
                        to <strong>{inv.customerName}</strong>&apos;s account. It will be deducted automatically
                        from their next invoice.
                      </span>
                    </label>
                    {!keepChangeAsCredit && (
                      <p className="text-[11px] text-amber-800 dark:text-amber-300 pl-6">
                        Hand back <strong>{formatMoney(trueExcess, currency)}</strong> change. Only{' '}
                        <strong>{formatMoney(balance + otherDebtApplied, currency)}</strong> will be recorded as received.
                      </p>
                    )}
                  </>
                )}
              </div>
            );
          })()}
          <button
            type="submit"
            className="min-h-[40px] rounded-md bg-primary px-5 text-sm font-medium text-primary-foreground cursor-pointer"
          >
            Record payment &amp; issue receipt
          </button>
        </form>
      )}

      <ConfirmDialog
        open={voidOpen}
        title={`Void invoice ${inv.invoiceNumber}?`}
        message={`This will remove unpaid invoice ${inv.invoiceNumber} and reverse any billed balance from ${inv.customerName} and ledger receivables.`}
        confirmLabel="Void invoice"
        busy={voiding}
        onConfirm={() => void voidCurrentInvoice()}
        onCancel={() => setVoidOpen(false)}
      />
      <BlacklistedCustomerModal
        open={Boolean(blacklistModalMatch)}
        initialMatch={blacklistModalMatch}
        onClose={() => setBlacklistModalMatch(null)}
      />
      <WriteOffDebtModal
        open={writeOffOpen}
        invoices={[inv]}
        customerName={inv.customerName}
        currency={currency}
        onClose={() => setWriteOffOpen(false)}
      />
      <RecoverWrittenOffDebtModal
        open={recoverOpen}
        invoice={inv}
        moneyAccounts={moneyAccounts}
        currency={currency}
        onClose={() => setRecoverOpen(false)}
      />
    </div>
  );
}

export function PaymentsPage() {
  const { workspace, activeBusiness, isAdmin, canCreateBusiness, navigate, refreshWorkspace, toast } = useApp();
  const bizId = activeBusiness?.id || '';
  const currency = activeBusiness?.currency || 'GHS';
  const todayIso = new Date().toISOString().slice(0, 10);

  const [search, setSearch] = useState('');
  const [dateScope, setDateScope] = useState<'all' | 'today' | 'online'>('all');
  const [qrDataUrl, setQrDataUrl] = useState('');
  const [rotatingQr, setRotatingQr] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<(typeof allPayments)[number] | null>(null);
  const [deleting, setDeleting] = useState(false);

  const allPayments = useMemo(
    () => (workspace?.payments || []).filter((p) => p.businessId === bizId),
    [workspace?.payments, bizId]
  );

  const payOrigin =
    activeBusiness?.paymentSettings?.paymentLinkBaseUrl?.replace(/\/+$/, '') ||
    (typeof window !== 'undefined' ? window.location.origin : 'https://g-gap-buz.app');
  const counterToken = activeBusiness?.paymentSettings?.counterQrToken || bizId;
  const counterQrUrl = counterToken ? `${payOrigin}/qr-pay/${counterToken}` : '';

  useEffect(() => {
    if (!counterQrUrl) {
      setQrDataUrl('');
      return;
    }
    let alive = true;
    QRCode.toDataURL(counterQrUrl, { width: 240, margin: 1 })
      .then((url) => {
        if (alive) setQrDataUrl(url);
      })
      .catch(() => {
        if (alive) setQrDataUrl('');
      });
    return () => {
      alive = false;
    };
  }, [counterQrUrl]);

  const todayPayments = useMemo(
    () => allPayments.filter((p) => p.paymentDate === todayIso),
    [allPayments, todayIso]
  );
  const todayReceived = todayPayments.reduce((s, p) => s + Number(p.amount || 0), 0);
  const totalReceived = allPayments.reduce((s, p) => s + Number(p.amount || 0), 0);
  const onlinePayments = allPayments.filter((p) => p.method === 'mobile_money' || p.method === 'card');
  const onlineTotal = onlinePayments.reduce((s, p) => s + Number(p.amount || 0), 0);

  const payments = useMemo(() => {
    const q = search.trim().toLowerCase();
    return allPayments
      .filter((p) => {
        if (dateScope === 'today') return p.paymentDate === todayIso;
        if (dateScope === 'online') return p.method === 'mobile_money' || p.method === 'card';
        return true;
      })
      .filter(
        (p) =>
          !q ||
          `${p.receiptNumber} ${p.invoiceNumber} ${p.customerName} ${p.reference || ''} ${p.notes || ''}`
            .toLowerCase()
            .includes(q)
      );
  }, [allPayments, search, dateScope, todayIso]);

  async function rotateQr() {
    if (!activeBusiness) return;
    setRotatingQr(true);
    try {
      await api.rotateBusinessQr(activeBusiness.id);
      await refreshWorkspace({ silent: true });
      toast('Generated a new counter QR payment code.');
    } catch (err) {
      toast((err as Error).message, 'error');
    } finally {
      setRotatingQr(false);
    }
  }

  async function confirmDeleteReceipt() {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await api.deletePayment(deleteTarget.id);
      setDeleteTarget(null);
      await refreshWorkspace({ silent: true });
      toast(`Receipt ${deleteTarget.receiptNumber} reversed.`);
    } catch (err) {
      toast((err as Error).message, 'error');
    } finally {
      setDeleting(false);
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Payments &amp; Receipts</h1>
          <p className="text-sm text-muted-foreground">
            Online Paystack, QR Mobile Money, cash, and bank settlements update here live.
          </p>
        </div>
        <button
          type="button"
          onClick={() =>
            exportCsv(
              'ggap-payments.csv',
              ['Receipt', 'Date', 'Invoice', 'Customer', 'Method', 'Reference', 'Amount'],
              payments.map((p) => [
                p.receiptNumber,
                p.paymentDate,
                p.invoiceNumber,
                p.customerName,
                p.method,
                p.reference || '',
                p.amount,
              ])
            )
          }
          className="inline-flex min-h-[38px] items-center gap-1.5 rounded-md border border-border bg-card px-3 text-xs font-medium cursor-pointer"
        >
          <Download className="size-3.5" />
          Export CSV
        </button>
      </div>

      {/* Counter QR Payment Poster Card */}
      {activeBusiness && counterQrUrl && (
        <div className="rounded-xl border border-border bg-card p-5 flex flex-col sm:flex-row items-start sm:items-center gap-5">
          <div className="shrink-0 rounded-lg border border-border bg-white p-2.5">
            {qrDataUrl ? (
              <img src={qrDataUrl} alt="Counter QR Pay Code" className="size-36 object-contain" />
            ) : (
              <div className="size-36 flex items-center justify-center text-muted-foreground">
                <QrCode className="size-12" />
              </div>
            )}
          </div>
          <div className="min-w-0 flex-1 space-y-3">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-primary">
                Counter &amp; Online QR Checkout
              </p>
              <p className="mt-1 font-mono text-xs text-muted-foreground break-all">{counterQrUrl}</p>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() =>
                  void downloadCounterQrPosterPdf({ business: activeBusiness, qrUrl: counterQrUrl })
                }
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-md bg-primary px-4 text-xs font-semibold text-primary-foreground hover:bg-primary/90 cursor-pointer"
              >
                <Download className="size-3.5" />
                Download poster
              </button>
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard?.writeText(counterQrUrl);
                  toast('QR payment link copied!');
                }}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-md border border-border bg-background px-3.5 text-xs font-medium hover:bg-secondary cursor-pointer"
              >
                <Copy className="size-3.5" />
                Copy link
              </button>
              {canCreateBusiness && (
                <button
                  type="button"
                  disabled={rotatingQr}
                  onClick={() => void rotateQr()}
                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-md border border-border bg-background px-3.5 text-xs font-medium hover:bg-secondary disabled:opacity-50 cursor-pointer"
                >
                  <RefreshCw className={`size-3.5 ${rotatingQr ? 'animate-spin' : ''}`} />
                  New code
                </button>
              )}
              <button
                type="button"
                onClick={() => navigate(`/qr-pay/${counterToken}`)}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-md border border-border bg-background px-3.5 text-xs font-medium hover:bg-secondary cursor-pointer"
              >
                <ExternalLink className="size-3.5" />
                Open checkout
              </button>
            </div>
          </div>
        </div>
      )}

      {/* KPI Cards: Today's Receipts & Total Received */}
      <div className="grid gap-4 sm:grid-cols-3">
        <div className="rounded-xl border border-primary/25 bg-card p-5 space-y-1">
          <div className="text-xs font-medium uppercase tracking-wide text-primary">
            Today&apos;s Receipts ({todayIso})
          </div>
          <div className="text-2xl font-bold tabular-nums">{formatMoney(todayReceived, currency)}</div>
          <div className="text-xs text-muted-foreground tabular-nums">
            {todayPayments.length} receipt{todayPayments.length === 1 ? '' : 's'} collected today
          </div>
        </div>
        <div className="rounded-xl border border-border bg-card p-5 space-y-1">
          <div className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
            Total Received
          </div>
          <div className="text-2xl font-bold tabular-nums">{formatMoney(totalReceived, currency)}</div>
          <div className="text-xs text-muted-foreground tabular-nums">
            {allPayments.length} total receipt{allPayments.length === 1 ? '' : 's'}
          </div>
        </div>
        <div className="rounded-xl border border-border bg-card p-5 space-y-1">
          <div className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
            Mobile Money &amp; Card
          </div>
          <div className="text-2xl font-bold tabular-nums text-primary">
            {formatMoney(onlineTotal, currency)}
          </div>
          <div className="text-xs text-muted-foreground tabular-nums">
            {onlinePayments.length} digital settlement{onlinePayments.length === 1 ? '' : 's'}
          </div>
        </div>
      </div>

      {/* Search & Date Filter */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search receipt, invoice or reference..."
          className="h-10 w-full max-w-sm rounded-md border border-input bg-card px-3 text-sm"
        />
        <div className="flex flex-wrap gap-1.5">
          {[
            { id: 'all' as const, label: `All (${allPayments.length})` },
            { id: 'today' as const, label: `Today (${todayPayments.length})` },
            { id: 'online' as const, label: `Online / MoMo (${onlinePayments.length})` },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setDateScope(tab.id)}
              className={`min-h-[36px] rounded-md border px-3 text-xs font-medium cursor-pointer ${
                dateScope === tab.id
                  ? 'border-primary bg-primary text-primary-foreground'
                  : 'border-border bg-card text-muted-foreground hover:text-foreground'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      <div className="rounded-xl border border-border bg-card overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="bg-muted/50 text-xs text-muted-foreground">
            <tr>
              <th className="px-4 py-3 text-left font-medium">Receipt</th>
              <th className="px-4 py-3 text-left font-medium">Date</th>
              <th className="px-4 py-3 text-left font-medium">Invoice</th>
              <th className="px-4 py-3 text-left font-medium">Customer</th>
              <th className="px-4 py-3 text-left font-medium">Method</th>
              <th className="px-4 py-3 text-left font-medium">Reference</th>
              <th className="px-4 py-3 text-right font-medium">Amount</th>
              <th className="px-4 py-3 text-right font-medium">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {payments.length === 0 ? (
              <tr>
                <td colSpan={8} className="px-4 py-10 text-center text-sm text-muted-foreground">
                  No payment receipts match this filter.
                </td>
              </tr>
            ) : (
              payments.map((p) => {
                const inv = workspace?.invoices.find((i) => i.id === p.invoiceId);
                return (
                  <tr key={p.id} className="hover:bg-muted/30">
                    <td className="px-4 py-3 font-mono font-semibold text-foreground whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => navigate(`/receipt/${p.id}`)}
                        className="inline-flex items-center gap-1.5 hover:text-primary cursor-pointer"
                      >
                        <Receipt className="size-3.5 text-primary" />
                        {p.receiptNumber}
                      </button>
                    </td>
                    <td className="px-4 py-3 text-muted-foreground whitespace-nowrap">
                      <span>{p.paymentDate}</span>
                      {p.paymentDate === todayIso && (
                        <span className="ml-1.5 rounded bg-primary/10 px-1.5 py-0.5 text-[10px] font-semibold text-primary">
                          Today
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3 font-mono text-xs whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => navigate(`/sales/invoices/${p.invoiceId}`)}
                        className="font-semibold text-primary hover:underline cursor-pointer"
                      >
                        {p.invoiceNumber}
                      </button>
                    </td>
                    <td className="px-4 py-3 font-medium">{p.customerName}</td>
                    <td className="px-4 py-3 capitalize whitespace-nowrap">
                      {p.method.replace('_', ' ')}
                    </td>
                    <td className="px-4 py-3 font-mono text-xs text-muted-foreground max-w-[200px] truncate">
                      {p.reference || '—'}
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums whitespace-nowrap">
                      <div className="font-semibold">{formatMoney(p.amount, currency)}</div>
                      {Number(p.creditedAmount || 0) > 0.01 && (
                        <div className="text-[10px] font-medium text-emerald-600 dark:text-emerald-400">
                          +{formatMoney(Number(p.creditedAmount || 0), currency)} credited
                        </div>
                      )}
                      {p.isDebtRecovery && (
                        <div className="text-[10px] font-medium text-primary">Debt recovery</div>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap space-x-1.5">
                      <button
                        type="button"
                        title="Open Official Receipt"
                        onClick={() => navigate(`/receipt/${p.id}`)}
                        className="inline-flex items-center rounded border border-border px-2 py-1 text-xs hover:bg-secondary cursor-pointer"
                      >
                        <Receipt className="size-3.5" />
                      </button>
                      <button
                        type="button"
                        title="Download PDF Receipt"
                        onClick={() =>
                          void downloadOfficialReceiptPdf({
                            payment: p,
                            invoice: inv,
                            business: activeBusiness || undefined,
                            origin: payOrigin,
                          })
                        }
                        className="inline-flex items-center rounded border border-border px-2 py-1 text-xs hover:bg-secondary cursor-pointer"
                      >
                        <Download className="size-3.5" />
                      </button>
                      {(isAdmin || canCreateBusiness) && (
                        <button
                          type="button"
                          title={`Reverse ${p.receiptNumber}`}
                          onClick={() => setDeleteTarget(p)}
                          className="inline-flex items-center rounded border border-destructive/30 px-2 py-1 text-xs text-destructive hover:bg-destructive/10 cursor-pointer"
                        >
                          <Trash2 className="size-3.5" />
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

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title={`Reverse receipt ${deleteTarget?.receiptNumber}?`}
        message={`This will remove ${deleteTarget?.receiptNumber} (${formatMoney(deleteTarget?.amount || 0, currency)}) and restore the unpaid balance on invoice ${deleteTarget?.invoiceNumber}.`}
        confirmLabel="Reverse receipt"
        busy={deleting}
        onConfirm={() => void confirmDeleteReceipt()}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}

export function DebtorsPage() {
  const { workspace, user, activeBusiness, navigate, refreshWorkspace, toast } = useApp();
  const isCeo = user?.role === 'ceo';
  const canBulkSms = isCeo || user?.role === 'business_manager';
  const canWriteOff = ['ceo', 'business_manager', 'accountant'].includes(user?.role || '');
  const [sendingId, setSendingId] = useState<string | null>(null);
  const [sendingBulk, setSendingBulk] = useState(false);
  const [savingAutoSms, setSavingAutoSms] = useState(false);
  const [showSmsPreview, setShowSmsPreview] = useState(false);
  const [expandedKeys, setExpandedKeys] = useState<Record<string, boolean>>({});
  const [search, setSearch] = useState('');
  const [bucket, setBucket] = useState<'all' | 'current' | '31_60' | '61_90' | '90_plus'>('all');
  const [viewTab, setViewTab] = useState<
    'active' | 'pending_jobs' | 'written_off' | 'classification' | 'communication' | 'reports'
  >('active');
  const [writeOffTarget, setWriteOffTarget] = useState<{
    customerName: string;
    invoices: Invoice[];
  } | null>(null);
  const [recoverTarget, setRecoverTarget] = useState<Invoice | null>(null);
  const [collectTarget, setCollectTarget] = useState<{
    customerName: string;
    customer?: Customer;
    invoices: Invoice[];
  } | null>(null);
  const bizId = activeBusiness?.id || '';
  const currency = activeBusiness?.currency || 'GHS';
  const bizMoneyAccounts = useMemo(
    () => (workspace?.moneyAccounts || []).filter((m) => m.businessId === bizId),
    [workspace?.moneyAccounts, bizId]
  );
  const bizCustomers = useMemo(
    () => (workspace?.customers || []).filter((c) => c.businessId === bizId),
    [workspace?.customers, bizId]
  );
  const payOrigin =
    activeBusiness?.paymentSettings?.paymentLinkBaseUrl?.replace(/\/+$/, '') || window.location.origin;

  const [autoSmsEnabled, setAutoSmsEnabled] = useState<boolean>(
    activeBusiness?.smsSettings?.autoDailyDebtorSms !== false &&
      activeBusiness?.smsSettings?.sendDebtorReminderAlert !== false
  );
  const [autoSmsTime, setAutoSmsTime] = useState<string>(
    activeBusiness?.smsSettings?.dailyDebtorSmsTime || '09:00'
  );
  const [autoSmsScope, setAutoSmsScope] = useState<'all_unpaid' | 'overdue_only'>(
    activeBusiness?.smsSettings?.debtorSmsScope === 'overdue_only' ? 'overdue_only' : 'all_unpaid'
  );
  const [autoSmsOffset, setAutoSmsOffset] = useState<number>(
    activeBusiness?.smsSettings?.dailyDebtorSmsTimezoneOffsetMinutes ?? 0
  );

  useEffect(() => {
    const cfg = activeBusiness?.smsSettings;
    setAutoSmsEnabled(cfg?.autoDailyDebtorSms !== false && cfg?.sendDebtorReminderAlert !== false);
    setAutoSmsTime(cfg?.dailyDebtorSmsTime || '09:00');
    setAutoSmsScope(cfg?.debtorSmsScope === 'overdue_only' ? 'overdue_only' : 'all_unpaid');
    setAutoSmsOffset(cfg?.dailyDebtorSmsTimezoneOffsetMinutes ?? 0);
  }, [
    activeBusiness?.id,
    activeBusiness?.smsSettings?.autoDailyDebtorSms,
    activeBusiness?.smsSettings?.sendDebtorReminderAlert,
    activeBusiness?.smsSettings?.dailyDebtorSmsTime,
    activeBusiness?.smsSettings?.debtorSmsScope,
    activeBusiness?.smsSettings?.dailyDebtorSmsTimezoneOffsetMinutes,
  ]);

  // Single upload from old system state
  const todayStr = new Date().toISOString().slice(0, 10);
  const [singleOpen, setSingleOpen] = useState(false);
  const [singleBusy, setSingleBusy] = useState(false);
  const [singleForm, setSingleForm] = useState({
    customerMode: 'new' as 'new' | 'existing',
    customerId: '',
    customerName: '',
    phone: '',
    email: '',
    address: '',
    partyType: 'individual' as 'individual' | 'organization',
    debtLimit: '',
    invoiceNumber: '',
    issueDate: todayStr,
    dueDate: todayStr,
    totalAmount: '',
    paidAmount: '0',
    description: '',
    sourceSystem: 'Old System',
    accountingMode: 'opening_balance' as 'opening_balance' | 'revenue',
    notes: '',
  });

  // Bulk upload from old system state
  const [bulkOpen, setBulkOpen] = useState(false);
  const [bulkBusy, setBulkBusy] = useState(false);
  const [bulkFileName, setBulkFileName] = useState('');
  const [bulkRows, setBulkRows] = useState<ParsedLegacyDebtorRow[]>([]);
  const [bulkErrors, setBulkErrors] = useState<string[]>([]);
  const [bulkMode, setBulkMode] = useState<'skip' | 'update'>('skip');
  const [bulkAccountingMode, setBulkAccountingMode] = useState<'opening_balance' | 'revenue'>('opening_balance');
  const [bulkSourceSystem, setBulkSourceSystem] = useState('Old System');

  const todayMs = new Date(new Date().toISOString().slice(0, 10)).getTime();
  const bizPrintJobs = useMemo(
    () => (workspace?.printJobs || []).filter((j) => j.businessId === bizId),
    [workspace?.printJobs, bizId]
  );

  const allUnpaid = useMemo(() => {
    return (workspace?.invoices || [])
      .filter(
        (i) =>
          i.businessId === bizId &&
          getInvoiceCollectibleBalance(i) > 0.01 &&
          getInvoicePrintJobGate(i, bizPrintJobs).eligibleForDebtors
      )
      .map((inv) => {
        const dueAmt = getInvoiceCollectibleBalance(inv);
        const dueMs = new Date(`${inv.dueDate}T00:00:00`).getTime();
        const daysPastDue = Number.isNaN(dueMs) ? 0 : Math.floor((todayMs - dueMs) / 86400000);
        const ageBucket: 'current' | '31_60' | '61_90' | '90_plus' =
          daysPastDue > 90 ? '90_plus' : daysPastDue > 60 ? '61_90' : daysPastDue > 30 ? '31_60' : 'current';
        return { inv, dueAmt, daysPastDue, ageBucket };
      });
  }, [workspace?.invoices, bizId, bizPrintJobs, todayMs]);

  const heldUnpaid = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (workspace?.invoices || [])
      .filter((i) => {
        if (i.businessId !== bizId) return false;
        if (getInvoiceCollectibleBalance(i) <= 0.01) return false;
        return !getInvoicePrintJobGate(i, bizPrintJobs).eligibleForDebtors;
      })
      .map((inv) => ({
        inv,
        balance: getInvoiceCollectibleBalance(inv),
        gate: getInvoicePrintJobGate(inv, bizPrintJobs),
      }))
      .filter(({ inv, gate }) => {
        if (!q) return true;
        const jobNums = gate.linkedJobs.map((j) => j.jobNumber).join(' ');
        return `${inv.invoiceNumber} ${inv.customerName} ${jobNums}`.toLowerCase().includes(q);
      });
  }, [workspace?.invoices, bizId, bizPrintJobs, search]);

  const heldTotalAmount = useMemo(
    () => Math.round(heldUnpaid.reduce((s, x) => s + x.balance, 0) * 100) / 100,
    [heldUnpaid]
  );

  const writtenOffInvoices = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (workspace?.invoices || [])
      .filter(
        (i) =>
          i.businessId === bizId &&
          (i.status === 'written_off' ||
            (Number(i.writtenOffAmount || 0) > 0.01 && Number(i.recoveredAmount || 0) > 0.01))
      )
      .filter((i) => {
        if (!q) return true;
        const cPhone =
          i.writtenOffCustomerPhone ||
          bizCustomers.find((c) => c.id === i.customerId)?.phone ||
          '';
        return `${i.invoiceNumber} ${i.customerName} ${cPhone} ${i.writeOffReason || ''}`
          .toLowerCase()
          .includes(q);
      })
      .sort((a, b) => {
        if (a.status === 'written_off' && b.status !== 'written_off') return -1;
        if (b.status === 'written_off' && a.status !== 'written_off') return 1;
        return String(b.writtenOffAt || b.issueDate || '').localeCompare(
          String(a.writtenOffAt || a.issueDate || '')
        );
      });
  }, [workspace?.invoices, bizId, bizCustomers, search]);

  const writtenOffTotals = useMemo(() => {
    const allBizWO = (workspace?.invoices || []).filter(
      (i) =>
        i.businessId === bizId &&
        (i.status === 'written_off' ||
          (Number(i.writtenOffAmount || 0) > 0.01 && Number(i.recoveredAmount || 0) > 0.01))
    );
    const original = allBizWO.reduce((s, i) => s + getInvoiceWrittenOffOriginalAmount(i), 0);
    const recovered = allBizWO.reduce((s, i) => s + Math.max(0, Number(i.recoveredAmount || 0)), 0);
    const remaining = allBizWO
      .filter((i) => i.status === 'written_off')
      .reduce((s, i) => s + getInvoiceWrittenOffAmount(i), 0);
    return {
      original: Math.round(original * 100) / 100,
      recovered: Math.round(recovered * 100) / 100,
      remaining: Math.round(remaining * 100) / 100,
    };
  }, [workspace?.invoices, bizId]);

  const totals = useMemo(() => {
    const sum = (k?: string) =>
      allUnpaid.filter((x) => !k || x.ageBucket === k).reduce((s, x) => s + x.dueAmt, 0);
    return {
      all: sum(),
      current: sum('current'),
      d31_60: sum('31_60'),
      d61_90: sum('61_90'),
      d90_plus: sum('90_plus'),
    };
  }, [allUnpaid]);

  const customerOwedMap = useMemo(() => {
    const m = new Map<string, number>();
    for (const row of allUnpaid) {
      const key = row.inv.customerId || `name:${row.inv.customerName.trim().toLowerCase()}`;
      m.set(key, Math.round(((m.get(key) || 0) + row.dueAmt) * 100) / 100);
    }
    return m;
  }, [allUnpaid]);

  const groupedDebtors = useMemo(() => {
    const q = search.trim().toLowerCase();
    const bucketRows = allUnpaid.filter((r) => bucket === 'all' || r.ageBucket === bucket);
    const map = new Map<
      string,
      {
        key: string;
        customerId: string;
        customerName: string;
        rows: typeof allUnpaid;
        totalOwed: number;
        totalInvoiced: number;
        totalPaid: number;
        maxDaysPastDue: number;
        oldestDueDate: string;
        latestRow: (typeof allUnpaid)[number];
      }
    >();

    for (const row of bucketRows) {
      const key = row.inv.customerId || `name:${row.inv.customerName.trim().toLowerCase()}`;
      const existing = map.get(key);
      if (!existing) {
        map.set(key, {
          key,
          customerId: row.inv.customerId,
          customerName: row.inv.customerName,
          rows: [row],
          totalOwed: row.dueAmt,
          totalInvoiced: row.inv.total,
          totalPaid: row.inv.paidAmount,
          maxDaysPastDue: row.daysPastDue,
          oldestDueDate: row.inv.dueDate,
          latestRow: row,
        });
      } else {
        existing.rows.push(row);
        existing.totalOwed = Math.round((existing.totalOwed + row.dueAmt) * 100) / 100;
        existing.totalInvoiced = Math.round((existing.totalInvoiced + row.inv.total) * 100) / 100;
        existing.totalPaid = Math.round((existing.totalPaid + row.inv.paidAmount) * 100) / 100;
        if (row.daysPastDue > existing.maxDaysPastDue) existing.maxDaysPastDue = row.daysPastDue;
        if (row.inv.dueDate && (!existing.oldestDueDate || row.inv.dueDate < existing.oldestDueDate)) {
          existing.oldestDueDate = row.inv.dueDate;
        }
        const curDate = `${row.inv.issueDate || ''}|${row.inv.invoiceNumber}`;
        const prevDate = `${existing.latestRow.inv.issueDate || ''}|${existing.latestRow.inv.invoiceNumber}`;
        if (curDate >= prevDate) existing.latestRow = row;
      }
    }

    return Array.from(map.values())
      .map((g) => ({
        ...g,
        rows: [...g.rows].sort((a, b) =>
          `${a.inv.issueDate || ''}|${a.inv.invoiceNumber}`.localeCompare(
            `${b.inv.issueDate || ''}|${b.inv.invoiceNumber}`
          )
        ),
      }))
      .filter((g) => {
        if (!q) return true;
        const haystack = `${g.customerName} ${g.rows.map((r) => r.inv.invoiceNumber).join(' ')}`.toLowerCase();
        return haystack.includes(q);
      })
      .sort((a, b) => b.maxDaysPastDue - a.maxDaysPastDue || b.totalOwed - a.totalOwed);
  }, [allUnpaid, bucket, search]);

  function buildConsolidatedReminderMsg(group: (typeof groupedDebtors)[number]) {
    const bizName = activeBusiness?.name || 'our office';
    const latest = group.latestRow;
    const payLink = `${payOrigin}/pay/${encodeURIComponent(latest.inv.id)}`;
    if (group.rows.length === 1) {
      return `${group.customerName}, friendly reminder from ${bizName}: your total debt is ${formatMoney(group.totalOwed, currency)} for unpaid invoice ${latest.inv.invoiceNumber}. View & pay here: ${payLink}`;
    }
    const nums = group.rows.map((r) => r.inv.invoiceNumber);
    const invList =
      nums.length > 6 ? `${nums.slice(0, 6).join(', ')} +${nums.length - 6} more` : nums.join(', ');
    const oldDebt = Math.round(Math.max(0, group.totalOwed - latest.dueAmt) * 100) / 100;
    return `${group.customerName}, friendly reminder from ${bizName}: your total debt is ${formatMoney(group.totalOwed, currency)} across ${group.rows.length} unpaid invoices (${invList}; old debt: ${formatMoney(oldDebt, currency)}, new ${latest.inv.invoiceNumber}: ${formatMoney(latest.dueAmt, currency)}). View all unpaid invoices & pay here: ${payLink}`;
  }

  async function sendGroupSmsReminder(group: (typeof groupedDebtors)[number], phone: string) {
    if (!activeBusiness) return;
    const activeRows = group.rows.filter((r) => r.inv.status !== 'written_off');
    if (activeRows.length === 0) {
      toast('Cannot send SMS to a written-off invoice.', 'error');
      return;
    }
    setSendingId(group.key);
    try {
      const msg = buildConsolidatedReminderMsg(group);
      const res = await api.sendBusinessSms(activeBusiness.id, {
        phone,
        message: msg,
        kind: 'debtor_reminder',
        invoiceIds: activeRows.map((r) => r.inv.id),
      });
      toast(res.detail);
    } catch (err) {
      toast((err as Error).message, 'error');
    } finally {
      setSendingId(null);
    }
  }

  async function sendDailyBatchSms() {
    if (!activeBusiness) return;
    setSendingBulk(true);
    try {
      const res = await api.sendDailyDebtorSms(activeBusiness.id, { force: false });
      await refreshWorkspace();
      toast(res.summary);
    } catch (err) {
      toast((err as Error).message, 'error');
    } finally {
      setSendingBulk(false);
    }
  }

  async function saveCeoAutoSmsSchedule(e: React.FormEvent) {
    e.preventDefault();
    if (!activeBusiness || !isCeo) return;
    setSavingAutoSms(true);
    try {
      const res = await api.updateDebtorSmsSchedule(activeBusiness.id, {
        autoDailyDebtorSms: autoSmsEnabled,
        dailyDebtorSmsTime: autoSmsTime || '09:00',
        debtorSmsScope: autoSmsScope,
        dailyDebtorSmsTimezoneOffsetMinutes: autoSmsOffset,
      });
      await refreshWorkspace();
      if (autoSmsEnabled && !res.gatewayReady) {
        toast(
          `Schedule saved for ${autoSmsTime}, but SMS Gateway API key is not active yet. Configure it in Businesses → SMS settings.`,
          'info'
        );
      } else {
        toast(
          autoSmsEnabled
            ? `Automatic debtor SMS scheduled daily at ${autoSmsTime}.`
            : 'Automatic debtor SMS paused.'
        );
      }
    } catch (err) {
      toast((err as Error).message, 'error');
    } finally {
      setSavingAutoSms(false);
    }
  }

  function openSingleUpload() {
    const today = new Date().toISOString().slice(0, 10);
    setSingleForm({
      customerMode: 'new',
      customerId: bizCustomers[0]?.id || '',
      customerName: '',
      phone: '',
      email: '',
      address: '',
      partyType: 'individual',
      debtLimit: '',
      invoiceNumber: '',
      issueDate: today,
      dueDate: today,
      totalAmount: '',
      paidAmount: '0',
      description: '',
      sourceSystem: 'Old System',
      accountingMode: 'opening_balance',
      notes: '',
    });
    setSingleOpen(true);
  }

  async function submitSingleUpload(e: React.FormEvent) {
    e.preventDefault();
    if (!bizId) return;
    const totalAmt = Number(singleForm.totalAmount);
    const paidAmt = Number(singleForm.paidAmount || 0);
    if (!Number.isFinite(totalAmt) || totalAmt <= 0) {
      toast('Enter a valid total/opening balance greater than zero.', 'error');
      return;
    }
    if (!Number.isFinite(paidAmt) || paidAmt < 0 || paidAmt >= totalAmt) {
      toast('Amount already paid must be zero or less than the total balance.', 'error');
      return;
    }
    if (singleForm.customerMode === 'existing' && !singleForm.customerId) {
      toast('Select an existing customer.', 'error');
      return;
    }
    if (singleForm.customerMode === 'new' && !singleForm.customerName.trim()) {
      toast('Customer name is required.', 'error');
      return;
    }

    setSingleBusy(true);
    try {
      const selectedCust =
        singleForm.customerMode === 'existing'
          ? bizCustomers.find((c) => c.id === singleForm.customerId)
          : undefined;
      const result = await api.importDebtor({
        businessId: bizId,
        customerId: singleForm.customerMode === 'existing' ? singleForm.customerId : undefined,
        customerName:
          singleForm.customerMode === 'existing'
            ? selectedCust?.name || ''
            : singleForm.customerName.trim(),
        phone: singleForm.phone.trim() || undefined,
        email: singleForm.email.trim() || undefined,
        address: singleForm.address.trim() || undefined,
        partyType: singleForm.partyType,
        debtLimit:
          singleForm.debtLimit.trim() !== '' && Number.isFinite(Number(singleForm.debtLimit))
            ? Number(singleForm.debtLimit)
            : undefined,
        invoiceNumber: singleForm.invoiceNumber.trim() || undefined,
        issueDate: singleForm.issueDate || undefined,
        dueDate: singleForm.dueDate || singleForm.issueDate || undefined,
        totalAmount: totalAmt,
        paidAmount: paidAmt,
        description: singleForm.description.trim() || undefined,
        sourceSystem: singleForm.sourceSystem.trim() || 'Old System',
        accountingMode: singleForm.accountingMode,
        notes: singleForm.notes.trim() || undefined,
      });
      await refreshWorkspace();
      setSingleOpen(false);
      const owed = getInvoiceCollectibleBalance(result.invoice);
      toast(
        `Uploaded ${result.customer.name} (${result.invoice.invoiceNumber}) — ${formatMoney(owed, currency)} added to debtors.`
      );
    } catch (err) {
      toast((err as Error).message, 'error');
    } finally {
      setSingleBusy(false);
    }
  }

  function openBulkUpload() {
    setBulkFileName('');
    setBulkRows([]);
    setBulkErrors([]);
    setBulkMode('skip');
    setBulkAccountingMode('opening_balance');
    setBulkSourceSystem('Old System');
    setBulkOpen(true);
  }

  async function handleBulkDebtorFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setBulkFileName(file.name);
    try {
      const parsed = await parseDebtorsSpreadsheetFile(file, bulkSourceSystem);
      setBulkRows(parsed.rows);
      setBulkErrors(parsed.errors);
      if (parsed.rows.length === 0 && parsed.errors.length === 0) {
        toast('No debtor rows found in that file.', 'error');
      }
    } catch (err) {
      setBulkRows([]);
      setBulkErrors([(err as Error).message]);
      toast((err as Error).message, 'error');
    }
  }

  async function runBulkDebtorImport() {
    if (!bizId || bulkRows.length === 0) return;
    setBulkBusy(true);
    try {
      const res = await api.bulkImportDebtors({
        businessId: bizId,
        mode: bulkMode,
        accountingMode: bulkAccountingMode,
        defaultSourceSystem: bulkSourceSystem.trim() || 'Old System',
        rows: bulkRows.map((r) => ({
          customerName: r.customerName,
          phone: r.phone,
          email: r.email,
          address: r.address,
          partyType: r.partyType,
          invoiceNumber: r.invoiceNumber,
          issueDate: r.issueDate,
          dueDate: r.dueDate,
          totalAmount: r.totalAmount,
          paidAmount: r.paidAmount,
          description: r.description,
          sourceSystem: r.sourceSystem,
          debtLimit: r.debtLimit,
          notes: r.notes,
        })),
      });
      await refreshWorkspace();
      setBulkOpen(false);
      const summary = `Imported ${res.created} debtor(s), updated ${res.updated}, skipped ${res.skipped} (${formatMoney(res.totalBalanceImported, currency)} total).`;
      if (res.errors.length > 0) {
        toast(`${summary} ${res.errors.length} row(s) had issues.`, 'info');
      } else {
        toast(summary);
      }
    } catch (err) {
      toast((err as Error).message, 'error');
    } finally {
      setBulkBusy(false);
    }
  }

  const bulkTotalBalance = useMemo(
    () => Math.round(bulkRows.reduce((s, r) => s + r.remainingBalance, 0) * 100) / 100,
    [bulkRows]
  );

  const singleNetRemaining = useMemo(() => {
    const t = Number(singleForm.totalAmount || 0);
    const p = Number(singleForm.paidAmount || 0);
    if (!Number.isFinite(t) || !Number.isFinite(p)) return 0;
    return Math.max(0, Math.round((t - p) * 100) / 100);
  }, [singleForm.totalAmount, singleForm.paidAmount]);

  const smsCfg = activeBusiness?.smsSettings;
  const smsGatewayReady = Boolean(smsCfg?.enabled && smsCfg?.hasApiKey);
  const autoSmsConfigured = Boolean(
    smsCfg?.sendDebtorReminderAlert !== false && smsCfg?.autoDailyDebtorSms !== false
  );
  const autoSmsActive = smsGatewayReady && autoSmsConfigured;
  const savedTime = smsCfg?.dailyDebtorSmsTime || '09:00';
  const savedOffset = smsCfg?.dailyDebtorSmsTimezoneOffsetMinutes ?? 0;
  const savedTzLabel =
    savedOffset === 0
      ? 'GMT'
      : `UTC${savedOffset > 0 ? '+' : ''}${(savedOffset / 60).toFixed(savedOffset % 60 === 0 ? 0 : 1)}`;
  const browserOffsetMinutes = -new Date().getTimezoneOffset();
  const samplePreviewMsg = groupedDebtors[0]
    ? buildConsolidatedReminderMsg(groupedDebtors[0])
    : `Ama Mensah, friendly reminder from ${activeBusiness?.name || 'our office'}: your total debt is ${formatMoney(350, currency)} for unpaid invoice INV-2026-001. View & pay here: ${payOrigin}/pay/INV-ID`;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Debtors &amp; Receivables Aging</h1>
          <p className="text-sm text-muted-foreground">
            Consolidated unpaid balances per customer — new unpaid invoices and migrated old-system balances combine cleanly.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={openSingleUpload}
            className="inline-flex h-10 items-center gap-1.5 rounded-md border border-border bg-card px-3.5 text-xs font-medium text-foreground hover:bg-secondary cursor-pointer whitespace-nowrap shrink-0"
          >
            <Plus className="size-3.5" />
            Single Upload
          </button>
          <button
            type="button"
            onClick={openBulkUpload}
            className="inline-flex h-10 items-center gap-1.5 rounded-md border border-border bg-card px-3.5 text-xs font-medium text-foreground hover:bg-secondary cursor-pointer whitespace-nowrap shrink-0"
          >
            <Upload className="size-3.5" />
            Bulk Upload
          </button>
          {canBulkSms && (
            <button
              type="button"
              disabled={sendingBulk || allUnpaid.length === 0}
              onClick={() => void sendDailyBatchSms()}
              className="inline-flex h-10 items-center gap-1.5 rounded-md bg-primary px-3.5 text-xs font-semibold text-primary-foreground hover:opacity-90 disabled:opacity-50 cursor-pointer whitespace-nowrap shrink-0"
            >
              <MessageSquare className="size-3.5" />
              {sendingBulk ? 'Sending daily SMS...' : 'Send daily SMS now'}
            </button>
          )}
          <button
            type="button"
            onClick={() =>
              exportCsv(
                'debtors-aging',
                ['Customer', 'Invoice Count', 'Invoices', 'Oldest Due Date', 'Max Days Overdue', 'Total Invoiced', 'Total Paid', 'Total Owed'],
                groupedDebtors.map((g) => [
                  g.customerName,
                  g.rows.length,
                  g.rows.map((r) => r.inv.invoiceNumber).join(' | '),
                  g.oldestDueDate,
                  Math.max(0, g.maxDaysPastDue),
                  g.totalInvoiced,
                  g.totalPaid,
                  g.totalOwed,
                ])
              )
            }
            className="inline-flex h-10 items-center gap-1.5 rounded-md border border-border bg-card px-3 text-xs font-medium hover:bg-secondary cursor-pointer whitespace-nowrap shrink-0"
          >
            <Download className="size-3.5" />
            Export CSV
          </button>
        </div>
      </div>

      {/* CEO Automatic Daily Debtor SMS Scheduler */}
      <div className="rounded-xl border border-border bg-card p-4 space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <Clock className={`size-4 mt-0.5 shrink-0 ${autoSmsActive ? 'text-emerald-700' : 'text-primary'}`} />
            <div className="space-y-0.5">
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <strong className="text-foreground text-sm">
                  Automatic Debtor SMS Schedule
                </strong>
                <span
                  className={`text-xs font-semibold ${
                    autoSmsActive
                      ? 'text-emerald-700 dark:text-emerald-400'
                      : autoSmsConfigured && !smsGatewayReady
                        ? 'text-amber-700 dark:text-amber-400'
                        : 'text-muted-foreground'
                  }`}
                >
                  {autoSmsActive
                    ? `Active · Daily at ${savedTime} ${savedTzLabel}`
                    : autoSmsConfigured && !smsGatewayReady
                      ? `Scheduled ${savedTime} ${savedTzLabel} · SMS Gateway needs activation`
                      : 'Paused'}
                </span>
              </div>
              <p className="text-xs text-muted-foreground">
                Sends one consolidated SMS with total debt, invoice numbers, and direct payment link ({payOrigin}/pay/...) at the time set by the CEO.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3 text-xs">
            <button
              type="button"
              onClick={() => setShowSmsPreview((v) => !v)}
              className="text-xs font-medium text-primary hover:underline cursor-pointer"
            >
              {showSmsPreview ? 'Hide SMS preview' : 'Preview SMS & link'}
            </button>
            {smsCfg?.lastDailyDebtorSmsSummary && (
              <span className="text-[11px] text-muted-foreground tabular-nums">
                Last run ({smsCfg.lastDailyDebtorSmsDate || formatDate(smsCfg.lastDailyDebtorSmsAt || '')}):{' '}
                {smsCfg.lastDailyDebtorSmsSummary}
              </span>
            )}
          </div>
        </div>

        {!smsGatewayReady && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-xs text-amber-900 dark:text-amber-200">
            <div className="flex items-center gap-2">
              <AlertTriangle className="size-4 shrink-0" />
              <span>
                SMS Gateway API Key or Sender ID is not active for {activeBusiness?.name}. Automated SMS cannot deliver until configured.
              </span>
            </div>
            {isCeo && (
              <button
                type="button"
                onClick={() => navigate('/businesses')}
                className="font-semibold underline hover:opacity-80 cursor-pointer whitespace-nowrap"
              >
                Configure in Business → SMS Settings
              </button>
            )}
          </div>
        )}

        {isCeo ? (
          <form
            onSubmit={saveCeoAutoSmsSchedule}
            className="flex flex-wrap items-end gap-3 border-t border-border pt-3"
          >
            <label className="inline-flex h-9 items-center gap-2 rounded-md border border-border bg-muted/30 px-3 text-xs font-medium cursor-pointer">
              <input
                type="checkbox"
                checked={autoSmsEnabled}
                onChange={(e) => setAutoSmsEnabled(e.target.checked)}
                className="size-4 accent-primary"
              />
              <span>Auto-send daily SMS</span>
            </label>

            <label className="block space-y-1 text-[11px] font-medium text-muted-foreground">
              <span>CEO Send Time</span>
              <input
                type="time"
                disabled={!autoSmsEnabled}
                value={autoSmsTime}
                onChange={(e) => setAutoSmsTime(e.target.value || '09:00')}
                className="block h-9 rounded-md border border-input bg-background px-2.5 text-xs text-foreground tabular-nums disabled:opacity-50"
              />
            </label>

            <label className="block space-y-1 text-[11px] font-medium text-muted-foreground">
              <span>Recipients</span>
              <select
                disabled={!autoSmsEnabled}
                value={autoSmsScope}
                onChange={(e) =>
                  setAutoSmsScope(e.target.value === 'overdue_only' ? 'overdue_only' : 'all_unpaid')
                }
                className="block h-9 rounded-md border border-input bg-background px-2.5 text-xs text-foreground disabled:opacity-50"
              >
                <option value="all_unpaid">All unpaid debtors</option>
                <option value="overdue_only">Overdue invoices only</option>
              </select>
            </label>

            <label className="block space-y-1 text-[11px] font-medium text-muted-foreground">
              <span>Timezone</span>
              <select
                disabled={!autoSmsEnabled}
                value={String(autoSmsOffset)}
                onChange={(e) => setAutoSmsOffset(Number(e.target.value) || 0)}
                className="block h-9 rounded-md border border-input bg-background px-2.5 text-xs text-foreground disabled:opacity-50"
              >
                <option value="0">GMT / UTC+0 (Ghana)</option>
                {browserOffsetMinutes !== 0 && (
                  <option value={String(browserOffsetMinutes)}>
                    Browser Local (UTC{browserOffsetMinutes > 0 ? '+' : ''}
                    {(browserOffsetMinutes / 60).toFixed(browserOffsetMinutes % 60 === 0 ? 0 : 1)})
                  </option>
                )}
                <option value="60">WAT / UTC+1</option>
                <option value="120">CAT / UTC+2</option>
                <option value="180">EAT / UTC+3</option>
                <option value="-300">EST / UTC-5</option>
              </select>
            </label>

            <button
              type="submit"
              disabled={savingAutoSms}
              className="inline-flex h-9 items-center gap-1.5 rounded-md bg-primary px-3.5 text-xs font-semibold text-primary-foreground hover:opacity-90 disabled:opacity-50 cursor-pointer"
            >
              <CheckCircle2 className="size-3.5" />
              {savingAutoSms ? 'Saving...' : 'Save CEO Schedule'}
            </button>

            {smsCfg?.debtorSmsScheduleUpdatedAt && (
              <span className="ml-auto text-[11px] text-muted-foreground">
                Set by {smsCfg.debtorSmsScheduleUpdatedBy || 'CEO'} · {formatDateTime(smsCfg.debtorSmsScheduleUpdatedAt)}
              </span>
            )}
          </form>
        ) : (
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-2.5 text-xs text-muted-foreground">
            <span>
              Schedule configured by CEO:{' '}
              <strong className="text-foreground">
                {autoSmsConfigured
                  ? `Daily at ${savedTime} ${savedTzLabel} (${savedOffset === 0 ? 'Ghana GMT' : savedTzLabel}) · ${
                      (smsCfg?.debtorSmsScope || 'all_unpaid') === 'overdue_only'
                        ? 'Overdue invoices only'
                        : 'All unpaid debtors'
                    }`
                  : 'Paused'}
              </strong>
            </span>
            <span>Only the CEO / Administrator can modify the automatic send time.</span>
          </div>
        )}

        {showSmsPreview && (
          <div className="rounded-lg border border-border bg-muted/30 p-3 text-xs space-y-1">
            <div className="font-semibold text-muted-foreground">
              Sample Automated Debtor SMS (with live payment link)
            </div>
            <p className="font-mono text-[11px] text-foreground break-all leading-relaxed">
              {samplePreviewMsg}
            </p>
          </div>
        )}
      </div>

      {/* Aging KPI Strip */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        <div className="rounded-lg border border-border bg-card p-4">
          <div className="text-xs text-muted-foreground">Total Receivable</div>
          <div className="mt-1 text-xl font-bold tabular-nums text-destructive">{formatMoney(totals.all, currency)}</div>
          <div className="text-[11px] text-muted-foreground">
            {customerOwedMap.size} debtor(s) · {allUnpaid.length} open invoice(s)
          </div>
        </div>
        <div className="rounded-lg border border-border bg-card p-4">
          <div className="text-xs text-muted-foreground">Current / 0–30d</div>
          <div className="mt-1 text-xl font-bold tabular-nums">{formatMoney(totals.current, currency)}</div>
        </div>
        <div className="rounded-lg border border-border bg-card p-4">
          <div className="text-xs text-muted-foreground">31–60 Days</div>
          <div className="mt-1 text-xl font-bold tabular-nums text-amber-600">{formatMoney(totals.d31_60, currency)}</div>
        </div>
        <div className="rounded-lg border border-border bg-card p-4">
          <div className="text-xs text-muted-foreground">61–90 Days</div>
          <div className="mt-1 text-xl font-bold tabular-nums text-orange-600">{formatMoney(totals.d61_90, currency)}</div>
        </div>
        <div className="rounded-lg border border-border bg-card p-4">
          <div className="text-xs text-muted-foreground">90+ Overdue</div>
          <div className="mt-1 text-xl font-bold tabular-nums text-destructive">{formatMoney(totals.d90_plus, currency)}</div>
        </div>
      </div>

      {/* View Switcher + Aging Filter Tabs + Search */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex flex-wrap gap-0.5 rounded-lg border border-border bg-card p-0.5">
            <button
              type="button"
              onClick={() => setViewTab('active')}
              className={`rounded-md px-3 py-1 text-xs font-medium cursor-pointer ${
                viewTab === 'active'
                  ? 'bg-primary text-primary-foreground'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              Active Debtors ({groupedDebtors.length})
            </button>
            {heldUnpaid.length > 0 && (
              <button
                type="button"
                onClick={() => setViewTab('pending_jobs')}
                className={`rounded-md px-3 py-1 text-xs font-medium cursor-pointer ${
                  viewTab === 'pending_jobs'
                    ? 'bg-amber-600 text-white'
                    : 'text-amber-800 dark:text-amber-300 hover:bg-amber-500/10'
                }`}
              >
                Pending Delivery ({heldUnpaid.length})
              </button>
            )}
            <button
              type="button"
              onClick={() => setViewTab('written_off')}
              className={`rounded-md px-3 py-1 text-xs font-medium cursor-pointer ${
                viewTab === 'written_off'
                  ? 'bg-destructive text-destructive-foreground'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              Written-Off Debts ({writtenOffInvoices.length})
            </button>
            <button
              type="button"
              onClick={() => setViewTab('classification')}
              className={`rounded-md px-3 py-1 text-xs font-medium cursor-pointer ${
                viewTab === 'classification'
                  ? 'bg-primary text-primary-foreground'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              Classification &amp; Groups
            </button>
            <button
              type="button"
              onClick={() => setViewTab('communication')}
              className={`rounded-md px-3 py-1 text-xs font-medium cursor-pointer ${
                viewTab === 'communication'
                  ? 'bg-primary text-primary-foreground'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              Communication Centre
            </button>
            <button
              type="button"
              onClick={() => setViewTab('reports')}
              className={`rounded-md px-3 py-1 text-xs font-medium cursor-pointer ${
                viewTab === 'reports'
                  ? 'bg-primary text-primary-foreground'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              Debtor Reports
            </button>
          </div>
          {viewTab === 'active' && (
            <div className="flex flex-wrap gap-1.5">
              {(
                [
                  ['all', 'All'],
                  ['current', '0–30d'],
                  ['31_60', '31–60d'],
                  ['61_90', '61–90d'],
                  ['90_plus', '90+d'],
                ] as const
              ).map(([k, label]) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => setBucket(k)}
                  className={`rounded-md px-3 py-1.5 text-xs font-medium cursor-pointer ${
                    bucket === k
                      ? 'bg-primary text-primary-foreground'
                      : 'border border-border bg-card text-foreground hover:bg-secondary'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          )}
        </div>
        <div className="relative w-full sm:min-w-[220px] flex-1 sm:max-w-xs">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={viewTab === 'written_off' ? 'Search customer, phone, invoice...' : 'Search invoice or customer...'}
            className="h-9 w-full rounded-md border border-input bg-card pl-9 pr-3 text-xs"
          />
        </div>
      </div>

      {viewTab === 'active' && heldUnpaid.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-500/40 bg-amber-500/10 px-4 py-2.5 text-xs text-amber-900 dark:text-amber-200">
          <span>
            <strong>{heldUnpaid.length} unpaid invoice{heldUnpaid.length === 1 ? '' : 's'} ({formatMoney(heldTotalAmount, currency)}) excluded from Debtors &amp; SMS recovery:</strong>{' '}
            their linked print job{heldUnpaid.length === 1 ? ' is' : 's are'} not yet completely done and delivered.
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setViewTab('pending_jobs')}
              className="rounded-md border border-amber-600/30 bg-card/80 px-2.5 py-1 font-semibold text-foreground hover:bg-card cursor-pointer"
            >
              View Held List
            </button>
            <button
              type="button"
              onClick={() => navigate('/industry/print-jobs')}
              className="rounded-md bg-amber-600 px-2.5 py-1 font-semibold text-white hover:bg-amber-700 cursor-pointer"
            >
              Open Print Jobs →
            </button>
          </div>
        </div>
      )}

      {viewTab === 'classification' || viewTab === 'communication' || viewTab === 'reports' ? (
        <DebtorCommunicationCentre mode={viewTab} searchTerm={search} />
      ) : viewTab === 'pending_jobs' ? (
        heldUnpaid.length === 0 ? (
          <EmptyState
            icon={CheckCircle2}
            title="No invoices held for pending print jobs"
            description="All linked print jobs have been completed and delivered."
          />
        ) : (
          <div className="rounded-xl border border-amber-500/35 bg-card overflow-x-auto">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border bg-amber-500/10 px-4 py-3 text-xs">
              <span className="text-amber-900 dark:text-amber-200">
                These invoices are <strong>not included in Debtors totals or debt recovery SMS</strong> until every linked print job is marked <strong>Delivered</strong>.
              </span>
              <button
                type="button"
                onClick={() => navigate('/industry/print-jobs')}
                className="rounded-md bg-amber-600 px-3 py-1 font-semibold text-white hover:bg-amber-700 cursor-pointer"
              >
                Open Print Jobs →
              </button>
            </div>
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-border bg-muted/40 text-left text-xs uppercase tracking-wider text-muted-foreground">
                  <th className="px-4 py-3">Invoice</th>
                  <th className="px-4 py-3">Customer</th>
                  <th className="px-4 py-3">Linked Print Job(s)</th>
                  <th className="px-4 py-3">Due Date</th>
                  <th className="px-4 py-3 text-right">Balance Held</th>
                  <th className="px-4 py-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {heldUnpaid.map(({ inv, balance, gate }) => (
                  <tr key={inv.id} className="hover:bg-muted/20">
                    <td className="px-4 py-3">
                      <button
                        type="button"
                        onClick={() => navigate(`/sales/invoices/${inv.id}`)}
                        className="font-mono text-xs font-semibold text-primary hover:underline cursor-pointer"
                      >
                        {inv.invoiceNumber}
                      </button>
                    </td>
                    <td className="px-4 py-3 font-medium">{inv.customerName}</td>
                    <td className="px-4 py-3 text-xs">
                      <div className="flex flex-wrap gap-1.5">
                        {gate.linkedJobs.map((j) => (
                          <span
                            key={j.id}
                            className="inline-flex items-center gap-1 rounded bg-amber-500/15 px-2 py-0.5 font-mono text-[11px] font-semibold text-amber-800 dark:text-amber-300"
                          >
                            {j.jobNumber} · {PRINT_JOB_STATUS_LABELS[j.status] || j.status}
                          </span>
                        ))}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-xs text-muted-foreground whitespace-nowrap">
                      {formatDate(inv.dueDate)}
                    </td>
                    <td className="px-4 py-3 text-right font-semibold tabular-nums text-amber-700 dark:text-amber-300">
                      {formatMoney(balance, currency)}
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => navigate('/industry/print-jobs')}
                        className="rounded-md border border-border px-2.5 py-1 text-xs font-semibold hover:bg-secondary cursor-pointer"
                      >
                        Open Print Job →
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )
      ) : viewTab === 'written_off' ? (
        writtenOffInvoices.length === 0 ? (
          <EmptyState
            icon={CheckCircle2}
            title="No written-off debts"
            description="When a bad debt is written off, it is recorded here. If the customer later returns to pay off the debt, you can record the recovery payment right here."
          />
        ) : (
          <div className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-3">
              <div className="rounded-lg border border-border bg-card p-3.5">
                <div className="text-xs text-muted-foreground">Total Written Off</div>
                <div className="mt-1 text-lg font-bold tabular-nums">{formatMoney(writtenOffTotals.original, currency)}</div>
              </div>
              <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/5 p-3.5">
                <div className="text-xs text-emerald-700 dark:text-emerald-400">Recovered Payments</div>
                <div className="mt-1 text-lg font-bold tabular-nums text-emerald-600">{formatMoney(writtenOffTotals.recovered, currency)}</div>
              </div>
              <div className="rounded-lg border border-destructive/30 bg-destructive/5 p-3.5">
                <div className="text-xs text-destructive">Remaining Unrecovered</div>
                <div className="mt-1 text-lg font-bold tabular-nums text-destructive">{formatMoney(writtenOffTotals.remaining, currency)}</div>
              </div>
            </div>
            <div className="rounded-xl border border-border bg-card overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-border bg-muted/40 text-left text-xs uppercase tracking-wider text-muted-foreground">
                    <th className="px-4 py-3">Invoice</th>
                    <th className="px-4 py-3">Customer &amp; Phone</th>
                    <th className="px-4 py-3">Written Off</th>
                    <th className="px-4 py-3">Reason</th>
                    <th className="px-4 py-3 text-right">Recovered</th>
                    <th className="px-4 py-3 text-right">Remaining Debt</th>
                    <th className="px-4 py-3 text-right">Record Payment</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {writtenOffInvoices.map((inv) => {
                    const cust = bizCustomers.find((c) => c.id === inv.customerId);
                    const phone = inv.writtenOffCustomerPhone || cust?.phone || '';
                    const origAmt = getInvoiceWrittenOffOriginalAmount(inv);
                    const recoveredAmt = Math.max(0, Number(inv.recoveredAmount || 0));
                    const remainingAmt = inv.status === 'written_off' ? getInvoiceWrittenOffAmount(inv) : 0;
                    const isFullyRecovered = inv.status !== 'written_off' || remainingAmt <= 0.01;
                    return (
                      <tr key={inv.id} className="hover:bg-muted/20">
                        <td className="px-4 py-3 whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => navigate(`/sales/invoices/${inv.id}`)}
                            className="font-mono text-xs font-semibold text-primary hover:underline cursor-pointer"
                          >
                            {inv.invoiceNumber}
                          </button>
                          <div className="text-[11px] text-muted-foreground tabular-nums">
                            Orig: {formatMoney(origAmt, currency)}
                          </div>
                        </td>
                        <td className="px-4 py-3">
                          <div className="font-medium">{inv.customerName}</div>
                          {phone && <div className="text-[11px] font-mono text-muted-foreground">{phone}</div>}
                        </td>
                        <td className="px-4 py-3 text-xs text-muted-foreground whitespace-nowrap">
                          <div>{inv.writtenOffAt ? formatDate(inv.writtenOffAt) : formatDate(inv.dueDate)}</div>
                          {inv.writtenOffBy && <div className="text-[11px]">by {inv.writtenOffBy}</div>}
                        </td>
                        <td className="px-4 py-3 text-xs text-muted-foreground max-w-xs">
                          {inv.writeOffReason || 'Uncollectible debt written off'}
                        </td>
                        <td className="px-4 py-3 text-right tabular-nums text-emerald-600 font-medium whitespace-nowrap">
                          {recoveredAmt > 0.01 ? formatMoney(recoveredAmt, currency) : '—'}
                        </td>
                        <td className="px-4 py-3 text-right font-semibold tabular-nums whitespace-nowrap">
                          <span className={isFullyRecovered ? 'text-emerald-600' : 'text-destructive'}>
                            {formatMoney(remainingAmt, currency)}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-right whitespace-nowrap">
                          {isFullyRecovered ? (
                            <span className="inline-flex items-center gap-1 rounded-md bg-emerald-500/10 px-2.5 py-1 text-xs font-medium text-emerald-700 dark:text-emerald-300">
                              <CheckCircle2 className="size-3.5" />
                              Recovered
                            </span>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setRecoverTarget(inv)}
                              className="inline-flex min-h-[34px] items-center gap-1.5 rounded-md bg-emerald-600 px-3 text-xs font-semibold text-white hover:bg-emerald-700 cursor-pointer"
                            >
                              <Wallet className="size-3.5" />
                              Record Payment
                            </button>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )
      ) : groupedDebtors.length === 0 ? (
        <EmptyState
          icon={CheckCircle2}
          title="No unpaid invoices in this bracket"
          description="All matching invoices for this business have been settled."
        />
      ) : (
        <div className="rounded-xl border border-border bg-card overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border bg-muted/40 text-left text-xs uppercase tracking-wider text-muted-foreground">
                <th className="px-4 py-3">Invoices</th>
                <th className="px-4 py-3">Customer &amp; Debt Limit</th>
                <th className="px-4 py-3">Oldest Due</th>
                <th className="px-4 py-3">Aging</th>
                <th className="px-4 py-3 text-right">Total Owed</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {groupedDebtors.map((group) => {
                const cust = workspace?.customers.find((c) => c.id === group.customerId);
                const limit = cust?.debtLimit || activeBusiness?.debtLimit || 0;
                const custAllTotal = customerOwedMap.get(group.key) || group.totalOwed;
                const utilPct = limit > 0 ? Math.min(100, Math.round((custAllTotal / limit) * 100)) : 0;
                const isMulti = group.rows.length > 1;
                const isExpanded = Boolean(expandedKeys[group.key]);
                const oldDebt = Math.round(Math.max(0, group.totalOwed - group.latestRow.dueAmt) * 100) / 100;
                const wa = whatsappUrl(cust?.phone, buildConsolidatedReminderMsg(group));
                return (
                  <React.Fragment key={group.key}>
                    <tr className="hover:bg-muted/20">
                      <td className="px-4 py-3 align-top">
                        {isMulti ? (
                          <div className="space-y-1">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="rounded bg-primary/10 px-2 py-0.5 text-[11px] font-semibold text-primary">
                                {group.rows.length} unpaid invoices
                              </span>
                              <button
                                type="button"
                                onClick={() =>
                                  setExpandedKeys((prev) => ({
                                    ...prev,
                                    [group.key]: !prev[group.key],
                                  }))
                                }
                                className="text-[11px] font-medium text-muted-foreground hover:text-foreground underline cursor-pointer"
                              >
                                {isExpanded ? 'Hide breakdown' : 'View breakdown'}
                              </button>
                            </div>
                            <div className="flex flex-wrap gap-x-2 gap-y-0.5 font-mono text-[11px] text-primary">
                              {group.rows.map((r) => (
                                <button
                                  key={r.inv.id}
                                  type="button"
                                  onClick={() => navigate(`/sales/invoices/${r.inv.id}`)}
                                  className="hover:underline cursor-pointer"
                                >
                                  {r.inv.invoiceNumber}
                                </button>
                              ))}
                            </div>
                          </div>
                        ) : (
                          <div>
                            <button
                              type="button"
                              onClick={() => navigate(`/sales/invoices/${group.latestRow.inv.id}`)}
                              className="font-mono text-xs font-semibold text-primary hover:underline cursor-pointer"
                            >
                              {group.latestRow.inv.invoiceNumber}
                            </button>
                            {group.latestRow.inv.isOpeningBalance && (
                              <div className="mt-0.5 text-[11px] text-muted-foreground">
                                Migrated · {group.latestRow.inv.sourceSystem || 'Old System'}
                              </div>
                            )}
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3 align-top">
                        <div className="font-medium">{group.customerName}</div>
                        {cust?.phone && (
                          <div className="text-[11px] text-muted-foreground">{cust.phone}</div>
                        )}
                        {Number(cust?.creditBalance || 0) > 0.01 && (
                          <div className="mt-0.5 inline-flex items-center rounded border border-emerald-500/30 bg-emerald-500/10 px-1.5 py-0.5 text-[10px] font-medium text-emerald-700 dark:text-emerald-300">
                            Credit: {formatMoney(Number(cust?.creditBalance || 0), currency)}
                          </div>
                        )}
                        {limit > 0 && (
                          <div className="mt-1 flex items-center gap-2">
                            <div className="h-1.5 w-24 rounded-full bg-muted overflow-hidden">
                              <div
                                className={`h-full ${utilPct >= 100 ? 'bg-destructive' : utilPct >= 75 ? 'bg-amber-500' : 'bg-primary'}`}
                                style={{ width: `${utilPct}%` }}
                              />
                            </div>
                            <span className="text-[11px] text-muted-foreground tabular-nums">
                              {utilPct}% of {formatMoney(limit, currency)}
                            </span>
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3 align-top text-xs text-muted-foreground whitespace-nowrap">
                        {formatDate(group.oldestDueDate)}
                      </td>
                      <td className="px-4 py-3 align-top whitespace-nowrap">
                        {group.maxDaysPastDue > 0 ? (
                          <span
                            className={`rounded px-2 py-0.5 text-[11px] font-semibold ${
                              group.maxDaysPastDue > 60
                                ? 'bg-destructive/15 text-destructive'
                                : 'bg-amber-500/15 text-amber-800 dark:text-amber-300'
                            }`}
                          >
                            {group.maxDaysPastDue}d overdue
                          </span>
                        ) : (
                          <span className="rounded bg-emerald-500/15 px-2 py-0.5 text-[11px] font-medium text-emerald-700 dark:text-emerald-300">
                            Current
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3 align-top text-right tabular-nums">
                        <div className="font-semibold text-destructive">
                          {formatMoney(group.totalOwed, currency)}
                        </div>
                        {isMulti && (
                          <div className="text-[11px] text-muted-foreground whitespace-nowrap">
                            Old: {formatMoney(oldDebt, currency)} + New: {formatMoney(group.latestRow.dueAmt, currency)}
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3 align-top text-right whitespace-nowrap space-x-2.5 text-xs">
                        {cust?.phone && activeBusiness?.smsSettings?.enabled && (
                          <button
                            type="button"
                            disabled={sendingId === group.key}
                            onClick={() => void sendGroupSmsReminder(group, cust.phone)}
                            className="font-medium text-primary hover:underline cursor-pointer disabled:opacity-50"
                          >
                            {sendingId === group.key ? 'Sending...' : 'SMS'}
                          </button>
                        )}
                        {wa && (
                          <a
                            href={wa}
                            target="_blank"
                            rel="noreferrer"
                            className="font-medium text-muted-foreground hover:text-primary underline"
                          >
                            WhatsApp
                          </a>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            const link = `${payOrigin}/pay/${encodeURIComponent(group.latestRow.inv.id)}`;
                            void navigator.clipboard?.writeText(link);
                            toast(
                              `Debtor link copied (${formatMoney(group.totalOwed, currency)} across ${group.rows.length} invoice${group.rows.length === 1 ? '' : 's'}).`
                            );
                          }}
                          className="font-medium text-primary hover:underline cursor-pointer"
                        >
                          Copy Link
                        </button>
                        <button
                          type="button"
                          onClick={() => navigate(`/sales/statements?customer=${encodeURIComponent(group.customerId)}`)}
                          className="font-medium text-muted-foreground hover:text-foreground cursor-pointer"
                        >
                          Statement
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            const allCustomerUnpaid = allUnpaid
                              .filter(
                                (r) =>
                                  (r.inv.customerId || `name:${r.inv.customerName.trim().toLowerCase()}`) ===
                                  group.key
                              )
                              .map((r) => r.inv);
                            setCollectTarget({
                              customerName: group.customerName,
                              customer: cust,
                              invoices: allCustomerUnpaid.length > 0 ? allCustomerUnpaid : group.rows.map((r) => r.inv),
                            });
                          }}
                          className="rounded-md bg-primary px-2.5 py-1 font-semibold text-primary-foreground hover:bg-primary/90 cursor-pointer"
                        >
                          Collect
                        </button>
                        {canWriteOff && (
                          <button
                            type="button"
                            onClick={() =>
                              setWriteOffTarget({
                                customerName: group.customerName,
                                invoices: group.rows.map((r) => r.inv),
                              })
                            }
                            className="rounded-md border border-destructive/40 px-2.5 py-1 font-medium text-destructive hover:bg-destructive/10 cursor-pointer"
                          >
                            Write Off
                          </button>
                        )}
                      </td>
                    </tr>
                    {isMulti && isExpanded && (
                      <tr className="bg-muted/25">
                        <td colSpan={6} className="px-6 py-3">
                          <div className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground mb-2">
                            Unpaid invoice breakdown for {group.customerName}
                          </div>
                          <div className="divide-y divide-border/60 rounded-lg border border-border bg-card text-xs">
                            {group.rows.map((r, rIdx) => {
                              const isNewest = r.inv.id === group.latestRow.inv.id;
                              return (
                                <div
                                  key={r.inv.id}
                                  className="flex flex-wrap items-center justify-between gap-3 px-3 py-2"
                                >
                                  <div className="flex items-center gap-2">
                                    <button
                                      type="button"
                                      onClick={() => navigate(`/sales/invoices/${r.inv.id}`)}
                                      className="font-mono font-semibold text-primary hover:underline cursor-pointer"
                                    >
                                      {r.inv.invoiceNumber}
                                    </button>
                                    <span className="rounded bg-muted px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground">
                                      {isNewest ? 'New' : `Old #${rIdx + 1}`}
                                    </span>
                                    <span className="text-muted-foreground">
                                      Issued {formatDate(r.inv.issueDate)} · Due {formatDate(r.inv.dueDate)}
                                    </span>
                                  </div>
                                  <div className="flex items-center gap-3 tabular-nums">
                                    <span className="text-muted-foreground">
                                      Total {formatMoney(r.inv.total, currency)} · Paid {formatMoney(r.inv.paidAmount, currency)}
                                    </span>
                                    <span className="font-semibold text-destructive">
                                      {formatMoney(r.dueAmt, currency)}
                                    </span>
                                    <button
                                      type="button"
                                      onClick={() => navigate(`/sales/invoices/${r.inv.id}`)}
                                      className="rounded border border-primary/40 px-2 py-0.5 text-[11px] font-medium text-primary hover:bg-primary/5 cursor-pointer"
                                    >
                                      Pay / View
                                    </button>
                                    {canWriteOff && (
                                      <button
                                        type="button"
                                        onClick={() =>
                                          setWriteOffTarget({
                                            customerName: group.customerName,
                                            invoices: [r.inv],
                                          })
                                        }
                                        className="rounded border border-destructive/40 px-2 py-0.5 text-[11px] font-medium text-destructive hover:bg-destructive/10 cursor-pointer"
                                      >
                                        Write Off
                                      </button>
                                    )}
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        </td>
                      </tr>
                    )}
                  </React.Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* Single Upload from Old System Modal */}
      {singleOpen && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
          onClick={() => !singleBusy && setSingleOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-xl border border-border bg-card p-6 space-y-5 shadow-xl"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="text-lg font-semibold">Single Upload Debtor from Old System</h2>
                <p className="text-xs text-muted-foreground mt-0.5">
                  Record an existing unpaid debtor balance migrated from your previous ledger or software.
                </p>
              </div>
              <button
                type="button"
                onClick={() => !singleBusy && setSingleOpen(false)}
                className="rounded p-1 text-muted-foreground hover:bg-secondary cursor-pointer"
              >
                <X className="size-4" />
              </button>
            </div>

            <form onSubmit={(e) => void submitSingleUpload(e)} className="space-y-4">
              {/* Customer mode segmented tabs */}
              <div className="flex items-center gap-1 rounded-lg bg-muted p-1 w-fit">
                <button
                  type="button"
                  onClick={() => setSingleForm((f) => ({ ...f, customerMode: 'new' }))}
                  className={`rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap cursor-pointer ${
                    singleForm.customerMode === 'new'
                      ? 'bg-background text-foreground shadow-xs'
                      : 'text-muted-foreground hover:text-foreground'
                  }`}
                >
                  New / Match by Name
                </button>
                <button
                  type="button"
                  disabled={bizCustomers.length === 0}
                  onClick={() =>
                    setSingleForm((f) => ({
                      ...f,
                      customerMode: 'existing',
                      customerId: f.customerId || bizCustomers[0]?.id || '',
                    }))
                  }
                  className={`rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap disabled:opacity-50 cursor-pointer ${
                    singleForm.customerMode === 'existing'
                      ? 'bg-background text-foreground shadow-xs'
                      : 'text-muted-foreground hover:text-foreground'
                  }`}
                >
                  Existing Customer ({bizCustomers.length})
                </button>
              </div>

              {singleForm.customerMode === 'existing' ? (
                <label className="block space-y-1 text-xs">
                  <span className="font-medium text-foreground">Select customer</span>
                  <select
                    required
                    value={singleForm.customerId}
                    onChange={(e) => setSingleForm((f) => ({ ...f, customerId: e.target.value }))}
                    className="h-9 w-full rounded-md border border-input bg-background px-3 text-xs"
                  >
                    <option value="">Choose a customer...</option>
                    {bizCustomers.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name} {c.phone ? `· ${c.phone}` : ''} (Current bal: {formatMoney(c.balance, currency)}{Number(c.creditBalance || 0) > 0.01 ? ` · Credit: ${formatMoney(Number(c.creditBalance || 0), currency)}` : ''})
                      </option>
                    ))}
                  </select>
                </label>
              ) : (
                <div className="grid gap-3 sm:grid-cols-2">
                  <label className="space-y-1 text-xs">
                    <span className="font-medium text-foreground">Customer / Debtor Name *</span>
                    <input
                      required
                      value={singleForm.customerName}
                      onChange={(e) => setSingleForm((f) => ({ ...f, customerName: e.target.value }))}
                      placeholder="e.g. Kwame Mensah or Apex Ltd"
                      className="h-9 w-full rounded-md border border-input bg-background px-3 text-xs"
                    />
                  </label>
                  <label className="space-y-1 text-xs">
                    <span className="font-medium text-foreground">Phone Number (for SMS/WhatsApp)</span>
                    <input
                      value={singleForm.phone}
                      onChange={(e) => setSingleForm((f) => ({ ...f, phone: e.target.value }))}
                      placeholder="e.g. 0244123456"
                      className="h-9 w-full rounded-md border border-input bg-background px-3 text-xs"
                    />
                  </label>
                  <label className="space-y-1 text-xs">
                    <span className="font-medium text-foreground">Customer Type</span>
                    <select
                      value={singleForm.partyType}
                      onChange={(e) =>
                        setSingleForm((f) => ({
                          ...f,
                          partyType: e.target.value as 'individual' | 'organization',
                        }))
                      }
                      className="h-9 w-full rounded-md border border-input bg-background px-3 text-xs"
                    >
                      <option value="individual">Individual</option>
                      <option value="organization">Organization / Company</option>
                    </select>
                  </label>
                  <label className="space-y-1 text-xs">
                    <span className="font-medium text-foreground">Email (optional)</span>
                    <input
                      type="email"
                      value={singleForm.email}
                      onChange={(e) => setSingleForm((f) => ({ ...f, email: e.target.value }))}
                      placeholder="Optional email for receipts"
                      className="h-9 w-full rounded-md border border-input bg-background px-3 text-xs"
                    />
                  </label>
                  <label className="space-y-1 text-xs sm:col-span-2">
                    <span className="font-medium text-foreground">Address / Location</span>
                    <input
                      value={singleForm.address}
                      onChange={(e) => setSingleForm((f) => ({ ...f, address: e.target.value }))}
                      placeholder="Optional street or town"
                      className="h-9 w-full rounded-md border border-input bg-background px-3 text-xs"
                    />
                  </label>
                </div>
              )}

              <div className="grid gap-3 sm:grid-cols-3 border-t border-border pt-4">
                <label className="space-y-1 text-xs">
                  <span className="font-medium text-foreground">Original / Total Balance ({currency}) *</span>
                  <input
                    required
                    type="number"
                    min="0.01"
                    step="0.01"
                    value={singleForm.totalAmount}
                    onChange={(e) => setSingleForm((f) => ({ ...f, totalAmount: e.target.value }))}
                    placeholder="0.00"
                    className="h-9 w-full rounded-md border border-input bg-background px-3 text-xs tabular-nums"
                  />
                </label>
                <label className="space-y-1 text-xs">
                  <span className="font-medium text-foreground">Already Paid in Old System ({currency})</span>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={singleForm.paidAmount}
                    onChange={(e) => setSingleForm((f) => ({ ...f, paidAmount: e.target.value }))}
                    placeholder="0.00"
                    className="h-9 w-full rounded-md border border-input bg-background px-3 text-xs tabular-nums"
                  />
                </label>
                <div className="space-y-1 text-xs">
                  <span className="font-medium text-muted-foreground">Net Balance Owed</span>
                  <div className="flex h-9 items-center rounded-md border border-border bg-muted/40 px-3 text-sm font-bold tabular-nums text-destructive">
                    {formatMoney(singleNetRemaining, currency)}
                  </div>
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-3">
                <label className="space-y-1 text-xs">
                  <span className="font-medium text-foreground">Old Invoice / Ref #</span>
                  <input
                    value={singleForm.invoiceNumber}
                    onChange={(e) => setSingleForm((f) => ({ ...f, invoiceNumber: e.target.value }))}
                    placeholder="Auto if left blank (OLD-...)"
                    className="h-9 w-full rounded-md border border-input bg-background px-3 text-xs font-mono"
                  />
                </label>
                <label className="space-y-1 text-xs">
                  <span className="font-medium text-foreground">Original Issue Date</span>
                  <input
                    type="date"
                    value={singleForm.issueDate}
                    onChange={(e) => setSingleForm((f) => ({ ...f, issueDate: e.target.value }))}
                    className="h-9 w-full rounded-md border border-input bg-background px-3 text-xs"
                  />
                </label>
                <label className="space-y-1 text-xs">
                  <span className="font-medium text-foreground">Due Date (sets aging days)</span>
                  <input
                    type="date"
                    value={singleForm.dueDate}
                    onChange={(e) => setSingleForm((f) => ({ ...f, dueDate: e.target.value }))}
                    className="h-9 w-full rounded-md border border-input bg-background px-3 text-xs"
                  />
                </label>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <label className="space-y-1 text-xs">
                  <span className="font-medium text-foreground">Source System</span>
                  <input
                    value={singleForm.sourceSystem}
                    onChange={(e) => setSingleForm((f) => ({ ...f, sourceSystem: e.target.value }))}
                    placeholder="e.g. Old System, Excel Ledger, QuickBooks"
                    className="h-9 w-full rounded-md border border-input bg-background px-3 text-xs"
                  />
                </label>
                <label className="space-y-1 text-xs">
                  <span className="font-medium text-foreground">Accounting Treatment</span>
                  <select
                    value={singleForm.accountingMode}
                    onChange={(e) =>
                      setSingleForm((f) => ({
                        ...f,
                        accountingMode: e.target.value as 'opening_balance' | 'revenue',
                      }))
                    }
                    className="h-9 w-full rounded-md border border-input bg-background px-3 text-xs"
                  >
                    <option value="opening_balance">Opening Balance (Recommended — keeps current P&amp;L clean)</option>
                    <option value="revenue">Count in Sales Revenue (4000)</option>
                  </select>
                </label>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <label className="space-y-1 text-xs">
                  <span className="font-medium text-foreground">Description / Reason</span>
                  <input
                    value={singleForm.description}
                    onChange={(e) => setSingleForm((f) => ({ ...f, description: e.target.value }))}
                    placeholder="e.g. Carried forward print job balance"
                    className="h-9 w-full rounded-md border border-input bg-background px-3 text-xs"
                  />
                </label>
                <label className="space-y-1 text-xs">
                  <span className="font-medium text-foreground">Notes / Custom Debt Limit ({currency})</span>
                  <div className="flex gap-2">
                    <input
                      value={singleForm.notes}
                      onChange={(e) => setSingleForm((f) => ({ ...f, notes: e.target.value }))}
                      placeholder="Optional note"
                      className="h-9 flex-1 rounded-md border border-input bg-background px-3 text-xs"
                    />
                    <input
                      type="number"
                      min="0"
                      step="1"
                      value={singleForm.debtLimit}
                      onChange={(e) => setSingleForm((f) => ({ ...f, debtLimit: e.target.value }))}
                      placeholder="Limit"
                      title="Optional Customer Debt Limit"
                      className="h-9 w-24 rounded-md border border-input bg-background px-2.5 text-xs tabular-nums"
                    />
                  </div>
                </label>
              </div>

              <div className="flex justify-end gap-2 border-t border-border pt-3">
                <button
                  type="button"
                  disabled={singleBusy}
                  onClick={() => setSingleOpen(false)}
                  className="h-9 rounded-md border border-border px-4 text-xs font-medium cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={singleBusy || singleNetRemaining <= 0}
                  className="h-9 rounded-md bg-primary px-5 text-xs font-semibold text-primary-foreground hover:opacity-90 disabled:opacity-50 cursor-pointer"
                >
                  {singleBusy ? 'Uploading...' : 'Save Migrated Debtor'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Bulk Upload Debtors from Old System Modal */}
      {bulkOpen && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
          onClick={() => !bulkBusy && setBulkOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-4xl max-h-[90vh] overflow-y-auto rounded-xl border border-border bg-card p-6 space-y-4 shadow-xl"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="text-lg font-semibold">Bulk Upload Debtors from Old System</h2>
                <p className="text-xs text-muted-foreground mt-0.5">
                  Upload an Excel (.xlsx) or CSV spreadsheet of customers and opening balances from your previous system.
                </p>
              </div>
              <button
                type="button"
                onClick={() => !bulkBusy && setBulkOpen(false)}
                className="rounded p-1 text-muted-foreground hover:bg-secondary cursor-pointer"
              >
                <X className="size-4" />
              </button>
            </div>

            <div className="rounded-lg border border-border bg-muted/30 p-4 flex flex-wrap items-center justify-between gap-3">
              <div className="text-xs text-muted-foreground space-y-0.5">
                <div className="font-medium text-foreground">Need the spreadsheet template?</div>
                <div>
                  Include Customer Name, Phone, Old Invoice / Ref #, Issue Date, Due Date, Total Amount, and Amount Paid. Existing customers are automatically matched by name or phone.
                </div>
              </div>
              <button
                type="button"
                onClick={() => downloadDebtorsTemplateXlsx(currency)}
                className="inline-flex h-8 items-center gap-1.5 rounded-md border border-border bg-background px-3 text-xs font-medium hover:bg-secondary cursor-pointer whitespace-nowrap shrink-0"
              >
                <FileSpreadsheet className="size-3.5 text-primary" />
                Download Template (.xlsx)
              </button>
            </div>

            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <label className="space-y-1 text-xs sm:col-span-2">
                <span className="font-medium text-foreground">Select Excel (.xlsx) or CSV file</span>
                <input
                  type="file"
                  accept=".xlsx,.csv"
                  onChange={(e) => void handleBulkDebtorFile(e)}
                  className="block w-full rounded-md border border-input bg-background px-3 py-1.5 text-xs file:mr-3 file:rounded file:border-0 file:bg-primary/10 file:px-2.5 file:py-1 file:text-xs file:font-medium file:text-primary"
                />
                {bulkFileName && (
                  <span className="block text-[11px] text-muted-foreground">Loaded: {bulkFileName}</span>
                )}
              </label>
              <label className="space-y-1 text-xs">
                <span className="font-medium text-foreground">Duplicate Ref # action</span>
                <select
                  value={bulkMode}
                  onChange={(e) => setBulkMode(e.target.value as 'skip' | 'update')}
                  className="h-9 w-full rounded-md border border-input bg-background px-3 text-xs"
                >
                  <option value="skip">Skip existing refs</option>
                  <option value="update">Update migrated refs</option>
                </select>
              </label>
              <label className="space-y-1 text-xs">
                <span className="font-medium text-foreground">Accounting mode</span>
                <select
                  value={bulkAccountingMode}
                  onChange={(e) =>
                    setBulkAccountingMode(e.target.value as 'opening_balance' | 'revenue')
                  }
                  className="h-9 w-full rounded-md border border-input bg-background px-3 text-xs"
                >
                  <option value="opening_balance">Opening Balance (Equity)</option>
                  <option value="revenue">Count in Sales Revenue</option>
                </select>
              </label>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <label className="space-y-1 text-xs">
                <span className="font-medium text-foreground">Default Source System Label</span>
                <input
                  value={bulkSourceSystem}
                  onChange={(e) => setBulkSourceSystem(e.target.value)}
                  placeholder="e.g. Old System, Tally, Excel Ledger"
                  className="h-9 w-full rounded-md border border-input bg-background px-3 text-xs"
                />
              </label>
              {bulkRows.length > 0 && (
                <div className="flex items-end">
                  <div className="flex h-9 w-full items-center justify-between rounded-md border border-border bg-muted/40 px-3 text-xs">
                    <span className="text-muted-foreground">
                      Ready to import <strong className="text-foreground">{bulkRows.length}</strong> debtor row(s)
                    </span>
                    <span className="font-bold tabular-nums text-destructive">
                      {formatMoney(bulkTotalBalance, currency)}
                    </span>
                  </div>
                </div>
              )}
            </div>

            {bulkErrors.length > 0 && (
              <div className="rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-xs space-y-1">
                <div className="font-semibold text-amber-800 dark:text-amber-300">
                  {bulkErrors.length} row issue{bulkErrors.length === 1 ? '' : 's'} detected:
                </div>
                <ul className="list-disc pl-4 space-y-0.5 text-amber-800/90 dark:text-amber-200 max-h-28 overflow-y-auto">
                  {bulkErrors.slice(0, 12).map((err, i) => (
                    <li key={i}>{err}</li>
                  ))}
                  {bulkErrors.length > 12 && <li>...and {bulkErrors.length - 12} more</li>}
                </ul>
              </div>
            )}

            {bulkRows.length > 0 && (
              <div className="space-y-2">
                <div className="rounded-lg border border-border overflow-x-auto max-h-72 overflow-y-auto">
                  <table className="w-full text-xs">
                    <thead className="bg-muted/50 text-muted-foreground sticky top-0">
                      <tr>
                        <th className="px-3 py-2 text-left font-medium">Customer</th>
                        <th className="px-3 py-2 text-left font-medium">Phone</th>
                        <th className="px-3 py-2 text-left font-medium">Old Ref #</th>
                        <th className="px-3 py-2 text-left font-medium">Due Date</th>
                        <th className="px-3 py-2 text-right font-medium">Total</th>
                        <th className="px-3 py-2 text-right font-medium">Paid</th>
                        <th className="px-3 py-2 text-right font-medium">Balance Owed</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border">
                      {bulkRows.slice(0, 60).map((r) => (
                        <tr key={r.rowNumber}>
                          <td className="px-3 py-1.5 font-medium">
                            <div>{r.customerName}</div>
                            <div className="text-[11px] font-normal text-muted-foreground">
                              {r.description}
                            </div>
                          </td>
                          <td className="px-3 py-1.5 whitespace-nowrap text-muted-foreground">
                            {r.phone || '—'}
                          </td>
                          <td className="px-3 py-1.5 whitespace-nowrap font-mono text-[11px]">
                            {r.invoiceNumber || 'Auto (OLD-...)'}
                          </td>
                          <td className="px-3 py-1.5 whitespace-nowrap text-muted-foreground tabular-nums">
                            {formatDate(r.dueDate)}
                          </td>
                          <td className="px-3 py-1.5 text-right tabular-nums">
                            {formatMoney(r.totalAmount, currency)}
                          </td>
                          <td className="px-3 py-1.5 text-right tabular-nums text-muted-foreground">
                            {formatMoney(r.paidAmount, currency)}
                          </td>
                          <td className="px-3 py-1.5 text-right tabular-nums font-semibold text-destructive">
                            {formatMoney(r.remainingBalance, currency)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                {bulkRows.length > 60 && (
                  <p className="text-[11px] text-muted-foreground">
                    Showing first 60 rows. All {bulkRows.length} valid rows will be imported.
                  </p>
                )}
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3">
              <div className="text-[11px] text-muted-foreground">
                Each imported debtor appears immediately under Debtors Aging, Customer Statements, and Payment Collection.
              </div>
              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={bulkBusy}
                  onClick={() => setBulkOpen(false)}
                  className="h-9 rounded-md border border-border px-4 text-xs font-medium cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={bulkBusy || bulkRows.length === 0}
                  onClick={() => void runBulkDebtorImport()}
                  className="h-9 rounded-md bg-primary px-5 text-xs font-semibold text-primary-foreground disabled:opacity-50 cursor-pointer whitespace-nowrap"
                >
                  {bulkBusy
                    ? 'Importing...'
                    : `Import ${bulkRows.length} Debtor${bulkRows.length === 1 ? '' : 's'}`}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
      <WriteOffDebtModal
        open={Boolean(writeOffTarget)}
        invoices={writeOffTarget?.invoices || []}
        customerName={writeOffTarget?.customerName || ''}
        currency={currency}
        onClose={() => setWriteOffTarget(null)}
      />
      <RecoverWrittenOffDebtModal
        open={Boolean(recoverTarget)}
        invoice={recoverTarget}
        moneyAccounts={bizMoneyAccounts}
        currency={currency}
        onClose={() => setRecoverTarget(null)}
      />
      <CollectDebtorPaymentModal
        open={Boolean(collectTarget)}
        onClose={() => setCollectTarget(null)}
        customerName={collectTarget?.customerName || ''}
        customer={collectTarget?.customer}
        invoices={collectTarget?.invoices || []}
        moneyAccounts={bizMoneyAccounts}
        currency={currency}
        toast={toast}
        onSuccess={async (summary) => {
          await refreshWorkspace();
          toast(summary);
        }}
      />
    </div>
  );
}

export function StatementsPage() {
  const { workspace, activeBusiness, toast } = useApp();
  const bizId = activeBusiness?.id || '';
  const currency = activeBusiness?.currency || 'GHS';
  const customers = (workspace?.customers || []).filter((c) => c.businessId === bizId);

  const initialCustomer =
    typeof window !== 'undefined'
      ? new URLSearchParams(window.location.search).get('customer') || customers[0]?.id || ''
      : customers[0]?.id || '';
  const [selectedId, setSelectedId] = useState(initialCustomer);
  const [customerSearch, setCustomerSearch] = useState('');
  const [creditModalOpen, setCreditModalOpen] = useState(false);

  const filteredCustomers = useMemo(() => {
    const q = customerSearch.trim().toLowerCase();
    if (!q) return customers;
    return customers.filter((c) =>
      `${c.name} ${c.phone || ''} ${c.email || ''} ${c.id || ''}`.toLowerCase().includes(q)
    );
  }, [customers, customerSearch]);

  function handleCustomerSearchSubmit(e?: React.FormEvent) {
    if (e) e.preventDefault();
    if (filteredCustomers.length > 0) {
      setSelectedId(filteredCustomers[0].id);
    } else if (customerSearch.trim()) {
      toast('No customer matched your search.', 'error');
    }
  }

  useEffect(() => {
    if (customers.length > 0 && !customers.some((c) => c.id === selectedId)) {
      setSelectedId(customers[0].id);
    }
  }, [customers, selectedId]);

  const cust = customers.find((c) => c.id === selectedId);
  const custInvoices = (workspace?.invoices || []).filter((i) => i.customerId === selectedId && i.status !== 'draft');
  const custPayments = (workspace?.payments || []).filter((p) => p.customerId === selectedId);
  const custUpfrontCredits = (workspace?.customerCreditEntries || []).filter(
    (c) =>
      c.businessId === bizId &&
      c.customerId === selectedId &&
      (c.type === 'upfront_deposit' ||
        (c.type === 'reversal' && !c.invoiceId && !c.paymentId))
  );

  const ledgerRows = useMemo(() => {
    const raw: {
      date: string;
      ref: string;
      kind: 'Invoice' | 'Payment' | 'Write-Off' | 'Debt Recovery' | 'Credit';
      debit: number;
      credit: number;
      note: string;
    }[] = [
      ...custInvoices.map((inv) => {
        const creditUsed = Number(inv.creditApplied || 0);
        const baseDesc = inv.subject || inv.lines[0]?.description || 'Invoiced charge';
        return {
          date: inv.issueDate,
          ref: inv.invoiceNumber,
          kind: 'Invoice' as const,
          debit: inv.total,
          credit: 0,
          note:
            creditUsed > 0.01
              ? `${baseDesc} (Credit deducted: ${formatMoney(creditUsed, currency)} · Bill payable: ${formatMoney(getInvoiceNetPayable(inv), currency)})`
              : baseDesc,
        };
      }),
      ...custPayments.flatMap((pay) => {
        const entries: {
          date: string;
          ref: string;
          kind: 'Invoice' | 'Payment' | 'Write-Off' | 'Debt Recovery' | 'Credit';
          debit: number;
          credit: number;
          note: string;
        }[] = [];
        const applied = Number(pay.appliedAmount ?? pay.amount);
        const credited = Number(pay.creditedAmount || 0);
        if (pay.isDebtRecovery && applied > 0.01) {
          entries.push({
            date: pay.paymentDate,
            ref: `REC-${pay.receiptNumber}`,
            kind: 'Debt Recovery',
            debit: applied,
            credit: 0,
            note: `Written-off debt reinstated for recovery payment (${pay.invoiceNumber})`,
          });
        }
        entries.push({
          date: pay.paymentDate,
          ref: pay.receiptNumber,
          kind: 'Payment',
          debit: 0,
          credit: pay.amount,
          note:
            credited > 0.01
              ? `${pay.method.replace('_', ' ')} (${pay.invoiceNumber}) · ${formatMoney(applied, currency)} applied, ${formatMoney(credited, currency)} credited to account`
              : pay.isDebtRecovery
              ? `${pay.method.replace('_', ' ')} (${pay.invoiceNumber} — Written-off debt recovery)`
              : `${pay.method.replace('_', ' ')} (${pay.invoiceNumber})`,
        });
        return entries;
      }),
      ...custInvoices
        .filter(
          (inv) =>
            (inv.status === 'written_off' || Number(inv.writtenOffAmount || 0) > 0.01) &&
            getInvoiceWrittenOffOriginalAmount(inv) > 0
        )
        .map((inv) => ({
          date: (inv.writtenOffAt || inv.issueDate).slice(0, 10),
          ref: `WO-${inv.invoiceNumber}`,
          kind: 'Write-Off' as const,
          debit: 0,
          credit: getInvoiceWrittenOffOriginalAmount(inv),
          note: `Debt written off (${inv.writeOffReason || 'Uncollectible'})`,
        })),
      ...custUpfrontCredits.map((ce) => ({
        date: ce.entryDate,
        ref: ce.receiptNumber || 'ADV',
        kind: 'Credit' as const,
        debit: ce.type === 'reversal' ? ce.amount : 0,
        credit: ce.type === 'upfront_deposit' ? ce.amount : 0,
        note:
          ce.type === 'reversal'
            ? ce.notes || 'Reversed upfront credit deposit'
            : ce.notes || 'Upfront advance credit deposit',
      })),
    ].sort((a, b) => a.date.localeCompare(b.date));

    let running = 0;
    return raw.map((r) => {
      running = Math.round((running + r.debit - r.credit) * 100) / 100;
      return { ...r, balance: running };
    });
  }, [custInvoices, custPayments, custUpfrontCredits, currency]);

  const totalBilled = custInvoices.reduce((s, i) => s + i.total, 0);
  const totalPaid = custPayments.reduce((s, p) => s + p.amount, 0);
  const totalUpfrontNet = Math.round(
    custUpfrontCredits.reduce(
      (s, ce) => s + (ce.type === 'upfront_deposit' ? ce.amount : -ce.amount),
      0
    ) * 100
  ) / 100;
  const totalWrittenOffOriginal = custInvoices
    .filter((i) => i.status === 'written_off' || Number(i.writtenOffAmount || 0) > 0.01)
    .reduce((s, i) => s + getInvoiceWrittenOffOriginalAmount(i), 0);
  const totalRecovered = custPayments
    .filter((p) => p.isDebtRecovery)
    .reduce((s, p) => s + Number(p.appliedAmount ?? p.amount), 0);
  const netWrittenOff = Math.max(0, Math.round((totalWrittenOffOriginal - totalRecovered) * 100) / 100);
  const closingBalance = Math.round((totalBilled - totalPaid - totalUpfrontNet - netWrittenOff) * 100) / 100;
  const availableCredit = Math.max(
    0,
    Math.round((cust?.creditBalance ?? (closingBalance < 0 ? Math.abs(closingBalance) : 0)) * 100) / 100
  );

  function handleDownloadPdf() {
    if (!cust) return;
    downloadFinancialReportPdf({
      business: activeBusiness || undefined,
      reportTitle: 'Customer Account Statement',
      periodLabel: `${cust.name} · As at ${new Date().toISOString().slice(0, 10)}${availableCredit > 0.01 ? ` · Available Credit: ${formatMoney(availableCredit, currency)}` : ''}`,
      headers: ['Date', 'Reference', 'Description', 'Debit', 'Credit', 'Balance'],
      rows: [
        ...ledgerRows.map((r) => ({
          cells: [
            r.date,
            r.ref,
            r.note.slice(0, 42),
            r.debit > 0 ? formatMoney(r.debit, currency) : '—',
            r.credit > 0 ? formatMoney(r.credit, currency) : '—',
            r.balance < -0.01
              ? `Cr ${formatMoney(Math.abs(r.balance), currency)}`
              : formatMoney(r.balance, currency),
          ],
        })),
        {
          isTotal: true,
          highlight: closingBalance > 0 ? 'negative' : 'positive',
          cells: [
            'TOTAL',
            `${ledgerRows.length} entries`,
            closingBalance < -0.01 ? 'Closing Credit Balance' : 'Closing Account Balance',
            formatMoney(
              totalBilled +
                totalRecovered +
                custUpfrontCredits
                  .filter((c) => c.type === 'reversal')
                  .reduce((s, c) => s + c.amount, 0),
              currency
            ),
            formatMoney(
              totalPaid +
                totalWrittenOffOriginal +
                custUpfrontCredits
                  .filter((c) => c.type === 'upfront_deposit')
                  .reduce((s, c) => s + c.amount, 0),
              currency
            ),
            closingBalance < -0.01
              ? `Cr ${formatMoney(Math.abs(closingBalance), currency)}`
              : formatMoney(closingBalance, currency),
          ],
        },
      ],
      filenameSlug: `statement-${cust.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`,
    });
    toast(`Statement PDF downloaded for ${cust.name}.`);
  }

  function handleExportCsv() {
    if (!cust) return;
    exportCsv(
      `statement-${cust.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`,
      ['Date', 'Reference', 'Type', 'Description', 'Debit', 'Credit', 'Running Balance'],
      ledgerRows.map((r) => [r.date, r.ref, r.kind, r.note, r.debit, r.credit, r.balance])
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3 print:hidden">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Customer Statements</h1>
          <p className="text-sm text-muted-foreground">
            Running account ledger per customer across invoices and payment receipts.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <form onSubmit={handleCustomerSearchSubmit} className="flex items-center gap-1.5">
            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
              <input
                type="text"
                value={customerSearch}
                onChange={(e) => {
                  const val = e.target.value;
                  setCustomerSearch(val);
                  const q = val.trim().toLowerCase();
                  if (q) {
                    const first = customers.find((c) =>
                      `${c.name} ${c.phone || ''} ${c.email || ''} ${c.id || ''}`
                        .toLowerCase()
                        .includes(q)
                    );
                    if (first) setSelectedId(first.id);
                  }
                }}
                placeholder="Search customer name or phone..."
                className="h-10 w-52 sm:w-60 rounded-md border border-input bg-card pl-8 pr-7 text-xs focus:border-primary focus:outline-none"
              />
              {customerSearch && (
                <button
                  type="button"
                  onClick={() => setCustomerSearch('')}
                  aria-label="Clear customer search"
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground cursor-pointer"
                >
                  <X className="size-3.5" />
                </button>
              )}
            </div>
            <button
              type="submit"
              className="inline-flex h-10 items-center gap-1.5 rounded-md border border-border bg-card px-3 text-xs font-medium hover:bg-secondary cursor-pointer whitespace-nowrap shrink-0"
            >
              <Search className="size-3.5" />
              Search
            </button>
          </form>
          <select
            value={selectedId}
            onChange={(e) => setSelectedId(e.target.value)}
            className="h-10 rounded-md border border-input bg-card px-3 text-sm max-w-[240px]"
          >
            {filteredCustomers.length === 0 ? (
              <option value="">No matching customer</option>
            ) : (
              filteredCustomers.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                  {c.phone ? ` · ${c.phone}` : ''}
                </option>
              ))
            )}
          </select>
          {cust && (
            <>
              <button
                type="button"
                onClick={() => setCreditModalOpen(true)}
                className="inline-flex h-10 items-center gap-1.5 rounded-md border border-emerald-600/40 bg-emerald-500/10 px-3 text-xs font-semibold text-emerald-800 dark:text-emerald-300 hover:bg-emerald-500/20 cursor-pointer whitespace-nowrap shrink-0"
              >
                <Wallet className="size-3.5" />
                Add Credit (Upfront)
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex h-10 items-center gap-1.5 rounded-md border border-border bg-card px-3 text-xs font-medium hover:bg-secondary cursor-pointer"
              >
                <Printer className="size-3.5" />
                Print
              </button>
              <button
                type="button"
                onClick={handleDownloadPdf}
                className="inline-flex h-10 items-center gap-1.5 rounded-md bg-primary px-3.5 text-xs font-semibold text-primary-foreground hover:bg-primary/90 cursor-pointer"
              >
                <Download className="size-3.5" />
                Download PDF
              </button>
              <button
                type="button"
                onClick={handleExportCsv}
                className="inline-flex h-10 items-center gap-1.5 rounded-md border border-border bg-card px-3 text-xs font-medium hover:bg-secondary cursor-pointer"
              >
                <FileSpreadsheet className="size-3.5" />
                CSV
              </button>
            </>
          )}
        </div>
      </div>

      {customerSearch.trim() && (
        <div className="print:hidden text-xs text-muted-foreground">
          Showing {filteredCustomers.length} of {customers.length} customer(s) matching &ldquo;{customerSearch.trim()}&rdquo;
        </div>
      )}

      {cust ? (
        <div className="rounded-xl border border-border bg-card p-6 space-y-5 print:border-0 print:shadow-none">
          <div className="flex flex-wrap justify-between gap-4 border-b border-border pb-4">
            <div className="flex items-start gap-3.5">
              {activeBusiness?.logoUrl && (
                <img
                  src={activeBusiness.logoUrl}
                  alt={`${activeBusiness.name} logo`}
                  className="size-14 shrink-0 rounded-lg border border-border bg-white p-1 object-contain"
                />
              )}
              <div>
                <p className="text-xs uppercase tracking-wider text-muted-foreground">{activeBusiness?.name}</p>
                <h2 className="text-xl font-semibold">{cust.name}</h2>
                <p className="text-xs text-muted-foreground">
                  {cust.phone || '—'} {cust.email ? `· ${cust.email}` : ''} · {cust.address || 'Ghana'}
                </p>
              </div>
            </div>
            <div className="text-right">
              <div className="text-xs text-muted-foreground">Statement Date: {formatDate(new Date().toISOString().slice(0, 10))}</div>
              <div className="text-xs text-muted-foreground mt-1">
                {closingBalance < -0.01 ? 'Account Credit Balance' : 'Closing Balance'}
              </div>
              <div className={`text-2xl font-bold tabular-nums ${closingBalance > 0.01 ? 'text-destructive' : 'text-emerald-600'}`}>
                {closingBalance < -0.01
                  ? `Cr ${formatMoney(Math.abs(closingBalance), currency)}`
                  : formatMoney(closingBalance, currency)}
              </div>
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-4 text-sm">
            <div className="rounded-lg border border-border bg-muted/30 p-3">
              <div className="text-xs text-muted-foreground">Total Invoiced (Dr)</div>
              <div className="font-semibold tabular-nums mt-0.5">{formatMoney(totalBilled, currency)}</div>
            </div>
            <div className="rounded-lg border border-border bg-muted/30 p-3">
              <div className="text-xs text-muted-foreground">Total Payments (Cr)</div>
              <div className="font-semibold tabular-nums text-emerald-600 mt-0.5">{formatMoney(totalPaid, currency)}</div>
            </div>
            <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/5 p-3">
              <div className="text-xs text-emerald-700 dark:text-emerald-400">Available Account Credit</div>
              <div className="font-semibold tabular-nums text-emerald-600 mt-0.5">{formatMoney(availableCredit, currency)}</div>
            </div>
            <div className="rounded-lg border border-border bg-muted/30 p-3">
              <div className="text-xs text-muted-foreground">Net Balance Due</div>
              <div className="font-semibold tabular-nums mt-0.5">
                {closingBalance > 0.01 ? formatMoney(closingBalance, currency) : formatMoney(0, currency)}
              </div>
            </div>
          </div>

          {availableCredit > 0.01 && (
            <div className="rounded-lg border border-emerald-500/35 bg-emerald-500/10 px-4 py-2.5 text-xs text-emerald-900 dark:text-emerald-200">
              {cust.name} has an overpayment credit of <strong>{formatMoney(availableCredit, currency)}</strong>. This amount will be automatically deducted from their next invoice before stating the bill payable.
            </div>
          )}

          {ledgerRows.length === 0 ? (
            <p className="py-8 text-center text-sm text-muted-foreground">No invoices or payments recorded for {cust.name}.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-border bg-muted/40 text-left text-xs uppercase tracking-wider text-muted-foreground">
                    <th className="px-3 py-2.5">Date</th>
                    <th className="px-3 py-2.5">Reference</th>
                    <th className="px-3 py-2.5">Description</th>
                    <th className="px-3 py-2.5 text-right">Debit</th>
                    <th className="px-3 py-2.5 text-right">Credit</th>
                    <th className="px-3 py-2.5 text-right">Balance</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {ledgerRows.map((r, idx) => (
                    <tr key={`${r.ref}-${idx}`}>
                      <td className="px-3 py-2.5 text-xs whitespace-nowrap">{formatDate(r.date)}</td>
                      <td className="px-3 py-2.5 font-mono text-xs font-medium">{r.ref}</td>
                      <td className="px-3 py-2.5 text-xs text-muted-foreground">{r.note}</td>
                      <td className="px-3 py-2.5 text-right tabular-nums">
                        {r.debit > 0 ? formatMoney(r.debit, currency) : '—'}
                      </td>
                      <td className="px-3 py-2.5 text-right tabular-nums text-emerald-600">
                        {r.credit > 0 ? formatMoney(r.credit, currency) : '—'}
                      </td>
                      <td className={`px-3 py-2.5 text-right font-semibold tabular-nums ${r.balance < -0.01 ? 'text-emerald-600' : ''}`}>
                        {r.balance < -0.01
                          ? `Cr ${formatMoney(Math.abs(r.balance), currency)}`
                          : formatMoney(r.balance, currency)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      ) : (
        <EmptyState icon={Users} title="No customers yet" description="Add customers first to generate statements." />
      )}

      <CustomerCreditModal
        open={creditModalOpen}
        businessId={bizId}
        currency={currency}
        customer={cust || null}
        onClose={() => setCreditModalOpen(false)}
      />
    </div>
  );
}

const BULK_SMS_TEMPLATES: { label: string; text: string }[] = [
  {
    label: 'Announcement',
    text: 'Hello {name}, important update from our team: please be informed that ... Thank you for your continued support.',
  },
  {
    label: 'Appreciation',
    text: 'Dear {name}, thank you for your valued partnership with us! We appreciate your business and look forward to serving you.',
  },
  {
    label: 'Debtor Reminder',
    text: 'Dear {name}, friendly reminder regarding your outstanding balance with us. Kindly arrange payment at your earliest convenience. Thank you.',
  },
  {
    label: 'Holiday / Hours',
    text: 'Hello {name}, kindly note our upcoming office hours: we will be closed on [Date] and resume normal operations on [Date].',
  },
  {
    label: 'Staff Notice',
    text: 'Hello {name}, please be reminded of our mandatory team briefing scheduled for [Date] at [Time]. Attendance is required.',
  },
];

function downloadWhatsappContactsVcf(
  filename: string,
  contacts: { name: string; phone: string; note?: string }[]
): boolean {
  const toE164 = (raw: string) => {
    let digits = raw.replace(/\D/g, '');
    if (digits.startsWith('0')) digits = `233${digits.slice(1)}`;
    return digits.length >= 9 ? `+${digits}` : '';
  };
  const cards = contacts
    .map((c) => {
      const tel = toE164(c.phone);
      if (!tel) return '';
      const safeName = String(c.name || 'Customer').replace(/[\r\n;]/g, ' ').trim();
      const safeNote = String(c.note || '').replace(/[\r\n;]/g, ' ').trim();
      return [
        'BEGIN:VCARD',
        'VERSION:3.0',
        `FN:${safeName}`,
        `TEL;TYPE=CELL:${tel}`,
        ...(safeNote ? [`NOTE:${safeNote}`] : []),
        'END:VCARD',
      ].join('\r\n');
    })
    .filter(Boolean);
  if (cards.length === 0) return false;
  const blob = new Blob([cards.join('\r\n')], { type: 'text/vcard;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
  return true;
}

export function CustomerMessagesPage() {
  const { workspace, user, activeBusiness, navigate, refreshWorkspace, toast } = useApp();
  const isCeo = user?.role === 'ceo';
  const inquiries = workspace?.inquiries || [];
  const newInquiryCount = inquiries.filter((i) => i.status === 'new').length;
  const activeBusinesses = useMemo(
    () => (workspace?.businesses || []).filter((b) => b.status === 'active'),
    [workspace?.businesses]
  );

  const [tab, setTab] = useState<'broadcast' | 'inquiries'>(isCeo ? 'broadcast' : 'inquiries');
  const [broadcastChannel, setBroadcastChannel] = useState<'sms' | 'whatsapp'>('sms');
  const [scope, setScope] = useState<'active_business' | 'all_businesses'>('active_business');
  const [audiences, setAudiences] = useState<BulkSmsAudienceGroup[]>(['customers']);
  const [customerPeriod, setCustomerPeriod] = useState<BulkSmsCustomerPeriod>('all');
  const [includeBlacklistedCustomers, setIncludeBlacklistedCustomers] = useState(false);
  const [activeEmployeesOnly, setActiveEmployeesOnly] = useState(true);
  const [recipientSearch, setRecipientSearch] = useState('');
  const [excludedKeys, setExcludedKeys] = useState<Record<string, boolean>>({});
  const [message, setMessage] = useState('');
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [sendingBulk, setSendingBulk] = useState(false);
  const [pendingExpandLatest, setPendingExpandLatest] = useState(false);
  const [showWaLinkSetup, setShowWaLinkSetup] = useState(false);

  useEffect(() => {
    if (!isCeo && tab === 'broadcast') {
      setTab('inquiries');
    }
  }, [isCeo, tab]);

  const targetBusiness = activeBusiness || activeBusinesses[0] || workspace?.businesses?.[0];
  const smsCfg = targetBusiness?.smsSettings;
  const smsReady = Boolean(smsCfg?.enabled && smsCfg?.hasApiKey);
  const waCfg = targetBusiness?.whatsappSettings;
  const [waSession, setWaSession] = useState<WhatsappSessionStatus | null>(null);
  const waDeviceReady = waSession?.state === 'connected';
  const waCloudReady = Boolean(
    waCfg?.enabled &&
      waCfg?.mode === 'cloud_api' &&
      waCfg?.phoneNumberId &&
      waCfg?.hasAccessToken
  );
  const waAutoReady = waDeviceReady || waCloudReady;
  const waBroadcastLists = waCfg?.broadcastLists || [];
  const currency = targetBusiness?.currency || 'GHS';

  const [waLinkName, setWaLinkName] = useState(waCfg?.broadcastListName || '');
  const [waLinkUrl, setWaLinkUrl] = useState(waCfg?.linkedBroadcastUrl || '');
  const [waTemplateName, setWaTemplateName] = useState(waCfg?.defaultTemplateName || '');
  const [waTemplateLang, setWaTemplateLang] = useState(waCfg?.defaultTemplateLang || 'en');
  const [activeWaGroupId, setActiveWaGroupId] = useState<string | null>(
    waBroadcastLists[0]?.id || null
  );
  const [savingWaGroup, setSavingWaGroup] = useState(false);
  const [pendingLoadedGroup, setPendingLoadedGroup] = useState<{
    keys: Set<string>;
    phones: Set<string>;
    name: string;
  } | null>(null);
  const [waSenderCampaignId, setWaSenderCampaignId] = useState<string | null>(null);
  const [waSenderRecipientKey, setWaSenderRecipientKey] = useState<string | null>(null);
  const [waSenderSkippedKeys, setWaSenderSkippedKeys] = useState<Record<string, boolean>>({});

  useEffect(() => {
    setWaLinkName(waCfg?.broadcastListName || waBroadcastLists[0]?.name || '');
    setWaLinkUrl(waCfg?.linkedBroadcastUrl || waBroadcastLists[0]?.inviteUrl || '');
    setWaTemplateName(waCfg?.defaultTemplateName || '');
    setWaTemplateLang(waCfg?.defaultTemplateLang || 'en');
    setActiveWaGroupId(waBroadcastLists[0]?.id || null);
  }, [
    targetBusiness?.id,
    waCfg?.broadcastListName,
    waCfg?.linkedBroadcastUrl,
    waCfg?.defaultTemplateName,
    waCfg?.defaultTemplateLang,
  ]);

  useEffect(() => {
    if (!isCeo || !targetBusiness?.id) {
      setWaSession(null);
      return;
    }
    let cancelled = false;
    void api
      .getWhatsappSession(targetBusiness.id)
      .then((s) => {
        if (!cancelled) setWaSession(s);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [isCeo, targetBusiness?.id, broadcastChannel, showWaLinkSetup, waCfg?.linkedPhone]);

  const allowedBizIds = useMemo(() => {
    if (scope === 'all_businesses') {
      return new Set(activeBusinesses.map((b) => b.id));
    }
    return new Set(targetBusiness ? [targetBusiness.id] : []);
  }, [scope, activeBusinesses, targetBusiness]);

  const bizNameMap = useMemo(
    () => new Map((workspace?.businesses || []).map((b) => [b.id, b.name])),
    [workspace?.businesses]
  );

  const customerActivityMap = useMemo(
    () =>
      buildCustomerActivityMap({
        allowedBizIds,
        customers: workspace?.customers || [],
        invoices: workspace?.invoices || [],
        payments: workspace?.payments || [],
        printJobs: workspace?.printJobs || [],
        quotations: workspace?.quotations || [],
      }),
    [
      allowedBizIds,
      workspace?.customers,
      workspace?.invoices,
      workspace?.payments,
      workspace?.printJobs,
      workspace?.quotations,
    ]
  );

  const tzOffsetMinutes = useMemo(() => new Date().getTimezoneOffset(), []);

  const poolAnalysis = useMemo(() => {
    type Candidate = {
      key: string;
      group: BulkSmsAudienceGroup;
      name: string;
      rawPhone: string;
      normPhone: string;
      businessName: string;
      subtitle: string;
    };

    const groupStats: Record<BulkSmsAudienceGroup, { total: number; valid: number }> = {
      customers: { total: 0, valid: 0 },
      debtors: { total: 0, valid: 0 },
      suppliers: { total: 0, valid: 0 },
      employees: { total: 0, valid: 0 },
    };

    const customerPeriodCounts: Record<BulkSmsCustomerPeriod, { total: number; valid: number }> = {
      all: { total: 0, valid: 0 },
      day: { total: 0, valid: 0 },
      week: { total: 0, valid: 0 },
      last_week: { total: 0, valid: 0 },
      month: { total: 0, valid: 0 },
      quarter: { total: 0, valid: 0 },
    };

    const candidates: Candidate[] = [];
    const now = new Date();

    for (const c of workspace?.customers || []) {
      if (!allowedBizIds.has(c.businessId)) continue;
      if (!includeBlacklistedCustomers && c.isBlacklisted) continue;
      const activity = customerActivityMap.get(c.id);
      const rawPhone = String(c.phone || '').trim();
      const normPhone = normalizeSmsPhoneKey(rawPhone);
      const hasPhone = normPhone.length >= 9;

      for (const p of BULK_SMS_CUSTOMER_PERIODS) {
        if (customerWorkedInPeriod(activity, p.key, tzOffsetMinutes, now)) {
          customerPeriodCounts[p.key].total += 1;
          if (hasPhone) customerPeriodCounts[p.key].valid += 1;
        }
      }

      if (!customerWorkedInPeriod(activity, customerPeriod, tzOffsetMinutes, now)) {
        continue;
      }

      groupStats.customers.total += 1;
      if (hasPhone) groupStats.customers.valid += 1;
      if (audiences.includes('customers')) {
        const subParts = ['Customer'];
        if (c.isBlacklisted) subParts.push('Blacklisted');
        if (activity?.latestDate) subParts.push(`Active ${activity.latestDate}`);
        candidates.push({
          key: `customers:${c.id}`,
          group: 'customers',
          name: String(c.name || 'Customer').trim(),
          rawPhone,
          normPhone,
          businessName: bizNameMap.get(c.businessId) || '',
          subtitle: subParts.join(' · '),
        });
      }
    }

    const debtors = collectBulkSmsDebtors({
      allowedBizIds,
      businesses: workspace?.businesses || [],
      customers: workspace?.customers || [],
      invoices: workspace?.invoices || [],
      printJobs: workspace?.printJobs || [],
    });
    let totalDebtOwed = 0;
    for (const d of debtors) {
      groupStats.debtors.total += 1;
      totalDebtOwed = Math.round((totalDebtOwed + d.totalOwed) * 100) / 100;
      if (d.normPhone.length >= 9) groupStats.debtors.valid += 1;
      if (audiences.includes('debtors')) {
        const subParts = [`Debtor · Owes ${formatMoney(d.totalOwed, d.currency || currency)}`];
        if (d.unpaidCount > 1) subParts.push(`${d.unpaidCount} unpaid`);
        if (d.isBlacklisted) subParts.push('Blacklisted');
        candidates.push({
          key: d.key,
          group: 'debtors',
          name: d.name,
          rawPhone: d.rawPhone,
          normPhone: d.normPhone,
          businessName: d.businessName,
          subtitle: subParts.join(' · '),
        });
      }
    }

    for (const s of workspace?.suppliers || []) {
      if (!allowedBizIds.has(s.businessId)) continue;
      groupStats.suppliers.total += 1;
      const rawPhone = String(s.phone || s.momoNumber || '').trim();
      const normPhone = normalizeSmsPhoneKey(rawPhone);
      if (normPhone.length >= 9) groupStats.suppliers.valid += 1;
      if (audiences.includes('suppliers')) {
        candidates.push({
          key: `suppliers:${s.id}`,
          group: 'suppliers',
          name: String(s.name || s.contactPerson || 'Supplier').trim(),
          rawPhone,
          normPhone,
          businessName: bizNameMap.get(s.businessId) || '',
          subtitle: s.category ? `Supplier · ${s.category}` : 'Supplier',
        });
      }
    }

    for (const e of workspace?.employees || []) {
      if (!allowedBizIds.has(e.businessId)) continue;
      if (activeEmployeesOnly && e.status !== 'active') continue;
      groupStats.employees.total += 1;
      const rawPhone = String(e.phone || e.momoNumber || '').trim();
      const normPhone = normalizeSmsPhoneKey(rawPhone);
      if (normPhone.length >= 9) groupStats.employees.valid += 1;
      if (audiences.includes('employees')) {
        candidates.push({
          key: `employees:${e.id}`,
          group: 'employees',
          name: String(e.fullName || 'Team Member').trim(),
          rawPhone,
          normPhone,
          businessName: bizNameMap.get(e.businessId) || '',
          subtitle: e.jobTitle ? `Employee · ${e.jobTitle}` : 'Employee',
        });
      }
    }

    const validRecipients: Candidate[] = [];
    const seenPhones = new Set<string>();
    let missingPhone = 0;
    let duplicates = 0;

    for (const item of candidates) {
      if (!item.normPhone || item.normPhone.length < 9) {
        missingPhone += 1;
        continue;
      }
      if (seenPhones.has(item.normPhone)) {
        duplicates += 1;
        continue;
      }
      seenPhones.add(item.normPhone);
      validRecipients.push(item);
    }

    const selectedRecipients = validRecipients.filter((r) => !excludedKeys[r.key]);
    const selectedByGroup: Record<BulkSmsAudienceGroup, number> = {
      customers: 0,
      debtors: 0,
      suppliers: 0,
      employees: 0,
    };
    for (const r of selectedRecipients) {
      selectedByGroup[r.group] += 1;
    }

    return {
      groupStats,
      customerPeriodCounts,
      totalDebtOwed,
      validRecipients,
      selectedRecipients,
      selectedByGroup,
      missingPhone,
      duplicates,
    };
  }, [
    workspace?.customers,
    workspace?.businesses,
    workspace?.invoices,
    workspace?.suppliers,
    workspace?.employees,
    allowedBizIds,
    audiences,
    customerPeriod,
    customerActivityMap,
    tzOffsetMinutes,
    includeBlacklistedCustomers,
    activeEmployeesOnly,
    excludedKeys,
    bizNameMap,
    currency,
  ]);

  const filteredRecipients = useMemo(() => {
    const q = recipientSearch.trim().toLowerCase();
    if (!q) return poolAnalysis.validRecipients;
    return poolAnalysis.validRecipients.filter((r) =>
      `${r.name} ${r.rawPhone} ${r.subtitle} ${r.businessName}`.toLowerCase().includes(q)
    );
  }, [poolAnalysis.validRecipients, recipientSearch]);

  function toggleAudience(group: BulkSmsAudienceGroup) {
    setExcludedKeys({});
    setAudiences((prev) =>
      prev.includes(group) ? prev.filter((g) => g !== group) : [...prev, group]
    );
  }

  function selectCustomerPeriod(period: BulkSmsCustomerPeriod) {
    setCustomerPeriod(period);
    setExcludedKeys({});
    setAudiences((prev) => (prev.includes('customers') ? prev : ['customers', ...prev]));
  }

  function selectAllAudiences() {
    setExcludedKeys({});
    setAudiences(['customers', 'debtors', 'suppliers', 'employees']);
  }

  function toggleRecipient(key: string) {
    setExcludedKeys((prev) => ({
      ...prev,
      [key]: !prev[key],
    }));
  }

  function setVisibleSelection(includeVisible: boolean) {
    setExcludedKeys((prev) => {
      const next = { ...prev };
      for (const r of filteredRecipients) {
        if (includeVisible) {
          delete next[r.key];
        } else {
          next[r.key] = true;
        }
      }
      return next;
    });
  }

  const activePeriodMeta = BULK_SMS_CUSTOMER_PERIODS.find((p) => p.key === customerPeriod);

  useEffect(() => {
    if (!pendingLoadedGroup) return;
    const nextExcluded: Record<string, boolean> = {};
    let matchedCount = 0;
    for (const r of poolAnalysis.validRecipients) {
      const matchesKey = pendingLoadedGroup.keys.has(r.key);
      const matchesPhone = pendingLoadedGroup.phones.has(r.normPhone);
      if (matchesKey || matchesPhone) {
        matchedCount += 1;
      } else {
        nextExcluded[r.key] = true;
      }
    }
    setExcludedKeys(nextExcluded);
    setPendingLoadedGroup(null);
    toast(
      `Loaded "${pendingLoadedGroup.name}" (${matchedCount} contact${matchedCount === 1 ? '' : 's'} selected).`
    );
  }, [pendingLoadedGroup, poolAnalysis.validRecipients]);

  const suggestedWaGroupName = useMemo(() => {
    const groupParts = audiences.map((g) => {
      if (g === 'customers') {
        return customerPeriod !== 'all'
          ? `Customers (${activePeriodMeta?.label || customerPeriod})`
          : 'Customers';
      }
      if (g === 'debtors') return 'Debtors';
      if (g === 'suppliers') return 'Suppliers';
      return 'Employees';
    });
    return groupParts.length > 0 ? groupParts.join(' & ') : 'WhatsApp Customers';
  }, [audiences, customerPeriod, activePeriodMeta]);

  const trimmedMessage = message.trim();
  const smsSegments =
    trimmedMessage.length === 0
      ? 0
      : trimmedMessage.length <= 160
        ? 1
        : Math.ceil(trimmedMessage.length / 153);
  const previewSampleName = poolAnalysis.selectedRecipients[0]?.name || 'Kwame Boateng';
  const previewRendered = trimmedMessage
    .replace(/\{name\}/gi, previewSampleName)
    .replace(/\{firstName\}/gi, previewSampleName.split(/\s+/)[0] || previewSampleName);

  async function executeBulkSend() {
    if (!targetBusiness || !isCeo) return;
    setSendingBulk(true);
    try {
      const hasExclusions = poolAnalysis.validRecipients.some((r) => excludedKeys[r.key]);
      const res = await api.sendBulkSms(targetBusiness.id, {
        audiences,
        scope,
        customerPeriod: audiences.includes('customers') ? customerPeriod : 'all',
        timezoneOffsetMinutes: tzOffsetMinutes,
        includeBlacklistedCustomers,
        employeeStatuses: activeEmployeesOnly ? 'active_only' : 'all',
        recipientKeys: hasExclusions
          ? poolAnalysis.selectedRecipients.map((r) => r.key)
          : undefined,
        message: trimmedMessage,
      });
      setConfirmOpen(false);
      setMessage('');
      setExcludedKeys({});
      if (res.campaign?.failedCount > 0) {
        setExpandedCampaignId(res.campaign.id);
        setCampaignRecipientTab('failed');
        setUnsentCampaignId(res.campaign.id);
      }
      await refreshWorkspace({ silent: true });
      toast(res.detail);
    } catch (err) {
      setConfirmOpen(false);
      setPendingExpandLatest(true);
      await refreshWorkspace({ silent: true });
      toast((err as Error).message, 'error');
    } finally {
      setSendingBulk(false);
    }
  }

  async function saveSelectedContactsToWhatsappGroup(options?: {
    silentToast?: boolean;
  }): Promise<WhatsAppBroadcastGroupLink | null> {
    if (!targetBusiness || !isCeo) return null;
    if (poolAnalysis.selectedRecipients.length === 0) {
      toast('Select at least one recipient with a valid phone number first.', 'error');
      return null;
    }
    const cleanName = (waLinkName.trim() || suggestedWaGroupName).slice(0, 80);
    const cleanUrl = waLinkUrl.trim() ? safeExternalUrl(waLinkUrl.trim()) : null;
    if (waLinkUrl.trim() && !cleanUrl) {
      toast('WhatsApp Group/Broadcast URL must be a valid https:// link.', 'error');
      return null;
    }
    setSavingWaGroup(true);
    try {
      const existingMatch = waBroadcastLists.find(
        (g) =>
          (activeWaGroupId && g.id === activeWaGroupId) ||
          g.name.trim().toLowerCase() === cleanName.toLowerCase()
      );
      const res = await api.saveWhatsappContactGroup(targetBusiness.id, {
        groupId: existingMatch?.id,
        name: cleanName,
        ...(cleanUrl ? { inviteUrl: cleanUrl } : {}),
        audienceGroup: audiences.length === 1 ? audiences[0] : 'all',
        contacts: poolAnalysis.selectedRecipients.map((r) => ({
          key: r.key,
          name: r.name,
          phone: r.rawPhone,
          group: r.group,
        })),
      });
      setActiveWaGroupId(res.group.id);
      setWaLinkName(res.group.name);
      if (res.group.inviteUrl) setWaLinkUrl(res.group.inviteUrl);
      await refreshWorkspace({ silent: true });
      if (!options?.silentToast) {
        toast(res.detail);
      }
      return res.group;
    } catch (err) {
      toast((err as Error).message, 'error');
      return null;
    } finally {
      setSavingWaGroup(false);
    }
  }

  function loadSavedWaGroup(group: WhatsAppBroadcastGroupLink) {
    setActiveWaGroupId(group.id);
    setWaLinkName(group.name);
    setWaLinkUrl(group.inviteUrl || '');
    if (group.contacts && group.contacts.length > 0) {
      setCustomerPeriod('all');
      setAudiences(['customers', 'debtors', 'suppliers', 'employees']);
      const keys = new Set<string>();
      const phones = new Set<string>();
      for (const c of group.contacts) {
        if (c.key) keys.add(c.key);
        const norm = normalizeSmsPhoneKey(c.phone);
        if (norm) phones.add(norm);
      }
      setPendingLoadedGroup({ keys, phones, name: group.name });
    } else if (group.audienceGroup && group.audienceGroup !== 'all') {
      setExcludedKeys({});
      setAudiences([group.audienceGroup]);
      toast(`Selected WhatsApp link "${group.name}".`);
    } else {
      toast(`Selected WhatsApp link "${group.name}".`);
    }
  }

  async function executeWhatsappBulkStart() {
    if (!targetBusiness || !isCeo) return;
    const cleanUrl = waLinkUrl.trim() ? safeExternalUrl(waLinkUrl.trim()) : null;
    if (!waAutoReady && waLinkUrl.trim() && !cleanUrl) {
      toast('Linked WhatsApp Broadcast URL must start with https://', 'error');
      return;
    }
    setSendingBulk(true);
    try {
      const dispatchMode: 'web_qr' | 'cloud_api' | 'broadcast_list' = waDeviceReady
        ? 'web_qr'
        : waCloudReady
          ? 'cloud_api'
          : 'broadcast_list';

      let resolvedGroupName = waLinkName.trim() || suggestedWaGroupName;
      let resolvedGroupUrl = cleanUrl || undefined;
      if (!waAutoReady) {
        const savedGroup = await saveSelectedContactsToWhatsappGroup({ silentToast: true });
        if (savedGroup) {
          resolvedGroupName = savedGroup.name;
          if (savedGroup.inviteUrl) resolvedGroupUrl = savedGroup.inviteUrl;
        }
      }

      const hasExclusions = poolAnalysis.validRecipients.some((r) => excludedKeys[r.key]);
      const res = await api.createWhatsappBulkCampaign(targetBusiness.id, {
        audiences,
        scope,
        customerPeriod: audiences.includes('customers') ? customerPeriod : 'all',
        timezoneOffsetMinutes: tzOffsetMinutes,
        includeBlacklistedCustomers,
        employeeStatuses: activeEmployeesOnly ? 'active_only' : 'all',
        recipientKeys: hasExclusions
          ? poolAnalysis.selectedRecipients.map((r) => r.key)
          : undefined,
        message: trimmedMessage,
        dispatchMode,
        ...(dispatchMode === 'cloud_api' && waTemplateName.trim()
          ? { templateName: waTemplateName.trim() }
          : {}),
        ...(dispatchMode === 'cloud_api' && waTemplateLang.trim()
          ? { templateLang: waTemplateLang.trim() }
          : {}),
        ...(dispatchMode === 'broadcast_list' && resolvedGroupName
          ? { linkedBroadcastName: resolvedGroupName }
          : {}),
        ...(dispatchMode === 'broadcast_list' && resolvedGroupUrl
          ? { linkedBroadcastUrl: resolvedGroupUrl }
          : {}),
      });
      setConfirmOpen(false);
      setMessage('');
      setExcludedKeys({});
      if (res.campaign?.failedCount > 0) {
        setUnsentCampaignId(res.campaign.id);
        setExpandedCampaignId(res.campaign.id);
        setCampaignRecipientTab('failed');
      } else if (res.campaign) {
        setExpandedCampaignId(res.campaign.id);
        setCampaignRecipientTab('all');
      }
      await refreshWorkspace({ silent: true });
      if (waAutoReady) {
        toast(res.detail);
      } else {
        setWaSenderSkippedKeys({});
        setWaSenderRecipientKey(res.campaign.recipients?.[0]?.key || null);
        setWaSenderCampaignId(res.campaign.id);
        toast(
          `Saved "${resolvedGroupName}" (${res.campaign.totalTargets} contacts). Ready to send individually via WhatsApp!`
        );
      }
    } catch (err) {
      setConfirmOpen(false);
      setPendingExpandLatest(true);
      await refreshWorkspace({ silent: true });
      toast((err as Error).message, 'error');
    } finally {
      setSendingBulk(false);
    }
  }

  const [inquiryFilter, setInquiryFilter] = useState<
    'all' | 'this_week' | 'whatsapp' | 'non_whatsapp' | 'new' | 'replied'
  >('all');
  const [inquirySearch, setInquirySearch] = useState('');
  const [inquiryAction, setInquiryAction] = useState<{
    id: string;
    mode: 'whatsapp' | 'sms' | 'call';
    text: string;
    smsBizId: string;
  } | null>(null);
  const [inquiryBusyId, setInquiryBusyId] = useState<string | null>(null);

  const smsReadyBusinesses = useMemo(
    () =>
      activeBusinesses.filter((b) => Boolean(b.smsSettings?.enabled && b.smsSettings?.hasApiKey)),
    [activeBusinesses]
  );

  const defaultInquirySmsBizId = useMemo(() => {
    if (targetBusiness?.smsSettings?.enabled && targetBusiness?.smsSettings?.hasApiKey) {
      return targetBusiness.id;
    }
    return smsReadyBusinesses[0]?.id || targetBusiness?.id || '';
  }, [targetBusiness, smsReadyBusinesses]);

  const thisWeekBounds = useMemo(
    () => getCustomerPeriodBounds('week', tzOffsetMinutes),
    [tzOffsetMinutes]
  );

  const inquiryStats = useMemo(() => {
    let thisWeek = 0;
    let whatsapp = 0;
    let nonWhatsapp = 0;
    let pending = 0;
    let replied = 0;
    for (const inq of inquiries) {
      const createdYmd = String(inq.createdAt || '').slice(0, 10);
      if (thisWeekBounds && createdYmd >= thisWeekBounds.from && createdYmd <= thisWeekBounds.to) {
        thisWeek += 1;
      }
      const hasWa = inq.onWhatsapp !== false && Boolean(whatsappUrl(inq.phone, ''));
      if (hasWa) whatsapp += 1;
      if (inq.onWhatsapp === false) nonWhatsapp += 1;
      if (inq.status === 'new') pending += 1;
      else replied += 1;
    }
    return { total: inquiries.length, thisWeek, whatsapp, nonWhatsapp, pending, replied };
  }, [inquiries, thisWeekBounds]);

  const filteredInquiries = useMemo(() => {
    const q = inquirySearch.trim().toLowerCase();
    return inquiries.filter((inq) => {
      if (inquiryFilter === 'this_week') {
        const createdYmd = String(inq.createdAt || '').slice(0, 10);
        if (!thisWeekBounds || createdYmd < thisWeekBounds.from || createdYmd > thisWeekBounds.to) {
          return false;
        }
      } else if (inquiryFilter === 'whatsapp') {
        if (inq.onWhatsapp === false || !whatsappUrl(inq.phone, '')) return false;
      } else if (inquiryFilter === 'non_whatsapp') {
        if (inq.onWhatsapp !== false) return false;
      } else if (inquiryFilter === 'new') {
        if (inq.status !== 'new') return false;
      } else if (inquiryFilter === 'replied') {
        if (inq.status !== 'replied') return false;
      }
      if (!q) return true;
      return `${inq.name} ${inq.phone} ${inq.email} ${inq.subject} ${inq.message}`
        .toLowerCase()
        .includes(q);
    });
  }, [inquiries, inquiryFilter, inquirySearch, thisWeekBounds]);

  function openInquiryReplyPanel(inq: PublicInquiry, mode: 'whatsapp' | 'sms' | 'call') {
    const bizLabel = targetBusiness?.name || "G'GAP";
    const subj = inq.subject ? `"${inq.subject}"` : 'your enquiry';
    const defaultText =
      mode === 'whatsapp'
        ? `Hello ${inq.name}, thank you for contacting ${bizLabel} regarding ${subj}. How can we assist you today?`
        : mode === 'sms'
          ? `Hello ${inq.name}, thank you for contacting ${bizLabel} regarding ${subj}. Please let us know how we can assist you or call ${targetBusiness?.phone || ''}.`.trim()
          : '';
    setInquiryAction({
      id: inq.id,
      mode,
      text: defaultText,
      smsBizId: defaultInquirySmsBizId,
    });
  }

  async function markInquiryReplied(
    id: string,
    repliedVia: InquiryReplyChannel,
    followUpNotes?: string,
    toastMsg?: string
  ) {
    setInquiryBusyId(id);
    try {
      await api.updateInquiry(id, {
        status: 'replied',
        repliedVia,
        ...(followUpNotes !== undefined ? { followUpNotes } : {}),
      });
      await refreshWorkspace();
      if (inquiryAction?.id === id) setInquiryAction(null);
      toast(toastMsg || `Marked as replied via ${repliedVia}.`);
    } catch (err) {
      toast((err as Error).message, 'error');
    } finally {
      setInquiryBusyId(null);
    }
  }

  async function toggleInquiryWhatsapp(inq: PublicInquiry, onWhatsapp: boolean) {
    setInquiryBusyId(inq.id);
    try {
      await api.updateInquiry(inq.id, {
        onWhatsapp,
        preferredChannel: onWhatsapp ? 'whatsapp' : 'call',
      });
      await refreshWorkspace();
      setInquiryAction(null);
      toast(
        onWhatsapp
          ? `${inq.name} marked as reachable on WhatsApp.`
          : `${inq.name} marked as Not on WhatsApp — use Call or SMS to reach them.`
      );
    } catch (err) {
      toast((err as Error).message, 'error');
    } finally {
      setInquiryBusyId(null);
    }
  }

  async function reopenInquiry(id: string) {
    setInquiryBusyId(id);
    try {
      await api.updateInquiry(id, { status: 'new' });
      await refreshWorkspace();
      toast('Enquiry reopened as New.');
    } catch (err) {
      toast((err as Error).message, 'error');
    } finally {
      setInquiryBusyId(null);
    }
  }

  async function sendInquirySmsReply(inq: PublicInquiry) {
    if (!inquiryAction || inquiryAction.id !== inq.id || inquiryAction.mode !== 'sms') return;
    const msg = inquiryAction.text.trim();
    if (!msg) {
      toast('Enter an SMS reply message.', 'error');
      return;
    }
    const smsBizId = inquiryAction.smsBizId || defaultInquirySmsBizId;
    if (!smsBizId) {
      toast('No active SMS gateway configured. Open Businesses → SMS Settings.', 'error');
      return;
    }
    setInquiryBusyId(inq.id);
    try {
      const res = await api.sendInquirySms(inq.id, {
        businessId: smsBizId,
        phone: inq.phone,
        message: msg,
      });
      await refreshWorkspace();
      setInquiryAction(null);
      toast(res.detail);
    } catch (err) {
      toast((err as Error).message, 'error');
    } finally {
      setInquiryBusyId(null);
    }
  }

  async function copyInquiryPhone(phone: string) {
    try {
      await navigator.clipboard.writeText(phone);
      toast(`Copied ${phone}`);
    } catch {
      toast('Could not copy phone number.', 'error');
    }
  }

  const [expandedCampaignId, setExpandedCampaignId] = useState<string | null>(null);
  const [unsentCampaignId, setUnsentCampaignId] = useState<string | null>(null);
  const [campaignFilter, setCampaignFilter] = useState<'all' | 'this_week' | 'unsent'>('all');
  const [campaignRecipientTab, setCampaignRecipientTab] = useState<'all' | 'failed' | 'sent'>('all');
  const [resendingKey, setResendingKey] = useState<string | null>(null);
  const [markingWhatsappKey, setMarkingWhatsappKey] = useState<string | null>(null);

  function toggleExpandCampaign(c: BulkSmsCampaign) {
    setExpandedCampaignId((prev) => {
      if (prev === c.id) return null;
      setCampaignRecipientTab(c.failedCount > 0 ? 'failed' : 'all');
      return c.id;
    });
  }

  async function copyBroadcastText(text: string, label = 'message') {
    try {
      await navigator.clipboard.writeText(text);
      toast(`Copied ${label} to clipboard.`);
    } catch {
      toast(`Could not copy ${label}.`, 'error');
    }
  }

  function loadCampaignToComposer(c: BulkSmsCampaign, unsentOnly = false) {
    setBroadcastChannel(c.channel === 'whatsapp' ? 'whatsapp' : 'sms');
    setScope(c.scope);
    setAudiences(c.audiences.length > 0 ? c.audiences : ['customers']);
    setCustomerPeriod(c.customerPeriod || 'all');
    if (unsentOnly && c.recipients && c.recipients.length > 0) {
      const nextExcluded: Record<string, boolean> = {};
      for (const r of c.recipients) {
        if (r.status === 'sent') {
          nextExcluded[r.key] = true;
        }
      }
      setExcludedKeys(nextExcluded);
      toast('Loaded unsent recipients only — delivered customers were excluded.');
    } else {
      setExcludedKeys({});
      toast('Loaded broadcast message and audience into composer.');
    }
    setMessage(c.message);
  }

  async function handleResendFailed(campaignId: string, recipientKeys?: string[]) {
    const busyKey =
      recipientKeys && recipientKeys.length === 1
        ? `${campaignId}:${recipientKeys[0]}`
        : `campaign:${campaignId}`;
    setResendingKey(busyKey);
    try {
      const res = await api.resendFailedBulkSms(campaignId, recipientKeys);
      toast(res.detail);
    } catch (err) {
      toast((err as Error).message, 'error');
    } finally {
      await refreshWorkspace({ silent: true });
      setResendingKey(null);
    }
  }

  async function handleResendWhatsappFailed(campaignId: string, recipientKeys?: string[]) {
    const busyKey =
      recipientKeys && recipientKeys.length === 1
        ? `wa:${campaignId}:${recipientKeys[0]}`
        : `wa-campaign:${campaignId}`;
    setResendingKey(busyKey);
    try {
      const res = await api.resendFailedWhatsapp(campaignId, recipientKeys);
      toast(res.detail);
    } catch (err) {
      toast((err as Error).message, 'error');
    } finally {
      await refreshWorkspace({ silent: true });
      setResendingKey(null);
    }
  }

  async function handleMarkWhatsappSent(campaignId: string, recipientKeys: string[]) {
    if (recipientKeys.length === 0) return;
    const busyKey =
      recipientKeys.length === 1 ? `${campaignId}:${recipientKeys[0]}` : `campaign:${campaignId}`;
    setMarkingWhatsappKey(busyKey);
    try {
      const res = await api.markBulkRecipientsWhatsappSent(campaignId, recipientKeys);
      await refreshWorkspace({ silent: true });
      toast(res.detail);
    } catch (err) {
      toast((err as Error).message, 'error');
    } finally {
      setMarkingWhatsappKey(null);
    }
  }

  function handleExportVcf(
    contacts: { name: string; phone: string; note?: string }[],
    label: string
  ) {
    const ok = downloadWhatsappContactsVcf(
      `whatsapp-${label.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.vcf`,
      contacts
    );
    if (ok) {
      toast(`Downloaded ${contacts.length} contact(s) (.vcf) — import to sync with your WhatsApp Broadcast List.`);
    } else {
      toast('No valid phone numbers available to export.', 'error');
    }
  }

  const campaigns = workspace?.bulkSmsCampaigns || [];

  useEffect(() => {
    if (!pendingExpandLatest) return;
    setPendingExpandLatest(false);
    const newest = campaigns[0];
    if (newest) {
      setExpandedCampaignId(newest.id);
      if (newest.failedCount > 0) {
        setCampaignRecipientTab('failed');
        setUnsentCampaignId(newest.id);
      }
    }
  }, [pendingExpandLatest, campaigns]);

  const campaignsWithUnsent = useMemo(
    () =>
      campaigns.filter(
        (c) => c.failedCount > 0 && Array.isArray(c.recipients) && c.recipients.some((r) => r.status === 'failed')
      ),
    [campaigns]
  );

  const activeUnsentCampaign = useMemo(() => {
    if (campaignsWithUnsent.length === 0) return null;
    return campaignsWithUnsent.find((c) => c.id === unsentCampaignId) || campaignsWithUnsent[0];
  }, [campaignsWithUnsent, unsentCampaignId]);

  const activeUnsentRecipients = useMemo(
    () => (activeUnsentCampaign?.recipients || []).filter((r) => r.status === 'failed'),
    [activeUnsentCampaign]
  );

  const campaignStats = useMemo(() => {
    let thisWeek = 0;
    let unsent = 0;
    for (const c of campaigns) {
      const ymd = String(c.createdAt || '').slice(0, 10);
      if (thisWeekBounds && ymd >= thisWeekBounds.from && ymd <= thisWeekBounds.to) {
        thisWeek += 1;
      }
      if (c.failedCount > 0) unsent += 1;
    }
    return { all: campaigns.length, thisWeek, unsent };
  }, [campaigns, thisWeekBounds]);

  const filteredCampaigns = useMemo(() => {
    return campaigns.filter((c) => {
      if (campaignFilter === 'this_week') {
        const ymd = String(c.createdAt || '').slice(0, 10);
        return Boolean(thisWeekBounds && ymd >= thisWeekBounds.from && ymd <= thisWeekBounds.to);
      }
      if (campaignFilter === 'unsent') {
        return c.failedCount > 0;
      }
      return true;
    });
  }, [campaigns, campaignFilter, thisWeekBounds]);

  const activeWaSenderCampaign = useMemo(
    () => (waSenderCampaignId ? campaigns.find((c) => c.id === waSenderCampaignId) || null : null),
    [campaigns, waSenderCampaignId]
  );

  const activeWaGroup = useMemo(
    () =>
      waBroadcastLists.find(
        (g) =>
          (activeWaGroupId && g.id === activeWaGroupId) ||
          (waLinkName.trim() && g.name.trim().toLowerCase() === waLinkName.trim().toLowerCase())
      ) || null,
    [waBroadcastLists, activeWaGroupId, waLinkName]
  );

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Message Center</h1>
          <p className="text-sm text-muted-foreground">
            {isCeo
              ? 'Send bulk SMS or WhatsApp broadcasts to Customers, Debtors, Suppliers, and Employees, resend unsent messages, or review website enquiries.'
              : 'Customer enquiries submitted from the public Contact page.'}
          </p>
        </div>

        <div className="flex items-center gap-1 rounded-lg border border-border bg-card p-1 text-xs">
          {isCeo && (
            <button
              type="button"
              onClick={() => setTab('broadcast')}
              className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 font-medium cursor-pointer transition-colors ${
                tab === 'broadcast'
                  ? 'bg-primary text-primary-foreground'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              <Send className="size-3.5" />
              Bulk SMS & WhatsApp
            </button>
          )}
          <button
            type="button"
            onClick={() => setTab('inquiries')}
            className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 font-medium cursor-pointer transition-colors ${
              tab === 'inquiries'
                ? 'bg-primary text-primary-foreground'
                : 'text-muted-foreground hover:text-foreground'
            }`}
          >
            <MessageSquare className="size-3.5" />
            Website Enquiries{newInquiryCount > 0 ? ` (${newInquiryCount} new)` : ''}
          </button>
        </div>
      </div>

      {tab === 'broadcast' && isCeo ? (
        <div className="space-y-5">
          {/* Gateway / WhatsApp Readiness Banner */}
          {broadcastChannel === 'whatsapp' ? (
            <div className="space-y-3">
              <div
                className={`flex flex-wrap items-center justify-between gap-3 rounded-xl border px-4 py-3 text-xs ${
                  waAutoReady
                    ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-950 dark:text-emerald-100'
                    : 'border-amber-500/40 bg-amber-500/10 text-amber-950 dark:text-amber-100'
                }`}
              >
                <div className="flex items-center gap-2 min-w-0">
                  <MessageCircle className="size-4 shrink-0 text-emerald-600 dark:text-emerald-300" />
                  <span>
                    {waDeviceReady ? (
                      <>
                        <strong>WhatsApp Connected</strong> (+
                        {waSession?.linkedPhone || waCfg?.linkedPhone || 'Linked'}) for{' '}
                        <strong>{targetBusiness?.name}</strong> —{' '}
                        <strong>1-Click Bulk Send Ready</strong>. Clicking{' '}
                        <strong>Send Bulk WhatsApp</strong> below dispatches directly to all selected people from this system!
                      </>
                    ) : waCloudReady ? (
                      <>
                        <strong>WhatsApp Business Cloud API Linked</strong> for{' '}
                        <strong>{targetBusiness?.name}</strong>
                        {waCfg?.businessPhone ? ` (${waCfg.businessPhone})` : ''}. Clicking{' '}
                        <strong>Send Bulk WhatsApp</strong> below dispatches directly to all selected customers in 1 click.
                      </>
                    ) : (
                      <>
                        <strong>Connect Your WhatsApp for 1-Click Bulk Sending:</strong> Scan a quick QR code or enter an 8-digit pairing code to send WhatsApp messages directly to multiple people in 1 click from this system.
                      </>
                    )}
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => setShowWaLinkSetup((v) => !v)}
                    className="inline-flex h-8 items-center gap-1.5 rounded-md bg-emerald-600 px-3 text-[11px] font-semibold text-white hover:bg-emerald-700 cursor-pointer"
                  >
                    <QrCode className="size-3.5" />
                    {showWaLinkSetup
                      ? 'Hide WhatsApp Connection'
                      : waAutoReady
                        ? 'Manage WhatsApp Link'
                        : 'Connect WhatsApp (QR / Code)'}
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      navigate(
                        targetBusiness ? `/businesses/${targetBusiness.id}/sms` : '/businesses'
                      )
                    }
                    className="font-medium underline hover:opacity-80 cursor-pointer"
                  >
                    Business Settings
                  </button>
                </div>
              </div>

              {showWaLinkSetup && targetBusiness && (
                <WhatsappLinkSettingsCard
                  business={targetBusiness}
                  onSessionChange={(s) => setWaSession(s)}
                  onSaved={() => setShowWaLinkSetup(false)}
                />
              )}
            </div>
          ) : !smsReady ? (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-xs text-amber-900 dark:text-amber-200">
              <div className="flex items-center gap-2">
                <AlertTriangle className="size-4 shrink-0" />
                <span>
                  SMS Gateway is not active for <strong>{targetBusiness?.name || 'this business'}</strong>. Add your Sender ID and API Key in Business → SMS Settings, or switch the composer below to <strong>WhatsApp Bulk</strong>.
                </span>
              </div>
              <button
                type="button"
                onClick={() =>
                  navigate(
                    targetBusiness ? `/businesses/${targetBusiness.id}/sms` : '/businesses'
                  )
                }
                className="font-semibold underline hover:opacity-80 cursor-pointer whitespace-nowrap"
              >
                Open SMS &amp; WhatsApp Settings
              </button>
            </div>
          ) : (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-card px-4 py-3 text-xs">
              <div className="flex items-center gap-2">
                <CheckCircle2 className="size-4 text-emerald-600 shrink-0" />
                <span>
                  SMS Gateway Active for <strong>{targetBusiness?.name}</strong> · Provider:{' '}
                  <strong className="uppercase">{smsCfg?.provider}</strong> · Sender ID:{' '}
                  <strong className="font-mono">{smsCfg?.senderId}</strong>
                </span>
              </div>
              <button
                type="button"
                onClick={() =>
                  navigate(
                    targetBusiness ? `/businesses/${targetBusiness.id}/sms` : '/businesses'
                  )
                }
                className="font-medium text-primary hover:underline cursor-pointer"
              >
                Change SMS &amp; WhatsApp Settings
              </button>
            </div>
          )}

          <div className="grid gap-5 lg:grid-cols-12">
            {/* Left Column: Audience Selection & Composer */}
            <div className="space-y-4 lg:col-span-7">
              <div className="rounded-xl border border-border bg-card p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-3">
                  <div>
                    <h2 className="text-sm font-semibold">1. Select Recipients</h2>
                    <p className="text-xs text-muted-foreground">
                      Click any group (Customers, Debtors, Suppliers, Employees) or filter customers by activity period. Duplicate phone numbers are merged automatically.
                    </p>
                  </div>
                  <div className="flex items-center gap-1 rounded-md border border-border bg-muted/40 p-0.5 text-[11px]">
                    <button
                      type="button"
                      onClick={() => {
                        setScope('active_business');
                        setExcludedKeys({});
                      }}
                      className={`rounded px-2.5 py-1 font-medium cursor-pointer ${
                        scope === 'active_business'
                          ? 'bg-background text-foreground shadow-sm'
                          : 'text-muted-foreground hover:text-foreground'
                      }`}
                    >
                      {targetBusiness?.name || 'Current Business'}
                    </button>
                    {activeBusinesses.length > 1 && (
                      <button
                        type="button"
                        onClick={() => {
                          setScope('all_businesses');
                          setExcludedKeys({});
                        }}
                        className={`rounded px-2.5 py-1 font-medium cursor-pointer ${
                          scope === 'all_businesses'
                            ? 'bg-background text-foreground shadow-sm'
                            : 'text-muted-foreground hover:text-foreground'
                        }`}
                      >
                        All Businesses ({activeBusinesses.length})
                      </button>
                    )}
                  </div>
                </div>

                {/* 4 Group Selector Cards */}
                <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
                  {(
                    [
                      {
                        key: 'customers' as const,
                        label: 'Customers',
                        icon: Users,
                        stats: poolAnalysis.groupStats.customers,
                        extra:
                          customerPeriod !== 'all'
                            ? activePeriodMeta?.label || ''
                            : '',
                      },
                      {
                        key: 'debtors' as const,
                        label: 'Debtors',
                        icon: Wallet,
                        stats: poolAnalysis.groupStats.debtors,
                        extra:
                          poolAnalysis.totalDebtOwed > 0
                            ? `Owes ${formatMoney(poolAnalysis.totalDebtOwed, currency)}`
                            : '',
                      },
                      {
                        key: 'suppliers' as const,
                        label: 'Suppliers',
                        icon: Truck,
                        stats: poolAnalysis.groupStats.suppliers,
                        extra: '',
                      },
                      {
                        key: 'employees' as const,
                        label: 'Employees',
                        icon: ShieldCheck,
                        stats: poolAnalysis.groupStats.employees,
                        extra: '',
                      },
                    ] as const
                  ).map((g) => {
                    const checked = audiences.includes(g.key);
                    const Icon = g.icon;
                    return (
                      <button
                        key={g.key}
                        type="button"
                        onClick={() => toggleAudience(g.key)}
                        className={`flex flex-col items-start gap-2 rounded-lg border p-3.5 text-left transition-colors cursor-pointer ${
                          checked
                            ? 'border-primary bg-primary/5 ring-1 ring-primary/30'
                            : 'border-border bg-background hover:bg-muted/30'
                        }`}
                      >
                        <div className="flex w-full items-center justify-between gap-2">
                          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-foreground">
                            <Icon className={`size-4 ${checked ? 'text-primary' : 'text-muted-foreground'}`} />
                            {g.label}
                          </span>
                          <input
                            type="checkbox"
                            readOnly
                            checked={checked}
                            className="size-4 accent-primary pointer-events-none"
                          />
                        </div>
                        <div className="text-[11px] text-muted-foreground tabular-nums">
                          <strong className="text-foreground">{g.stats.valid}</strong> with phone · {g.stats.total} total
                        </div>
                        {g.extra && (
                          <div className="text-[10px] font-medium text-primary truncate max-w-full">
                            {g.extra}
                          </div>
                        )}
                      </button>
                    );
                  })}
                </div>

                {/* Customer Activity Period Filter */}
                <div className="rounded-lg border border-border bg-muted/30 p-3 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-foreground">
                      <Calendar className="size-3.5 text-primary" />
                      Filter Customers Who Worked With Business
                    </span>
                    <span className="text-[11px] text-muted-foreground">
                      Matches invoices, payments, print jobs & quotations
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {BULK_SMS_CUSTOMER_PERIODS.map((p) => {
                      const active = customerPeriod === p.key && audiences.includes('customers');
                      const stats = poolAnalysis.customerPeriodCounts[p.key];
                      return (
                        <button
                          key={p.key}
                          type="button"
                          onClick={() => selectCustomerPeriod(p.key)}
                          className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-[11px] font-medium cursor-pointer transition-colors ${
                            active
                              ? 'border-primary bg-primary text-primary-foreground shadow-sm'
                              : customerPeriod === p.key
                                ? 'border-primary/50 bg-primary/10 text-primary'
                                : 'border-border bg-background text-foreground hover:bg-muted/50'
                          }`}
                        >
                          <span>{p.label}</span>
                          <span
                            className={`rounded px-1.5 py-0.5 text-[10px] tabular-nums ${
                              active
                                ? 'bg-primary-foreground/20 text-primary-foreground'
                                : 'bg-muted text-muted-foreground'
                            }`}
                          >
                            {stats.valid}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3 text-xs pt-1">
                  <div className="flex flex-wrap items-center gap-4">
                    <label className="inline-flex items-center gap-1.5 cursor-pointer text-muted-foreground">
                      <input
                        type="checkbox"
                        checked={activeEmployeesOnly}
                        onChange={(e) => {
                          setActiveEmployeesOnly(e.target.checked);
                          setExcludedKeys({});
                        }}
                        className="size-3.5 accent-primary"
                      />
                      <span>Active employees only</span>
                    </label>
                    <label className="inline-flex items-center gap-1.5 cursor-pointer text-muted-foreground">
                      <input
                        type="checkbox"
                        checked={includeBlacklistedCustomers}
                        onChange={(e) => {
                          setIncludeBlacklistedCustomers(e.target.checked);
                          setExcludedKeys({});
                        }}
                        className="size-3.5 accent-primary"
                      />
                      <span>Include blacklisted customers</span>
                    </label>
                  </div>
                  <div className="flex items-center gap-3">
                    <button
                      type="button"
                      onClick={selectAllAudiences}
                      className="font-medium text-primary hover:underline cursor-pointer"
                    >
                      Select all 4 groups
                    </button>
                    {audiences.length > 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          setExcludedKeys({});
                          setAudiences([]);
                        }}
                        className="font-medium text-muted-foreground hover:text-foreground cursor-pointer"
                      >
                        Clear
                      </button>
                    )}
                  </div>
                </div>
              </div>

              {/* Composer */}
              <div className="rounded-xl border border-border bg-card p-5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="text-sm font-semibold">2. Compose Bulk Message</h2>
                    <div className="inline-flex items-center gap-1 rounded-md border border-border bg-muted/40 p-0.5 text-[11px]">
                      <button
                        type="button"
                        onClick={() => setBroadcastChannel('sms')}
                        className={`inline-flex items-center gap-1 rounded px-2.5 py-1 font-medium cursor-pointer transition-colors ${
                          broadcastChannel === 'sms'
                            ? 'bg-background text-foreground shadow-sm'
                            : 'text-muted-foreground hover:text-foreground'
                        }`}
                      >
                        <Send className="size-3" />
                        SMS Gateway
                      </button>
                      <button
                        type="button"
                        onClick={() => setBroadcastChannel('whatsapp')}
                        className={`inline-flex items-center gap-1 rounded px-2.5 py-1 font-medium cursor-pointer transition-colors ${
                          broadcastChannel === 'whatsapp'
                            ? 'bg-emerald-600 text-white shadow-sm'
                            : 'text-muted-foreground hover:text-foreground'
                        }`}
                      >
                        <MessageCircle className="size-3" />
                        WhatsApp Bulk
                      </button>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {BULK_SMS_TEMPLATES.map((tpl) => (
                      <button
                        key={tpl.label}
                        type="button"
                        onClick={() => setMessage(tpl.text)}
                        className="rounded border border-border bg-muted/40 px-2 py-1 text-[11px] font-medium text-foreground hover:bg-secondary cursor-pointer"
                      >
                        {tpl.label}
                      </button>
                    ))}
                    <button
                      type="button"
                      onClick={() => setMessage((m) => `${m}${m && !m.endsWith(' ') ? ' ' : ''}{name}`)}
                      className="rounded border border-primary/40 bg-primary/5 px-2 py-1 text-[11px] font-semibold text-primary hover:bg-primary/10 cursor-pointer"
                    >
                      + Insert {'{name}'}
                    </button>
                  </div>
                </div>

                <textarea
                  rows={5}
                  maxLength={broadcastChannel === 'whatsapp' ? 1500 : 800}
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                  placeholder={
                    broadcastChannel === 'whatsapp'
                      ? 'Type your WhatsApp bulk message here... Use {name} to personalize each customer chat.'
                      : 'Type your SMS broadcast here... Use {name} to personalize each message with the customer, debtor, supplier, or employee name.'
                  }
                  className="w-full rounded-lg border border-input bg-background p-3 text-sm leading-relaxed focus:outline-none focus:ring-2 focus:ring-primary/30"
                />

                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground tabular-nums">
                  {broadcastChannel === 'whatsapp' ? (
                    <>
                      <span>
                        {trimmedMessage.length}/1500 characters ·{' '}
                        {waDeviceReady
                          ? `1-Click Bulk Send (+${waSession?.linkedPhone || 'WhatsApp Connected'})`
                          : waCloudReady
                            ? '1-Click Bulk Send via WhatsApp Cloud API'
                            : 'Connect WhatsApp (QR / Pairing Code) for 1-Click Bulk Send'}
                      </span>
                      <span>
                        Tracks <strong className="text-foreground">Sent vs Unsent</strong> per customer
                      </span>
                    </>
                  ) : (
                    <>
                      <span>
                        {trimmedMessage.length}/800 characters · {smsSegments} SMS segment{smsSegments === 1 ? '' : 's'} per recipient
                      </span>
                      <span>
                        Total SMS credits approx:{' '}
                        <strong className="text-foreground">
                          {poolAnalysis.selectedRecipients.length * Math.max(1, smsSegments)}
                        </strong>
                      </span>
                    </>
                  )}
                </div>

                {broadcastChannel === 'whatsapp' && (
                  waDeviceReady ? (
                    <div className="rounded-lg border border-emerald-500/40 bg-emerald-500/10 p-3.5 space-y-2.5 text-xs">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1.5 font-semibold text-emerald-950 dark:text-emerald-100">
                          <CheckCircle2 className="size-4 text-emerald-600 dark:text-emerald-300 shrink-0" />
                          1-Click Direct WhatsApp Ready (+{waSession?.linkedPhone || waCfg?.linkedPhone})
                        </span>
                        <button
                          type="button"
                          onClick={() => setShowWaLinkSetup(true)}
                          className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-300 hover:underline cursor-pointer"
                        >
                          Device Settings
                        </button>
                      </div>
                      <p className="text-[11px] text-muted-foreground">
                        Clicking <strong>Send Bulk WhatsApp ({poolAnalysis.selectedRecipients.length})</strong> below sends personalized messages directly from your linked WhatsApp account in 1 click, verifies which numbers are on WhatsApp, and moves any non-WhatsApp numbers to Unsent for instant SMS fallback.
                      </p>
                      {waBroadcastLists.length > 0 && (
                        <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                          <span className="text-[11px] text-muted-foreground">Quick-load group:</span>
                          {waBroadcastLists.map((bl) => {
                            const selected = activeWaGroup?.id === bl.id;
                            const count = bl.contacts?.length || bl.contactCount || 0;
                            return (
                              <button
                                key={bl.id}
                                type="button"
                                onClick={() => loadSavedWaGroup(bl)}
                                className={`inline-flex items-center gap-1.5 rounded border px-2.5 py-1 text-[11px] font-medium cursor-pointer transition-colors ${
                                  selected
                                    ? 'border-emerald-600 bg-emerald-600 text-white'
                                    : 'border-border bg-background text-foreground hover:bg-muted/40'
                                }`}
                              >
                                <span>{bl.name}</span>
                                {count > 0 && (
                                  <span
                                    className={`rounded px-1 text-[10px] tabular-nums ${
                                      selected
                                        ? 'bg-white/20 text-white'
                                        : 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                                    }`}
                                  >
                                    {count}
                                  </span>
                                )}
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  ) : waCloudReady ? (
                    <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/5 p-3 space-y-2 text-xs">
                      <div className="font-semibold text-foreground">
                        WhatsApp Cloud API Dispatch Options
                      </div>
                      <div className="grid gap-2 sm:grid-cols-3">
                        <label className="block space-y-1 sm:col-span-2">
                          <span className="text-[11px] text-muted-foreground">
                            Approved Template Name (optional — blank sends direct text)
                          </span>
                          <input
                            value={waTemplateName}
                            onChange={(e) => setWaTemplateName(e.target.value)}
                            placeholder="e.g. customer_update or blank for 24h direct text"
                            className="h-8 w-full rounded border border-input bg-background px-2.5 text-xs font-mono"
                          />
                        </label>
                        <label className="block space-y-1">
                          <span className="text-[11px] text-muted-foreground">Language</span>
                          <input
                            value={waTemplateLang}
                            onChange={(e) => setWaTemplateLang(e.target.value)}
                            placeholder="en"
                            className="h-8 w-full rounded border border-input bg-background px-2.5 text-xs font-mono"
                          />
                        </label>
                      </div>
                    </div>
                  ) : (
                    <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/5 p-3.5 space-y-3 text-xs">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-semibold text-foreground flex items-center gap-1.5">
                          <Link2 className="size-3.5 text-emerald-600" />
                          Saved Contact Group (Manual) — or Connect WhatsApp for 1-Click Auto-Send
                        </span>
                        <button
                          type="button"
                          onClick={() => setShowWaLinkSetup(true)}
                          className="inline-flex h-7 items-center gap-1 rounded bg-emerald-600 px-2.5 text-[11px] font-semibold text-white hover:bg-emerald-700 cursor-pointer"
                        >
                          <QrCode className="size-3" />
                          Connect WhatsApp (1-Click Send)
                        </button>
                      </div>

                      {waBroadcastLists.length > 0 && (
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-[11px] text-muted-foreground">Saved groups:</span>
                          {waBroadcastLists.map((bl) => {
                            const selected = activeWaGroup?.id === bl.id;
                            const count = bl.contacts?.length || bl.contactCount || 0;
                            return (
                              <button
                                key={bl.id}
                                type="button"
                                onClick={() => loadSavedWaGroup(bl)}
                                className={`inline-flex items-center gap-1.5 rounded border px-2.5 py-1 text-[11px] font-medium cursor-pointer transition-colors ${
                                  selected
                                    ? 'border-emerald-600 bg-emerald-600 text-white'
                                    : 'border-border bg-background text-foreground hover:bg-muted/40'
                                }`}
                              >
                                <span>{bl.name}</span>
                                {count > 0 && (
                                  <span
                                    className={`rounded px-1 text-[10px] tabular-nums ${
                                      selected
                                        ? 'bg-white/20 text-white'
                                        : 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                                    }`}
                                  >
                                    {count}
                                  </span>
                                )}
                              </button>
                            );
                          })}
                        </div>
                      )}

                      <div className="grid gap-2 sm:grid-cols-2">
                        <label className="block space-y-1">
                          <span className="text-[11px] text-muted-foreground">
                            Group / Broadcast Name
                          </span>
                          <input
                            value={waLinkName}
                            onChange={(e) => {
                              setWaLinkName(e.target.value);
                              setActiveWaGroupId(null);
                            }}
                            placeholder={suggestedWaGroupName}
                            className="h-8 w-full rounded border border-input bg-background px-2.5 text-xs"
                          />
                        </label>
                        <label className="block space-y-1">
                          <span className="text-[11px] text-muted-foreground">
                            Optional WhatsApp Group Link (https://...)
                          </span>
                          <input
                            value={waLinkUrl}
                            onChange={(e) => setWaLinkUrl(e.target.value)}
                            placeholder="https://chat.whatsapp.com/..."
                            className="h-8 w-full rounded border border-input bg-background px-2.5 text-xs font-mono"
                          />
                        </label>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="text-[11px] text-muted-foreground">
                          {activeWaGroup && (activeWaGroup.contacts?.length || activeWaGroup.contactCount) ? (
                            <span className="inline-flex items-center gap-1 font-medium text-emerald-700 dark:text-emerald-300">
                              <CheckCircle2 className="size-3.5 shrink-0" />
                              Linked group &quot;{activeWaGroup.name}&quot; saved with{' '}
                              {activeWaGroup.contacts?.length || activeWaGroup.contactCount} contact(s).
                            </span>
                          ) : (
                            <span>
                              Connect WhatsApp above for 1-click bulk sending, or save contacts into a group to send one by one.
                            </span>
                          )}
                        </div>
                        <button
                          type="button"
                          disabled={savingWaGroup || poolAnalysis.selectedRecipients.length === 0}
                          onClick={() => void saveSelectedContactsToWhatsappGroup()}
                          className="inline-flex h-8 items-center gap-1.5 rounded-md border border-emerald-600/50 bg-background px-3 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/10 disabled:opacity-50 cursor-pointer"
                        >
                          <Users className="size-3.5" />
                          {savingWaGroup
                            ? 'Saving Group...'
                            : `Save Contacts to Group (${poolAnalysis.selectedRecipients.length})`}
                        </button>
                      </div>
                    </div>
                  )
                )}

                {trimmedMessage && (
                  <div className="rounded-lg border border-border bg-muted/30 p-3 text-xs space-y-1">
                    <div className="font-semibold text-muted-foreground">
                      Message Preview (sample for {previewSampleName})
                    </div>
                    <p className="font-mono text-[11px] text-foreground whitespace-pre-wrap break-words">
                      {previewRendered}
                    </p>
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-3">
                  <div className="text-xs text-muted-foreground tabular-nums">
                    Ready to send to{' '}
                    <strong className="text-foreground">{poolAnalysis.selectedRecipients.length}</strong>{' '}
                    recipient{poolAnalysis.selectedRecipients.length === 1 ? '' : 's'}
                    {poolAnalysis.missingPhone > 0 && ` · ${poolAnalysis.missingPhone} missing phone`}
                    {poolAnalysis.duplicates > 0 && ` · ${poolAnalysis.duplicates} duplicate merged`}
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {broadcastChannel === 'whatsapp' && (
                      <button
                        type="button"
                        disabled={poolAnalysis.selectedRecipients.length === 0}
                        onClick={() =>
                          handleExportVcf(
                            poolAnalysis.selectedRecipients.map((r) => ({
                              name: r.name,
                              phone: r.rawPhone,
                              note: `${targetBusiness?.name || "G'GAP"} · ${r.group}`,
                            })),
                            waLinkName || suggestedWaGroupName || 'selected-customers'
                          )
                        }
                        className="inline-flex h-10 items-center gap-1.5 rounded-md border border-border bg-background px-3 text-xs font-medium text-foreground hover:bg-muted/40 disabled:opacity-50 cursor-pointer"
                      >
                        <Download className="size-3.5" />
                        Contacts (.vcf)
                      </button>
                    )}

                    {broadcastChannel === 'whatsapp' ? (
                      <button
                        type="button"
                        disabled={
                          sendingBulk ||
                          savingWaGroup ||
                          audiences.length === 0 ||
                          poolAnalysis.selectedRecipients.length === 0 ||
                          !trimmedMessage
                        }
                        onClick={() => void executeWhatsappBulkStart()}
                        className="inline-flex h-10 items-center gap-2 rounded-md bg-emerald-600 px-4 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50 cursor-pointer"
                      >
                        <MessageCircle className="size-3.5" />
                        {sendingBulk
                          ? waAutoReady
                            ? `Sending to ${poolAnalysis.selectedRecipients.length} on WhatsApp...`
                            : 'Saving Group & Starting...'
                          : `Send Bulk WhatsApp (${poolAnalysis.selectedRecipients.length})`}
                      </button>
                    ) : (
                      <button
                        type="button"
                        disabled={
                          sendingBulk ||
                          !smsReady ||
                          audiences.length === 0 ||
                          poolAnalysis.selectedRecipients.length === 0 ||
                          !trimmedMessage
                        }
                        onClick={() => setConfirmOpen(true)}
                        className="inline-flex h-10 items-center gap-2 rounded-md bg-primary px-4 text-xs font-semibold text-primary-foreground hover:opacity-90 disabled:opacity-50 cursor-pointer"
                      >
                        <Send className="size-3.5" />
                        {sendingBulk
                          ? 'Sending Bulk SMS...'
                          : `Send Bulk SMS (${poolAnalysis.selectedRecipients.length})`}
                      </button>
                    )}
                  </div>
                </div>
              </div>
            </div>

            {/* Right Column: Recipient Verification List */}
            <div className="rounded-xl border border-border bg-card p-4 flex flex-col gap-3 lg:col-span-5 max-h-[650px]">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm font-semibold">Recipient List</h2>
                  <p className="text-[11px] text-muted-foreground tabular-nums">
                    {poolAnalysis.selectedRecipients.length} of {poolAnalysis.validRecipients.length} selected
                    {audiences.includes('customers') && customerPeriod !== 'all'
                      ? ` · Customers: ${activePeriodMeta?.label}`
                      : ''}
                  </p>
                </div>
                <div className="flex items-center gap-2 text-[11px]">
                  <button
                    type="button"
                    onClick={() => setVisibleSelection(true)}
                    className="font-medium text-primary hover:underline cursor-pointer"
                  >
                    Select all
                  </button>
                  <button
                    type="button"
                    onClick={() => setVisibleSelection(false)}
                    className="font-medium text-muted-foreground hover:text-foreground cursor-pointer"
                  >
                    Unselect all
                  </button>
                </div>
              </div>

              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
                <input
                  value={recipientSearch}
                  onChange={(e) => setRecipientSearch(e.target.value)}
                  placeholder="Filter recipients by name or phone..."
                  className="h-9 w-full rounded-md border border-input bg-background pl-8 pr-3 text-xs"
                />
              </div>

              <div className="min-h-0 flex-1 overflow-y-auto divide-y divide-border rounded-lg border border-border">
                {filteredRecipients.length === 0 ? (
                  <div className="p-6 text-center text-xs text-muted-foreground">
                    {audiences.length === 0
                      ? 'Select Customers, Debtors, Suppliers, or Employees to load recipients.'
                      : 'No matching recipients with valid phone numbers for this filter.'}
                  </div>
                ) : (
                  filteredRecipients.map((r) => {
                    const checked = !excludedKeys[r.key];
                    return (
                      <label
                        key={r.key}
                        className="flex items-center justify-between gap-3 px-3 py-2 text-xs hover:bg-muted/30 cursor-pointer"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleRecipient(r.key)}
                            className="size-3.5 shrink-0 accent-primary"
                          />
                          <div className="min-w-0">
                            <div className="font-medium text-foreground truncate">{r.name}</div>
                            <div className="text-[11px] text-muted-foreground truncate">
                              {r.subtitle}
                              {scope === 'all_businesses' && r.businessName ? ` · ${r.businessName}` : ''}
                            </div>
                          </div>
                        </div>
                        <span className="shrink-0 font-mono text-[11px] text-muted-foreground tabular-nums">
                          {r.rawPhone}
                        </span>
                      </label>
                    );
                  })
                )}
              </div>
            </div>
          </div>

          {/* Dedicated Unsent Messages & WhatsApp Bulk Dispatch Panel */}
          {activeUnsentCampaign && activeUnsentRecipients.length > 0 && (
            <div
              className={`rounded-xl border overflow-hidden ${
                activeUnsentCampaign.channel === 'whatsapp'
                  ? 'border-emerald-500/40 bg-emerald-500/5'
                  : 'border-amber-500/40 bg-amber-500/5'
              }`}
            >
              <div className="border-b border-border/70 px-4 py-3 flex flex-wrap items-start justify-between gap-3">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    {activeUnsentCampaign.channel === 'whatsapp' ? (
                      <MessageCircle className="size-4 text-emerald-600 dark:text-emerald-300 shrink-0" />
                    ) : (
                      <AlertTriangle className="size-4 text-amber-600 dark:text-amber-300 shrink-0" />
                    )}
                    <h2 className="text-sm font-semibold text-foreground">
                      {activeUnsentCampaign.channel === 'whatsapp'
                        ? activeUnsentCampaign.dispatchMode === 'cloud_api' ||
                          activeUnsentCampaign.dispatchMode === 'web_qr'
                          ? `WhatsApp Unsent Messages — ${activeUnsentRecipients.length} Customer(s) Did Not Receive Message`
                          : `Linked WhatsApp Broadcast Queue${activeUnsentCampaign.linkedBroadcastName ? `: ${activeUnsentCampaign.linkedBroadcastName}` : ''} — ${activeUnsentRecipients.length} Pending`
                        : `Unsent Messages — ${activeUnsentRecipients.length} Customer(s) Did Not Receive Message`}
                    </h2>
                    <span className="rounded border border-border bg-background px-2 py-0.5 text-[10px] font-medium text-muted-foreground tabular-nums">
                      {activeUnsentCampaign.sentCount}/{activeUnsentCampaign.totalTargets} sent ·{' '}
                      {formatDateTime(activeUnsentCampaign.createdAt)}
                    </span>
                  </div>
                  <p className="text-[11px] text-muted-foreground">
                    {activeUnsentCampaign.channel === 'whatsapp'
                      ? activeUnsentCampaign.dispatchMode === 'cloud_api' ||
                        activeUnsentCampaign.dispatchMode === 'web_qr'
                        ? 'Resend failed WhatsApp messages in 1 click, send individually via WhatsApp chat, or fall back to SMS.'
                        : 'Copy your message to paste into your linked WhatsApp Broadcast List, download contacts (.vcf), or send to each customer below.'
                      : 'Resend failed SMS messages below or follow up via WhatsApp. Delivered customers are skipped automatically.'}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setWaSenderSkippedKeys({});
                      setWaSenderRecipientKey(activeUnsentRecipients[0]?.key || null);
                      setWaSenderCampaignId(activeUnsentCampaign.id);
                    }}
                    className="inline-flex h-8 items-center gap-1.5 rounded-md bg-emerald-600 px-3 text-[11px] font-semibold text-white hover:bg-emerald-700 cursor-pointer"
                  >
                    <MessageCircle className="size-3.5" />
                    Send Individually on WhatsApp ({activeUnsentRecipients.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setExpandedCampaignId(activeUnsentCampaign.id);
                      setCampaignRecipientTab('failed');
                    }}
                    className="inline-flex h-8 items-center gap-1.5 rounded-md border border-border bg-background px-2.5 text-[11px] font-medium text-foreground hover:bg-muted/40 cursor-pointer"
                  >
                    View in Broadcast Log
                  </button>
                  {waAutoReady && (
                    <button
                      type="button"
                      disabled={Boolean(resendingKey) || Boolean(markingWhatsappKey)}
                      onClick={() => void handleResendWhatsappFailed(activeUnsentCampaign.id)}
                      className="inline-flex h-8 items-center gap-1.5 rounded-md bg-emerald-600 px-3 text-[11px] font-semibold text-white hover:bg-emerald-700 disabled:opacity-50 cursor-pointer"
                    >
                      <RotateCcw
                        className={`size-3 ${
                          resendingKey === `wa-campaign:${activeUnsentCampaign.id}` ? 'animate-spin' : ''
                        }`}
                      />
                      {resendingKey === `wa-campaign:${activeUnsentCampaign.id}`
                        ? 'Sending via WhatsApp...'
                        : `Resend All via WhatsApp (${activeUnsentRecipients.length})`}
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={Boolean(resendingKey) || Boolean(markingWhatsappKey) || !smsReady}
                    onClick={() => void handleResendFailed(activeUnsentCampaign.id)}
                    className="inline-flex h-8 items-center gap-1.5 rounded-md bg-destructive px-3 text-[11px] font-semibold text-destructive-foreground hover:opacity-90 disabled:opacity-50 cursor-pointer"
                  >
                    <RotateCcw
                      className={`size-3 ${
                        resendingKey === `campaign:${activeUnsentCampaign.id}` ? 'animate-spin' : ''
                      }`}
                    />
                    {resendingKey === `campaign:${activeUnsentCampaign.id}`
                      ? 'Resending Unsent...'
                      : `Resend All Unsent via SMS (${activeUnsentRecipients.length})`}
                  </button>
                </div>
              </div>

              {activeUnsentCampaign.channel === 'whatsapp' && (
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/60 bg-background/80 px-4 py-2.5 text-[11px]">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold text-foreground">
                      Linked Broadcast Tools:
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        void copyBroadcastText(activeUnsentCampaign.message, 'broadcast message')
                      }
                      className="inline-flex h-7 items-center gap-1 rounded border border-border bg-card px-2.5 font-medium text-foreground hover:bg-muted/40 cursor-pointer"
                    >
                      <Copy className="size-3" />
                      Copy Broadcast Message
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        handleExportVcf(
                          activeUnsentRecipients.map((r) => ({
                            name: r.name,
                            phone: r.phone,
                            note: `${targetBusiness?.name || "G'GAP"} · ${r.group}`,
                          })),
                          activeUnsentCampaign.linkedBroadcastName || 'unsent-customers'
                        )
                      }
                      className="inline-flex h-7 items-center gap-1 rounded border border-border bg-card px-2.5 font-medium text-foreground hover:bg-muted/40 cursor-pointer"
                    >
                      <Download className="size-3" />
                      Download Unsent Contacts (.vcf)
                    </button>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {safeExternalUrl(activeUnsentCampaign.linkedBroadcastUrl) ? (
                      <a
                        href={safeExternalUrl(activeUnsentCampaign.linkedBroadcastUrl)!}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex h-7 items-center gap-1.5 rounded bg-emerald-600 px-3 font-semibold text-white hover:bg-emerald-700"
                      >
                        <Link2 className="size-3" />
                        Open Linked WhatsApp Broadcast
                        <ExternalLink className="size-2.5 opacity-80" />
                      </a>
                    ) : (
                      <a
                        href="https://web.whatsapp.com"
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex h-7 items-center gap-1.5 rounded border border-emerald-600/40 bg-emerald-500/10 px-3 font-semibold text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/20"
                      >
                        <MessageCircle className="size-3" />
                        Open WhatsApp Web
                        <ExternalLink className="size-2.5 opacity-80" />
                      </a>
                    )}
                  </div>
                </div>
              )}

              {campaignsWithUnsent.length > 1 && (
                <div className="flex flex-wrap items-center gap-1.5 border-b border-border/60 bg-background/60 px-4 py-2 text-[11px]">
                  <span className="font-medium text-muted-foreground mr-1">
                    Broadcasts with unsent messages:
                  </span>
                  {campaignsWithUnsent.slice(0, 8).map((c) => {
                    const selected = c.id === activeUnsentCampaign.id;
                    return (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() => setUnsentCampaignId(c.id)}
                        className={`inline-flex items-center gap-1.5 rounded border px-2 py-1 text-[11px] font-medium cursor-pointer ${
                          selected
                            ? 'border-primary bg-primary text-primary-foreground'
                            : 'border-border bg-background text-foreground hover:bg-muted/40'
                        }`}
                      >
                        <span>{c.channel === 'whatsapp' ? 'WhatsApp' : 'SMS'}</span>
                        <span>· {formatDateTime(c.createdAt)}</span>
                        <span
                          className={`rounded px-1 text-[10px] tabular-nums ${
                            selected ? 'bg-primary-foreground/20 text-primary-foreground' : 'bg-destructive/10 text-destructive'
                          }`}
                        >
                          {c.failedCount} unsent
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}

              <div className="max-h-80 overflow-y-auto divide-y divide-border bg-background">
                {activeUnsentRecipients.map((r) => {
                  const itemKey = `${activeUnsentCampaign.id}:${r.key}`;
                  const isRetryingOne = resendingKey === itemKey;
                  const isRetryingWaOne = resendingKey === `wa:${itemKey}`;
                  const isMarkingWa = markingWhatsappKey === itemKey;
                  const waHref = whatsappUrl(r.phone, r.renderedMessage);
                  return (
                    <div
                      key={r.key}
                      className="flex flex-col gap-2 px-4 py-3 text-xs hover:bg-muted/20"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2 min-w-0">
                          <span className="font-semibold text-foreground">{r.name}</span>
                          <span className="font-mono text-[11px] text-muted-foreground tabular-nums">
                            {r.phone}
                          </span>
                          <span className="rounded bg-muted px-1.5 py-0.5 text-[10px] capitalize text-muted-foreground">
                            {r.group}
                          </span>
                          <span className="inline-flex items-center gap-1 rounded border border-destructive/30 bg-destructive/10 px-1.5 py-0.5 text-[10px] font-semibold text-destructive">
                            <XCircle className="size-2.5" />
                            {activeUnsentCampaign.channel === 'whatsapp' &&
                            activeUnsentCampaign.dispatchMode !== 'cloud_api'
                              ? 'Pending WhatsApp'
                              : `Unsent${r.retryCount ? ` (${r.retryCount}x retried)` : ''}`}
                          </span>
                          {r.detail && (
                            <span className="text-[11px] text-muted-foreground">· {r.detail}</span>
                          )}
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            onClick={() =>
                              void copyBroadcastText(r.renderedMessage, `message for ${r.name}`)
                            }
                            className="inline-flex h-7 items-center gap-1 rounded border border-border bg-card px-2.5 text-[11px] font-medium text-foreground hover:bg-muted/40 cursor-pointer"
                          >
                            <Copy className="size-3" />
                            Copy
                          </button>
                          <button
                            type="button"
                            disabled={Boolean(resendingKey) || Boolean(markingWhatsappKey) || !smsReady}
                            onClick={() => void handleResendFailed(activeUnsentCampaign.id, [r.key])}
                            className="inline-flex h-7 items-center gap-1 rounded border border-primary/40 bg-primary/10 px-2.5 text-[11px] font-semibold text-primary hover:bg-primary/20 disabled:opacity-50 cursor-pointer"
                          >
                            <RotateCcw className={`size-3 ${isRetryingOne ? 'animate-spin' : ''}`} />
                            {isRetryingOne ? 'Sending SMS...' : 'Resend SMS'}
                          </button>
                          {waAutoReady && (
                            <button
                              type="button"
                              disabled={Boolean(resendingKey) || Boolean(markingWhatsappKey)}
                              onClick={() =>
                                void handleResendWhatsappFailed(activeUnsentCampaign.id, [r.key])
                              }
                              className="inline-flex h-7 items-center gap-1 rounded border border-emerald-600/40 bg-emerald-500/10 px-2.5 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/20 disabled:opacity-50 cursor-pointer"
                            >
                              <RotateCcw className={`size-3 ${isRetryingWaOne ? 'animate-spin' : ''}`} />
                              {isRetryingWaOne ? 'Sending...' : 'Resend WA'}
                            </button>
                          )}
                          {waHref && (
                            <a
                              href={waHref}
                              target="_blank"
                              rel="noopener noreferrer"
                              onClick={() => {
                                if (!isMarkingWa) {
                                  void handleMarkWhatsappSent(activeUnsentCampaign.id, [r.key]);
                                }
                              }}
                              className="inline-flex h-7 items-center gap-1.5 rounded bg-emerald-600 px-2.5 text-[11px] font-semibold text-white hover:bg-emerald-700 transition-colors"
                            >
                              <MessageCircle className="size-3" />
                              {isMarkingWa ? 'Updating...' : 'Send on WhatsApp'}
                              <ExternalLink className="size-2.5 opacity-80" />
                            </a>
                          )}
                        </div>
                      </div>

                      <p className="rounded bg-muted/30 px-2.5 py-1.5 font-mono text-[11px] text-muted-foreground whitespace-pre-wrap break-words">
                        {r.renderedMessage}
                      </p>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Recent Bulk SMS & WhatsApp Broadcasts */}
          <div className="rounded-xl border border-border bg-card overflow-hidden">
            <div className="border-b border-border px-4 py-3 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-semibold">Recent Bulk Broadcasts</h2>
                <p className="text-[11px] text-muted-foreground">
                  Click the dropdown arrow on any SMS or WhatsApp broadcast to review messages, copy text, or resend unsent customers via SMS or WhatsApp.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                {(
                  [
                    { key: 'all' as const, label: 'All', count: campaignStats.all },
                    { key: 'this_week' as const, label: 'This Week', count: campaignStats.thisWeek },
                    { key: 'unsent' as const, label: 'Has Unsent', count: campaignStats.unsent },
                  ] as const
                ).map((f) => {
                  const active = campaignFilter === f.key;
                  return (
                    <button
                      key={f.key}
                      type="button"
                      onClick={() => setCampaignFilter(f.key)}
                      className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-[11px] font-medium cursor-pointer transition-colors ${
                        active
                          ? 'border-primary bg-primary text-primary-foreground'
                          : 'border-border bg-background text-foreground hover:bg-muted/40'
                      }`}
                    >
                      <span>{f.label}</span>
                      <span
                        className={`rounded px-1 text-[10px] tabular-nums ${
                          active ? 'bg-primary-foreground/20 text-primary-foreground' : 'bg-muted text-muted-foreground'
                        }`}
                      >
                        {f.count}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
            {campaigns.length === 0 ? (
              <div className="p-6 text-center text-xs text-muted-foreground">
                No bulk broadcasts sent yet. Sent SMS and WhatsApp campaigns appear here with delivery counts.
              </div>
            ) : filteredCampaigns.length === 0 ? (
              <div className="p-6 text-center text-xs text-muted-foreground">
                No bulk broadcasts match the selected filter.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="border-b border-border bg-muted/40 text-left text-[11px] uppercase tracking-wider text-muted-foreground">
                      <th className="w-10 px-3 py-2.5" aria-label="Expand" />
                      <th className="px-4 py-2.5">Date</th>
                      <th className="px-4 py-2.5">Audiences</th>
                      <th className="px-4 py-2.5">Channel / Sender</th>
                      <th className="px-4 py-2.5">Message</th>
                      <th className="px-4 py-2.5 text-right">Delivered</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {filteredCampaigns.slice(0, 20).map((c) => {
                      const periodBadge = c.customerPeriod && c.customerPeriod !== 'all'
                        ? BULK_SMS_CUSTOMER_PERIODS.find((p) => p.key === c.customerPeriod)?.label || c.customerPeriod
                        : '';
                      const isExpanded = expandedCampaignId === c.id;
                      const recipientList = c.recipients || [];
                      const failedRecipients = recipientList.filter((r) => r.status === 'failed');
                      const sentRecipients = recipientList.filter((r) => r.status === 'sent');
                      const visibleRecipients =
                        campaignRecipientTab === 'failed'
                          ? failedRecipients
                          : campaignRecipientTab === 'sent'
                            ? sentRecipients
                            : recipientList;
                      const isRetryingCampaign = resendingKey === `campaign:${c.id}`;
                      const isWhatsappCampaign = c.channel === 'whatsapp' || c.provider === 'whatsapp';

                      return (
                        <React.Fragment key={c.id}>
                          <tr
                            onClick={() => toggleExpandCampaign(c)}
                            className={`cursor-pointer transition-colors ${
                              isExpanded ? 'bg-primary/5' : 'hover:bg-muted/20'
                            }`}
                          >
                            <td className="px-3 py-2.5 text-center align-middle">
                              <button
                                type="button"
                                aria-expanded={isExpanded}
                                aria-label={isExpanded ? 'Collapse broadcast review' : 'Expand broadcast review'}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  toggleExpandCampaign(c);
                                }}
                                className="inline-flex size-6 items-center justify-center rounded border border-border bg-background text-muted-foreground hover:text-foreground hover:bg-muted/40 cursor-pointer"
                              >
                                {isExpanded ? (
                                  <ChevronDown className="size-3.5" />
                                ) : (
                                  <ChevronRight className="size-3.5" />
                                )}
                              </button>
                            </td>
                            <td className="px-4 py-2.5 whitespace-nowrap text-muted-foreground tabular-nums">
                              {formatDateTime(c.createdAt)}
                            </td>
                            <td className="px-4 py-2.5 capitalize whitespace-nowrap">
                              <span className="font-medium text-foreground">{c.audiences.join(', ')}</span>
                              {periodBadge && (
                                <span className="block text-[11px] text-primary normal-case">
                                  Customers: {periodBadge}
                                </span>
                              )}
                              <span className="block text-[11px] text-muted-foreground">
                                {c.scope === 'all_businesses' ? 'All businesses' : bizNameMap.get(c.businessId) || 'Business'}
                              </span>
                            </td>
                            <td className="px-4 py-2.5 whitespace-nowrap">
                              {isWhatsappCampaign ? (
                                <span className="inline-flex items-center gap-1 rounded border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">
                                  <MessageCircle className="size-3" />
                                  WhatsApp
                                </span>
                              ) : (
                                <span className="font-mono text-foreground">{c.senderId}</span>
                              )}
                            </td>
                            <td className="px-4 py-2.5 max-w-md">
                              <p className="line-clamp-2 text-muted-foreground">{c.message}</p>
                            </td>
                            <td className="px-4 py-2.5 text-right tabular-nums whitespace-nowrap">
                              <span className="font-semibold text-foreground">
                                {c.sentCount}/{c.totalTargets}
                              </span>
                              {c.failedCount > 0 && (
                                <span className="block text-[11px] font-medium text-destructive">
                                  {c.failedCount} unsent
                                </span>
                              )}
                            </td>
                          </tr>

                          {isExpanded && (
                            <tr className="bg-muted/15">
                              <td colSpan={6} className="px-4 py-4">
                                <div className="space-y-4">
                                  {/* Full Broadcast Message Review & Copy */}
                                  <div className="rounded-lg border border-border bg-background p-3.5 space-y-2.5">
                                    <div className="flex flex-wrap items-center justify-between gap-2">
                                      <div className="flex flex-wrap items-center gap-2 text-[11px] text-muted-foreground">
                                        <span className="font-semibold text-foreground">Broadcast Message</span>
                                        <span>· Sent by {c.sentBy}</span>
                                        <span>· Channel: <strong className="uppercase text-foreground">{c.provider}</strong></span>
                                        {c.skippedNoPhone > 0 && <span>· {c.skippedNoPhone} missing phone</span>}
                                        {c.skippedDuplicate > 0 && <span>· {c.skippedDuplicate} duplicate merged</span>}
                                        {c.lastResentAt && (
                                          <span>
                                            · Last updated {formatDateTime(c.lastResentAt)}
                                            {c.resentBy ? ` by ${c.resentBy}` : ''}
                                          </span>
                                        )}
                                      </div>

                                      <div className="flex flex-wrap items-center gap-2">
                                        <button
                                          type="button"
                                          onClick={() => void copyBroadcastText(c.message, 'broadcast message')}
                                          className="inline-flex h-7 items-center gap-1.5 rounded border border-border bg-card px-2.5 text-[11px] font-medium text-foreground hover:bg-muted/40 cursor-pointer"
                                        >
                                          <Copy className="size-3" />
                                          Copy Message
                                        </button>
                                        <button
                                          type="button"
                                          onClick={() =>
                                            loadCampaignToComposer(
                                              c,
                                              c.failedCount > 0 && recipientList.length > 0
                                            )
                                          }
                                          className="inline-flex h-7 items-center gap-1.5 rounded border border-border bg-card px-2.5 text-[11px] font-medium text-foreground hover:bg-muted/40 cursor-pointer"
                                        >
                                          <FilePenLine className="size-3" />
                                          {c.failedCount > 0 && recipientList.length > 0
                                            ? 'Load Unsent to Composer'
                                            : 'Copy to Composer'}
                                        </button>
                                        {c.failedCount > 0 && failedRecipients.length > 0 && (
                                          <>
                                            {waAutoReady && (
                                              <button
                                                type="button"
                                                disabled={Boolean(resendingKey) || Boolean(markingWhatsappKey)}
                                                onClick={() => void handleResendWhatsappFailed(c.id)}
                                                className="inline-flex h-7 items-center gap-1.5 rounded bg-emerald-600 px-2.5 text-[11px] font-semibold text-white hover:bg-emerald-700 disabled:opacity-50 cursor-pointer"
                                              >
                                                <RotateCcw
                                                  className={`size-3 ${
                                                    resendingKey === `wa-campaign:${c.id}` ? 'animate-spin' : ''
                                                  }`}
                                                />
                                                {resendingKey === `wa-campaign:${c.id}`
                                                  ? 'Sending via WhatsApp...'
                                                  : `Resend Unsent via WhatsApp (${failedRecipients.length})`}
                                              </button>
                                            )}
                                            <button
                                              type="button"
                                              onClick={() => {
                                                setWaSenderSkippedKeys({});
                                                setWaSenderRecipientKey(failedRecipients[0]?.key || null);
                                                setWaSenderCampaignId(c.id);
                                              }}
                                              className="inline-flex h-7 items-center gap-1.5 rounded border border-emerald-600/40 bg-emerald-500/10 px-2.5 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/20 cursor-pointer"
                                            >
                                              <MessageCircle className="size-3" />
                                              Send Individually on WhatsApp ({failedRecipients.length})
                                            </button>
                                            <button
                                              type="button"
                                              disabled={Boolean(resendingKey) || Boolean(markingWhatsappKey) || !smsReady}
                                              onClick={() => void handleResendFailed(c.id)}
                                              className="inline-flex h-7 items-center gap-1.5 rounded bg-destructive px-2.5 text-[11px] font-semibold text-destructive-foreground hover:opacity-90 disabled:opacity-50 cursor-pointer"
                                            >
                                              <RotateCcw className={`size-3 ${isRetryingCampaign ? 'animate-spin' : ''}`} />
                                              {isRetryingCampaign
                                                ? 'Resending Unsent...'
                                                : `Resend Unsent via SMS (${failedRecipients.length})`}
                                            </button>
                                          </>
                                        )}
                                      </div>
                                    </div>

                                    <p className="rounded border border-border bg-muted/30 p-3 font-mono text-[11px] leading-relaxed text-foreground whitespace-pre-wrap break-words">
                                      {c.message}
                                    </p>

                                    {failedRecipients.length > 0 && (
                                      <div className="rounded border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-[11px] text-amber-900 dark:text-amber-200">
                                        Resending will only message the <strong>{failedRecipients.length}</strong> recipient(s) marked <strong>Unsent</strong> (via SMS or WhatsApp).
                                        {sentRecipients.length > 0
                                          ? ` ${sentRecipients.length} customer(s) whose messages already went through will not be sent again.`
                                          : ''}
                                      </div>
                                    )}

                                    {c.sampleErrors && c.sampleErrors.length > 0 && (
                                      <div className="rounded border border-destructive/30 bg-destructive/5 px-3 py-2 text-[11px] text-destructive">
                                        <strong>Gateway error:</strong> {c.sampleErrors.join(' · ')}
                                      </div>
                                    )}
                                  </div>

                                  {/* Per-Recipient Delivery Review & Retry */}
                                  {recipientList.length === 0 ? (
                                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-background px-3.5 py-3 text-xs text-muted-foreground">
                                      <span>
                                        Per-recipient delivery breakdown is recorded on new broadcasts. Use <strong>Copy Message</strong> or <strong>Copy to Composer</strong> above to reuse this broadcast.
                                      </span>
                                      {c.failedCount > 0 && (
                                        <button
                                          type="button"
                                          onClick={() => loadCampaignToComposer(c)}
                                          className="inline-flex h-7 items-center gap-1.5 rounded bg-primary px-2.5 text-[11px] font-semibold text-primary-foreground hover:opacity-90 cursor-pointer"
                                        >
                                          <RotateCcw className="size-3" />
                                          Load into Composer to Resend
                                        </button>
                                      )}
                                    </div>
                                  ) : (
                                    <div className="rounded-lg border border-border bg-background overflow-hidden">
                                      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border bg-muted/30 px-3 py-2">
                                        <div className="flex flex-wrap items-center gap-1.5">
                                          {(
                                            [
                                              { key: 'all' as const, label: 'All Recipients', count: recipientList.length },
                                              { key: 'failed' as const, label: 'Unsent', count: failedRecipients.length },
                                              { key: 'sent' as const, label: 'Delivered (Sent)', count: sentRecipients.length },
                                            ] as const
                                          ).map((t) => {
                                            const active = campaignRecipientTab === t.key;
                                            return (
                                              <button
                                                key={t.key}
                                                type="button"
                                                onClick={() => setCampaignRecipientTab(t.key)}
                                                className={`inline-flex items-center gap-1.5 rounded border px-2 py-1 text-[11px] font-medium cursor-pointer ${
                                                  active
                                                    ? 'border-primary bg-primary text-primary-foreground'
                                                    : 'border-border bg-background text-foreground hover:bg-muted/40'
                                                }`}
                                              >
                                                <span>{t.label}</span>
                                                <span
                                                  className={`rounded px-1 text-[10px] tabular-nums ${
                                                    active ? 'bg-primary-foreground/20 text-primary-foreground' : 'bg-muted text-muted-foreground'
                                                  }`}
                                                >
                                                  {t.count}
                                                </span>
                                              </button>
                                            );
                                          })}
                                        </div>
                                        <span className="text-[11px] text-muted-foreground">
                                          Showing {visibleRecipients.length} of {recipientList.length}
                                        </span>
                                      </div>

                                      {visibleRecipients.length === 0 ? (
                                        <div className="p-4 text-center text-xs text-muted-foreground">
                                          No recipients in this filter.
                                        </div>
                                      ) : (
                                        <div className="max-h-72 overflow-y-auto divide-y divide-border">
                                          {visibleRecipients.map((r) => {
                                            const itemKey = `${c.id}:${r.key}`;
                                            const isRetryingOne = resendingKey === itemKey;
                                            const isMarkingWa = markingWhatsappKey === itemKey;
                                            const waHref = whatsappUrl(r.phone, r.renderedMessage);
                                            return (
                                              <div
                                                key={r.key}
                                                className="flex flex-col gap-2 px-3.5 py-2.5 text-xs hover:bg-muted/20"
                                              >
                                                <div className="flex flex-wrap items-center justify-between gap-2">
                                                  <div className="flex flex-wrap items-center gap-2 min-w-0">
                                                    <span className="font-semibold text-foreground">{r.name}</span>
                                                    <span className="font-mono text-[11px] text-muted-foreground tabular-nums">
                                                      {r.phone}
                                                    </span>
                                                    <span className="rounded bg-muted px-1.5 py-0.5 text-[10px] capitalize text-muted-foreground">
                                                      {r.group}
                                                    </span>
                                                    {r.status === 'sent' ? (
                                                      <span className="inline-flex items-center gap-1 rounded border border-emerald-500/30 bg-emerald-500/10 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-700 dark:text-emerald-300">
                                                        <CheckCircle2 className="size-2.5" />
                                                        Delivered via {r.sentVia === 'whatsapp' ? 'WhatsApp' : 'SMS'} (Will Not Resend)
                                                      </span>
                                                    ) : (
                                                      <span className="inline-flex items-center gap-1 rounded border border-destructive/30 bg-destructive/10 px-1.5 py-0.5 text-[10px] font-semibold text-destructive">
                                                        <XCircle className="size-2.5" />
                                                        Unsent{r.retryCount ? ` (${r.retryCount}x retried)` : ''}
                                                      </span>
                                                    )}
                                                  </div>

                                                  <div className="flex flex-wrap items-center gap-2">
                                                    <button
                                                      type="button"
                                                      onClick={() =>
                                                        void copyBroadcastText(
                                                          r.renderedMessage,
                                                          `message for ${r.name}`
                                                        )
                                                      }
                                                      className="inline-flex h-6 items-center gap-1 rounded border border-border bg-background px-2 text-[11px] font-medium text-foreground hover:bg-muted/40 cursor-pointer"
                                                    >
                                                      <Copy className="size-2.5" />
                                                      Copy
                                                    </button>
                                                    {r.status === 'failed' && (
                                                      <>
                                                        <button
                                                          type="button"
                                                          disabled={Boolean(resendingKey) || Boolean(markingWhatsappKey) || !smsReady}
                                                          onClick={() =>
                                                            void handleResendFailed(c.id, [r.key])
                                                          }
                                                          className="inline-flex h-6 items-center gap-1 rounded bg-primary px-2 text-[11px] font-semibold text-primary-foreground hover:opacity-90 disabled:opacity-50 cursor-pointer"
                                                        >
                                                          <RotateCcw
                                                            className={`size-2.5 ${isRetryingOne ? 'animate-spin' : ''}`}
                                                          />
                                                          {isRetryingOne ? 'Sending...' : 'Resend SMS'}
                                                        </button>
                                                        {waAutoReady && (
                                                          <button
                                                            type="button"
                                                            disabled={Boolean(resendingKey) || Boolean(markingWhatsappKey)}
                                                            onClick={() =>
                                                              void handleResendWhatsappFailed(c.id, [r.key])
                                                            }
                                                            className="inline-flex h-6 items-center gap-1 rounded border border-emerald-600/40 bg-emerald-500/10 px-2 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/20 disabled:opacity-50 cursor-pointer"
                                                          >
                                                            <RotateCcw
                                                              className={`size-2.5 ${
                                                                resendingKey === `wa:${itemKey}` ? 'animate-spin' : ''
                                                              }`}
                                                            />
                                                            {resendingKey === `wa:${itemKey}` ? 'Sending...' : 'Resend WA'}
                                                          </button>
                                                        )}
                                                        {waHref && (
                                                          <a
                                                            href={waHref}
                                                            target="_blank"
                                                            rel="noopener noreferrer"
                                                            onClick={() => {
                                                              if (!isMarkingWa) {
                                                                void handleMarkWhatsappSent(c.id, [r.key]);
                                                              }
                                                            }}
                                                            className="inline-flex h-6 items-center gap-1 rounded bg-emerald-600 px-2 text-[11px] font-semibold text-white hover:bg-emerald-700 transition-colors"
                                                          >
                                                            <MessageCircle className="size-2.5" />
                                                            {isMarkingWa ? 'Updating...' : 'Send on WhatsApp'}
                                                            <ExternalLink className="size-2.5 opacity-80" />
                                                          </a>
                                                        )}
                                                      </>
                                                    )}
                                                  </div>
                                                </div>

                                                <p className="rounded bg-muted/30 px-2.5 py-1.5 font-mono text-[11px] text-muted-foreground whitespace-pre-wrap break-words">
                                                  {r.renderedMessage}
                                                </p>

                                                {r.status === 'failed' && r.detail && (
                                                  <div className="text-[11px] text-destructive">
                                                    Reason: {r.detail}
                                                  </div>
                                                )}
                                              </div>
                                            );
                                          })}
                                        </div>
                                      )}
                                    </div>
                                  )}
                                </div>
                              </td>
                            </tr>
                          )}
                        </React.Fragment>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          <ConfirmDialog
            open={confirmOpen}
            title={
              broadcastChannel === 'whatsapp'
                ? `Send Bulk WhatsApp to ${poolAnalysis.selectedRecipients.length} recipient(s)?`
                : `Send Bulk SMS to ${poolAnalysis.selectedRecipients.length} recipient(s)?`
            }
            message={
              broadcastChannel === 'whatsapp'
                ? `Sending via linked WhatsApp Cloud API for ${targetBusiness?.name}${waTemplateName.trim() ? ` (template: ${waTemplateName.trim()})` : ''}: ${poolAnalysis.selectedByGroup.customers} customer(s)${audiences.includes('customers') && customerPeriod !== 'all' ? ` (${activePeriodMeta?.label})` : ''}, ${poolAnalysis.selectedByGroup.debtors} debtor(s), ${poolAnalysis.selectedByGroup.suppliers} supplier(s), and ${poolAnalysis.selectedByGroup.employees} employee(s).`
                : `Sending via ${targetBusiness?.name} (${smsCfg?.senderId || 'GGAP'}): ${poolAnalysis.selectedByGroup.customers} customer(s)${audiences.includes('customers') && customerPeriod !== 'all' ? ` (${activePeriodMeta?.label})` : ''}, ${poolAnalysis.selectedByGroup.debtors} debtor(s), ${poolAnalysis.selectedByGroup.suppliers} supplier(s), and ${poolAnalysis.selectedByGroup.employees} employee(s). Duplicate phone numbers and contacts missing valid phones are excluded automatically.`
            }
            confirmLabel={broadcastChannel === 'whatsapp' ? 'Send Bulk WhatsApp Now' : 'Send Bulk SMS Now'}
            busy={sendingBulk}
            onConfirm={() =>
              void (broadcastChannel === 'whatsapp' ? executeWhatsappBulkStart() : executeBulkSend())
            }
            onCancel={() => !sendingBulk && setConfirmOpen(false)}
          />

          {/* Guided Individual WhatsApp Bulk Sender Modal */}
          {activeWaSenderCampaign && (() => {
            const allList = activeWaSenderCampaign.recipients || [];
            const pendingList = allList.filter((r) => r.status !== 'sent');
            const sentTotal = allList.length - pendingList.length;
            const currentRecipient =
              pendingList.find((r) => r.key === waSenderRecipientKey) ||
              pendingList.find((r) => !waSenderSkippedKeys[r.key]) ||
              pendingList[0] ||
              null;
            const currentIdx = currentRecipient
              ? allList.findIndex((r) => r.key === currentRecipient.key)
              : -1;
            const currentWaHref = currentRecipient
              ? whatsappUrl(currentRecipient.phone, currentRecipient.renderedMessage)
              : null;
            const linkedUrlHref = safeExternalUrl(activeWaSenderCampaign.linkedBroadcastUrl);
            const progressPct =
              allList.length > 0 ? Math.round((sentTotal / allList.length) * 100) : 0;

            const advanceToNextAfter = (excludeKey: string, skippedMap = waSenderSkippedKeys) => {
              const nextPending =
                pendingList.find((r) => r.key !== excludeKey && !skippedMap[r.key]) ||
                pendingList.find((r) => r.key !== excludeKey) ||
                null;
              setWaSenderRecipientKey(nextPending ? nextPending.key : null);
            };

            return (
              <div
                className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
                role="dialog"
                aria-modal="true"
                aria-labelledby="wa-individual-sender-title"
              >
                <div className="flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-border bg-card shadow-2xl">
                  <div className="flex items-start justify-between gap-3 border-b border-border bg-emerald-500/10 px-5 py-4">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <MessageCircle className="size-4 text-emerald-600 dark:text-emerald-300" />
                        <h3
                          id="wa-individual-sender-title"
                          className="text-sm font-semibold text-foreground"
                        >
                          Send Bulk WhatsApp Individually
                        </h3>
                        {activeWaSenderCampaign.linkedBroadcastName && (
                          <span className="rounded bg-emerald-600/15 px-2 py-0.5 text-[10px] font-semibold text-emerald-700 dark:text-emerald-300">
                            Group: {activeWaSenderCampaign.linkedBroadcastName}
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] text-muted-foreground">
                        Each click opens that customer&apos;s private WhatsApp chat with their personalized message, marks them Sent, and moves to the next contact.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setWaSenderCampaignId(null)}
                      aria-label="Close WhatsApp sender"
                      className="rounded-md p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground cursor-pointer"
                    >
                      <X className="size-4" />
                    </button>
                  </div>

                  {/* Progress Bar */}
                  <div className="border-b border-border bg-muted/20 px-5 py-2.5 space-y-1.5">
                    <div className="flex items-center justify-between text-xs tabular-nums">
                      <span className="font-medium text-foreground">
                        {sentTotal} of {allList.length} sent ({pendingList.length} remaining)
                      </span>
                      <span className="font-semibold text-emerald-600 dark:text-emerald-300">
                        {progressPct}%
                      </span>
                    </div>
                    <div className="h-2 w-full overflow-hidden rounded-full bg-muted">
                      <div
                        className="h-full bg-emerald-600 transition-all duration-300"
                        style={{ width: `${progressPct}%` }}
                      />
                    </div>
                  </div>

                  <div className="min-h-0 flex-1 overflow-y-auto p-5 space-y-4">
                    {currentRecipient ? (
                      <div className="rounded-xl border-2 border-emerald-500/40 bg-emerald-500/5 p-4 space-y-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="rounded bg-emerald-600 px-2 py-0.5 text-[10px] font-bold text-white tabular-nums">
                              Customer #{currentIdx + 1} of {allList.length}
                            </span>
                            <span className="text-sm font-semibold text-foreground">
                              {currentRecipient.name}
                            </span>
                            <span className="font-mono text-xs text-muted-foreground tabular-nums">
                              {currentRecipient.phone}
                            </span>
                            <span className="rounded bg-muted px-1.5 py-0.5 text-[10px] capitalize text-muted-foreground">
                              {currentRecipient.group}
                            </span>
                          </div>
                        </div>

                        <p className="rounded-lg border border-border bg-background p-3 font-mono text-xs leading-relaxed text-foreground whitespace-pre-wrap break-words">
                          {currentRecipient.renderedMessage}
                        </p>

                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-2">
                            {currentWaHref ? (
                              <a
                                href={currentWaHref}
                                target="_blank"
                                rel="noopener noreferrer"
                                onClick={() => {
                                  if (markingWhatsappKey !== `${activeWaSenderCampaign.id}:${currentRecipient.key}`) {
                                    void handleMarkWhatsappSent(activeWaSenderCampaign.id, [
                                      currentRecipient.key,
                                    ]);
                                  }
                                  advanceToNextAfter(currentRecipient.key);
                                }}
                                className="inline-flex h-10 items-center gap-2 rounded-md bg-emerald-600 px-4 text-xs font-semibold text-white hover:bg-emerald-700 shadow-sm transition-colors"
                              >
                                <MessageCircle className="size-4" />
                                Send to {currentRecipient.name} on WhatsApp
                                <ExternalLink className="size-3.5 opacity-85" />
                              </a>
                            ) : (
                              <span className="text-xs text-destructive">
                                Invalid phone number for WhatsApp link.
                              </span>
                            )}
                            <button
                              type="button"
                              onClick={() => {
                                const nextSkipped = {
                                  ...waSenderSkippedKeys,
                                  [currentRecipient.key]: true,
                                };
                                setWaSenderSkippedKeys(nextSkipped);
                                advanceToNextAfter(currentRecipient.key, nextSkipped);
                              }}
                              className="inline-flex h-10 items-center gap-1.5 rounded-md border border-border bg-background px-3 text-xs font-medium text-foreground hover:bg-muted/40 cursor-pointer"
                            >
                              Skip / Keep Unsent
                            </button>
                          </div>

                          <div className="flex flex-wrap items-center gap-2">
                            <button
                              type="button"
                              onClick={() =>
                                void copyBroadcastText(
                                  currentRecipient.renderedMessage,
                                  `message for ${currentRecipient.name}`
                                )
                              }
                              className="inline-flex h-9 items-center gap-1 rounded-md border border-border bg-background px-2.5 text-[11px] font-medium text-foreground hover:bg-muted/40 cursor-pointer"
                            >
                              <Copy className="size-3" />
                              Copy Text
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                handleExportVcf(
                                  allList.map((r) => ({
                                    name: r.name,
                                    phone: r.phone,
                                    note: `${targetBusiness?.name || "G'GAP"} · ${r.group}`,
                                  })),
                                  activeWaSenderCampaign.linkedBroadcastName || 'whatsapp-group'
                                )
                              }
                              className="inline-flex h-9 items-center gap-1 rounded-md border border-border bg-background px-2.5 text-[11px] font-medium text-foreground hover:bg-muted/40 cursor-pointer"
                            >
                              <Download className="size-3" />
                              .vcf Group
                            </button>
                            {linkedUrlHref && (
                              <a
                                href={linkedUrlHref}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex h-9 items-center gap-1 rounded-md border border-emerald-600/40 bg-emerald-500/10 px-2.5 text-[11px] font-medium text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/20"
                              >
                                <Link2 className="size-3" />
                                Group Link
                                <ExternalLink className="size-2.5" />
                              </a>
                            )}
                          </div>
                        </div>
                      </div>
                    ) : (
                      <div className="rounded-xl border border-emerald-500/40 bg-emerald-500/10 p-5 text-center space-y-2">
                        <CheckCircle2 className="mx-auto size-8 text-emerald-600 dark:text-emerald-300" />
                        <div className="text-sm font-semibold text-foreground">
                          All {allList.length} WhatsApp messages sent individually!
                        </div>
                        <p className="text-xs text-muted-foreground">
                          Every contact in this group has been marked as Delivered via WhatsApp.
                        </p>
                      </div>
                    )}

                    {/* Full Batch Queue */}
                    <div className="rounded-lg border border-border overflow-hidden">
                      <div className="border-b border-border bg-muted/30 px-3 py-2 text-[11px] font-semibold text-muted-foreground">
                        Group Recipients Queue ({allList.length})
                      </div>
                      <div className="max-h-56 overflow-y-auto divide-y divide-border bg-background">
                        {allList.map((r, idx) => {
                          const isCurrent = currentRecipient?.key === r.key;
                          const isSent = r.status === 'sent';
                          const rowHref = whatsappUrl(r.phone, r.renderedMessage);
                          return (
                            <div
                              key={r.key}
                              className={`flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-xs ${
                                isCurrent ? 'bg-emerald-500/10' : 'hover:bg-muted/20'
                              }`}
                            >
                              <div className="flex flex-wrap items-center gap-2 min-w-0">
                                <span className="w-5 text-[11px] text-muted-foreground tabular-nums">
                                  {idx + 1}.
                                </span>
                                <span className="font-medium text-foreground truncate">
                                  {r.name}
                                </span>
                                <span className="font-mono text-[11px] text-muted-foreground tabular-nums">
                                  {r.phone}
                                </span>
                                {isSent ? (
                                  <span className="inline-flex items-center gap-1 rounded bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-700 dark:text-emerald-300">
                                    <CheckCircle2 className="size-2.5" />
                                    Sent
                                  </span>
                                ) : isCurrent ? (
                                  <span className="rounded bg-emerald-600 px-1.5 py-0.5 text-[10px] font-semibold text-white">
                                    Next
                                  </span>
                                ) : (
                                  <span className="rounded bg-muted px-1.5 py-0.5 text-[10px] text-muted-foreground">
                                    Pending
                                  </span>
                                )}
                              </div>

                              {!isSent && (
                                <div className="flex items-center gap-1.5">
                                  {!isCurrent && (
                                    <button
                                      type="button"
                                      onClick={() => setWaSenderRecipientKey(r.key)}
                                      className="rounded border border-border bg-card px-2 py-0.5 text-[11px] font-medium text-foreground hover:bg-muted/40 cursor-pointer"
                                    >
                                      Focus
                                    </button>
                                  )}
                                  {rowHref && (
                                    <a
                                      href={rowHref}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      onClick={() => {
                                        void handleMarkWhatsappSent(activeWaSenderCampaign.id, [r.key]);
                                        if (isCurrent) advanceToNextAfter(r.key);
                                      }}
                                      className="inline-flex items-center gap-1 rounded bg-emerald-600 px-2 py-0.5 text-[11px] font-semibold text-white hover:bg-emerald-700"
                                    >
                                      Send
                                      <ExternalLink className="size-2.5" />
                                    </a>
                                  )}
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-2 border-t border-border bg-muted/20 px-5 py-3 text-xs">
                    <span className="text-muted-foreground">
                      {pendingList.length > 0
                        ? 'Unsent contacts remain saved in your Unsent Messages panel so you can resume anytime.'
                        : 'Batch complete!'}
                    </span>
                    <button
                      type="button"
                      onClick={() => setWaSenderCampaignId(null)}
                      className="rounded-md bg-primary px-4 py-1.5 font-semibold text-primary-foreground hover:opacity-90 cursor-pointer"
                    >
                      {pendingList.length === 0 ? 'Done' : 'Pause & Close'}
                    </button>
                  </div>
                </div>
              </div>
            );
          })()}
        </div>
      ) : inquiries.length === 0 ? (
        <div className="rounded-xl border border-border bg-card p-10 text-center text-sm text-muted-foreground">
          <MessageSquare className="mx-auto mb-2 size-8 opacity-40" />
          No public enquiries yet. Submissions from the Contact page appear here immediately.
        </div>
      ) : (
        <div className="space-y-4">
          {/* Filter & Search Bar for Website Enquiries */}
          <div className="rounded-xl border border-border bg-card p-3.5 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  { key: 'all' as const, label: 'All Enquiries', count: inquiryStats.total },
                  { key: 'this_week' as const, label: 'This Week', count: inquiryStats.thisWeek },
                  { key: 'whatsapp' as const, label: 'WhatsApp Clients', count: inquiryStats.whatsapp },
                  { key: 'non_whatsapp' as const, label: 'Call / SMS (No WhatsApp)', count: inquiryStats.nonWhatsapp },
                  { key: 'new' as const, label: 'New', count: inquiryStats.pending },
                  { key: 'replied' as const, label: 'Replied', count: inquiryStats.replied },
                ] as const
              ).map((f) => {
                const active = inquiryFilter === f.key;
                return (
                  <button
                    key={f.key}
                    type="button"
                    onClick={() => setInquiryFilter(f.key)}
                    className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-xs font-medium cursor-pointer transition-colors ${
                      active
                        ? 'border-primary bg-primary text-primary-foreground'
                        : 'border-border bg-background text-foreground hover:bg-muted/40'
                    }`}
                  >
                    <span>{f.label}</span>
                    <span
                      className={`rounded px-1.5 py-0.5 text-[10px] tabular-nums ${
                        active ? 'bg-primary-foreground/20 text-primary-foreground' : 'bg-muted text-muted-foreground'
                      }`}
                    >
                      {f.count}
                    </span>
                  </button>
                );
              })}
            </div>
            <div className="relative w-full sm:w-64">
              <Search className="pointer-events-none absolute left-3 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
              <input
                value={inquirySearch}
                onChange={(e) => setInquirySearch(e.target.value)}
                placeholder="Search name, phone, subject..."
                className="h-9 w-full rounded-md border border-input bg-background pl-8 pr-3 text-xs"
              />
            </div>
          </div>

          {filteredInquiries.length === 0 ? (
            <div className="rounded-xl border border-border bg-card p-8 text-center text-xs text-muted-foreground">
              No enquiries match the selected filter.
            </div>
          ) : (
            <div className="space-y-3">
              {filteredInquiries.map((inq) => {
                const cleanDigits = String(inq.phone || '').replace(/[^\d+]/g, '');
                const telHref = cleanDigits.length >= 7 ? `tel:${cleanDigits}` : null;
                const defaultWaText = `Hello ${inq.name}, thank you for contacting ${targetBusiness?.name || "G'GAP"} regarding "${inq.subject || 'your enquiry'}". How may we assist you?`;
                const directWaHref = whatsappUrl(inq.phone, defaultWaText);
                const hasPhone = Boolean(cleanDigits.length >= 7);
                const isNotOnWhatsapp = inq.onWhatsapp === false;
                const canWhatsapp = !isNotOnWhatsapp && Boolean(directWaHref);
                const panel = inquiryAction?.id === inq.id ? inquiryAction : null;
                const busy = inquiryBusyId === inq.id;
                const panelWaHref =
                  panel?.mode === 'whatsapp'
                    ? whatsappUrl(inq.phone, panel.text.trim() || defaultWaText)
                    : null;
                const selectedSmsBiz =
                  activeBusinesses.find((b) => b.id === (panel?.smsBizId || defaultInquirySmsBizId)) ||
                  targetBusiness;
                const selectedSmsReady = Boolean(
                  selectedSmsBiz?.smsSettings?.enabled && selectedSmsBiz?.smsSettings?.hasApiKey
                );

                return (
                  <div
                    key={inq.id}
                    className={`rounded-xl border bg-card p-5 space-y-3 ${
                      isNotOnWhatsapp && inq.status === 'new'
                        ? 'border-amber-500/40'
                        : 'border-border'
                    }`}
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-semibold text-foreground">{inq.name}</span>
                          {inq.status === 'new' ? (
                            <span className="inline-flex items-center rounded border border-amber-500/40 bg-amber-500/10 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-amber-700 dark:text-amber-300">
                              New
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 rounded border border-emerald-500/40 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-emerald-700 dark:text-emerald-300">
                              <CheckCircle2 className="size-3" />
                              Replied{inq.repliedVia ? ` via ${inq.repliedVia}` : ''}
                            </span>
                          )}
                          {hasPhone ? (
                            isNotOnWhatsapp ? (
                              <span className="inline-flex items-center gap-1 rounded border border-amber-500/40 bg-amber-500/10 px-2 py-0.5 text-[10px] font-medium text-amber-800 dark:text-amber-200">
                                <Phone className="size-3" />
                                Not on WhatsApp ·{' '}
                                {inq.preferredChannel === 'sms' ? 'Prefers SMS' : 'Call or SMS'}
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 rounded border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-medium text-emerald-700 dark:text-emerald-300">
                                <MessageCircle className="size-3" />
                                WhatsApp Client
                              </span>
                            )
                          ) : (
                            <span className="inline-flex items-center rounded border border-border bg-muted px-2 py-0.5 text-[10px] font-medium text-muted-foreground">
                              No Phone Number
                            </span>
                          )}
                        </div>

                        <div className="flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
                          {hasPhone && (
                            <span className="inline-flex items-center gap-1.5 font-mono text-foreground">
                              <Phone className="size-3 text-muted-foreground" />
                              {inq.phone}
                              <button
                                type="button"
                                onClick={() => void copyInquiryPhone(inq.phone)}
                                title="Copy phone number"
                                className="text-muted-foreground hover:text-foreground cursor-pointer"
                              >
                                <Copy className="size-3" />
                              </button>
                            </span>
                          )}
                          {inq.email && (
                            <a
                              href={`mailto:${inq.email}?subject=${encodeURIComponent(`Re: ${inq.subject || 'Your enquiry'}`)}`}
                              className="inline-flex items-center gap-1 hover:text-foreground hover:underline"
                            >
                              <Mail className="size-3" />
                              {inq.email}
                            </a>
                          )}
                        </div>
                      </div>

                      <div className="text-right text-xs text-muted-foreground space-y-0.5">
                        <div>{formatDateTime(inq.createdAt)}</div>
                        {inq.repliedAt && (
                          <div className="text-[11px]">
                            Attended {formatDateTime(inq.repliedAt)}
                            {inq.repliedBy ? ` by ${inq.repliedBy}` : ''}
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="space-y-1">
                      <div className="text-sm font-medium text-primary">{inq.subject}</div>
                      <p className="text-sm text-muted-foreground whitespace-pre-wrap">{inq.message}</p>
                    </div>

                    {inq.followUpNotes && (
                      <div className="rounded-lg border border-border bg-muted/30 px-3 py-2 text-xs text-muted-foreground">
                        <strong className="text-foreground">Follow-up note:</strong> {inq.followUpNotes}
                      </div>
                    )}

                    {/* Action Bar */}
                    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3">
                      <div className="flex flex-wrap items-center gap-2">
                        {canWhatsapp && directWaHref && (
                          <>
                            <a
                              href={directWaHref}
                              target="_blank"
                              rel="noopener noreferrer"
                              onClick={() => {
                                if (inq.status === 'new') {
                                  void markInquiryReplied(
                                    inq.id,
                                    'whatsapp',
                                    'Contacted client on WhatsApp',
                                    `Opened WhatsApp chat with ${inq.name} and marked replied.`
                                  );
                                }
                              }}
                              className="inline-flex h-8 items-center gap-1.5 rounded-md bg-emerald-600 px-3 text-xs font-semibold text-white hover:bg-emerald-700 transition-colors"
                            >
                              <MessageCircle className="size-3.5" />
                              Chat on WhatsApp
                              <ExternalLink className="size-3 opacity-80" />
                            </a>
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() =>
                                panel?.mode === 'whatsapp'
                                  ? setInquiryAction(null)
                                  : openInquiryReplyPanel(inq, 'whatsapp')
                              }
                              className="inline-flex h-8 items-center gap-1.5 rounded-md border border-border bg-background px-2.5 text-xs font-medium text-foreground hover:bg-muted/40 cursor-pointer"
                            >
                              <Pencil className="size-3" />
                              Custom WhatsApp Reply
                            </button>
                          </>
                        )}

                        {hasPhone && isNotOnWhatsapp && (
                          <>
                            {telHref && (
                              <a
                                href={telHref}
                                className="inline-flex h-8 items-center gap-1.5 rounded-md bg-primary px-3 text-xs font-semibold text-primary-foreground hover:opacity-90"
                              >
                                <Phone className="size-3.5" />
                                Call {inq.phone}
                              </a>
                            )}
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() =>
                                panel?.mode === 'call'
                                  ? setInquiryAction(null)
                                  : openInquiryReplyPanel(inq, 'call')
                              }
                              className="inline-flex h-8 items-center gap-1.5 rounded-md border border-primary/40 bg-primary/5 px-2.5 text-xs font-semibold text-primary hover:bg-primary/10 cursor-pointer"
                            >
                              <CheckCircle2 className="size-3.5" />
                              Log Call Reply
                            </button>
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() =>
                                panel?.mode === 'sms'
                                  ? setInquiryAction(null)
                                  : openInquiryReplyPanel(inq, 'sms')
                              }
                              className="inline-flex h-8 items-center gap-1.5 rounded-md border border-border bg-background px-3 text-xs font-semibold text-foreground hover:bg-muted/40 cursor-pointer"
                            >
                              <Smartphone className="size-3.5 text-primary" />
                              Send SMS
                            </button>
                          </>
                        )}

                        {/* Fallback Call & SMS buttons even when WhatsApp is enabled */}
                        {hasPhone && !isNotOnWhatsapp && (
                          <>
                            {telHref && (
                              <a
                                href={telHref}
                                className="inline-flex h-8 items-center gap-1.5 rounded-md border border-border bg-background px-2.5 text-xs font-medium text-foreground hover:bg-muted/40"
                              >
                                <Phone className="size-3" />
                                Call
                              </a>
                            )}
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() =>
                                panel?.mode === 'sms'
                                  ? setInquiryAction(null)
                                  : openInquiryReplyPanel(inq, 'sms')
                              }
                              className="inline-flex h-8 items-center gap-1.5 rounded-md border border-border bg-background px-2.5 text-xs font-medium text-foreground hover:bg-muted/40 cursor-pointer"
                            >
                              <Smartphone className="size-3" />
                              SMS
                            </button>
                          </>
                        )}

                        {!hasPhone && inq.email && (
                          <a
                            href={`mailto:${inq.email}?subject=${encodeURIComponent(`Re: ${inq.subject || 'Your enquiry'}`)}`}
                            onClick={() => {
                              if (inq.status === 'new') {
                                void markInquiryReplied(
                                  inq.id,
                                  'email',
                                  `Replied via email (${inq.email})`
                                );
                              }
                            }}
                            className="inline-flex h-8 items-center gap-1.5 rounded-md bg-primary px-3 text-xs font-semibold text-primary-foreground hover:opacity-90"
                          >
                            <Mail className="size-3.5" />
                            Reply via Email
                          </a>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-3 text-xs">
                        {hasPhone && (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void toggleInquiryWhatsapp(inq, isNotOnWhatsapp)}
                            className="font-medium text-muted-foreground hover:text-foreground underline cursor-pointer"
                          >
                            {isNotOnWhatsapp ? 'Client uses WhatsApp' : 'Not on WhatsApp?'}
                          </button>
                        )}
                        {inq.status === 'new' ? (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void markInquiryReplied(inq.id, 'manual')}
                            className="inline-flex items-center gap-1 font-medium text-primary hover:underline cursor-pointer"
                          >
                            <CheckCircle2 className="size-3.5" />
                            Mark replied
                          </button>
                        ) : (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void reopenInquiry(inq.id)}
                            className="font-medium text-muted-foreground hover:text-foreground cursor-pointer"
                          >
                            Reopen
                          </button>
                        )}
                      </div>
                    </div>

                    {/* Inline WhatsApp Custom Message Composer */}
                    {panel?.mode === 'whatsapp' && (
                      <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/5 p-3 space-y-2.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-semibold text-foreground inline-flex items-center gap-1.5">
                            <MessageCircle className="size-3.5 text-emerald-600" />
                            Compose WhatsApp Message to {inq.name} ({inq.phone})
                          </span>
                          <button
                            type="button"
                            onClick={() => setInquiryAction(null)}
                            className="text-muted-foreground hover:text-foreground cursor-pointer"
                          >
                            <X className="size-4" />
                          </button>
                        </div>
                        <textarea
                          rows={3}
                          value={panel.text}
                          onChange={(e) =>
                            setInquiryAction({ ...panel, text: e.target.value })
                          }
                          className="w-full rounded-md border border-input bg-background p-2.5 text-xs"
                          placeholder="Type your WhatsApp reply..."
                        />
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="text-[11px] text-muted-foreground">
                            Opens WhatsApp with your message prefilled and marks this enquiry replied.
                          </span>
                          {panelWaHref && (
                            <a
                              href={panelWaHref}
                              target="_blank"
                              rel="noopener noreferrer"
                              onClick={() =>
                                void markInquiryReplied(
                                  inq.id,
                                  'whatsapp',
                                  `WhatsApp message: ${panel.text.trim().slice(0, 180)}`,
                                  `Sent to WhatsApp and marked ${inq.name} as replied.`
                                )
                              }
                              className="inline-flex h-8 items-center gap-1.5 rounded-md bg-emerald-600 px-3 text-xs font-semibold text-white hover:bg-emerald-700"
                            >
                              <MessageCircle className="size-3.5" />
                              Open WhatsApp & Mark Replied
                              <ExternalLink className="size-3 opacity-80" />
                            </a>
                          )}
                        </div>
                      </div>
                    )}

                    {/* Inline Call Outcome Logger */}
                    {panel?.mode === 'call' && (
                      <div className="rounded-lg border border-primary/30 bg-primary/5 p-3 space-y-2.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-semibold text-foreground inline-flex items-center gap-1.5">
                            <Phone className="size-3.5 text-primary" />
                            Log Phone Call Follow-up for {inq.name} ({inq.phone})
                          </span>
                          <button
                            type="button"
                            onClick={() => setInquiryAction(null)}
                            className="text-muted-foreground hover:text-foreground cursor-pointer"
                          >
                            <X className="size-4" />
                          </button>
                        </div>
                        <input
                          value={panel.text}
                          onChange={(e) =>
                            setInquiryAction({ ...panel, text: e.target.value })
                          }
                          maxLength={400}
                          placeholder="Optional call outcome note (e.g. Spoke with client, sent quotation / requested callback)..."
                          className="h-9 w-full rounded-md border border-input bg-background px-3 text-xs"
                        />
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          {telHref ? (
                            <a
                              href={telHref}
                              className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline"
                            >
                              <Phone className="size-3" />
                              Dial {inq.phone}
                            </a>
                          ) : (
                            <span />
                          )}
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() =>
                              void markInquiryReplied(
                                inq.id,
                                'call',
                                panel.text.trim() || `Called ${inq.phone} and attended to enquiry.`,
                                `Logged phone call for ${inq.name} and marked replied.`
                              )
                            }
                            className="inline-flex h-8 items-center gap-1.5 rounded-md bg-primary px-3 text-xs font-semibold text-primary-foreground hover:opacity-90 disabled:opacity-50 cursor-pointer"
                          >
                            <CheckCircle2 className="size-3.5" />
                            {busy ? 'Saving...' : 'Save Call & Mark Replied'}
                          </button>
                        </div>
                      </div>
                    )}

                    {/* Inline SMS Composer for Non-WhatsApp / SMS Replies */}
                    {panel?.mode === 'sms' && (
                      <div className="rounded-lg border border-border bg-muted/30 p-3 space-y-2.5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="text-xs font-semibold text-foreground inline-flex items-center gap-1.5">
                            <Smartphone className="size-3.5 text-primary" />
                            Send SMS Reply to {inq.name} ({inq.phone})
                          </span>
                          <div className="flex items-center gap-2">
                            {activeBusinesses.length > 1 && (
                              <select
                                value={panel.smsBizId}
                                onChange={(e) =>
                                  setInquiryAction({ ...panel, smsBizId: e.target.value })
                                }
                                className="h-7 rounded border border-input bg-background px-2 text-[11px]"
                              >
                                {activeBusinesses.map((b) => (
                                  <option key={b.id} value={b.id}>
                                    {b.name}
                                    {b.smsSettings?.enabled && b.smsSettings?.hasApiKey
                                      ? ` (${b.smsSettings.senderId || 'SMS'})`
                                      : ' (SMS inactive)'}
                                  </option>
                                ))}
                              </select>
                            )}
                            <button
                              type="button"
                              onClick={() => setInquiryAction(null)}
                              className="text-muted-foreground hover:text-foreground cursor-pointer"
                            >
                              <X className="size-4" />
                            </button>
                          </div>
                        </div>
                        {!selectedSmsReady && (
                          <div className="flex flex-wrap items-center justify-between gap-2 rounded border border-amber-500/40 bg-amber-500/10 px-2.5 py-2 text-[11px] text-amber-900 dark:text-amber-200">
                            <span>
                              SMS gateway is not activated for{' '}
                              <strong>{selectedSmsBiz?.name || 'this business'}</strong>.
                            </span>
                            <button
                              type="button"
                              onClick={() =>
                                navigate(
                                  selectedSmsBiz
                                    ? `/businesses/${selectedSmsBiz.id}/sms`
                                    : '/businesses'
                                )
                              }
                              className="font-semibold underline cursor-pointer"
                            >
                              Open SMS Settings
                            </button>
                          </div>
                        )}
                        <textarea
                          rows={3}
                          maxLength={600}
                          value={panel.text}
                          onChange={(e) =>
                            setInquiryAction({ ...panel, text: e.target.value })
                          }
                          placeholder="Type your SMS reply to this client..."
                          className="w-full rounded-md border border-input bg-background p-2.5 text-xs"
                        />
                        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-muted-foreground">
                          <span className="tabular-nums">
                            {panel.text.trim().length}/600 chars · Automatically marks enquiry replied
                          </span>
                          <button
                            type="button"
                            disabled={busy || !selectedSmsReady || !panel.text.trim()}
                            onClick={() => void sendInquirySmsReply(inq)}
                            className="inline-flex h-8 items-center gap-1.5 rounded-md bg-primary px-3 text-xs font-semibold text-primary-foreground hover:opacity-90 disabled:opacity-50 cursor-pointer"
                          >
                            <Send className="size-3.5" />
                            {busy ? 'Sending SMS...' : 'Send SMS & Mark Replied'}
                          </button>
                        </div>
                      </div>
                    )}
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
