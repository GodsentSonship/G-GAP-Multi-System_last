import React, { useEffect, useMemo, useRef, useState } from 'react';
import { downloadXlsxWorkbook, readSpreadsheetSheets } from '../lib/spreadsheet';
import {
  AlertTriangle,
  CheckCircle2,
  DatabaseBackup,
  Download,
  FileSpreadsheet,
  History,
  Lock,
  RefreshCw,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { api } from '../lib/api';
import { formatDateTime } from '../lib/format';

interface DetectedCollection {
  key: string;
  label: string;
  targetCollection: string;
  rows: Record<string, unknown>[];
  selected: boolean;
}

interface SnapshotInfo {
  filename: string;
  sizeBytes: number;
  exportedAt: string;
  reason: string;
  counts: Record<string, number>;
}

const TARGET_COLLECTION_OPTIONS: Array<{ value: string; label: string }> = [
  { value: 'customers', label: 'Customers' },
  { value: 'suppliers', label: 'Suppliers' },
  { value: 'items', label: 'Products & Services' },
  { value: 'quotations', label: 'Quotations' },
  { value: 'invoices', label: 'Invoices' },
  { value: 'payments', label: 'Payments / Receipts' },
  { value: 'expenses', label: 'Expenses' },
  { value: 'dailyClosings', label: 'Daily Closings' },
  { value: 'printJobs', label: 'Print Jobs' },
  { value: 'stockItems', label: 'Stock / Inventory Items' },
  { value: 'stockCounts', label: 'Stock Counts' },
  { value: 'purchaseOrders', label: 'Purchase Orders' },
  { value: 'supplierPayments', label: 'Supplier Payments' },
  { value: 'moneyAccounts', label: 'Money / Bank Accounts' },
  { value: 'ledgerAccounts', label: 'Chart of Accounts' },
  { value: 'journalEntries', label: 'Journal Entries' },
  { value: 'momoJournal', label: 'MoMo Journal' },
  { value: 'momoBalances', label: 'MoMo Daily Balances' },
  { value: 'businessLoans', label: 'Business Loans' },
  { value: 'employees', label: 'Employees' },
  { value: 'payrollRuns', label: 'Payroll Runs' },
  { value: 'payItems', label: 'Allowances & Deductions' },
  { value: 'staffLoans', label: 'Staff Loans' },
  { value: 'savingsDeposits', label: 'Employee Savings Deposits' },
  { value: 'savingsWithdrawals', label: 'Employee Savings Withdrawals' },
  { value: 'attendanceRecords', label: 'Attendance Records' },
  { value: 'leaveRequests', label: 'Leave Requests' },
  { value: 'hrLetters', label: 'HR Letters' },
  { value: 'resignations', label: 'Resignations' },
  { value: 'vacancies', label: 'Job Vacancies' },
  { value: 'jobApplications', label: 'Job Applications' },
  { value: 'apprenticeshipProgrammes', label: 'Apprenticeship Programmes' },
  { value: 'apprenticeshipApplications', label: 'Apprenticeship Applications' },
  { value: 'freeGrants', label: 'Free Form Grants' },
  { value: 'inquiries', label: 'Customer Messages / Inquiries' },
  { value: 'serviceReviews', label: 'Service Reviews' },
  { value: 'businesses', label: 'Businesses' },
  { value: 'branches', label: 'Branches' },
  { value: 'departments', label: 'Departments' },
  { value: 'boardMembers', label: 'Board Members' },
  { value: 'users', label: 'User Accounts' },
];

const LABEL_MAP = new Map(TARGET_COLLECTION_OPTIONS.map((o) => [o.value, o.label]));

const ALIAS_TO_COLLECTION: Record<string, string> = {
  customers: 'customers',
  clients: 'customers',
  customer: 'customers',
  suppliers: 'suppliers',
  vendors: 'suppliers',
  supplier_payments: 'supplierPayments',
  supplierpayments: 'supplierPayments',
  items: 'items',
  products: 'items',
  services: 'items',
  catalog: 'items',
  catalog_items: 'items',
  products_and_services: 'items',
  quotations: 'quotations',
  quotes: 'quotations',
  estimates: 'quotations',
  invoices: 'invoices',
  invoice: 'invoices',
  payments: 'payments',
  receipts: 'payments',
  print_jobs: 'printJobs',
  printjobs: 'printJobs',
  jobs: 'printJobs',
  stock: 'stockItems',
  inventory: 'stockItems',
  stock_items: 'stockItems',
  stockitems: 'stockItems',
  stock_counts: 'stockCounts',
  daily_closings: 'dailyClosings',
  dailyclosings: 'dailyClosings',
  closings: 'dailyClosings',
  purchase_orders: 'purchaseOrders',
  purchases: 'purchaseOrders',
  money_accounts: 'moneyAccounts',
  bank_accounts: 'moneyAccounts',
  accounts: 'moneyAccounts',
  ledger_accounts: 'ledgerAccounts',
  chart_of_accounts: 'ledgerAccounts',
  expenses: 'expenses',
  expense: 'expenses',
  momo_journal: 'momoJournal',
  momo_balances: 'momoBalances',
  journal_entries: 'journalEntries',
  journals: 'journalEntries',
  employees: 'employees',
  staff: 'employees',
  workers: 'employees',
  payroll_runs: 'payrollRuns',
  payroll: 'payrollRuns',
  pay_items: 'payItems',
  allowances: 'payItems',
  staff_loans: 'staffLoans',
  savings_deposits: 'savingsDeposits',
  savings_withdrawals: 'savingsWithdrawals',
  attendance: 'attendanceRecords',
  attendance_records: 'attendanceRecords',
  leave_requests: 'leaveRequests',
  leaves: 'leaveRequests',
  hr_letters: 'hrLetters',
  resignations: 'resignations',
  service_reviews: 'serviceReviews',
  reviews: 'serviceReviews',
  vacancies: 'vacancies',
  job_vacancies: 'vacancies',
  job_applications: 'jobApplications',
  applicants: 'jobApplications',
  apprenticeship_programmes: 'apprenticeshipProgrammes',
  apprenticeship_applications: 'apprenticeshipApplications',
  free_grants: 'freeGrants',
  inquiries: 'inquiries',
  messages: 'inquiries',
  business_loans: 'businessLoans',
  loans: 'businessLoans',
  businesses: 'businesses',
  branches: 'branches',
  departments: 'departments',
  board_members: 'boardMembers',
  users: 'users',
};

function guessCollection(rawName: string): string {
  const exact = TARGET_COLLECTION_OPTIONS.find((o) => o.value === rawName);
  if (exact) return exact.value;
  const norm = rawName.trim().toLowerCase().replace(/[\s-]+/g, '_');
  if (ALIAS_TO_COLLECTION[norm]) return ALIAS_TO_COLLECTION[norm];
  for (const [alias, target] of Object.entries(ALIAS_TO_COLLECTION)) {
    if (norm.includes(alias)) return target;
  }
  return 'customers';
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function downloadLegacyExcelTemplate() {
  const sheets: Array<{ name: string; rows: Record<string, string | number>[] }> = [
    {
      name: 'Customers',
      rows: [
        { name: 'Grace Enterprise', phone: '0244000001', email: 'grace@example.com', address: 'Cape Coast', balance: 0, pricing_tier: 'standard' },
      ],
    },
    {
      name: 'Suppliers',
      rows: [
        { name: 'Accra Print Supplies', phone: '0244000002', email: 'sales@accraprint.com', balance: 0 },
      ],
    },
    {
      name: 'Items',
      rows: [
        { sku: 'OLD-001', name: 'Flexy Banner 5 x 3 ft', category: 'Large Format Printing', unit: 'ft', unit_price: 60, designer_unit_price: 45, status: 'active' },
        { sku: 'OLD-002', name: 'A4 Flyer (100 pcs)', category: 'General Printing', unit: 'pack', unit_price: 120, designer_unit_price: '', status: 'active' },
      ],
    },
    {
      name: 'Employees',
      rows: [
        { staff_number: 'STF-2025-001', full_name: 'Kofi Mensah', role_title: 'Graphic Designer', employment_type: 'full_time', basic_salary: 1200, phone: '0550000003', email: 'kofi@example.com', status: 'active' },
      ],
    },
    {
      name: 'Expenses',
      rows: [
        { date: '2026-01-15', category: 'Fuel & Transport', description: 'Generator fuel', vendor: 'Goil Station', amount: 150 },
      ],
    },
    {
      name: 'StockItems',
      rows: [
        { sku: 'STK-001', name: 'Flexy Roll 3.2m', unit: 'rolls', quantity_on_hand: 10, reorder_level: 3, unit_cost: 650 },
      ],
    },
  ];

  downloadXlsxWorkbook(sheets, 'ggap-old-system-import-template.xlsx');
}

type ResetScope = 'wipe_all' | 'payments_expenses' | 'all_transactions' | 'sales' | 'payroll' | 'recruitment';

export function DataRestoreResetPage() {
  const { workspace, activeBusiness, user, refreshWorkspace, refreshPublic, toast } = useApp();
  const isCeo = user?.role === 'ceo';
  const businesses = workspace?.businesses || [];

  const [tab, setTab] = useState<'restore' | 'reset' | 'snapshots'>('restore');
  const [backupBusy, setBackupBusy] = useState(false);

  // Restore state
  const fileRef = useRef<HTMLInputElement>(null);
  const [uploadedFileName, setUploadedFileName] = useState('');
  const [detected, setDetected] = useState<DetectedCollection[]>([]);
  const [detectedSettings, setDetectedSettings] = useState<Record<string, unknown> | undefined>(undefined);
  const [detectedPerms, setDetectedPerms] = useState<Record<string, unknown> | undefined>(undefined);
  const [includeSettings, setIncludeSettings] = useState(false);
  const [restoreMode, setRestoreMode] = useState<'merge' | 'replace'>('merge');
  const [targetBusinessId, setTargetBusinessId] = useState(activeBusiness?.id || businesses[0]?.id || '');
  const [preserveAdmin, setPreserveAdmin] = useState(true);
  const [restorePassword, setRestorePassword] = useState('');
  const [restorePhrase, setRestorePhrase] = useState('');
  const [restoreBusy, setRestoreBusy] = useState(false);
  const [restoreResult, setRestoreResult] = useState<{
    mode: string;
    totalAdded: number;
    snapshotFilename: string;
    summary: Array<{ collection: string; added: number; skipped: number; total: number }>;
  } | null>(null);

  // Reset state
  const [resetScope, setResetScope] = useState<ResetScope>('wipe_all');
  const [resetModalOpen, setResetModalOpen] = useState(false);
  const [autoDownloadBeforeReset, setAutoDownloadBeforeReset] = useState(true);
  const [removeNonAdminUsers, setRemoveNonAdminUsers] = useState(true);
  const [zeroAccountBalances, setZeroAccountBalances] = useState(true);
  const [resetPhrase, setResetPhrase] = useState('');
  const [resetPassword, setResetPassword] = useState('');
  const [resetBusy, setResetBusy] = useState(false);
  const [lastResetResult, setLastResetResult] = useState<{
    cleared: string[];
    snapshotFilename?: string;
  } | null>(null);

  // Snapshots state
  const [snapshots, setSnapshots] = useState<SnapshotInfo[]>([]);
  const [loadingSnapshots, setLoadingSnapshots] = useState(false);
  const [rollbackTarget, setRollbackTarget] = useState<SnapshotInfo | null>(null);
  const [rollbackPhrase, setRollbackPhrase] = useState('');
  const [rollbackPassword, setRollbackPassword] = useState('');
  const [rollbackBusy, setRollbackBusy] = useState(false);

  useEffect(() => {
    if (!targetBusinessId && (activeBusiness?.id || businesses[0]?.id)) {
      setTargetBusinessId(activeBusiness?.id || businesses[0]?.id || '');
    }
  }, [activeBusiness?.id, businesses, targetBusinessId]);

  async function loadSnapshots() {
    if (!isCeo) return;
    setLoadingSnapshots(true);
    try {
      const res = await api.listSystemSnapshots();
      setSnapshots(res.snapshots || []);
    } catch {
      // silent
    } finally {
      setLoadingSnapshots(false);
    }
  }

  useEffect(() => {
    if (isCeo) void loadSnapshots();
  }, [isCeo]);

  const liveCounts = useMemo(
    () => [
      { label: 'Customers', count: (workspace?.customers || []).length },
      { label: 'Items', count: (workspace?.items || []).length },
      { label: 'Invoices', count: (workspace?.invoices || []).length },
      { label: 'Payments', count: (workspace?.payments || []).length },
      { label: 'Expenses', count: (workspace?.expenses || []).length },
      { label: 'Daily Closings', count: (workspace?.dailyClosings || []).length },
      { label: 'Employees', count: (workspace?.employees || []).length },
      { label: 'Stock Items', count: (workspace?.stockItems || []).length },
    ],
    [workspace]
  );

  if (!isCeo) {
    return (
      <div className="max-w-lg mx-auto mt-12 rounded-xl border border-border bg-card p-6 text-center space-y-3">
        <Lock className="size-8 text-muted-foreground mx-auto" />
        <h1 className="text-lg font-semibold">Administrator Access Only</h1>
        <p className="text-sm text-muted-foreground">
          Only the CEO / Administrator can reset system data, restore backups from an old system, or manage snapshots.
        </p>
      </div>
    );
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
      toast('Full JSON backup downloaded.');
    } catch (err) {
      toast((err as Error).message, 'error');
    } finally {
      setBackupBusy(false);
    }
  }

  async function handleFileUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setRestoreResult(null);
    const lowerName = file.name.toLowerCase();

    try {
      const found: DetectedCollection[] = [];
      let nextSettings: Record<string, unknown> | undefined;
      let nextPerms: Record<string, unknown> | undefined;

      if (lowerName.endsWith('.json')) {
        const text = await file.text();
        const parsed = JSON.parse(text) as unknown;

        if (Array.isArray(parsed)) {
          const rows = parsed.filter(
            (r): r is Record<string, unknown> => Boolean(r && typeof r === 'object' && !Array.isArray(r))
          );
          if (rows.length > 0) {
            const stem = file.name.replace(/\.json$/i, '');
            const guessed = guessCollection(stem);
            found.push({
              key: stem,
              label: LABEL_MAP.get(guessed) || stem,
              targetCollection: guessed,
              rows,
              selected: true,
            });
          }
        } else if (parsed && typeof parsed === 'object') {
          const obj = parsed as Record<string, unknown>;
          const container =
            (obj.state && typeof obj.state === 'object' && !Array.isArray(obj.state)
              ? (obj.state as Record<string, unknown>)
              : obj.data && typeof obj.data === 'object' && !Array.isArray(obj.data)
                ? (obj.data as Record<string, unknown>)
                : obj.tables && typeof obj.tables === 'object' && !Array.isArray(obj.tables)
                  ? (obj.tables as Record<string, unknown>)
                  : obj);

          if (container.settings && typeof container.settings === 'object' && !Array.isArray(container.settings)) {
            nextSettings = container.settings as Record<string, unknown>;
          }
          if (
            container.rolePermissions &&
            typeof container.rolePermissions === 'object' &&
            !Array.isArray(container.rolePermissions)
          ) {
            nextPerms = container.rolePermissions as Record<string, unknown>;
          }

          for (const [k, v] of Object.entries(container)) {
            if (!Array.isArray(v) || v.length === 0) continue;
            const rows = v.filter(
              (r): r is Record<string, unknown> => Boolean(r && typeof r === 'object' && !Array.isArray(r))
            );
            if (rows.length === 0) continue;
            const norm = k.trim().toLowerCase().replace(/[\s-]+/g, '_');
            const exact = TARGET_COLLECTION_OPTIONS.find((o) => o.value === k)?.value;
            const mapped = exact || ALIAS_TO_COLLECTION[norm];
            if (!mapped) continue;
            found.push({
              key: k,
              label: LABEL_MAP.get(mapped) || k,
              targetCollection: mapped,
              rows,
              selected: mapped !== 'auditLogs' && mapped !== 'emailNotifications',
            });
          }
        }
      } else if (lowerName.endsWith('.xlsx') || lowerName.endsWith('.csv')) {
        const sheets = await readSpreadsheetSheets(file);
        for (const sheet of sheets) {
          if (sheet.sheetName.trim().toLowerCase().includes('instruction')) continue;
          const nonEmpty = sheet.rows.filter((r) =>
            Object.values(r).some((val) => String(val ?? '').trim() !== '')
          );
          if (nonEmpty.length === 0) continue;
          const guessKey =
            sheets.length === 1 && lowerName.endsWith('.csv')
              ? file.name.replace(/\.csv$/i, '')
              : sheet.sheetName;
          const guessed = guessCollection(guessKey);
          found.push({
            key: sheet.sheetName,
            label: LABEL_MAP.get(guessed) || sheet.sheetName,
            targetCollection: guessed,
            rows: nonEmpty,
            selected: true,
          });
        }
      } else {
        toast('Please upload a .json, .xlsx, or .csv file (save legacy .xls as .xlsx first).', 'error');
        return;
      }

      if (found.length === 0 && !nextSettings) {
        toast('No restorable tables or records were found in that file.', 'error');
        return;
      }

      setUploadedFileName(file.name);
      setDetected(found);
      setDetectedSettings(nextSettings);
      setDetectedPerms(nextPerms);
      setIncludeSettings(Boolean(nextSettings) && restoreMode === 'replace');
      toast(`Loaded "${file.name}" — ${found.length} ${found.length === 1 ? 'table' : 'tables'} detected.`);
    } catch {
      toast('Could not read the selected file. Check that it is valid JSON, Excel, or CSV.', 'error');
    } finally {
      if (fileRef.current) fileRef.current.value = '';
    }
  }

  async function runRestore(e: React.FormEvent) {
    e.preventDefault();
    const selectedCols = detected.filter((d) => d.selected && d.rows.length > 0);
    if (selectedCols.length === 0 && !(includeSettings && detectedSettings)) {
      toast('Select at least one collection to restore.', 'error');
      return;
    }
    if (!restorePassword.trim()) {
      toast('Enter your administrator password to confirm.', 'error');
      return;
    }
    if (restoreMode === 'replace' && restorePhrase.trim().toUpperCase() !== 'RESTORE') {
      toast('Type RESTORE to confirm replacing existing data.', 'error');
      return;
    }

    const collectionsPayload: Record<string, unknown[]> = {};
    for (const col of selectedCols) {
      if (collectionsPayload[col.targetCollection]) {
        collectionsPayload[col.targetCollection] = [
          ...collectionsPayload[col.targetCollection],
          ...col.rows,
        ];
      } else {
        collectionsPayload[col.targetCollection] = col.rows;
      }
    }

    setRestoreBusy(true);
    try {
      const res = await api.restoreLegacyData({
        collections: collectionsPayload,
        settings: includeSettings ? detectedSettings : undefined,
        rolePermissions: includeSettings ? detectedPerms : undefined,
        mode: restoreMode,
        targetBusinessId: targetBusinessId || undefined,
        preserveCurrentAdmin: preserveAdmin,
        password: restorePassword,
        confirmPhrase: restorePhrase,
      });
      setRestoreResult({
        mode: res.mode,
        totalAdded: res.totalAdded,
        snapshotFilename: res.snapshotFilename,
        summary: res.summary,
      });
      setRestorePassword('');
      setRestorePhrase('');
      await Promise.all([refreshWorkspace(), refreshPublic(), loadSnapshots()]);
      toast(`Restored ${res.totalAdded} records across ${res.summary.length} collections.`);
    } catch (err) {
      toast((err as Error).message, 'error');
    } finally {
      setRestoreBusy(false);
    }
  }

  function openResetModal(scope: ResetScope) {
    setResetScope(scope);
    setResetPhrase('');
    setResetPassword('');
    setResetModalOpen(true);
  }

  async function confirmReset(e: React.FormEvent) {
    e.preventDefault();
    const expected = resetScope === 'wipe_all' ? 'DELETE ALL DATA' : 'RESET';
    if (resetPhrase.trim().toUpperCase() !== expected) {
      toast(`Type ${expected} to confirm.`, 'error');
      return;
    }
    if (!resetPassword.trim()) {
      toast('Enter your administrator password.', 'error');
      return;
    }
    setResetBusy(true);
    try {
      if (resetScope === 'wipe_all' && autoDownloadBeforeReset) {
        try {
          await handleDownloadBackup();
        } catch {
          // continue since server also creates an automatic safety snapshot
        }
      }
      const res = await api.resetSystemData({
        scope: resetScope,
        confirmPhrase: resetPhrase,
        password: resetPassword,
        removeNonAdminUsers,
        zeroAccountBalances,
      });
      setResetModalOpen(false);
      setResetPhrase('');
      setResetPassword('');
      setLastResetResult({ cleared: res.cleared, snapshotFilename: res.snapshotFilename });
      await Promise.all([refreshWorkspace(), refreshPublic(), loadSnapshots()]);
      toast(
        resetScope === 'wipe_all'
          ? 'All system data deleted. Automatic safety snapshot saved.'
          : 'Selected data cleared. Automatic safety snapshot saved.'
      );
    } catch (err) {
      toast((err as Error).message, 'error');
    } finally {
      setResetBusy(false);
    }
  }

  async function confirmRollback(e: React.FormEvent) {
    e.preventDefault();
    if (!rollbackTarget) return;
    if (rollbackPhrase.trim().toUpperCase() !== 'ROLLBACK') {
      toast('Type ROLLBACK to confirm.', 'error');
      return;
    }
    if (!rollbackPassword.trim()) {
      toast('Enter your administrator password.', 'error');
      return;
    }
    setRollbackBusy(true);
    try {
      await api.rollbackSystemSnapshot(rollbackTarget.filename, {
        password: rollbackPassword,
        confirmPhrase: rollbackPhrase,
      });
      setRollbackTarget(null);
      setRollbackPhrase('');
      setRollbackPassword('');
      await Promise.all([refreshWorkspace(), refreshPublic(), loadSnapshots()]);
      toast('System successfully rolled back to snapshot.');
    } catch (err) {
      toast((err as Error).message, 'error');
    } finally {
      setRollbackBusy(false);
    }
  }

  const totalSelectedRows = detected
    .filter((d) => d.selected)
    .reduce((sum, d) => sum + d.rows.length, 0);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight flex items-center gap-2">
            <DatabaseBackup className="size-6 text-primary" />
            Data Reset &amp; Restore
          </h1>
          <p className="text-sm text-muted-foreground">
            Migrate and restore records from your old system (JSON, Excel, or CSV), reset or delete all system data, or roll back to automatic safety snapshots.
          </p>
        </div>
        <button
          type="button"
          disabled={backupBusy}
          onClick={() => void handleDownloadBackup()}
          className="inline-flex h-10 items-center gap-2 rounded-md border border-border bg-card px-4 text-sm font-medium hover:bg-secondary cursor-pointer disabled:opacity-50"
        >
          <Download className="size-4" />
          {backupBusy ? 'Preparing...' : 'Download Full Backup (JSON)'}
        </button>
      </div>

      {/* Live record counts */}
      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4 lg:grid-cols-8">
        {liveCounts.map((item) => (
          <div key={item.label} className="rounded-lg border border-border bg-card px-3 py-2.5">
            <div className="text-[11px] text-muted-foreground truncate">{item.label}</div>
            <div className="text-lg font-bold tabular-nums mt-0.5">{item.count}</div>
          </div>
        ))}
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-border pb-3">
        {[
          { id: 'restore' as const, label: 'Restore from Old System', icon: Upload },
          { id: 'reset' as const, label: 'Reset / Delete All Data', icon: Trash2, danger: true },
          { id: 'snapshots' as const, label: `Safety Snapshots (${snapshots.length})`, icon: History },
        ].map((t) => {
          const Icon = t.icon;
          const active = tab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`inline-flex h-9 items-center gap-2 rounded-md border px-3.5 text-xs font-medium cursor-pointer transition-colors ${
                active
                  ? t.danger
                    ? 'border-destructive bg-destructive text-destructive-foreground'
                    : 'border-primary bg-primary text-primary-foreground'
                  : 'border-border bg-card text-foreground hover:bg-secondary'
              }`}
            >
              <Icon className="size-3.5" />
              {t.label}
            </button>
          );
        })}
      </div>

      {/* TAB 1: RESTORE FROM OLD SYSTEM */}
      {tab === 'restore' && (
        <div className="space-y-5">
          <div className="rounded-xl border border-border bg-card p-6 space-y-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 className="text-base font-semibold">Upload Backup or Old-System Export</h2>
                <p className="text-xs text-muted-foreground mt-0.5">
                  Accepts full G&apos;GAP JSON snapshots, old system/Supabase JSON table exports (auto-maps <code className="font-mono">snake_case</code> fields), multi-sheet Excel workbooks (<code className="font-mono">.xlsx</code>), or single-table <code className="font-mono">.csv</code> files.
                </p>
              </div>
              <button
                type="button"
                onClick={downloadLegacyExcelTemplate}
                className="inline-flex h-8 items-center gap-1.5 rounded-md border border-border bg-background px-3 text-xs font-medium hover:bg-secondary cursor-pointer"
              >
                <FileSpreadsheet className="size-3.5 text-emerald-600" />
                Download Excel Template
              </button>
            </div>

            <label className="flex flex-col items-center justify-center rounded-xl border-2 border-dashed border-border bg-muted/20 p-8 text-center cursor-pointer hover:border-primary/60 hover:bg-muted/35 transition-colors">
              <Upload className="size-7 text-primary mb-2" />
              <div className="text-sm font-medium">
                {uploadedFileName ? `Selected: ${uploadedFileName}` : 'Click to choose a backup file (.json, .xlsx, .xls, .csv)'}
              </div>
              <div className="text-xs text-muted-foreground mt-1">
                Up to 25 MB · An automatic safety snapshot is always created before restoring
              </div>
              <input
                ref={fileRef}
                type="file"
                accept=".json,.xlsx,.xls,.csv,application/json"
                onChange={(e) => void handleFileUpload(e)}
                className="sr-only"
              />
            </label>

            {detected.length > 0 && (
              <form onSubmit={runRestore} className="space-y-5 pt-2">
                {/* Detected collections table */}
                <div className="space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="text-xs font-semibold">
                      Detected Tables ({detected.filter((d) => d.selected).length} of {detected.length} selected ·{' '}
                      <span className="tabular-nums">{totalSelectedRows}</span> records)
                    </div>
                    <div className="flex items-center gap-2 text-xs">
                      <button
                        type="button"
                        onClick={() => setDetected((prev) => prev.map((d) => ({ ...d, selected: true })))}
                        className="text-primary hover:underline cursor-pointer"
                      >
                        Select all
                      </button>
                      <span className="text-muted-foreground">·</span>
                      <button
                        type="button"
                        onClick={() => setDetected((prev) => prev.map((d) => ({ ...d, selected: false })))}
                        className="text-muted-foreground hover:underline cursor-pointer"
                      >
                        Clear
                      </button>
                    </div>
                  </div>

                  <div className="overflow-x-auto rounded-lg border border-border">
                    <table className="w-full text-xs">
                      <thead className="bg-muted/50 text-muted-foreground">
                        <tr>
                          <th className="px-3 py-2 text-left w-10">Use</th>
                          <th className="px-3 py-2 text-left font-medium">Source Table / Sheet</th>
                          <th className="px-3 py-2 text-left font-medium">Import Into</th>
                          <th className="px-3 py-2 text-right font-medium">Records</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border">
                        {detected.map((d, idx) => (
                          <tr key={`${d.key}-${idx}`} className={d.selected ? '' : 'opacity-50'}>
                            <td className="px-3 py-2">
                              <input
                                type="checkbox"
                                checked={d.selected}
                                onChange={(e) =>
                                  setDetected((prev) =>
                                    prev.map((row, i) =>
                                      i === idx ? { ...row, selected: e.target.checked } : row
                                    )
                                  )
                                }
                                className="size-4 accent-primary cursor-pointer"
                              />
                            </td>
                            <td className="px-3 py-2 font-mono text-[11px]">{d.key}</td>
                            <td className="px-3 py-2">
                              <select
                                value={d.targetCollection}
                                onChange={(e) =>
                                  setDetected((prev) =>
                                    prev.map((row, i) =>
                                      i === idx
                                        ? {
                                            ...row,
                                            targetCollection: e.target.value,
                                            label: LABEL_MAP.get(e.target.value) || e.target.value,
                                          }
                                        : row
                                    )
                                  )
                                }
                                className="h-8 rounded-md border border-input bg-background px-2 text-xs"
                              >
                                {TARGET_COLLECTION_OPTIONS.map((opt) => (
                                  <option key={opt.value} value={opt.value}>
                                    {opt.label}
                                  </option>
                                ))}
                              </select>
                            </td>
                            <td className="px-3 py-2 text-right font-semibold tabular-nums">
                              {d.rows.length}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>

                {/* Options */}
                <div className="grid gap-4 sm:grid-cols-2">
                  <label className="block space-y-1 text-xs">
                    <span className="font-medium">Restore Mode</span>
                    <select
                      value={restoreMode}
                      onChange={(e) => setRestoreMode(e.target.value as 'merge' | 'replace')}
                      className="h-10 w-full rounded-md border border-input bg-background px-3 text-xs"
                    >
                      <option value="merge">Merge — Keep existing data, add missing records (Safest)</option>
                      <option value="replace">Replace — Overwrite selected tables with uploaded data</option>
                    </select>
                  </label>

                  <label className="block space-y-1 text-xs">
                    <span className="font-medium">Assign Unmatched Records To Business</span>
                    <select
                      value={targetBusinessId}
                      onChange={(e) => setTargetBusinessId(e.target.value)}
                      className="h-10 w-full rounded-md border border-input bg-background px-3 text-xs"
                    >
                      {businesses.map((b) => (
                        <option key={b.id} value={b.id}>
                          {b.name}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>

                <div className="space-y-2 text-xs">
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={preserveAdmin}
                      onChange={(e) => setPreserveAdmin(e.target.checked)}
                      className="size-4 accent-primary"
                    />
                    <span>Keep my current Administrator login active (prevents lockout)</span>
                  </label>
                  {detectedSettings && (
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={includeSettings}
                        onChange={(e) => setIncludeSettings(e.target.checked)}
                        className="size-4 accent-primary"
                      />
                      <span>Also restore global group settings &amp; role permissions from this backup</span>
                    </label>
                  )}
                </div>

                {/* Confirmation inputs */}
                <div className="rounded-lg border border-border bg-muted/30 p-4 grid gap-3 sm:grid-cols-2">
                  <label className="block space-y-1 text-xs">
                    <span className="font-medium">Administrator Password</span>
                    <input
                      type="password"
                      required
                      value={restorePassword}
                      onChange={(e) => setRestorePassword(e.target.value)}
                      placeholder="Enter your CEO password"
                      className="h-9 w-full rounded-md border border-input bg-background px-3 text-xs"
                    />
                  </label>
                  {restoreMode === 'replace' && (
                    <label className="block space-y-1 text-xs">
                      <span className="font-medium">Type RESTORE to confirm overwrite</span>
                      <input
                        type="text"
                        required
                        value={restorePhrase}
                        onChange={(e) => setRestorePhrase(e.target.value)}
                        placeholder="RESTORE"
                        className="h-9 w-full rounded-md border border-input bg-background px-3 text-xs font-mono"
                      />
                    </label>
                  )}
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3">
                  <button
                    type="button"
                    onClick={() => {
                      setDetected([]);
                      setUploadedFileName('');
                      setDetectedSettings(undefined);
                      setDetectedPerms(undefined);
                    }}
                    className="h-10 rounded-md border border-border px-4 text-xs font-medium hover:bg-secondary cursor-pointer"
                  >
                    Clear File
                  </button>
                  <button
                    type="submit"
                    disabled={restoreBusy}
                    className="h-10 inline-flex items-center gap-2 rounded-md bg-primary px-6 text-sm font-medium text-primary-foreground cursor-pointer disabled:opacity-60"
                  >
                    <DatabaseBackup className="size-4" />
                    {restoreBusy
                      ? 'Restoring Data...'
                      : restoreMode === 'replace'
                        ? `Replace & Restore (${totalSelectedRows} records)`
                        : `Merge & Import (${totalSelectedRows} records)`}
                  </button>
                </div>
              </form>
            )}
          </div>

          {restoreResult && (
            <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-5 space-y-3">
              <div className="flex items-start gap-2.5 text-emerald-900">
                <CheckCircle2 className="size-5 text-emerald-700 mt-0.5 shrink-0" />
                <div>
                  <div className="text-sm font-semibold">
                    Restore Complete — {restoreResult.totalAdded} records imported ({restoreResult.mode} mode)
                  </div>
                  <div className="text-xs text-emerald-800/80">
                    Automatic safety snapshot saved as <code className="font-mono">{restoreResult.snapshotFilename}</code> (available under Safety Snapshots).
                  </div>
                </div>
              </div>
              <div className="overflow-x-auto rounded-lg border border-emerald-200 bg-white">
                <table className="w-full text-xs">
                  <thead className="bg-emerald-50 text-emerald-900">
                    <tr>
                      <th className="px-3 py-1.5 text-left font-medium">Collection</th>
                      <th className="px-3 py-1.5 text-right font-medium">Added / Restored</th>
                      <th className="px-3 py-1.5 text-right font-medium">Duplicates Skipped</th>
                      <th className="px-3 py-1.5 text-right font-medium">Total Now</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-emerald-100 tabular-nums">
                    {restoreResult.summary.map((s) => (
                      <tr key={s.collection}>
                        <td className="px-3 py-1.5 font-medium">
                          {LABEL_MAP.get(s.collection) || s.collection}
                        </td>
                        <td className="px-3 py-1.5 text-right text-emerald-700 font-semibold">{s.added}</td>
                        <td className="px-3 py-1.5 text-right text-muted-foreground">{s.skipped}</td>
                        <td className="px-3 py-1.5 text-right">{s.total}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB 2: RESET / DELETE ALL DATA */}
      {tab === 'reset' && (
        <div className="space-y-5">
          {lastResetResult && (
            <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-900 space-y-1">
              <div className="font-semibold flex items-center gap-1.5">
                <ShieldCheck className="size-4 text-amber-700" />
                System reset completed
              </div>
              <ul className="list-disc pl-5 space-y-0.5">
                {lastResetResult.cleared.map((line) => (
                  <li key={line}>{line}</li>
                ))}
              </ul>
              {lastResetResult.snapshotFilename && (
                <div className="pt-1 text-amber-800">
                  Safety backup saved: <code className="font-mono">{lastResetResult.snapshotFilename}</code> — you can restore it anytime from the <strong>Safety Snapshots</strong> tab.
                </div>
              )}
            </div>
          )}

          {/* Full System Wipe Card */}
          <div className="rounded-xl border-2 border-destructive/40 bg-destructive/5 p-6 space-y-4">
            <div className="flex items-start gap-3">
              <ShieldAlert className="size-6 text-destructive mt-0.5 shrink-0" />
              <div className="space-y-1">
                <h2 className="text-base font-semibold text-destructive">
                  Delete All Data (Full System Reset)
                </h2>
                <p className="text-xs text-muted-foreground">
                  Permanently clears all customers, suppliers, products &amp; services, invoices, quotations, payments, expenses, daily closings, print jobs, stock items, purchase orders, employees, payroll runs, loans, savings, vacancies, applications, inquiries, and journals so you can start completely fresh or restore from your old system.
                </p>
              </div>
            </div>

            <div className="rounded-lg border border-destructive/20 bg-card p-3.5 text-xs space-y-1.5">
              <div className="font-semibold text-foreground">Built-in Safeguards:</div>
              <ul className="list-disc pl-5 text-muted-foreground space-y-0.5">
                <li>Your current Administrator (CEO) login and business shell stay active so you are never locked out.</li>
                <li>An automatic safety snapshot is saved on the server right before deleting data.</li>
                <li>Requires typing <code className="font-mono font-semibold text-destructive">DELETE ALL DATA</code> and confirming your password.</li>
              </ul>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => openResetModal('wipe_all')}
                className="inline-flex h-10 items-center gap-2 rounded-md bg-destructive px-5 text-sm font-medium text-destructive-foreground hover:opacity-95 cursor-pointer"
              >
                <Trash2 className="size-4" />
                Reset / Delete All Data
              </button>
            </div>
          </div>

          {/* Partial / Scoped Resets */}
          <div className="rounded-xl border border-border bg-card p-6 space-y-4">
            <div>
              <h2 className="text-base font-semibold">Partial / Module Resets</h2>
              <p className="text-xs text-muted-foreground">
                Clear only transaction history in a specific module while keeping your customers, products, and staff directory intact.
              </p>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              {[
                {
                  scope: 'payments_expenses' as const,
                  title: 'Clear All Payments & Expenses',
                  desc: 'Deletes all recorded payments and expenses only. Keeps debts, unpaid/partial invoices, customers, and products & services intact.',
                },
                {
                  scope: 'all_transactions' as const,
                  title: 'Clear All Transactions Only',
                  desc: 'Deletes invoices, quotes, payments, expenses, closings, payroll runs, loans & applications. Keeps customers, products & staff.',
                },
                {
                  scope: 'sales' as const,
                  title: 'Clear Sales, Finance & Jobs',
                  desc: 'Deletes quotations, invoices, payments, expenses, daily closings, print jobs, POs, journals & business loans.',
                },
                {
                  scope: 'payroll' as const,
                  title: 'Clear Payroll & HR History',
                  desc: 'Deletes payroll runs, staff loans, savings deposits/withdrawals, attendance, leave requests & HR letters.',
                },
                {
                  scope: 'recruitment' as const,
                  title: 'Clear Recruitment & Applications',
                  desc: 'Deletes job applications, apprenticeship applications, free grants, customer inquiries & email logs.',
                },
              ].map((card) => (
                <div
                  key={card.scope}
                  className="rounded-lg border border-border p-4 flex flex-col justify-between gap-3"
                >
                  <div>
                    <div className="text-sm font-semibold">{card.title}</div>
                    <p className="text-xs text-muted-foreground mt-1">{card.desc}</p>
                  </div>
                  <div>
                    <button
                      type="button"
                      onClick={() => openResetModal(card.scope)}
                      className="h-8 rounded-md border border-destructive/40 px-3 text-xs font-medium text-destructive hover:bg-destructive/10 cursor-pointer"
                    >
                      Reset this section
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: AUTOMATIC SAFETY SNAPSHOTS */}
      {tab === 'snapshots' && (
        <div className="rounded-xl border border-border bg-card overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-4 py-3">
            <div>
              <h2 className="text-sm font-semibold">Automatic Safety Snapshots</h2>
              <p className="text-xs text-muted-foreground">
                The last 10 automatic backups created right before every reset or restore.
              </p>
            </div>
            <button
              type="button"
              onClick={() => void loadSnapshots()}
              disabled={loadingSnapshots}
              className="inline-flex h-8 items-center gap-1.5 rounded-md border border-border bg-background px-3 text-xs font-medium hover:bg-secondary cursor-pointer"
            >
              <RefreshCw className={`size-3.5 ${loadingSnapshots ? 'animate-spin' : ''}`} />
              Refresh
            </button>
          </div>
          {snapshots.length > 0 ? (
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="bg-muted/50 text-muted-foreground">
                  <tr>
                    <th className="px-4 py-2.5 text-left font-medium">Created</th>
                    <th className="px-4 py-2.5 text-left font-medium">Reason</th>
                    <th className="px-4 py-2.5 text-left font-medium">Records Summary</th>
                    <th className="px-4 py-2.5 text-right font-medium">Size</th>
                    <th className="px-4 py-2.5 text-right font-medium">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {snapshots.map((snap) => (
                    <tr key={snap.filename} className="hover:bg-muted/20">
                      <td className="px-4 py-2.5 whitespace-nowrap font-medium">
                        {formatDateTime(snap.exportedAt)}
                      </td>
                      <td className="px-4 py-2.5 whitespace-nowrap">
                        <span className="rounded border border-border bg-muted/40 px-2 py-0.5 text-[11px] font-mono">
                          {snap.reason}
                        </span>
                      </td>
                      <td className="px-4 py-2.5 text-muted-foreground">
                        {snap.counts.customers ?? 0} cust · {snap.counts.items ?? 0} items ·{' '}
                        {snap.counts.invoices ?? 0} inv · {snap.counts.employees ?? 0} staff
                      </td>
                      <td className="px-4 py-2.5 text-right tabular-nums whitespace-nowrap">
                        {formatBytes(snap.sizeBytes)}
                      </td>
                      <td className="px-4 py-2.5 text-right whitespace-nowrap space-x-2">
                        <a
                          href={`/api/workspace/system/snapshots/${encodeURIComponent(snap.filename)}/download`}
                          className="inline-flex items-center gap-1 rounded-md border border-border px-2.5 py-1 text-[11px] font-medium hover:bg-secondary"
                        >
                          <Download className="size-3" />
                          Download
                        </a>
                        <button
                          type="button"
                          onClick={() => {
                            setRollbackTarget(snap);
                            setRollbackPhrase('');
                            setRollbackPassword('');
                          }}
                          className="inline-flex items-center gap-1 rounded-md bg-primary px-2.5 py-1 text-[11px] font-medium text-primary-foreground cursor-pointer"
                        >
                          <RotateCcw className="size-3" />
                          Roll back
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="p-8 text-center text-xs text-muted-foreground">
              No automatic snapshots yet. One will be created automatically whenever you run a Reset or Restore.
            </div>
          )}
        </div>
      )}

      {/* RESET CONFIRMATION MODAL */}
      {resetModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          onClick={() => !resetBusy && setResetModalOpen(false)}
        >
          <form
            onSubmit={confirmReset}
            onClick={(e) => e.stopPropagation()}
            className="max-h-[90vh] w-full max-w-md overflow-y-auto rounded-xl border border-border bg-card p-5 sm:p-6 shadow-xl space-y-4"
          >
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2 text-destructive">
                <AlertTriangle className="size-5 shrink-0" />
                <h3 className="text-base font-semibold">
                  {resetScope === 'wipe_all' ? 'Confirm Full System Wipe' : 'Confirm Data Reset'}
                </h3>
              </div>
              <button
                type="button"
                disabled={resetBusy}
                onClick={() => setResetModalOpen(false)}
                className="rounded p-1 text-muted-foreground hover:bg-secondary cursor-pointer"
              >
                <X className="size-4" />
              </button>
            </div>

            <p className="text-xs text-muted-foreground">
              {resetScope === 'wipe_all'
                ? 'This will delete ALL business data across the system. An automatic safety snapshot will be saved on the server first.'
                : `This will clear all records in the "${resetScope.replace('_', ' ')}" scope. An automatic safety snapshot will be saved first.`}
            </p>

            {resetScope === 'wipe_all' && (
              <div className="space-y-2 rounded-lg border border-border bg-muted/30 p-3 text-xs">
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={autoDownloadBeforeReset}
                    onChange={(e) => setAutoDownloadBeforeReset(e.target.checked)}
                    className="size-4 accent-primary"
                  />
                  <span>Download a JSON backup copy before deleting</span>
                </label>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={zeroAccountBalances}
                    onChange={(e) => setZeroAccountBalances(e.target.checked)}
                    className="size-4 accent-primary"
                  />
                  <span>Reset Cash, MoMo, Bank &amp; Ledger balances to 0.00</span>
                </label>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={removeNonAdminUsers}
                    onChange={(e) => setRemoveNonAdminUsers(e.target.checked)}
                    className="size-4 accent-primary"
                  />
                  <span>Remove all non-admin staff accounts (keep my CEO login)</span>
                </label>
              </div>
            )}

            <label className="block space-y-1 text-xs">
              <span className="font-medium">
                Type{' '}
                <code className="font-mono font-bold text-destructive">
                  {resetScope === 'wipe_all' ? 'DELETE ALL DATA' : 'RESET'}
                </code>{' '}
                to confirm
              </span>
              <input
                type="text"
                required
                value={resetPhrase}
                onChange={(e) => setResetPhrase(e.target.value)}
                placeholder={resetScope === 'wipe_all' ? 'DELETE ALL DATA' : 'RESET'}
                className="h-9 w-full rounded-md border border-input bg-background px-3 text-xs font-mono"
              />
            </label>

            <label className="block space-y-1 text-xs">
              <span className="font-medium">Administrator Password</span>
              <input
                type="password"
                required
                value={resetPassword}
                onChange={(e) => setResetPassword(e.target.value)}
                placeholder="Enter your CEO password"
                className="h-9 w-full rounded-md border border-input bg-background px-3 text-xs"
              />
            </label>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={resetBusy}
                onClick={() => setResetModalOpen(false)}
                className="h-9 rounded-md border border-border px-4 text-xs font-medium hover:bg-secondary cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={resetBusy}
                className="h-9 rounded-md bg-destructive px-4 text-xs font-medium text-destructive-foreground cursor-pointer disabled:opacity-60"
              >
                {resetBusy
                  ? 'Deleting...'
                  : resetScope === 'wipe_all'
                    ? 'Delete All Data'
                    : 'Confirm Reset'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* ROLLBACK CONFIRMATION MODAL */}
      {rollbackTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          onClick={() => !rollbackBusy && setRollbackTarget(null)}
        >
          <form
            onSubmit={confirmRollback}
            onClick={(e) => e.stopPropagation()}
            className="max-h-[90vh] w-full max-w-md overflow-y-auto rounded-xl border border-border bg-card p-5 sm:p-6 shadow-xl space-y-4"
          >
            <div className="flex items-start justify-between gap-2">
              <h3 className="text-base font-semibold">Roll Back to Snapshot</h3>
              <button
                type="button"
                disabled={rollbackBusy}
                onClick={() => setRollbackTarget(null)}
                className="rounded p-1 text-muted-foreground hover:bg-secondary cursor-pointer"
              >
                <X className="size-4" />
              </button>
            </div>
            <p className="text-xs text-muted-foreground">
              Restore the system to the snapshot captured on{' '}
              <strong>{formatDateTime(rollbackTarget.exportedAt)}</strong> (
              <code className="font-mono">{rollbackTarget.reason}</code>). Your current state will also be backed up automatically before rolling back.
            </p>
            <label className="block space-y-1 text-xs">
              <span className="font-medium">
                Type <code className="font-mono font-bold">ROLLBACK</code> to confirm
              </span>
              <input
                type="text"
                required
                value={rollbackPhrase}
                onChange={(e) => setRollbackPhrase(e.target.value)}
                placeholder="ROLLBACK"
                className="h-9 w-full rounded-md border border-input bg-background px-3 text-xs font-mono"
              />
            </label>
            <label className="block space-y-1 text-xs">
              <span className="font-medium">Administrator Password</span>
              <input
                type="password"
                required
                value={rollbackPassword}
                onChange={(e) => setRollbackPassword(e.target.value)}
                placeholder="Enter your CEO password"
                className="h-9 w-full rounded-md border border-input bg-background px-3 text-xs"
              />
            </label>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={rollbackBusy}
                onClick={() => setRollbackTarget(null)}
                className="h-9 rounded-md border border-border px-4 text-xs font-medium hover:bg-secondary cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={rollbackBusy}
                className="h-9 rounded-md bg-primary px-4 text-xs font-medium text-primary-foreground cursor-pointer disabled:opacity-60"
              >
                {rollbackBusy ? 'Rolling back...' : 'Roll Back Now'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
