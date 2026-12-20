import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeftRight,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Download,
  Eye,
  FileText,
  Landmark,
  Lock,
  Pencil,
  Plus,
  Printer,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { api } from '../lib/api';
import { exportCsv, formatDate, formatDateTime, formatMoney } from '../lib/format';
import { downloadFinancialReportPdf, type ReportPdfRow } from '../lib/receiptPdf';
import type {
  DailyClosingBankReconciliation,
  DailyClosingChannel,
  DailyClosingEntry,
  DailyClosingEntryType,
  DailyClosingRecord,
  ExpenseRecord,
  Invoice,
  Payment,
} from '../types/ggap';

const STANDARD_EXPENSE_BUCKETS = [
  'Operational expenses',
  'Staff expenses',
  'Purchases',
  'Transport',
  'Utilities',
  'Maintenance',
  'Other expenses',
] as const;

type StandardExpenseBucket = (typeof STANDARD_EXPENSE_BUCKETS)[number];

const OFFICE_EXPENSE_CATEGORIES = [
  'Operational expenses',
  'Staff expenses',
  'Purchases',
  'Transport',
  'Utilities',
  'Maintenance',
  'Other expenses',
  'Production Materials',
  'Paper & Ink',
  'Fuel & Transport',
  'Utilities & Internet',
  'Machine Repairs & Maintenance',
  'Staff Welfare & Meals',
  'Printing & Stationery',
  'Rent & Shop Upkeep',
  'Airtime & Data',
  'Delivery / Dispatch',
  'Miscellaneous Business Expense',
];

function categorizeExpenseBucket(rawCategory: string, description = ''): StandardExpenseBucket {
  const s = `${rawCategory || ''} ${description || ''}`.toLowerCase();
  if (s.includes('staff') || s.includes('salary') || s.includes('welfare') || s.includes('meal') || s.includes('payroll') || s.includes('paye') || s.includes('ssnit') || s.includes('bonus')) {
    return 'Staff expenses';
  }
  if (s.includes('purchase') || s.includes('stock') || s.includes('inventory') || s.includes('supplier') || s.includes('material') || s.includes('paper') || s.includes('ink')) {
    return 'Purchases';
  }
  if (s.includes('transport') || s.includes('fuel') || s.includes('petrol') || s.includes('diesel') || s.includes('uber') || s.includes('taxi') || s.includes('dispatch') || s.includes('delivery')) {
    return 'Transport';
  }
  if (s.includes('utilit') || s.includes('electric') || s.includes('ecg') || s.includes('water') || s.includes('internet') || s.includes('airtime') || s.includes('data') || s.includes('wifi')) {
    return 'Utilities';
  }
  if (s.includes('maint') || s.includes('repair') || s.includes('service') || s.includes('machine') || s.includes('fix')) {
    return 'Maintenance';
  }
  if (s.includes('operat') || s.includes('rent') || s.includes('shop') || s.includes('stationery') || s.includes('print') || s.includes('office') || s.includes('upkeep')) {
    return 'Operational expenses';
  }
  return 'Other expenses';
}

const round2 = (n: number) => Math.round(n * 100) / 100;
const makeId = (prefix: string) => `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;

const ENTRY_TYPE_LABELS: Record<DailyClosingEntryType, string> = {
  off_system_sale: 'Off-System Sale',
  office_expense: 'Business Expense',
  personal_expense: 'Personal Expense',
  cash_deposit: 'Cash -> Bank Deposit',
  momo_to_bank: 'MoMo -> Bank Deposit',
  bank_to_bank: 'Bank -> Bank Transfer',
  bank_drawing: 'Bank Withdrawal',
  momo_withdrawal: 'MoMo -> Cash Withdrawal',
  cash_to_momo: 'Cash -> MoMo Deposit',
  susu: 'Weekly Susu',
};

export interface ClosingTotals {
  offSystemCash: number;
  offSystemMomo: number;
  offSystemBank: number;
  offSystemTotal: number;
  officeExpCash: number;
  officeExpMomo: number;
  officeExpBank: number;
  officeExpTotal: number;
  personalExpCash: number;
  personalExpMomo: number;
  personalExpBank: number;
  personalExpTotal: number;
  bankDrawPersonal: number;
  bankDrawToCash: number;
  cashDepositToBank: number;
  momoDepositToBank: number;
  momoWithdrawToCash: number;
  cashDepositToMomo: number;
  bankToBank: number;
  susuCash: number;
  susuMomo: number;
  susuTotal: number;
  totalBankInflows: number;
  totalBankOutflows: number;
  cashDelta: number;
  momoDelta: number;
  bankDelta: number;
}

export function computeClosingTotals(entries: DailyClosingEntry[]): ClosingTotals {
  const t: ClosingTotals = {
    offSystemCash: 0,
    offSystemMomo: 0,
    offSystemBank: 0,
    offSystemTotal: 0,
    officeExpCash: 0,
    officeExpMomo: 0,
    officeExpBank: 0,
    officeExpTotal: 0,
    personalExpCash: 0,
    personalExpMomo: 0,
    personalExpBank: 0,
    personalExpTotal: 0,
    bankDrawPersonal: 0,
    bankDrawToCash: 0,
    cashDepositToBank: 0,
    momoDepositToBank: 0,
    momoWithdrawToCash: 0,
    cashDepositToMomo: 0,
    bankToBank: 0,
    susuCash: 0,
    susuMomo: 0,
    susuTotal: 0,
    totalBankInflows: 0,
    totalBankOutflows: 0,
    cashDelta: 0,
    momoDelta: 0,
    bankDelta: 0,
  };

  for (const e of entries) {
    const amt = Number(e.amount || 0);
    if (!Number.isFinite(amt) || amt <= 0) continue;
    switch (e.type) {
      case 'off_system_sale':
        if (e.channel === 'cash') {
          t.offSystemCash += amt;
          t.cashDelta += amt;
        } else if (e.channel === 'momo') {
          t.offSystemMomo += amt;
          t.momoDelta += amt;
        } else {
          t.offSystemBank += amt;
          t.bankDelta += amt;
          t.totalBankInflows += amt;
        }
        break;
      case 'office_expense':
        if (e.channel === 'cash') {
          t.officeExpCash += amt;
          t.cashDelta -= amt;
        } else if (e.channel === 'momo') {
          t.officeExpMomo += amt;
          t.momoDelta -= amt;
        } else {
          t.officeExpBank += amt;
          t.bankDelta -= amt;
          t.totalBankOutflows += amt;
        }
        break;
      case 'personal_expense':
        if (e.channel === 'cash') {
          t.personalExpCash += amt;
          t.cashDelta -= amt;
        } else if (e.channel === 'momo') {
          t.personalExpMomo += amt;
          t.momoDelta -= amt;
        } else {
          t.personalExpBank += amt;
          t.bankDelta -= amt;
          t.totalBankOutflows += amt;
        }
        break;
      case 'bank_drawing':
        t.totalBankOutflows += amt;
        if (e.drawingPurpose === 'to_cash') {
          t.bankDrawToCash += amt;
          t.bankDelta -= amt;
          t.cashDelta += amt;
        } else {
          t.bankDrawPersonal += amt;
          t.bankDelta -= amt;
        }
        break;
      case 'cash_deposit':
        t.cashDepositToBank += amt;
        t.totalBankInflows += amt;
        t.cashDelta -= amt;
        t.bankDelta += amt;
        break;
      case 'momo_to_bank':
        t.momoDepositToBank += amt;
        t.totalBankInflows += amt;
        t.momoDelta -= amt;
        t.bankDelta += amt;
        break;
      case 'bank_to_bank':
        t.bankToBank += amt;
        t.totalBankInflows += amt;
        t.totalBankOutflows += amt;
        break;
      case 'momo_withdrawal':
        t.momoWithdrawToCash += amt;
        t.momoDelta -= amt;
        t.cashDelta += amt;
        break;
      case 'cash_to_momo':
        t.cashDepositToMomo += amt;
        t.cashDelta -= amt;
        t.momoDelta += amt;
        break;
      case 'susu':
        if (e.channel === 'momo') {
          t.susuMomo += amt;
          t.momoDelta -= amt;
        } else {
          t.susuCash += amt;
          t.cashDelta -= amt;
        }
        break;
    }
  }

  t.offSystemCash = round2(t.offSystemCash);
  t.offSystemMomo = round2(t.offSystemMomo);
  t.offSystemBank = round2(t.offSystemBank);
  t.offSystemTotal = round2(t.offSystemCash + t.offSystemMomo + t.offSystemBank);
  t.officeExpCash = round2(t.officeExpCash);
  t.officeExpMomo = round2(t.officeExpMomo);
  t.officeExpBank = round2(t.officeExpBank);
  t.officeExpTotal = round2(t.officeExpCash + t.officeExpMomo + t.officeExpBank);
  t.personalExpCash = round2(t.personalExpCash);
  t.personalExpMomo = round2(t.personalExpMomo);
  t.personalExpBank = round2(t.personalExpBank);
  t.personalExpTotal = round2(t.personalExpCash + t.personalExpMomo + t.personalExpBank);
  t.bankDrawPersonal = round2(t.bankDrawPersonal);
  t.bankDrawToCash = round2(t.bankDrawToCash);
  t.cashDepositToBank = round2(t.cashDepositToBank);
  t.momoDepositToBank = round2(t.momoDepositToBank);
  t.momoWithdrawToCash = round2(t.momoWithdrawToCash);
  t.cashDepositToMomo = round2(t.cashDepositToMomo);
  t.bankToBank = round2(t.bankToBank);
  t.susuCash = round2(t.susuCash);
  t.susuMomo = round2(t.susuMomo);
  t.susuTotal = round2(t.susuCash + t.susuMomo);
  t.totalBankInflows = round2(t.totalBankInflows);
  t.totalBankOutflows = round2(t.totalBankOutflows);
  t.cashDelta = round2(t.cashDelta);
  t.momoDelta = round2(t.momoDelta);
  t.bankDelta = round2(t.bankDelta);
  return t;
}

function formatImpactLabel(entry: DailyClosingEntry): { text: string; tone: string } {
  const ch = entry.channel === 'momo' ? 'MoMo' : entry.channel === 'bank' ? 'Bank' : 'Cash';
  switch (entry.type) {
    case 'off_system_sale':
      return { text: `+${ch}`, tone: 'text-emerald-700 bg-emerald-50 border-emerald-200' };
    case 'office_expense':
      return { text: `−${ch}`, tone: 'text-rose-700 bg-rose-50 border-rose-200' };
    case 'personal_expense':
      return { text: `−${ch} (Personal)`, tone: 'text-amber-700 bg-amber-50 border-amber-200' };
    case 'bank_drawing':
      return entry.drawingPurpose === 'to_cash'
        ? { text: '−Bank → +Cash', tone: 'text-indigo-700 bg-indigo-50 border-indigo-200' }
        : { text: '−Bank (Personal)', tone: 'text-indigo-700 bg-indigo-50 border-indigo-200' };
    case 'cash_deposit':
      return { text: '−Cash → +Bank', tone: 'text-sky-700 bg-sky-50 border-sky-200' };
    case 'momo_to_bank':
      return { text: '−MoMo → +Bank', tone: 'text-cyan-700 bg-cyan-50 border-cyan-200' };
    case 'bank_to_bank':
      return { text: 'Bank → Bank (Internal)', tone: 'text-blue-700 bg-blue-50 border-blue-200' };
    case 'momo_withdrawal':
      return { text: '−MoMo → +Cash', tone: 'text-violet-700 bg-violet-50 border-violet-200' };
    case 'cash_to_momo':
      return { text: '−Cash → +MoMo', tone: 'text-teal-700 bg-teal-50 border-teal-200' };
    case 'susu':
      return { text: `−${ch} (Susu)`, tone: 'text-purple-700 bg-purple-50 border-purple-200' };
  }
}

interface DepositRow {
  id: string;
  amount: string;
  bankAccountId: string;
  reference: string;
  note: string;
}

interface MomoToBankRow {
  id: string;
  amount: string;
  momoAccountId: string;
  bankAccountId: string;
  reference: string;
  note: string;
}

type AccountMovementKind = 'bank_to_cash' | 'bank_personal' | 'bank_to_bank' | 'momo_to_cash' | 'cash_to_momo';

interface AccountMovementRow {
  id: string;
  kind: AccountMovementKind;
  accountId: string;
  targetAccountId?: string;
  amount: string;
  note: string;
  reference: string;
}

interface ExpenseRow {
  id: string;
  description: string;
  category: string;
  channel: DailyClosingChannel;
  accountId: string;
  amount: string;
  reference: string;
}

interface SusuRow {
  id: string;
  description: string;
  channel: 'cash' | 'momo';
  accountId: string;
  amount: string;
  reference: string;
}

export function DailyClosingPage() {
  const { workspace, user, activeBusiness, refreshWorkspace, toast } = useApp();
  const isCeo = user?.role === 'ceo';
  const bizId = activeBusiness?.id || '';
  const currency = activeBusiness?.currency || 'GHS';
  const today = new Date().toISOString().slice(0, 10);

  const accounts = useMemo(
    () => (workspace?.moneyAccounts || []).filter((a) => a.businessId === bizId),
    [workspace?.moneyAccounts, bizId]
  );
  const bankAccounts = useMemo(() => accounts.filter((a) => a.kind === 'bank'), [accounts]);
  const momoAccounts = useMemo(() => accounts.filter((a) => a.kind === 'momo'), [accounts]);
  const accountKindById = useMemo(() => {
    const map = new Map<string, 'cash' | 'momo' | 'bank'>();
    for (const a of accounts) map.set(a.id, a.kind);
    return map;
  }, [accounts]);
  const closings = useMemo(
    () =>
      (workspace?.dailyClosings || [])
        .filter((c) => c.businessId === bizId)
        .sort((a, b) => (b.closingDate || '').localeCompare(a.closingDate || '') || (b.createdAt || '').localeCompare(a.createdAt || '')),
    [workspace?.dailyClosings, bizId]
  );

  // Core closing date & CEO edit state (must be defined before as-of balance computation)
  const [closingDate, setClosingDate] = useState(today);
  const [editingClosing, setEditingClosing] = useState<DailyClosingRecord | null>(null);
  const [editReason, setEditReason] = useState('');
  const [viewingClosing, setViewingClosing] = useState<DailyClosingRecord | null>(null);

  // Card 1: Receiving accounts for auto-calculated off-system receipts (derived from closing balances − system records)
  const [receivingMomoAccountId, setReceivingMomoAccountId] = useState('');
  const [receivingBankAccountId, setReceivingBankAccountId] = useState('');
  const [showSystemDetails, setShowSystemDetails] = useState(false);
  const [showSummaryDrawer, setShowSummaryDrawer] = useState(false);

  // Inline dynamic lists
  const [cashDeposits, setCashDeposits] = useState<DepositRow[]>([]);
  const [momoToBanks, setMomoToBanks] = useState<MomoToBankRow[]>([]);
  const [accountMovements, setAccountMovements] = useState<AccountMovementRow[]>([]);
  const [businessExpenses, setBusinessExpenses] = useState<ExpenseRow[]>([]);
  const [personalExpenses, setPersonalExpenses] = useState<ExpenseRow[]>([]);
  const [susuRows, setSusuRows] = useState<SusuRow[]>([]);

  // Card 2: Expandable channel ledger breakdown (default collapsed for a cleaner page)
  const [showChannelBridge, setShowChannelBridge] = useState(false);

  // Card 3: Counted cash, MoMo & per-bank reconciliation
  const [actualCashInput, setActualCashInput] = useState<string>('');
  const [actualMomoInput, setActualMomoInput] = useState<string | null>(null);
  const [actualBankInput, setActualBankInput] = useState<string | null>(null);
  const [bankActualInputs, setBankActualInputs] = useState<Record<string, string>>({});

  // Final options & notes
  const [applyToAccounts, setApplyToAccounts] = useState(true);
  const [notes, setNotes] = useState('');
  const [busy, setBusy] = useState(false);

  // Dashboard drill-down panel state
  const [activeDrilldown, setActiveDrilldown] = useState<
    null | 'invoices' | 'payments' | 'expenses' | 'transfers' | 'outstanding'
  >(null);

  // Historical records filter & summary state (CEO)
  const [historyFilterMode, setHistoryFilterMode] = useState<'all' | 'date' | 'month' | 'quarter' | 'year'>('all');
  const [historyFilterDate, setHistoryFilterDate] = useState(today);
  const [historyFilterMonth, setHistoryFilterMonth] = useState(today.slice(0, 7));
  const [historyFilterQuarter, setHistoryFilterQuarter] = useState(
    `${today.slice(0, 4)}-Q${Math.floor(Number(today.slice(5, 7)) / 3.01) + 1}`
  );
  const [historyFilterYear, setHistoryFilterYear] = useState(today.slice(0, 4));
  const [showPeriodRollup, setShowPeriodRollup] = useState(false);

  // CEO adjustment transaction form inside detail modal
  const [adjChannel, setAdjChannel] = useState<DailyClosingChannel>('cash');
  const [adjAccountId, setAdjAccountId] = useState('');
  const [adjAmount, setAdjAmount] = useState('');
  const [adjReason, setAdjReason] = useState('');
  const [adjRef, setAdjRef] = useState('');
  const [adjBusy, setAdjBusy] = useState(false);

  // CEO edit state for confirmed opening cash (previous working day)
  const [editingOpeningCash, setEditingOpeningCash] = useState(false);
  const [editOpeningCashAmt, setEditOpeningCashAmt] = useState('');
  const [editOpeningCashNotes, setEditOpeningCashNotes] = useState('');
  const [editOpeningCashBusy, setEditOpeningCashBusy] = useState(false);

  const existingClosingForDate = useMemo(
    () => closings.find((c) => c.closingDate === closingDate) || null,
    [closings, closingDate]
  );

  // Compute authoritative per-account balances as of closingDate BEFORE this closing's off-system entries
  // (mirrors server.ts computeAccountBalancesAsOfClosingDate + reverses editingClosing when editing)
  const asOfBalanceById = useMemo(() => {
    const balMap = new Map<string, number>();
    for (const a of accounts) balMap.set(a.id, Number(a.balance || 0));

    const findAccount = (kind: DailyClosingChannel, preferredId?: string) =>
      (preferredId ? accounts.find((a) => a.id === preferredId && a.kind === kind) : undefined) ||
      accounts.find((a) => a.kind === kind);
    const adj = (id: string | undefined, delta: number) => {
      if (!id || !balMap.has(id)) return;
      balMap.set(id, round2((balMap.get(id) || 0) + delta));
    };

    const reverseEntries = (entries: DailyClosingEntry[]) => {
      for (const entry of entries) {
        const amt = Number(entry.amount || 0);
        if (!Number.isFinite(amt) || amt <= 0) continue;
        if (entry.type === 'off_system_sale') {
          adj(findAccount(entry.channel, entry.moneyAccountId)?.id, -amt);
        } else if (entry.type === 'office_expense' || entry.type === 'personal_expense') {
          adj(findAccount(entry.channel, entry.moneyAccountId)?.id, amt);
        } else if (entry.type === 'bank_drawing') {
          adj(findAccount('bank', entry.moneyAccountId)?.id, amt);
          if (entry.drawingPurpose === 'to_cash') adj(findAccount('cash')?.id, -amt);
        } else if (entry.type === 'cash_deposit') {
          adj(findAccount('cash')?.id, amt);
          adj(findAccount('bank', entry.targetAccountId || entry.moneyAccountId)?.id, -amt);
        } else if (entry.type === 'momo_to_bank') {
          adj(findAccount('momo', entry.moneyAccountId)?.id, amt);
          adj(findAccount('bank', entry.targetAccountId || entry.moneyAccountId)?.id, -amt);
        } else if (entry.type === 'bank_to_bank') {
          if (entry.moneyAccountId && entry.targetAccountId && entry.moneyAccountId !== entry.targetAccountId) {
            adj(findAccount('bank', entry.moneyAccountId)?.id, amt);
            adj(findAccount('bank', entry.targetAccountId)?.id, -amt);
          }
        } else if (entry.type === 'momo_withdrawal') {
          adj(findAccount('momo', entry.moneyAccountId)?.id, amt);
          adj(findAccount('cash')?.id, -amt);
        } else if (entry.type === 'cash_to_momo') {
          adj(findAccount('cash')?.id, amt);
          adj(findAccount('momo', entry.targetAccountId || entry.moneyAccountId)?.id, -amt);
        } else if (entry.type === 'susu') {
          adj(findAccount(entry.channel === 'momo' ? 'momo' : 'cash', entry.moneyAccountId)?.id, amt);
        }
      }
    };

    // If CEO is editing an existing posted closing, reverse its old postings first
    if (
      editingClosing &&
      editingClosing.postedToAccounts !== false &&
      Array.isArray(editingClosing.entries) &&
      editingClosing.entries.length > 0
    ) {
      reverseEntries(editingClosing.entries);
    }

    // Reverse payments dated strictly after closingDate
    for (const p of workspace?.payments || []) {
      if (p.businessId !== bizId) continue;
      const d = (p.paymentDate || '').slice(0, 10);
      if (d && d > closingDate && p.moneyAccountId && balMap.has(p.moneyAccountId)) {
        adj(p.moneyAccountId, -Number(p.amount || 0));
      }
    }

    // Reverse non-closing expenses dated strictly after closingDate
    for (const e of workspace?.expenses || []) {
      if (e.businessId !== bizId || e.source === 'daily_closing') continue;
      const d = (e.date || '').slice(0, 10);
      if (d && d > closingDate && e.moneyAccountId && balMap.has(e.moneyAccountId)) {
        adj(e.moneyAccountId, Number(e.amount || 0));
      }
    }

    // Reverse posted daily closings dated strictly after closingDate
    for (const c of closings) {
      if (c.businessId !== bizId || c.id === editingClosing?.id) continue;
      if ((c.closingDate || '') <= closingDate) continue;
      if (c.postedToAccounts === false || !Array.isArray(c.entries) || c.entries.length === 0) continue;
      reverseEntries(c.entries);
    }

    return balMap;
  }, [accounts, workspace?.payments, workspace?.expenses, closings, bizId, closingDate, editingClosing]);

  const systemCash = useMemo(
    () =>
      round2(
        accounts
          .filter((a) => a.kind === 'cash')
          .reduce((s, a) => s + (asOfBalanceById.get(a.id) ?? Number(a.balance || 0)), 0)
      ),
    [accounts, asOfBalanceById]
  );
  const systemMomo = useMemo(
    () =>
      round2(
        accounts
          .filter((a) => a.kind === 'momo')
          .reduce((s, a) => s + (asOfBalanceById.get(a.id) ?? Number(a.balance || 0)), 0)
      ),
    [accounts, asOfBalanceById]
  );
  const systemBank = useMemo(
    () =>
      round2(
        accounts
          .filter((a) => a.kind === 'bank')
          .reduce((s, a) => s + (asOfBalanceById.get(a.id) ?? Number(a.balance || 0)), 0)
      ),
    [accounts, asOfBalanceById]
  );

  const accountNameById = useMemo(() => {
    const m = new Map<string, string>();
    for (const a of accounts) m.set(a.id, a.name);
    return m;
  }, [accounts]);

  const invoiceById = useMemo(() => {
    const m = new Map<string, Invoice>();
    for (const inv of workspace?.invoices || []) {
      if (inv.businessId === bizId) m.set(inv.id, inv);
    }
    return m;
  }, [workspace?.invoices, bizId]);

  const resolvePaymentChannel = (p: Payment): DailyClosingChannel => {
    const accKind = p.moneyAccountId ? accountKindById.get(p.moneyAccountId) : undefined;
    if (accKind) return accKind;
    const m = String(p.method || '').toLowerCase();
    if (m.includes('momo') || m.includes('mobile')) return 'momo';
    if (m.includes('bank') || m.includes('card') || m.includes('cheque') || m.includes('transfer')) {
      return 'bank';
    }
    return 'cash';
  };

  // Preloaded system income already in the system for closingDate (Cash / MoMo / Bank Transfer)
  const systemReceiptsData = useMemo(() => {
    let cash = 0;
    let momo = 0;
    let bank = 0;
    const items: Array<{
      payment: Payment;
      channel: DailyClosingChannel;
      accountName: string;
      sourceKind: 'New Invoice Deposit' | 'Invoice / Debt Payment' | 'Online / Paystack';
    }> = [];

    for (const p of workspace?.payments || []) {
      if (p.businessId !== bizId || !(p.paymentDate || '').startsWith(closingDate)) continue;
      const amt = Number(p.amount || 0);
      const channel = resolvePaymentChannel(p);
      if (channel === 'momo') momo += amt;
      else if (channel === 'bank') bank += amt;
      else cash += amt;

      const inv = p.invoiceId ? invoiceById.get(p.invoiceId) : undefined;
      const noteLow = `${p.notes || ''} ${p.reference || ''}`.toLowerCase();
      let sourceKind: 'New Invoice Deposit' | 'Invoice / Debt Payment' | 'Online / Paystack' =
        'Invoice / Debt Payment';
      if (noteLow.includes('paystack') || noteLow.includes('online')) {
        sourceKind = 'Online / Paystack';
      } else if (inv) {
        const invDate = (inv.issueDate || '').slice(0, 10);
        const payDate = (p.paymentDate || '').slice(0, 10);
        const dtMs = Math.abs(
          new Date(p.createdAt || '').getTime() - new Date(inv.createdAt || '').getTime()
        );
        if (
          invDate === payDate &&
          ((Number.isFinite(dtMs) && dtMs < 120_000) || noteLow.includes('initial'))
        ) {
          sourceKind = 'New Invoice Deposit';
        }
      }

      const defaultAccName =
        accounts.find((a) => a.kind === channel)?.name ||
        (channel === 'momo' ? 'MoMo' : channel === 'bank' ? 'Bank' : 'Cash Desk');
      items.push({
        payment: p,
        channel,
        accountName: (p.moneyAccountId && accountNameById.get(p.moneyAccountId)) || defaultAccName,
        sourceKind,
      });
    }

    return {
      breakdown: {
        cash: round2(cash),
        momo: round2(momo),
        bank: round2(bank),
        total: round2(cash + momo + bank),
        count: items.length,
      },
      items,
    };
  }, [workspace?.payments, bizId, closingDate, accountKindById, accounts, accountNameById, invoiceById]);

  const systemReceiptsBreakdown = systemReceiptsData.breakdown;
  const systemReceiptsList = systemReceiptsData.items;

  // Preloaded system expenses already in the system for closingDate (Cash / MoMo / Bank Transfer)
  const systemExpensesData = useMemo(() => {
    let cash = 0;
    let momo = 0;
    let bank = 0;
    const items: Array<{
      expense: ExpenseRecord;
      channel: DailyClosingChannel;
      accountName: string;
    }> = [];

    for (const e of workspace?.expenses || []) {
      if (
        e.businessId !== bizId ||
        !(e.date || '').startsWith(closingDate) ||
        (editingClosing && e.source === 'daily_closing' && e.sourceId === editingClosing.id)
      ) {
        continue;
      }
      const amt = Number(e.amount || 0);
      const accKind = e.moneyAccountId ? accountKindById.get(e.moneyAccountId) : undefined;
      const channel: DailyClosingChannel =
        accKind === 'momo' ? 'momo' : accKind === 'bank' ? 'bank' : 'cash';
      if (channel === 'momo') momo += amt;
      else if (channel === 'bank') bank += amt;
      else cash += amt;

      const defaultAccName =
        accounts.find((a) => a.kind === channel)?.name ||
        (channel === 'momo' ? 'MoMo' : channel === 'bank' ? 'Bank' : 'Cash Desk');
      items.push({
        expense: e,
        channel,
        accountName: (e.moneyAccountId && accountNameById.get(e.moneyAccountId)) || defaultAccName,
      });
    }

    return {
      breakdown: {
        cash: round2(cash),
        momo: round2(momo),
        bank: round2(bank),
        total: round2(cash + momo + bank),
        count: items.length,
      },
      items,
    };
  }, [workspace?.expenses, bizId, closingDate, editingClosing, accountKindById, accounts, accountNameById]);

  const systemExpensesBreakdown = systemExpensesData.breakdown;
  const systemExpensesList = systemExpensesData.items;

  // Non-off-system movement entries (transfers, deposits, withdrawals, expenses, susu).
  // Kept strictly separate from off_system_sale so closing balance − system records has zero circularity.
  const baseMovementEntries: DailyClosingEntry[] = useMemo(() => {
    const list: DailyClosingEntry[] = [];

    for (const r of cashDeposits) {
      const amt = round2(Number(r.amount || 0));
      if (amt <= 0) continue;
      list.push({
        id: r.id,
        type: 'cash_deposit',
        channel: 'cash',
        moneyAccountId: r.bankAccountId || undefined,
        targetAccountId: r.bankAccountId || undefined,
        description: r.note.trim() || 'Cash deposited to bank',
        reference: r.reference.trim() || undefined,
        amount: amt,
      });
    }

    for (const r of momoToBanks) {
      const amt = round2(Number(r.amount || 0));
      if (amt <= 0) continue;
      list.push({
        id: r.id,
        type: 'momo_to_bank',
        channel: 'momo',
        moneyAccountId: r.momoAccountId || undefined,
        targetAccountId: r.bankAccountId || undefined,
        description: r.note.trim() || 'MoMo deposited to bank',
        reference: r.reference.trim() || undefined,
        amount: amt,
      });
    }

    for (const r of accountMovements) {
      const amt = round2(Number(r.amount || 0));
      if (amt <= 0) continue;
      if (r.kind === 'bank_to_cash') {
        list.push({
          id: r.id,
          type: 'bank_drawing',
          channel: 'bank',
          drawingPurpose: 'to_cash',
          moneyAccountId: r.accountId || undefined,
          description: r.note.trim() || 'Bank withdrawal to shop cash',
          reference: r.reference.trim() || undefined,
          amount: amt,
        });
      } else if (r.kind === 'bank_personal') {
        list.push({
          id: r.id,
          type: 'bank_drawing',
          channel: 'bank',
          drawingPurpose: 'personal',
          moneyAccountId: r.accountId || undefined,
          description: r.note.trim() || 'Bank drawing (personal use)',
          reference: r.reference.trim() || undefined,
          amount: amt,
        });
      } else if (r.kind === 'bank_to_bank') {
        if (!r.accountId || !r.targetAccountId || r.accountId === r.targetAccountId) continue;
        list.push({
          id: r.id,
          type: 'bank_to_bank',
          channel: 'bank',
          moneyAccountId: r.accountId,
          targetAccountId: r.targetAccountId,
          description: r.note.trim() || 'Bank-to-bank internal transfer',
          reference: r.reference.trim() || undefined,
          amount: amt,
        });
      } else if (r.kind === 'momo_to_cash') {
        list.push({
          id: r.id,
          type: 'momo_withdrawal',
          channel: 'momo',
          moneyAccountId: r.accountId || undefined,
          description: r.note.trim() || 'MoMo withdrawal to shop cash',
          reference: r.reference.trim() || undefined,
          amount: amt,
        });
      } else {
        list.push({
          id: r.id,
          type: 'cash_to_momo',
          channel: 'cash',
          targetAccountId: r.accountId || undefined,
          moneyAccountId: r.accountId || undefined,
          description: r.note.trim() || 'Shop cash deposited to MoMo',
          reference: r.reference.trim() || undefined,
          amount: amt,
        });
      }
    }

    for (const r of businessExpenses) {
      const amt = round2(Number(r.amount || 0));
      if (amt <= 0) continue;
      list.push({
        id: r.id,
        type: 'office_expense',
        channel: r.channel,
        moneyAccountId: r.channel !== 'cash' ? r.accountId || undefined : undefined,
        category: r.category || OFFICE_EXPENSE_CATEGORIES[0],
        description: r.description.trim() || r.category || 'Business expense',
        reference: r.reference.trim() || undefined,
        amount: amt,
      });
    }

    for (const r of personalExpenses) {
      const amt = round2(Number(r.amount || 0));
      if (amt <= 0) continue;
      list.push({
        id: r.id,
        type: 'personal_expense',
        channel: r.channel,
        moneyAccountId: r.channel !== 'cash' ? r.accountId || undefined : undefined,
        description: r.description.trim() || 'Personal expense',
        reference: r.reference.trim() || undefined,
        amount: amt,
      });
    }

    for (const r of susuRows) {
      const amt = round2(Number(r.amount || 0));
      if (amt <= 0) continue;
      list.push({
        id: r.id,
        type: 'susu',
        channel: r.channel,
        moneyAccountId: r.channel === 'momo' ? r.accountId || undefined : undefined,
        description: r.description.trim() || 'Weekly susu contribution',
        reference: r.reference.trim() || undefined,
        amount: amt,
      });
    }

    return list;
  }, [cashDeposits, momoToBanks, accountMovements, businessExpenses, personalExpenses, susuRows]);

  const baseTotals = useMemo(() => computeClosingTotals(baseMovementEntries), [baseMovementEntries]);

  // Base balances as of closingDate (before this closing's entries)
  const baseSystemCash = systemCash;
  const baseSystemMomo = systemMomo;
  const baseSystemBank = systemBank;

  // Records kept in the system (including today's system receipts/expenses & any recorded transfers/expenses/susu,
  // BEFORE auto-calculated off-system receipts).
  const systemRecordedCash = round2(baseSystemCash + baseTotals.cashDelta);
  const systemRecordedMomo = round2(baseSystemMomo + baseTotals.momoDelta);
  const systemRecordedBank = round2(baseSystemBank + baseTotals.bankDelta);

  // Per-bank balances kept in the system BEFORE auto-calculated off-system bank transfers
  const perBankBase = useMemo(() => {
    const defaultBankId = bankAccounts[0]?.id;
    return bankAccounts.map((ba) => {
      let sysIn = 0;
      let sysOut = 0;
      for (const item of systemReceiptsList) {
        if (item.channel !== 'bank') continue;
        const targetId =
          item.payment.moneyAccountId && accountKindById.get(item.payment.moneyAccountId) === 'bank'
            ? item.payment.moneyAccountId
            : defaultBankId;
        if (targetId === ba.id) sysIn += Number(item.payment.amount || 0);
      }
      for (const item of systemExpensesList) {
        if (item.channel !== 'bank') continue;
        if (item.expense.moneyAccountId === ba.id) sysOut += Number(item.expense.amount || 0);
      }

      let baseOffIn = 0;
      let baseOffOut = 0;
      for (const e of baseMovementEntries) {
        if (e.type === 'cash_deposit') {
          if ((e.targetAccountId || e.moneyAccountId || defaultBankId) === ba.id) baseOffIn += e.amount;
        } else if (e.type === 'momo_to_bank') {
          if ((e.targetAccountId || defaultBankId) === ba.id) baseOffIn += e.amount;
        } else if (e.type === 'bank_to_bank') {
          if (e.moneyAccountId && e.targetAccountId && e.moneyAccountId !== e.targetAccountId) {
            if (e.moneyAccountId === ba.id) baseOffOut += e.amount;
            if (e.targetAccountId === ba.id) baseOffIn += e.amount;
          }
        } else if (e.type === 'bank_drawing') {
          if ((e.moneyAccountId || defaultBankId) === ba.id) baseOffOut += e.amount;
        } else if ((e.type === 'office_expense' || e.type === 'personal_expense') && e.channel === 'bank') {
          if ((e.moneyAccountId || defaultBankId) === ba.id) baseOffOut += e.amount;
        }
      }

      const asOfSystemBal = round2(asOfBalanceById.get(ba.id) ?? Number(ba.balance || 0));
      const sysInR = round2(sysIn);
      const sysOutR = round2(sysOut);
      const openingBalance = round2(asOfSystemBal - sysInR + sysOutR);
      const baseOffInR = round2(baseOffIn);
      const baseOffOutR = round2(baseOffOut);
      const systemRecordedClosing = round2(openingBalance + sysInR + baseOffInR - sysOutR - baseOffOutR);
      const rawStr = bankActualInputs[ba.id];
      const hasInput = rawStr !== undefined && rawStr.trim() !== '' && Number.isFinite(Number(rawStr));
      const rawDiff = hasInput ? round2(Number(rawStr) - systemRecordedClosing) : 0;
      const derivedOutside = hasInput ? Math.max(0, rawDiff) : 0;
      // Staff mode compares total bank transfers received today against today's system invoice payments only
      // (never revealing opening or overall bank account balances)
      const staffRawDiff = hasInput ? round2(Number(rawStr) - sysInR) : 0;
      const staffDerivedOutside = hasInput ? Math.max(0, staffRawDiff) : 0;

      return {
        moneyAccountId: ba.id,
        accountName: ba.name,
        openingBalance,
        sysIn: sysInR,
        sysOut: sysOutR,
        baseOffIn: baseOffInR,
        baseOffOut: baseOffOutR,
        systemRecordedClosing,
        hasInput,
        enteredClosing: hasInput ? round2(Number(rawStr)) : systemRecordedClosing,
        enteredStaffReceived: hasInput ? round2(Number(rawStr)) : sysInR,
        rawDiff,
        derivedOutside,
        staffRawDiff,
        staffDerivedOutside,
      };
    });
  }, [
    bankAccounts,
    systemReceiptsList,
    systemExpensesList,
    accountKindById,
    baseMovementEntries,
    asOfBalanceById,
    bankActualInputs,
  ]);

  // Confirmed money left from the previous working day (recorded on Welcome page at first login)
  const openingConfirmationForDate = useMemo(
    () =>
      (workspace?.openingCashConfirmations || []).find(
        (o) => o.businessId === bizId && o.businessDate === closingDate
      ) || null,
    [workspace?.openingCashConfirmations, bizId, closingDate]
  );
  const confirmedOpeningCash = openingConfirmationForDate
    ? round2(Number(openingConfirmationForDate.confirmedAmount || 0))
    : null;

  // Opening balance BEFORE closingDate's preloaded system receipts/expenses
  const openingBeforeTodayCash = round2(
    baseSystemCash - (systemReceiptsBreakdown.cash - systemExpensesBreakdown.cash)
  );
  const todaySystemCashNet = round2(systemRecordedCash - openingBeforeTodayCash);

  // Auto-calculate (not in system):
  // - Cash (CEO & Staff): (closing cash balance − confirmed previous working day cash when confirmed) − today's system cash records
  // - MoMo & Bank (CEO): closing account balance − full system account balance (includes opening + transfers/expenses)
  // - MoMo & Bank (Staff): total money received for the day (incl. system invoice payments) − today's system invoice payments only
  //   (keeps overall MoMo & Bank account balances strictly hidden and CEO-only)
  const hasActualCashInput = actualCashInput.trim() !== '' && Number.isFinite(Number(actualCashInput));
  const enteredCashNetOfOpening = hasActualCashInput
    ? round2(Number(actualCashInput) - (confirmedOpeningCash ?? 0))
    : 0;
  const rawCashOutsideDiff = hasActualCashInput
    ? confirmedOpeningCash !== null
      ? round2(enteredCashNetOfOpening - todaySystemCashNet)
      : round2(Number(actualCashInput) - systemRecordedCash)
    : 0;
  const cashOutsideBox = hasActualCashInput ? Math.max(0, rawCashOutsideDiff) : 0;

  const hasActualMomoInput =
    actualMomoInput !== null &&
    actualMomoInput.trim() !== '' &&
    Number.isFinite(Number(actualMomoInput));
  const momoBaseline = isCeo ? systemRecordedMomo : systemReceiptsBreakdown.momo;
  const rawMomoOutsideDiff = hasActualMomoInput ? round2(Number(actualMomoInput) - momoBaseline) : 0;
  const momoOutsideBox = hasActualMomoInput ? Math.max(0, rawMomoOutsideDiff) : 0;
  const staffMomoBelowSystem = !isCeo && hasActualMomoInput && rawMomoOutsideDiff < -0.009;

  const hasAnyPerBankInput = perBankBase.some((b) => b.hasInput);
  const hasAggregateBankInput =
    actualBankInput !== null &&
    actualBankInput.trim() !== '' &&
    Number.isFinite(Number(actualBankInput));
  const hasActualBankInput = perBankBase.length > 0 ? hasAnyPerBankInput : hasAggregateBankInput;
  const bankBaseline = isCeo ? systemRecordedBank : systemReceiptsBreakdown.bank;
  const rawBankOutsideDiff =
    perBankBase.length > 0
      ? round2(
          perBankBase.reduce(
            (s, b) => s + (b.hasInput ? (isCeo ? b.rawDiff : b.staffRawDiff) : 0),
            0
          )
        )
      : hasAggregateBankInput
        ? round2(Number(actualBankInput) - bankBaseline)
        : 0;
  const bankOutsideBox =
    perBankBase.length > 0
      ? round2(
          perBankBase.reduce(
            (s, b) => s + (isCeo ? b.derivedOutside : b.staffDerivedOutside),
            0
          )
        )
      : hasAggregateBankInput
        ? Math.max(0, rawBankOutsideDiff)
        : 0;
  const staffBankBelowSystem =
    !isCeo &&
    (perBankBase.length > 0
      ? perBankBase.some((b) => b.hasInput && b.staffRawDiff < -0.009)
      : hasAggregateBankInput && rawBankOutsideDiff < -0.009);

  const totalCashReceivedToday = round2(systemReceiptsBreakdown.cash + cashOutsideBox);
  const totalMomoReceivedToday = round2(systemReceiptsBreakdown.momo + momoOutsideBox);
  const totalBankReceivedToday = round2(systemReceiptsBreakdown.bank + bankOutsideBox);
  const effectiveTotalReceived = round2(
    totalCashReceivedToday + totalMomoReceivedToday + totalBankReceivedToday
  );
  const salesNotInSystem = round2(cashOutsideBox + momoOutsideBox + bankOutsideBox);

  // Compile all form sections + auto-calculated off-system entries into canonical DailyClosingEntry[] for the backend
  const compiledEntries: DailyClosingEntry[] = useMemo(() => {
    const list: DailyClosingEntry[] = [];

    if (cashOutsideBox > 0) {
      list.push({
        id: 'auto-offsys-cash',
        type: 'off_system_sale',
        channel: 'cash',
        description: 'Physical cash received (auto: closing balance − system records)',
        amount: cashOutsideBox,
      });
    }
    if (momoOutsideBox > 0) {
      list.push({
        id: 'auto-offsys-momo',
        type: 'off_system_sale',
        channel: 'momo',
        moneyAccountId: receivingMomoAccountId || undefined,
        description: 'MoMo received (auto: closing balance − system records)',
        amount: momoOutsideBox,
      });
    }
    if (perBankBase.length > 0) {
      for (const b of perBankBase) {
        const bankOutsideAmt = isCeo ? b.derivedOutside : b.staffDerivedOutside;
        if (bankOutsideAmt <= 0) continue;
        list.push({
          id: `auto-offsys-bank-${b.moneyAccountId}`,
          type: 'off_system_sale',
          channel: 'bank',
          moneyAccountId: b.moneyAccountId,
          description: isCeo
            ? `Bank transfer received (auto: ${b.accountName} closing − system records)`
            : `Bank transfer received (auto: ${b.accountName} total received − system invoice payments)`,
          amount: bankOutsideAmt,
        });
      }
    } else if (bankOutsideBox > 0) {
      list.push({
        id: 'auto-offsys-bank',
        type: 'off_system_sale',
        channel: 'bank',
        moneyAccountId: receivingBankAccountId || undefined,
        description: isCeo
          ? 'Bank transfer received (auto: closing balance − system records)'
          : 'Bank transfer received (auto: total received − system invoice payments)',
        amount: bankOutsideBox,
      });
    }

    return [...list, ...baseMovementEntries];
  }, [
    isCeo,
    cashOutsideBox,
    momoOutsideBox,
    receivingMomoAccountId,
    perBankBase,
    bankOutsideBox,
    receivingBankAccountId,
    baseMovementEntries,
  ]);

  const totals = useMemo(() => computeClosingTotals(compiledEntries), [compiledEntries]);

  // Today's per-channel net movement (includes preloaded system receipts & expenses + off-system & transfers)
  const expectedCashTodayNet = round2(
    systemReceiptsBreakdown.cash +
      totals.offSystemCash +
      totals.bankDrawToCash +
      totals.momoWithdrawToCash -
      systemExpensesBreakdown.cash -
      totals.cashDepositToBank -
      totals.cashDepositToMomo -
      totals.officeExpCash -
      totals.personalExpCash -
      totals.susuCash
  );
  const expectedMomoTodayNet = round2(
    systemReceiptsBreakdown.momo +
      totals.offSystemMomo +
      totals.cashDepositToMomo -
      systemExpensesBreakdown.momo -
      totals.momoDepositToBank -
      totals.momoWithdrawToCash -
      totals.officeExpMomo -
      totals.personalExpMomo -
      totals.susuMomo
  );
  const expectedBankTodayNet = round2(
    systemReceiptsBreakdown.bank +
      totals.offSystemBank +
      totals.cashDepositToBank +
      totals.momoDepositToBank -
      systemExpensesBreakdown.bank -
      totals.bankDrawToCash -
      totals.bankDrawPersonal -
      totals.officeExpBank -
      totals.personalExpBank
  );

  const openingBeforeTodayMomo = round2(
    baseSystemMomo - (systemReceiptsBreakdown.momo - systemExpensesBreakdown.momo)
  );
  const openingBeforeTodayBank = round2(
    baseSystemBank - (systemReceiptsBreakdown.bank - systemExpensesBreakdown.bank)
  );

  // Expected closing balances (matches server formula: asOfSystemBalance + off-system delta)
  const expectedCash = round2(baseSystemCash + totals.cashDelta);
  const expectedMomo = round2(baseSystemMomo + totals.momoDelta);
  const expectedBank = round2(baseSystemBank + totals.bankDelta);

  // Per-bank account reconciliation (includes system bank receipts/expenses + auto-calculated bank off-system transfers)
  const perBankRows: DailyClosingBankReconciliation[] = useMemo(() => {
    return perBankBase.map((b) => {
      const inR = round2(b.sysIn + b.baseOffIn + b.derivedOutside);
      const outR = round2(b.sysOut + b.baseOffOut);
      const expectedClosing = round2(b.openingBalance + inR - outR);
      const actualClosing = b.hasInput ? b.enteredClosing : expectedClosing;
      const variance = round2(actualClosing - expectedClosing);
      return {
        moneyAccountId: b.moneyAccountId,
        accountName: b.accountName,
        openingBalance: b.openingBalance,
        cashIn: inR,
        cashOut: outR,
        systemIn: b.sysIn,
        systemOut: b.sysOut,
        expectedClosing,
        actualClosing: Number.isFinite(actualClosing) ? actualClosing : expectedClosing,
        variance: Number.isFinite(variance) ? variance : 0,
        reconciled: Math.abs(variance) < 0.01,
      };
    });
  }, [perBankBase]);

  const perBankActualSum = round2(perBankRows.reduce((s, r) => s + r.actualClosing, 0));

  const actualCashNum = hasActualCashInput ? round2(Number(actualCashInput)) : expectedCash;
  const actualCashAfterOpeningDeduction =
    confirmedOpeningCash !== null ? round2(actualCashNum - confirmedOpeningCash) : actualCashNum;
  const expectedCashAfterOpeningDeduction =
    confirmedOpeningCash !== null ? round2(expectedCash - openingBeforeTodayCash) : expectedCash;
  const actualMomoNum = hasActualMomoInput ? round2(Number(actualMomoInput)) : expectedMomo;
  const actualBankNum =
    perBankRows.length > 0
      ? perBankActualSum
      : hasAggregateBankInput
        ? round2(Number(actualBankInput))
        : expectedBank;

  const cashVar =
    confirmedOpeningCash !== null
      ? round2(actualCashAfterOpeningDeduction - expectedCashAfterOpeningDeduction)
      : round2(actualCashNum - expectedCash);
  const momoVar = round2(actualMomoNum - expectedMomo);
  const bankVar = round2(actualBankNum - expectedBank);
  const isBankReconciled = Math.abs(bankVar) < 0.01 && perBankRows.every((br) => br.reconciled);

  // Physical cash inflows & outflows reconciliation proof
  const cashWithdrawalsIn = round2(totals.bankDrawToCash + totals.momoWithdrawToCash);
  const cashExpensesAll = round2(
    systemExpensesBreakdown.cash + totals.officeExpCash + totals.personalExpCash
  );
  const cashDepositsOut = round2(totals.cashDepositToBank + totals.cashDepositToMomo);
  const totalPhysicalCashAvailable = round2(totalCashReceivedToday + cashWithdrawalsIn);
  const netCashRetainedActual = round2(actualCashNum - openingBeforeTodayCash);
  const totalPhysicalCashAccounted = round2(
    cashDepositsOut + cashExpensesAll + totals.susuCash + netCashRetainedActual
  );

  // Cash & MoMo Income Generated Proof (matches user's end-of-day Cash + MoMo equation):
  // MoMo received (sys + outside) + Physical cash received (sys + outside)
  // === (Cash left at EOD + Cash deposit to bank + MoMo balance left + MoMo deposit to bank
  //      + Cash & MoMo expenses & Susu - Bank->Cash withdrawals)
  //     - (Physical cash from previous day + Previous MoMo balance)
  const previousClosingRecord = useMemo(
    () => closings.find((c) => (c.closingDate || '') < closingDate) || null,
    [closings, closingDate]
  );
  const cashAndMomoIncomeGenerated = round2(totalCashReceivedToday + totalMomoReceivedToday);
  const cashAndMomoOutflowsAndSusu = round2(
    systemExpensesBreakdown.cash +
      systemExpensesBreakdown.momo +
      totals.officeExpCash +
      totals.officeExpMomo +
      totals.personalExpCash +
      totals.personalExpMomo +
      totals.susuTotal
  );
  const cashAndMomoAccountedGross = round2(
    actualCashNum +
      totals.cashDepositToBank +
      actualMomoNum +
      totals.momoDepositToBank +
      cashAndMomoOutflowsAndSusu -
      totals.bankDrawToCash
  );
  const cashAndMomoOpeningPrevDay = round2(openingBeforeTodayCash + openingBeforeTodayMomo);
  const cashAndMomoAccountedIncome = round2(
    cashAndMomoAccountedGross - cashAndMomoOpeningPrevDay
  );
  const cashAndMomoIncomeDiff = round2(
    cashAndMomoAccountedIncome - cashAndMomoIncomeGenerated
  );

  // End-of-day balancing equation (All channels: Cash + MoMo + Direct Bank Transfers):
  // Total day's income generated (system + off-system across Cash, MoMo & Bank)
  // MUST equal all outflows today (system + off-system expenses, drawings, susu)
  // + net counted retained change across Cash, MoMo & Bank.
  const totalOutflowsToday = round2(
    systemExpensesBreakdown.total +
      totals.officeExpTotal +
      totals.personalExpTotal +
      totals.bankDrawPersonal +
      totals.susuTotal
  );
  const totalDayMoneyRetainedActual = round2(
    (actualCashNum - openingBeforeTodayCash) +
      (actualMomoNum - openingBeforeTodayMomo) +
      (actualBankNum - openingBeforeTodayBank)
  );
  const totalMoneyAccountedFor = round2(totalOutflowsToday + totalDayMoneyRetainedActual);
  const totalMoneyReceivedForBalance = round2(
    systemReceiptsBreakdown.total + totals.offSystemTotal
  );
  const dayBalanceDiff = round2(totalMoneyAccountedFor - totalMoneyReceivedForBalance);
  const isDayBalanced = isCeo
    ? Math.abs(cashVar) < 0.01 &&
      Math.abs(momoVar) < 0.01 &&
      isBankReconciled &&
      Math.abs(cashAndMomoIncomeDiff) < 0.01 &&
      Math.abs(dayBalanceDiff) < 0.01
    : Math.abs(cashVar) < 0.01 && !staffMomoBelowSystem && !staffBankBelowSystem;

  function resetAllFormFields() {
    setReceivingMomoAccountId('');
    setReceivingBankAccountId('');
    setCashDeposits([]);
    setMomoToBanks([]);
    setAccountMovements([]);
    setBusinessExpenses([]);
    setPersonalExpenses([]);
    setSusuRows([]);
    setActualCashInput('');
    setActualMomoInput(null);
    setActualBankInput(null);
    setBankActualInputs({});
    setNotes('');
    setEditReason('');
  }

  function startCeoEdit(c: DailyClosingRecord) {
    if (!isCeo || c.redacted) return;
    resetAllFormFields();
    setEditingClosing(c);
    setClosingDate(c.closingDate);

    let legacyMomoAcc = '';
    let legacyBankAcc = '';
    const nextCashDep: DepositRow[] = [];
    const nextMomoBank: MomoToBankRow[] = [];
    const nextMovements: AccountMovementRow[] = [];
    const nextBizExp: ExpenseRow[] = [];
    const nextPersExp: ExpenseRow[] = [];
    const nextSusu: SusuRow[] = [];

    for (const e of c.entries || []) {
      if (e.type === 'off_system_sale') {
        if (e.channel === 'momo') {
          if (!legacyMomoAcc && e.moneyAccountId) legacyMomoAcc = e.moneyAccountId;
        } else if (e.channel === 'bank') {
          if (!legacyBankAcc && e.moneyAccountId) legacyBankAcc = e.moneyAccountId;
        }
      } else if (e.type === 'cash_deposit') {
        nextCashDep.push({
          id: e.id,
          amount: String(e.amount),
          bankAccountId: e.targetAccountId || e.moneyAccountId || '',
          reference: e.reference || '',
          note: e.description,
        });
      } else if (e.type === 'momo_to_bank') {
        nextMomoBank.push({
          id: e.id,
          amount: String(e.amount),
          momoAccountId: e.moneyAccountId || '',
          bankAccountId: e.targetAccountId || '',
          reference: e.reference || '',
          note: e.description,
        });
      } else if (e.type === 'bank_drawing') {
        nextMovements.push({
          id: e.id,
          kind: e.drawingPurpose === 'to_cash' ? 'bank_to_cash' : 'bank_personal',
          accountId: e.moneyAccountId || '',
          amount: String(e.amount),
          note: e.description,
          reference: e.reference || '',
        });
      } else if (e.type === 'bank_to_bank') {
        nextMovements.push({
          id: e.id,
          kind: 'bank_to_bank',
          accountId: e.moneyAccountId || '',
          targetAccountId: e.targetAccountId || '',
          amount: String(e.amount),
          note: e.description,
          reference: e.reference || '',
        });
      } else if (e.type === 'momo_withdrawal') {
        nextMovements.push({
          id: e.id,
          kind: 'momo_to_cash',
          accountId: e.moneyAccountId || '',
          amount: String(e.amount),
          note: e.description,
          reference: e.reference || '',
        });
      } else if (e.type === 'cash_to_momo') {
        nextMovements.push({
          id: e.id,
          kind: 'cash_to_momo',
          accountId: e.targetAccountId || e.moneyAccountId || '',
          amount: String(e.amount),
          note: e.description,
          reference: e.reference || '',
        });
      } else if (e.type === 'office_expense') {
        nextBizExp.push({
          id: e.id,
          description: e.description,
          category: e.category || OFFICE_EXPENSE_CATEGORIES[0],
          channel: e.channel,
          accountId: e.moneyAccountId || '',
          amount: String(e.amount),
          reference: e.reference || '',
        });
      } else if (e.type === 'personal_expense') {
        nextPersExp.push({
          id: e.id,
          description: e.description,
          category: '',
          channel: e.channel,
          accountId: e.moneyAccountId || '',
          amount: String(e.amount),
          reference: e.reference || '',
        });
      } else if (e.type === 'susu') {
        nextSusu.push({
          id: e.id,
          description: e.description,
          channel: e.channel === 'momo' ? 'momo' : 'cash',
          accountId: e.moneyAccountId || '',
          amount: String(e.amount),
          reference: e.reference || '',
        });
      }
    }

    if (legacyMomoAcc) setReceivingMomoAccountId(legacyMomoAcc);
    if (legacyBankAcc) setReceivingBankAccountId(legacyBankAcc);
    setCashDeposits(nextCashDep);
    setMomoToBanks(nextMomoBank);
    setAccountMovements(nextMovements);
    setBusinessExpenses(nextBizExp);
    setPersonalExpenses(nextPersExp);
    setSusuRows(nextSusu);
    setActualCashInput(String(c.actualCash));
    setActualMomoInput(String(c.actualMomo));
    setActualBankInput(String(c.actualBank));
    const bankMap: Record<string, string> = {};
    for (const br of c.bankReconciliations || []) {
      bankMap[br.moneyAccountId] = String(br.actualClosing);
    }
    setBankActualInputs(bankMap);
    setApplyToAccounts(c.postedToAccounts !== false);
    setNotes(c.notes || '');
    setViewingClosing(null);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function cancelCeoEdit() {
    setEditingClosing(null);
    resetAllFormFields();
  }

  async function submitClosing(e: React.FormEvent) {
    e.preventDefault();
    if (!isDayBalanced) {
      toast(
        isCeo
          ? `Day does not balance yet (difference: ${dayBalanceDiff >= 0 ? '+' : ''}${formatMoney(dayBalanceDiff, currency)}). Record any missing expense, deposit, or withdrawal, or recount Cash, MoMo & Bank until balanced.`
          : staffMomoBelowSystem || staffBankBelowSystem
            ? 'MoMo or Bank transfer received for the day must include all invoice payments that went through the system today.'
            : `Physical cash does not balance yet (difference: ${cashVar >= 0 ? '+' : ''}${formatMoney(cashVar, currency)}). Record any missing cash expense, deposit, or withdrawal, or recount cash until balanced.`,
        'error'
      );
      return;
    }

    setBusy(true);
    try {
      const bankRecPayload =
        isCeo && perBankRows.length > 0
          ? perBankRows.map((br) => ({
              moneyAccountId: br.moneyAccountId,
              actualClosing: br.actualClosing,
            }))
          : undefined;

      if (editingClosing && isCeo) {
        await api.updateDailyClosing(editingClosing.id, {
          totalMoneyReceivedReported: effectiveTotalReceived,
          actualCash: actualCashNum,
          actualMomo: actualMomoNum,
          actualBank: actualBankNum,
          bankReconciliations: bankRecPayload,
          entries: compiledEntries,
          applyToAccounts,
          notes,
          editReason: editReason.trim() || undefined,
        });
        const closedDateLabel = formatDate(editingClosing.closingDate);
        setEditingClosing(null);
        resetAllFormFields();
        await refreshWorkspace();
        toast(`Daily closing for ${closedDateLabel} updated.`);
      } else {
        await api.createDailyClosing({
          businessId: bizId,
          closingDate,
          totalMoneyReceivedReported: effectiveTotalReceived,
          expectedCash,
          actualCash: actualCashNum,
          ...(isCeo
            ? {
                expectedMomo,
                actualMomo: actualMomoNum,
                expectedBank,
                actualBank: actualBankNum,
                bankReconciliations: bankRecPayload,
              }
            : {}),
          entries: compiledEntries,
          applyToAccounts,
          notes,
        });

        resetAllFormFields();
        await refreshWorkspace();
        toast(
          isCeo
            ? 'Daily closing approved and locked.'
            : 'Daily closing submitted and locked. Only the CEO can view or edit it.'
        );
      }
    } catch (err) {
      toast((err as Error).message, 'error');
    } finally {
      setBusy(false);
    }
  }

  function exportClosingCsv(c: DailyClosingRecord) {
    const headers = ['Section', 'Type', 'Description', 'Channel / Impact', 'Reference', `Amount (${currency})`];
    const rows: (string | number)[][] = [
      ['Summary', 'Closing Date', c.closingDate, '', '', ''],
      ['Summary', 'Closed By', c.closedBy, '', '', ''],
      ['Summary', 'Total Money Received', 'System + Off-System', '', '', c.totalReceiptsToday],
      ['Summary', 'Off-System Cash Sales', '', 'Cash', '', c.offSystemCashSales || 0],
      ['Summary', 'Off-System MoMo Sales', '', 'MoMo', '', c.offSystemMomoSales || 0],
      ['Summary', 'Off-System Bank Sales', '', 'Bank', '', c.offSystemBankSales || 0],
      ['Summary', 'Cash Deposited to Bank', '', 'Cash -> Bank', '', c.cashDepositsToBank || 0],
      ['Summary', 'MoMo Deposited to Bank', '', 'MoMo -> Bank', '', c.momoDepositsToBank || 0],
      ['Summary', 'Bank Drawings (Personal)', '', 'Bank', '', c.bankDrawingsPersonal || 0],
      ['Summary', 'Bank Withdrawals to Cash', '', 'Bank -> Cash', '', c.bankDrawingsToCash || 0],
      ['Summary', 'MoMo Withdrawals to Cash', '', 'MoMo -> Cash', '', c.momoWithdrawalsToCash || 0],
      ['Summary', 'Cash Deposited to MoMo', '', 'Cash -> MoMo', '', c.cashDepositsToMomo || 0],
      ['Summary', 'Business Expenses (Off-System)', '', '', '', c.officeExpensesTotal || 0],
      ['Summary', 'Personal Expenses', '', '', '', c.personalExpensesTotal || 0],
      ['Summary', 'Susu Contributed', '', '', '', c.susuContributionsTotal || 0],
      ['Reconciliation', 'Cash', `Expected ${c.expectedCash} | Actual ${c.actualCash}`, 'Variance', '', c.cashVariance],
      ...(c.openingCashConfirmed !== undefined
        ? [
            [
              'Opening Deduction',
              'Confirmed Previous Day Cash',
              `Confirmed by ${c.openingCashConfirmedBy || 'Staff'}`,
              'Deducted',
              '',
              -Number(c.openingCashConfirmed || 0),
            ],
            [
              'Opening Deduction',
              "Day's Closing Cash (After Deduction)",
              'Actual cash − Confirmed opening cash',
              'Cash',
              '',
              Number(
                c.closingCashAfterOpeningDeduction ??
                  round2(c.actualCash - Number(c.openingCashConfirmed || 0))
              ),
            ],
          ]
        : []),
      ['Reconciliation', 'MoMo', `Expected ${c.expectedMomo} | Actual ${c.actualMomo}`, 'Variance', '', c.momoVariance],
      ['Reconciliation', 'Bank', `Expected ${c.expectedBank} | Actual ${c.actualBank}`, 'Variance', '', c.bankVariance],
    ];
    for (const ent of c.entries || []) {
      rows.push([
        'Entry',
        ENTRY_TYPE_LABELS[ent.type] || ent.type,
        ent.description,
        formatImpactLabel(ent).text,
        ent.reference || ent.category || '',
        ent.amount,
      ]);
    }
    exportCsv(`daily-closing-${c.closingDate}.csv`, headers, rows);
  }

  function exportClosingPdf(c: DailyClosingRecord) {
    const netV = round2((c.cashVariance || 0) + (c.momoVariance || 0) + (c.bankVariance || 0));
    const rows: ReportPdfRow[] = [
      { cells: ['DAILY MONEY SUMMARY', '', ''], isSection: true },
      {
        cells: ['Total Money Received', 'System + Off-System', formatMoney(c.totalReceiptsToday || 0, currency)],
        isTotal: true,
        highlight: 'positive',
      },
      { cells: ['Off-System Cash Sales', '+Cash', formatMoney(c.offSystemCashSales || 0, currency)] },
      { cells: ['Off-System MoMo Sales', '+MoMo', formatMoney(c.offSystemMomoSales || 0, currency)] },
      ...(c.offSystemBankSales
        ? [{ cells: ['Off-System Bank Sales', '+Bank', formatMoney(c.offSystemBankSales, currency)] }]
        : []),
      { cells: ['Cash Deposited to Bank', '-Cash -> +Bank', formatMoney(c.cashDepositsToBank || 0, currency)] },
      ...(c.momoDepositsToBank
        ? [{ cells: ['MoMo Deposited to Bank', '-MoMo -> +Bank', formatMoney(c.momoDepositsToBank, currency)] }]
        : []),
      { cells: ['Bank Withdrawals to Shop Cash', '-Bank -> +Cash', formatMoney(c.bankDrawingsToCash || 0, currency)] },
      { cells: ['Bank Drawings (Personal Use)', '-Bank', formatMoney(c.bankDrawingsPersonal || 0, currency)] },
      ...(c.momoWithdrawalsToCash
        ? [{ cells: ['MoMo Withdrawals to Cash', '-MoMo -> +Cash', formatMoney(c.momoWithdrawalsToCash, currency)] }]
        : []),
      ...(c.cashDepositsToMomo
        ? [{ cells: ['Cash Deposited to MoMo', '-Cash -> +MoMo', formatMoney(c.cashDepositsToMomo, currency)] }]
        : []),
      { cells: ['Business Expenses (Off-System)', 'Business expense', formatMoney(c.officeExpensesTotal || 0, currency)] },
      { cells: ['Personal Expenses', 'Personal use', formatMoney(c.personalExpensesTotal || 0, currency)] },
      ...(c.susuContributionsTotal
        ? [{ cells: ['Susu Contributed', 'Daily savings', formatMoney(c.susuContributionsTotal, currency)] }]
        : []),
      { cells: ['BALANCE RECONCILIATION', '', ''], isSection: true },
      {
        cells: [
          'Cash on Hand',
          `Exp ${formatMoney(c.expectedCash, currency)} | Act ${formatMoney(c.actualCash, currency)}`,
          `${c.cashVariance >= 0 ? '+' : ''}${formatMoney(c.cashVariance, currency)}`,
        ],
        highlight: Math.abs(c.cashVariance) < 0.01 ? 'positive' : c.cashVariance < 0 ? 'negative' : undefined,
      },
      ...(c.openingCashConfirmed !== undefined
        ? [
            {
              cells: [
                'Confirmed Prev. Day Cash (Deducted)',
                `Confirmed by ${c.openingCashConfirmedBy || 'Staff'}`,
                `−${formatMoney(Number(c.openingCashConfirmed || 0), currency)}`,
              ],
            },
            {
              cells: [
                "Day's Closing Cash (After Deduction)",
                'Actual cash − Confirmed opening cash',
                formatMoney(
                  Number(
                    c.closingCashAfterOpeningDeduction ??
                      round2(c.actualCash - Number(c.openingCashConfirmed || 0))
                  ),
                  currency
                ),
              ],
            },
          ]
        : []),
      {
        cells: [
          'Mobile Money Float',
          `Exp ${formatMoney(c.expectedMomo, currency)} | Act ${formatMoney(c.actualMomo, currency)}`,
          `${c.momoVariance >= 0 ? '+' : ''}${formatMoney(c.momoVariance, currency)}`,
        ],
        highlight: Math.abs(c.momoVariance) < 0.01 ? 'positive' : c.momoVariance < 0 ? 'negative' : undefined,
      },
      {
        cells: [
          'Bank Accounts',
          `Exp ${formatMoney(c.expectedBank, currency)} | Act ${formatMoney(c.actualBank, currency)}`,
          `${c.bankVariance >= 0 ? '+' : ''}${formatMoney(c.bankVariance, currency)}`,
        ],
        highlight: Math.abs(c.bankVariance) < 0.01 ? 'positive' : c.bankVariance < 0 ? 'negative' : undefined,
      },
      {
        cells: ['Net Variance', '', `${netV >= 0 ? '+' : ''}${formatMoney(netV, currency)}`],
        isTotal: true,
        highlight: Math.abs(netV) < 0.01 ? 'positive' : netV < 0 ? 'negative' : undefined,
      },
    ];

    if (c.bankReconciliations && c.bankReconciliations.length > 0) {
      rows.push({ cells: ['BANK-BY-BANK RECONCILIATION', '', ''], isSection: true });
      for (const br of c.bankReconciliations) {
        rows.push({
          cells: [
            br.accountName,
            `Open ${formatMoney(br.openingBalance, currency)} | In +${formatMoney(br.cashIn, currency)} | Out -${formatMoney(br.cashOut, currency)} | Act ${formatMoney(br.actualClosing, currency)}`,
            `${br.variance >= 0 ? '+' : ''}${formatMoney(br.variance, currency)}`,
          ],
          highlight: br.reconciled ? 'positive' : br.variance < 0 ? 'negative' : undefined,
        });
      }
    }

    if (c.entries && c.entries.length > 0) {
      rows.push({ cells: [`ITEMIZED ENTRIES (${c.entries.length})`, '', ''], isSection: true });
      for (const ent of c.entries) {
        rows.push({
          cells: [
            `${ENTRY_TYPE_LABELS[ent.type] || ent.type}: ${ent.description}`,
            formatImpactLabel(ent).text,
            formatMoney(ent.amount, currency),
          ],
        });
      }
    }

    downloadFinancialReportPdf({
      business: activeBusiness ?? undefined,
      reportTitle: 'Daily Closing Report',
      periodLabel: `${formatDate(c.closingDate)} | Closed by ${c.closedBy}${c.postedToAccounts ? ' | Posted' : ''}`,
      headers: ['Item / Channel', 'Details / Impact', `Amount (${currency})`],
      rows,
      filenameSlug: `daily-closing-${c.closingDate}`,
    });
  }

  function exportAllClosingsCsv() {
    const headers = [
      'Date',
      'Total Money Received',
      'Off-System Sales',
      'Business Exp',
      'Personal Exp',
      'Cash -> Bank',
      'MoMo -> Bank',
      'Bank In',
      'Bank Out',
      'Susu',
      'Actual Cash',
      'Actual MoMo',
      'Actual Bank',
      'Bank Variance',
      'Net Variance',
      'Closed By',
      'Notes',
    ];
    const rows = closings.map((c) => [
      c.closingDate,
      c.totalReceiptsToday,
      c.offSystemTotalSales || 0,
      c.officeExpensesTotal || 0,
      c.personalExpensesTotal || 0,
      c.cashDepositsToBank || 0,
      c.momoDepositsToBank || 0,
      c.totalBankInflows ?? (c.cashDepositsToBank || 0),
      c.totalBankOutflows ?? round2((c.bankDrawingsPersonal || 0) + (c.bankDrawingsToCash || 0)),
      c.susuContributionsTotal || 0,
      c.actualCash,
      c.actualMomo,
      c.actualBank,
      c.bankVariance,
      round2((c.cashVariance || 0) + (c.momoVariance || 0) + (c.bankVariance || 0)),
      c.closedBy,
      c.notes || '',
    ]);
    exportCsv(`daily-closings-history-${today}.csv`, headers, rows);
  }

  // Automatic invoice preloading for the selected business date + all outstanding business invoices
  const invoicesOnDate = useMemo(() => {
    const bizPayments = (workspace?.payments || []).filter((p) => p.businessId === bizId);
    const paymentsByInv = new Map<string, Payment[]>();
    for (const p of bizPayments) {
      if (!p.invoiceId) continue;
      const arr = paymentsByInv.get(p.invoiceId) || [];
      arr.push(p);
      paymentsByInv.set(p.invoiceId, arr);
    }
    return (workspace?.invoices || [])
      .filter((inv) => inv.businessId === bizId && (inv.issueDate || '').startsWith(closingDate))
      .map((inv) => {
        const invPays = paymentsByInv.get(inv.id) || [];
        const paidOnDate = round2(
          invPays
            .filter((p) => (p.paymentDate || '').startsWith(closingDate))
            .reduce((s, p) => s + Number(p.amount || 0), 0)
        );
        const totalPaid = round2(Number(inv.paidAmount || 0));
        const balanceDue = Math.max(0, round2(Number(inv.total || 0) - totalPaid));
        const methods = Array.from(
          new Set(
            invPays.map((p) => {
              const acc = p.moneyAccountId ? accounts.find((a) => a.id === p.moneyAccountId) : undefined;
              if (acc) return acc.name;
              const m = String(p.method || '').toLowerCase();
              if (m.includes('momo') || m.includes('mobile')) return 'MoMo';
              if (m.includes('bank') || m.includes('transfer')) return 'Bank Transfer';
              if (m.includes('card')) return 'Card';
              return 'Cash';
            })
          )
        );
        const refs = invPays.map((p) => p.reference).filter(Boolean);
        const statusLabel: 'Written Off' | 'Fully Paid' | 'Partially Paid' | 'Unpaid' =
          inv.status === 'written_off'
            ? 'Written Off'
            : balanceDue <= 0.01 && Number(inv.total || 0) > 0
              ? 'Fully Paid'
              : totalPaid > 0.01
                ? 'Partially Paid'
                : 'Unpaid';
        return {
          invoice: inv,
          paidOnDate,
          totalPaid,
          balanceDue,
          methods,
          refs,
          statusLabel,
        };
      })
      .sort((a, b) => (b.invoice.createdAt || '').localeCompare(a.invoice.createdAt || ''));
  }, [workspace?.invoices, workspace?.payments, bizId, closingDate, accounts]);

  const totalInvoicesGeneratedToday = useMemo(
    () => round2(invoicesOnDate.reduce((s, r) => s + Number(r.invoice.total || 0), 0)),
    [invoicesOnDate]
  );

  const outstandingInvoices = useMemo(
    () =>
      (workspace?.invoices || [])
        .filter((inv) => {
          if (inv.businessId !== bizId) return false;
          if (inv.status === 'written_off' || inv.status === 'paid' || inv.status === 'draft') return false;
          return Number(inv.total || 0) - Number(inv.paidAmount || 0) > 0.01;
        })
        .map((inv) => ({
          invoice: inv,
          balanceDue: Math.max(0, round2(Number(inv.total || 0) - Number(inv.paidAmount || 0))),
        }))
        .sort((a, b) => b.balanceDue - a.balanceDue),
    [workspace?.invoices, bizId]
  );

  const totalOutstandingBalance = useMemo(
    () => round2(outstandingInvoices.reduce((s, r) => s + r.balanceDue, 0)),
    [outstandingInvoices]
  );

  // Categorized expense summary across the 7 standard buckets (system + newly added daily closing business expenses)
  const expenseBucketTotals = useMemo(() => {
    const map = new Map<StandardExpenseBucket, number>();
    for (const b of STANDARD_EXPENSE_BUCKETS) map.set(b, 0);
    for (const { expense: ex } of systemExpensesList) {
      const bucket = categorizeExpenseBucket(ex.category, ex.description);
      map.set(bucket, round2((map.get(bucket) || 0) + Number(ex.amount || 0)));
    }
    for (const r of businessExpenses) {
      const amt = round2(Number(r.amount || 0));
      if (amt <= 0) continue;
      const bucket = categorizeExpenseBucket(r.category, r.description);
      map.set(bucket, round2((map.get(bucket) || 0) + amt));
    }
    return STANDARD_EXPENSE_BUCKETS.map((bucket) => ({
      bucket,
      amount: map.get(bucket) || 0,
    }));
  }, [systemExpensesList, businessExpenses]);

  const totalDailyExpensesAll = round2(systemExpensesBreakdown.total + totals.officeExpTotal);
  const totalCompanyOpening = round2(openingBeforeTodayCash + openingBeforeTodayMomo + openingBeforeTodayBank);
  const totalCompanyClosing = round2(actualCashNum + actualMomoNum + actualBankNum);

  // Historical records filtering & monthly/annual summaries (CEO)
  const filteredClosings = useMemo(() => {
    if (!isCeo || historyFilterMode === 'all') return closings;
    return closings.filter((c) => {
      const d = c.closingDate || '';
      if (historyFilterMode === 'date') return d === historyFilterDate;
      if (historyFilterMode === 'month') return d.startsWith(historyFilterMonth);
      if (historyFilterMode === 'year') return d.startsWith(historyFilterYear);
      if (historyFilterMode === 'quarter') {
        const [yr, qStr] = historyFilterQuarter.split('-Q');
        const q = Number(qStr);
        if (!d.startsWith(`${yr}-`) || !Number.isFinite(q)) return false;
        const m = Number(d.slice(5, 7));
        return Math.floor((m - 1) / 3) + 1 === q;
      }
      return true;
    });
  }, [closings, isCeo, historyFilterMode, historyFilterDate, historyFilterMonth, historyFilterQuarter, historyFilterYear]);

  const filteredPeriodTotals = useMemo(() => {
    let receipts = 0;
    let expenses = 0;
    let deposits = 0;
    let netVar = 0;
    for (const c of filteredClosings) {
      receipts += Number(c.totalReceiptsToday || 0);
      expenses += Number(c.totalExpensesToday ?? c.officeExpensesTotal ?? 0);
      deposits += Number(c.cashDepositsToBank || 0) + Number(c.momoDepositsToBank || 0) + Number(c.cashDepositsToMomo || 0);
      netVar += Number(c.cashVariance || 0) + Number(c.momoVariance || 0) + Number(c.bankVariance || 0);
    }
    return {
      count: filteredClosings.length,
      receipts: round2(receipts),
      expenses: round2(expenses),
      deposits: round2(deposits),
      netVar: round2(netVar),
    };
  }, [filteredClosings]);

  const monthlyAnnualRollup = useMemo(() => {
    const byMonth = new Map<string, { label: string; days: number; receipts: number; expenses: number; variance: number }>();
    const byYear = new Map<string, { label: string; days: number; receipts: number; expenses: number; variance: number }>();
    for (const c of closings) {
      const mKey = (c.closingDate || '').slice(0, 7) || 'Unknown';
      const yKey = (c.closingDate || '').slice(0, 4) || 'Unknown';
      const v = round2((c.cashVariance || 0) + (c.momoVariance || 0) + (c.bankVariance || 0));
      const mRow = byMonth.get(mKey) || { label: mKey, days: 0, receipts: 0, expenses: 0, variance: 0 };
      mRow.days += 1;
      mRow.receipts = round2(mRow.receipts + Number(c.totalReceiptsToday || 0));
      mRow.expenses = round2(mRow.expenses + Number(c.totalExpensesToday ?? c.officeExpensesTotal ?? 0));
      mRow.variance = round2(mRow.variance + v);
      byMonth.set(mKey, mRow);
      const yRow = byYear.get(yKey) || { label: yKey, days: 0, receipts: 0, expenses: 0, variance: 0 };
      yRow.days += 1;
      yRow.receipts = round2(yRow.receipts + Number(c.totalReceiptsToday || 0));
      yRow.expenses = round2(yRow.expenses + Number(c.totalExpensesToday ?? c.officeExpensesTotal ?? 0));
      yRow.variance = round2(yRow.variance + v);
      byYear.set(yKey, yRow);
    }
    return {
      months: Array.from(byMonth.values()).sort((a, b) => b.label.localeCompare(a.label)),
      years: Array.from(byYear.values()).sort((a, b) => b.label.localeCompare(a.label)),
    };
  }, [closings]);

  async function handleApproveClosing(c: DailyClosingRecord) {
    if (!isCeo) return;
    setBusy(true);
    try {
      const res = await api.approveDailyClosing(c.id);
      setViewingClosing(res.closing);
      await refreshWorkspace();
      toast(`Daily closing for ${formatDate(c.closingDate)} approved and locked.`);
    } catch (err) {
      toast((err as Error).message, 'error');
    } finally {
      setBusy(false);
    }
  }

  async function handleAddAdjustment(e: React.FormEvent) {
    e.preventDefault();
    if (!isCeo || !viewingClosing) return;
    const amt = round2(Number(adjAmount || 0));
    if (!Number.isFinite(amt) || amt === 0) {
      toast('Enter a non-zero adjustment amount (use negative to deduct).', 'error');
      return;
    }
    if (!adjReason.trim()) {
      toast('Enter a reason for this authorized adjustment.', 'error');
      return;
    }
    setAdjBusy(true);
    try {
      const res = await api.addDailyClosingAdjustment(viewingClosing.id, {
        channel: adjChannel,
        moneyAccountId: adjAccountId || undefined,
        amount: amt,
        reason: adjReason.trim(),
        reference: adjRef.trim() || undefined,
      });
      setViewingClosing(res.closing);
      setAdjAmount('');
      setAdjReason('');
      setAdjRef('');
      await refreshWorkspace();
      toast('Authorized adjustment posted and audit-logged.');
    } catch (err) {
      toast((err as Error).message, 'error');
    } finally {
      setAdjBusy(false);
    }
  }

  async function handleSaveOpeningCashEdit(e: React.FormEvent) {
    e.preventDefault();
    if (!isCeo || !openingConfirmationForDate) return;
    const amt = round2(Number(editOpeningCashAmt));
    if (!Number.isFinite(amt) || amt < 0) {
      toast('Enter a valid non-negative opening cash amount.', 'error');
      return;
    }
    setEditOpeningCashBusy(true);
    try {
      await api.updateOpeningCashConfirmation(openingConfirmationForDate.id, {
        confirmedAmount: amt,
        notes: editOpeningCashNotes.trim() || undefined,
      });
      setEditingOpeningCash(false);
      await refreshWorkspace();
      toast('Confirmed opening cash updated.');
    } catch (err) {
      toast((err as Error).message, 'error');
    } finally {
      setEditOpeningCashBusy(false);
    }
  }

  return (
    <div className="mx-auto max-w-5xl space-y-5 pb-10">
      {/* Page Header — simple, calm & easy to follow */}
      <div className="space-y-4">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-foreground">
              Daily Closing
            </h1>
            <p className="mt-0.5 text-sm text-muted-foreground">
              3 quick steps to balance today&apos;s money. Recorded sales and expenses are loaded for you automatically.
            </p>
          </div>
          <label className="block space-y-1">
            <span className="text-xs font-semibold text-foreground">Business day</span>
            <input
              type="date"
              value={closingDate}
              disabled={Boolean(editingClosing)}
              onChange={(e) => {
                setClosingDate(e.target.value);
              }}
              className="block h-10 w-44 rounded-lg border border-input bg-card px-3 text-sm font-medium text-foreground shadow-2xs disabled:opacity-60"
            />
          </label>
        </div>

        {/* Simple 3-Step Guide */}
        <div className="grid grid-cols-3 gap-2 rounded-xl border border-border bg-card p-2 text-xs">
          <button
            type="button"
            onClick={() => document.getElementById('dc-closing-balances')?.scrollIntoView({ behavior: 'smooth' })}
            className="flex items-center gap-2 rounded-lg px-2.5 py-2 text-left hover:bg-muted/50 cursor-pointer"
          >
            <span className="flex size-5 shrink-0 items-center justify-center rounded-full bg-primary text-[11px] font-bold text-primary-foreground">
              1
            </span>
            <span className="font-medium text-foreground truncate">Count today&apos;s money</span>
          </button>
          <button
            type="button"
            onClick={() => document.getElementById('dc-deposits-expenses')?.scrollIntoView({ behavior: 'smooth' })}
            className="flex items-center gap-2 rounded-lg px-2.5 py-2 text-left hover:bg-muted/50 cursor-pointer"
          >
            <span className="flex size-5 shrink-0 items-center justify-center rounded-full bg-muted text-[11px] font-bold text-foreground">
              2
            </span>
            <span className="font-medium text-foreground truncate">Deposits &amp; expenses</span>
          </button>
          <button
            type="button"
            onClick={() => document.getElementById('dc-review-submit')?.scrollIntoView({ behavior: 'smooth' })}
            className="flex items-center gap-2 rounded-lg px-2.5 py-2 text-left hover:bg-muted/50 cursor-pointer"
          >
            <span className="flex size-5 shrink-0 items-center justify-center rounded-full bg-muted text-[11px] font-bold text-foreground">
              3
            </span>
            <span className="font-medium text-foreground truncate">Check &amp; close day</span>
          </button>
        </div>

        {/* Compact One-Line System Overview Strip + Expandable Summary Drawer */}
        <div className="rounded-xl border border-border bg-card px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs tabular-nums">
          <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5">
            <span>
              <span className="text-muted-foreground">System payments: </span>
              <strong className="text-emerald-700 dark:text-emerald-400">
                {formatMoney(systemReceiptsBreakdown.total, currency)}
              </strong>
            </span>
            <span>
              <span className="text-muted-foreground">Expenses: </span>
              <strong className="text-rose-700 dark:text-rose-400">
                {formatMoney(totalDailyExpensesAll, currency)}
              </strong>
            </span>
            <span>
              <span className="text-muted-foreground">Invoices today: </span>
              <strong className="text-foreground">{invoicesOnDate.length}</strong>
            </span>
            <span>
              <span className="text-muted-foreground">{isCeo ? 'Company closing: ' : 'Cash closing: '}</span>
              <strong className="text-foreground">
                {formatMoney(
                  isCeo
                    ? round2(actualCashAfterOpeningDeduction + actualMomoNum + actualBankNum)
                    : actualCashAfterOpeningDeduction,
                  currency
                )}
              </strong>
            </span>
          </div>
          <button
            type="button"
            onClick={() => setShowSummaryDrawer((v) => !v)}
            className="inline-flex items-center gap-1 font-semibold text-primary hover:underline cursor-pointer"
          >
            {showSummaryDrawer ? 'Hide details' : 'View full summary'}
            {showSummaryDrawer ? <ChevronUp className="size-3.5" /> : <ChevronDown className="size-3.5" />}
          </button>
        </div>

        {/* Collapsible Daily Financial Closing Dashboard & Preloaded System Table */}
        {showSummaryDrawer && (
        <div className="space-y-3">
        <div className="space-y-2.5">
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-6 text-xs tabular-nums">
            <button
              type="button"
              onClick={() => setActiveDrilldown((d) => (d === 'invoices' ? null : 'invoices'))}
              className={`rounded-xl border p-3 text-left transition cursor-pointer ${
                activeDrilldown === 'invoices'
                  ? 'border-primary bg-primary/5'
                  : 'border-border bg-card hover:bg-muted/30'
              }`}
            >
              <div className="text-[11px] text-muted-foreground flex items-center justify-between gap-1">
                <span>Invoices Generated</span>
                <FileText className="size-3.5 text-primary/70 shrink-0" />
              </div>
              <div className="mt-1 text-sm font-bold text-foreground">
                {formatMoney(totalInvoicesGeneratedToday, currency)}
              </div>
              <div className="text-[10px] text-muted-foreground">{invoicesOnDate.length} invoice(s)</div>
            </button>

            <button
              type="button"
              onClick={() => setActiveDrilldown((d) => (d === 'payments' ? null : 'payments'))}
              className={`rounded-xl border p-3 text-left transition cursor-pointer ${
                activeDrilldown === 'payments'
                  ? 'border-primary bg-primary/5'
                  : 'border-border bg-card hover:bg-muted/30'
              }`}
            >
              <div className="text-[11px] text-muted-foreground">Confirmed Payments</div>
              <div className="mt-1 text-sm font-bold text-emerald-700 dark:text-emerald-400">
                {formatMoney(systemReceiptsBreakdown.total, currency)}
              </div>
              <div className="text-[10px] text-muted-foreground">
                {systemReceiptsBreakdown.count} receipt(s) · Actual
              </div>
            </button>

            <button
              type="button"
              onClick={() => setActiveDrilldown((d) => (d === 'expenses' ? null : 'expenses'))}
              className={`rounded-xl border p-3 text-left transition cursor-pointer ${
                activeDrilldown === 'expenses'
                  ? 'border-primary bg-primary/5'
                  : 'border-border bg-card hover:bg-muted/30'
              }`}
            >
              <div className="text-[11px] text-muted-foreground">Total Expenses</div>
              <div className="mt-1 text-sm font-bold text-rose-700 dark:text-rose-400">
                {formatMoney(totalDailyExpensesAll, currency)}
              </div>
              <div className="text-[10px] text-muted-foreground">7 categories · Click view</div>
            </button>

            <button
              type="button"
              onClick={() => setActiveDrilldown((d) => (d === 'transfers' ? null : 'transfers'))}
              className={`rounded-xl border p-3 text-left transition cursor-pointer ${
                activeDrilldown === 'transfers'
                  ? 'border-primary bg-primary/5'
                  : 'border-border bg-card hover:bg-muted/30'
              }`}
            >
              <div className="text-[11px] text-muted-foreground flex items-center justify-between gap-1">
                <span>Internal Deposits</span>
                <ArrowLeftRight className="size-3.5 text-sky-600 shrink-0" />
              </div>
              <div className="mt-1 text-sm font-bold text-sky-700 dark:text-sky-400">
                {formatMoney(
                  round2(
                    totals.cashDepositToBank +
                      totals.cashDepositToMomo +
                      totals.momoDepositToBank +
                      totals.bankToBank
                  ),
                  currency
                )}
              </div>
              <div className="text-[10px] text-muted-foreground">No income/exp impact</div>
            </button>

            <button
              type="button"
              onClick={() => setActiveDrilldown((d) => (d === 'outstanding' ? null : 'outstanding'))}
              className={`rounded-xl border p-3 text-left transition cursor-pointer ${
                activeDrilldown === 'outstanding'
                  ? 'border-primary bg-primary/5'
                  : 'border-border bg-card hover:bg-muted/30'
              }`}
            >
              <div className="text-[11px] text-muted-foreground">Outstanding Invoices</div>
              <div className="mt-1 text-sm font-bold text-amber-700 dark:text-amber-400">
                {formatMoney(totalOutstandingBalance, currency)}
              </div>
              <div className="text-[10px] text-muted-foreground">
                {outstandingInvoices.length} unpaid/partial
              </div>
            </button>

            <div className="rounded-xl border border-primary/30 bg-primary/5 p-3 text-left">
              <div className="text-[11px] text-muted-foreground">
                {isCeo
                  ? 'Company Closing Bal.'
                  : confirmedOpeningCash !== null
                    ? 'Net Cash Closing Bal.'
                    : 'Cash Closing Bal.'}
              </div>
              <div className="mt-1 text-sm font-bold text-foreground">
                {formatMoney(
                  isCeo
                    ? round2(actualCashAfterOpeningDeduction + actualMomoNum + actualBankNum)
                    : actualCashAfterOpeningDeduction,
                  currency
                )}
              </div>
              <div className="text-[10px] text-muted-foreground">
                {confirmedOpeningCash !== null
                  ? `Less ${formatMoney(confirmedOpeningCash, currency)} opening`
                  : isCeo
                    ? `Open ${formatMoney(totalCompanyOpening, currency)}`
                    : `Open ${formatMoney(openingBeforeTodayCash, currency)}`}
              </div>
            </div>
          </div>

          {/* Drill-down Panel */}
          {activeDrilldown === 'invoices' && (
            <div className="rounded-xl border border-border bg-card overflow-hidden text-xs">
              <div className="flex items-center justify-between border-b border-border bg-muted/30 px-4 py-2.5">
                <span className="font-semibold">
                  Invoices Generated on {formatDate(closingDate)} ({invoicesOnDate.length}) — Unpaid invoices do NOT add to closing balance
                </span>
                <button type="button" onClick={() => setActiveDrilldown(null)} className="text-muted-foreground hover:text-foreground cursor-pointer">
                  <X className="size-3.5" />
                </button>
              </div>
              {invoicesOnDate.length === 0 ? (
                <div className="px-4 py-4 text-muted-foreground">No invoices generated on this date.</div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full tabular-nums">
                    <thead className="bg-muted/20 text-muted-foreground border-b border-border/60">
                      <tr>
                        <th className="px-3.5 py-2 text-left font-medium">Invoice #</th>
                        <th className="px-3.5 py-2 text-left font-medium">Customer</th>
                        <th className="px-3.5 py-2 text-left font-medium">Method / Ref</th>
                        <th className="px-3.5 py-2 text-right font-medium">Total</th>
                        <th className="px-3.5 py-2 text-right font-medium">Paid</th>
                        <th className="px-3.5 py-2 text-center font-medium">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border/60">
                      {invoicesOnDate.map(({ invoice: inv, totalPaid, methods, refs, statusLabel }) => (
                        <tr key={inv.id}>
                          <td className="px-3.5 py-2 font-medium whitespace-nowrap">{inv.invoiceNumber}</td>
                          <td className="px-3.5 py-2">{inv.customerName}</td>
                          <td className="px-3.5 py-2 text-muted-foreground">
                            {methods.length > 0 ? methods.join(', ') : '—'}
                            {refs.length > 0 ? ` · ${refs.join(', ')}` : ''}
                          </td>
                          <td className="px-3.5 py-2 text-right font-medium">{formatMoney(inv.total, currency)}</td>
                          <td className="px-3.5 py-2 text-right text-emerald-700 dark:text-emerald-400">
                            {formatMoney(totalPaid, currency)}
                          </td>
                          <td className="px-3.5 py-2 text-center whitespace-nowrap">
                            <span
                              className={`inline-block rounded px-2 py-0.5 text-[10px] font-semibold ${
                                statusLabel === 'Fully Paid'
                                  ? 'bg-emerald-500/15 text-emerald-700'
                                  : statusLabel === 'Partially Paid'
                                    ? 'bg-amber-500/15 text-amber-800'
                                    : statusLabel === 'Written Off'
                                      ? 'bg-muted text-muted-foreground'
                                      : 'bg-rose-500/15 text-rose-700'
                              }`}
                            >
                              {statusLabel}
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {activeDrilldown === 'payments' && (
            <div className="rounded-xl border border-border bg-card overflow-hidden text-xs">
              <div className="flex items-center justify-between border-b border-border bg-muted/30 px-4 py-2.5">
                <span className="font-semibold">
                  Confirmed Payments Received on {formatDate(closingDate)} ({systemReceiptsList.length})
                </span>
                <button type="button" onClick={() => setActiveDrilldown(null)} className="text-muted-foreground hover:text-foreground cursor-pointer">
                  <X className="size-3.5" />
                </button>
              </div>
              {systemReceiptsList.length === 0 ? (
                <div className="px-4 py-4 text-muted-foreground">No confirmed payments recorded on this date.</div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full tabular-nums">
                    <thead className="bg-muted/20 text-muted-foreground border-b border-border/60">
                      <tr>
                        <th className="px-3.5 py-2 text-left font-medium">Receipt / Invoice</th>
                        <th className="px-3.5 py-2 text-left font-medium">Customer</th>
                        <th className="px-3.5 py-2 text-left font-medium">Method / Account</th>
                        <th className="px-3.5 py-2 text-left font-medium">Reference</th>
                        <th className="px-3.5 py-2 text-right font-medium">Amount</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border/60">
                      {systemReceiptsList.map(({ payment: p, channel, accountName }) => (
                        <tr key={p.id}>
                          <td className="px-3.5 py-2 whitespace-nowrap">
                            <div className="font-medium">{p.receiptNumber}</div>
                            <div className="text-[10px] text-muted-foreground">{p.invoiceNumber || '—'}</div>
                          </td>
                          <td className="px-3.5 py-2">{p.customerName || 'Walk-in'}</td>
                          <td className="px-3.5 py-2 text-muted-foreground whitespace-nowrap">
                            {channel === 'momo' ? 'MoMo' : channel === 'bank' ? 'Bank' : 'Cash'} · {accountName}
                          </td>
                          <td className="px-3.5 py-2 text-muted-foreground">{p.reference || '—'}</td>
                          <td className="px-3.5 py-2 text-right font-semibold text-emerald-700 dark:text-emerald-400">
                            +{formatMoney(p.amount, currency)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {activeDrilldown === 'expenses' && (
            <div className="rounded-xl border border-border bg-card overflow-hidden text-xs">
              <div className="flex items-center justify-between border-b border-border bg-muted/30 px-4 py-2.5">
                <span className="font-semibold">Expenses by Standard Category ({formatDate(closingDate)})</span>
                <button type="button" onClick={() => setActiveDrilldown(null)} className="text-muted-foreground hover:text-foreground cursor-pointer">
                  <X className="size-3.5" />
                </button>
              </div>
              <div className="grid grid-cols-2 gap-2 p-3 sm:grid-cols-4 lg:grid-cols-7 tabular-nums">
                {expenseBucketTotals.map((row) => (
                  <div key={row.bucket} className="rounded-lg border border-border bg-muted/20 p-2">
                    <div className="text-[10px] text-muted-foreground truncate">{row.bucket}</div>
                    <div className="mt-0.5 font-bold text-rose-700 dark:text-rose-400">
                      {formatMoney(row.amount, currency)}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {activeDrilldown === 'transfers' && (
            <div className="rounded-xl border border-border bg-card overflow-hidden text-xs">
              <div className="flex items-center justify-between border-b border-border bg-muted/30 px-4 py-2.5">
                <span className="font-semibold">
                  Deposits &amp; Internal Transfers (Net Company Cash Position Change: {formatMoney(0, currency)})
                </span>
                <button type="button" onClick={() => setActiveDrilldown(null)} className="text-muted-foreground hover:text-foreground cursor-pointer">
                  <X className="size-3.5" />
                </button>
              </div>
              <div className="grid gap-2 p-3 sm:grid-cols-4 tabular-nums">
                <div className="rounded-lg border border-border bg-muted/20 p-2.5">
                  <div className="text-muted-foreground">Cash → Bank</div>
                  <div className="font-bold text-sky-700 mt-0.5">{formatMoney(totals.cashDepositToBank, currency)}</div>
                </div>
                <div className="rounded-lg border border-border bg-muted/20 p-2.5">
                  <div className="text-muted-foreground">Cash → MoMo</div>
                  <div className="font-bold text-teal-700 mt-0.5">{formatMoney(totals.cashDepositToMomo, currency)}</div>
                </div>
                <div className="rounded-lg border border-border bg-muted/20 p-2.5">
                  <div className="text-muted-foreground">MoMo → Bank</div>
                  <div className="font-bold text-cyan-700 mt-0.5">{formatMoney(totals.momoDepositToBank, currency)}</div>
                </div>
                <div className="rounded-lg border border-border bg-muted/20 p-2.5">
                  <div className="text-muted-foreground">Bank → Bank</div>
                  <div className="font-bold text-blue-700 mt-0.5">{formatMoney(totals.bankToBank, currency)}</div>
                </div>
              </div>
            </div>
          )}

          {activeDrilldown === 'outstanding' && (
            <div className="rounded-xl border border-border bg-card overflow-hidden text-xs">
              <div className="flex items-center justify-between border-b border-border bg-muted/30 px-4 py-2.5">
                <span className="font-semibold">
                  Outstanding Customer Invoices ({outstandingInvoices.length}) — Excluded from Cash Closing
                </span>
                <button type="button" onClick={() => setActiveDrilldown(null)} className="text-muted-foreground hover:text-foreground cursor-pointer">
                  <X className="size-3.5" />
                </button>
              </div>
              {outstandingInvoices.length === 0 ? (
                <div className="px-4 py-4 text-muted-foreground">No outstanding customer invoices.</div>
              ) : (
                <div className="overflow-x-auto max-h-64">
                  <table className="w-full tabular-nums">
                    <thead className="bg-muted/20 text-muted-foreground border-b border-border/60 sticky top-0">
                      <tr>
                        <th className="px-3.5 py-2 text-left font-medium">Invoice #</th>
                        <th className="px-3.5 py-2 text-left font-medium">Customer</th>
                        <th className="px-3.5 py-2 text-left font-medium">Issue Date</th>
                        <th className="px-3.5 py-2 text-right font-medium">Total</th>
                        <th className="px-3.5 py-2 text-right font-medium">Balance Due</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border/60">
                      {outstandingInvoices.map(({ invoice: inv, balanceDue }) => (
                        <tr key={inv.id}>
                          <td className="px-3.5 py-2 font-medium whitespace-nowrap">{inv.invoiceNumber}</td>
                          <td className="px-3.5 py-2">{inv.customerName}</td>
                          <td className="px-3.5 py-2 text-muted-foreground whitespace-nowrap">{formatDate(inv.issueDate)}</td>
                          <td className="px-3.5 py-2 text-right">{formatMoney(inv.total, currency)}</td>
                          <td className="px-3.5 py-2 text-right font-semibold text-amber-700 dark:text-amber-400">
                            {formatMoney(balanceDue, currency)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Preloaded System Income & System Expenses by Channel */}
        <div className="rounded-xl border border-border bg-card overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border bg-muted/35 px-4 py-2 text-xs">
            <span className="font-semibold text-foreground">
              Preloaded from system ({formatDate(closingDate)})
            </span>
            <div className="flex flex-wrap items-center gap-3">
              <span className="text-muted-foreground">
                {systemReceiptsBreakdown.count} {systemReceiptsBreakdown.count === 1 ? 'receipt' : 'receipts'} ·{' '}
                {systemExpensesBreakdown.count} {systemExpensesBreakdown.count === 1 ? 'expense' : 'expenses'}
              </span>
              {(systemReceiptsList.length > 0 || systemExpensesList.length > 0) && (
                <button
                  type="button"
                  onClick={() => setShowSystemDetails((v) => !v)}
                  className="inline-flex items-center gap-1 font-medium text-primary hover:underline cursor-pointer"
                >
                  {showSystemDetails ? 'Hide' : 'View'} itemized ({systemReceiptsList.length + systemExpensesList.length})
                  {showSystemDetails ? <ChevronUp className="size-3.5" /> : <ChevronDown className="size-3.5" />}
                </button>
              )}
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs tabular-nums">
              <thead className="bg-muted/20 text-muted-foreground border-b border-border/60">
                <tr>
                  <th className="px-4 py-2 text-left font-medium">Channel</th>
                  <th className="px-4 py-2 text-right font-medium">System Income</th>
                  <th className="px-4 py-2 text-right font-medium">System Expenses</th>
                  <th className="px-4 py-2 text-right font-medium">System Net</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/60">
                {[
                  {
                    label: 'Cash',
                    inc: systemReceiptsBreakdown.cash,
                    exp: systemExpensesBreakdown.cash,
                  },
                  {
                    label: 'Mobile Money (MoMo)',
                    inc: systemReceiptsBreakdown.momo,
                    exp: systemExpensesBreakdown.momo,
                  },
                  {
                    label: 'Bank Transfer',
                    inc: systemReceiptsBreakdown.bank,
                    exp: systemExpensesBreakdown.bank,
                  },
                ].map((row) => {
                  const net = round2(row.inc - row.exp);
                  return (
                    <tr key={row.label}>
                      <td className="px-4 py-2 font-medium text-foreground">{row.label}</td>
                      <td className="px-4 py-2 text-right text-emerald-700 dark:text-emerald-400">
                        {formatMoney(row.inc, currency)}
                      </td>
                      <td className="px-4 py-2 text-right text-rose-700 dark:text-rose-400">
                        {formatMoney(row.exp, currency)}
                      </td>
                      <td className="px-4 py-2 text-right font-semibold text-foreground">
                        {net >= 0 ? '' : '−'}
                        {formatMoney(Math.abs(net), currency)}
                      </td>
                    </tr>
                  );
                })}
                <tr className="bg-muted/30 font-bold text-foreground">
                  <td className="px-4 py-2">Total</td>
                  <td className="px-4 py-2 text-right text-emerald-700 dark:text-emerald-400">
                    {formatMoney(systemReceiptsBreakdown.total, currency)}
                  </td>
                  <td className="px-4 py-2 text-right text-rose-700 dark:text-rose-400">
                    {formatMoney(systemExpensesBreakdown.total, currency)}
                  </td>
                  <td className="px-4 py-2 text-right">
                    {systemReceiptsBreakdown.total - systemExpensesBreakdown.total >= 0 ? '' : '−'}
                    {formatMoney(
                      Math.abs(round2(systemReceiptsBreakdown.total - systemExpensesBreakdown.total)),
                      currency
                    )}
                  </td>
                </tr>
              </tbody>
            </table>
          </div>

          {showSystemDetails && (systemReceiptsList.length > 0 || systemExpensesList.length > 0) && (
            <div className="border-t border-border bg-muted/10 p-4 space-y-4">
              {systemReceiptsList.length > 0 && (
                <div className="space-y-1.5">
                  <div className="text-xs font-semibold text-foreground">
                    Customer Receipts in System ({systemReceiptsList.length}) — Invoice Creation Deposits &amp; Invoice Payments
                  </div>
                  <div className="overflow-x-auto rounded-lg border border-border bg-card">
                    <table className="w-full text-xs tabular-nums">
                      <thead className="bg-muted/40 text-muted-foreground border-b border-border">
                        <tr>
                          <th className="px-3 py-1.5 text-left font-medium">Receipt / Invoice</th>
                          <th className="px-3 py-1.5 text-left font-medium">Customer</th>
                          <th className="px-3 py-1.5 text-left font-medium">Source</th>
                          <th className="px-3 py-1.5 text-left font-medium">Account</th>
                          <th className="px-3 py-1.5 text-right font-medium">Amount</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border/60">
                        {systemReceiptsList.map(({ payment: p, channel, accountName, sourceKind }) => (
                          <tr key={p.id}>
                            <td className="px-3 py-1.5 whitespace-nowrap">
                              <div className="font-medium text-foreground">{p.receiptNumber}</div>
                              <div className="text-[10px] text-muted-foreground">{p.invoiceNumber || '—'}</div>
                            </td>
                            <td className="px-3 py-1.5">{p.customerName || 'Walk-in'}</td>
                            <td className="px-3 py-1.5 whitespace-nowrap">
                              <span
                                className={`inline-block rounded border px-1.5 py-0.5 text-[10px] font-medium ${
                                  sourceKind === 'New Invoice Deposit'
                                    ? 'border-sky-300 bg-sky-50 text-sky-800 dark:bg-sky-950/40 dark:text-sky-300'
                                    : sourceKind === 'Online / Paystack'
                                      ? 'border-violet-300 bg-violet-50 text-violet-800 dark:bg-violet-950/40 dark:text-violet-300'
                                      : 'border-emerald-300 bg-emerald-50 text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300'
                                }`}
                              >
                                {sourceKind}
                              </span>
                            </td>
                            <td className="px-3 py-1.5 whitespace-nowrap text-muted-foreground">
                              {channel === 'momo' ? 'MoMo' : channel === 'bank' ? 'Bank' : 'Cash'} · {accountName}
                            </td>
                            <td className="px-3 py-1.5 text-right font-semibold text-emerald-700 dark:text-emerald-400 whitespace-nowrap">
                              +{formatMoney(p.amount, currency)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {systemExpensesList.length > 0 && (
                <div className="space-y-1.5">
                  <div className="text-xs font-semibold text-foreground">
                    Expenses Recorded in System ({systemExpensesList.length})
                  </div>
                  <div className="overflow-x-auto rounded-lg border border-border bg-card">
                    <table className="w-full text-xs tabular-nums">
                      <thead className="bg-muted/40 text-muted-foreground border-b border-border">
                        <tr>
                          <th className="px-3 py-1.5 text-left font-medium">Description</th>
                          <th className="px-3 py-1.5 text-left font-medium">Category</th>
                          <th className="px-3 py-1.5 text-left font-medium">Paid From</th>
                          <th className="px-3 py-1.5 text-right font-medium">Amount</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border/60">
                        {systemExpensesList.map(({ expense: ex, channel, accountName }) => (
                          <tr key={ex.id}>
                            <td className="px-3 py-1.5 font-medium text-foreground">{ex.description}</td>
                            <td className="px-3 py-1.5 text-muted-foreground">{ex.category}</td>
                            <td className="px-3 py-1.5 whitespace-nowrap text-muted-foreground">
                              {channel === 'momo' ? 'MoMo' : channel === 'bank' ? 'Bank' : 'Cash'} · {accountName}
                            </td>
                            <td className="px-3 py-1.5 text-right font-semibold text-rose-700 dark:text-rose-400 whitespace-nowrap">
                              −{formatMoney(ex.amount, currency)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
        </div>
        )}
      </div>

      {/* CEO Edit Mode Banner */}
      {editingClosing && isCeo && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-xs">
          <div className="flex items-center gap-2">
            <ShieldCheck className="size-4 text-amber-700 dark:text-amber-300 shrink-0" />
            <div>
              <strong className="text-foreground">
                CEO Edit Mode — {formatDate(editingClosing.closingDate)}
              </strong>
              <span className="ml-1.5 text-muted-foreground">
                Originally closed by {editingClosing.closedBy}. Saving reverses previous postings before applying updates.
              </span>
            </div>
          </div>
          <button
            type="button"
            onClick={cancelCeoEdit}
            className="rounded-md border border-border bg-background px-3 py-1.5 text-xs font-medium hover:bg-secondary cursor-pointer"
          >
            Cancel edit
          </button>
        </div>
      )}

      {/* Already Closed / Locked Card */}
      {existingClosingForDate && !editingClosing ? (
        <div className="rounded-xl border border-border bg-card p-6 sm:p-8 text-center space-y-4">
          <div className="mx-auto flex size-12 items-center justify-center rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-300">
            <Lock className="size-6" />
          </div>
          <div className="space-y-1 max-w-lg mx-auto">
            <h2 className="text-lg font-semibold text-foreground">
              Day closed &amp; locked ({formatDate(existingClosingForDate.closingDate)})
            </h2>
            <p className="text-xs text-muted-foreground">
              Closed by <strong>{existingClosingForDate.closedBy}</strong> on{' '}
              {formatDateTime(existingClosingForDate.createdAt)}.
              {isCeo
                ? ' Off-system transactions are recorded once per business day. As CEO / Administrator, you can view or edit this record.'
                : ' All off-system sales, expenses, and bank cash movements for this day have been submitted once and locked. Only the CEO / Administrator can view or edit submitted closings.'}
            </p>
          </div>
          {isCeo && !existingClosingForDate.redacted && (
            <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => setViewingClosing(existingClosingForDate)}
                className="inline-flex h-9 items-center gap-1.5 rounded-md border border-border bg-background px-4 text-xs font-semibold hover:bg-secondary cursor-pointer"
              >
                <Eye className="size-3.5" />
                View full report
              </button>
              <button
                type="button"
                onClick={() => startCeoEdit(existingClosingForDate)}
                className="inline-flex h-9 items-center gap-1.5 rounded-md bg-primary px-4 text-xs font-semibold text-primary-foreground hover:opacity-90 cursor-pointer"
              >
                <Pencil className="size-3.5" />
                Edit closing
              </button>
            </div>
          )}
          {!isCeo && (
            <p className="text-[11px] text-muted-foreground">
              Select another unclosed date above to close a different business day.
            </p>
          )}
        </div>
      ) : (
        <form onSubmit={submitClosing} className="space-y-5">
          {/* ================================================================
              CARD 1 (FIRST): 1. Record closing balances & money received for the day
              ================================================================ */}
          <section
            id="dc-closing-balances"
            className="rounded-xl border border-primary/30 bg-card p-5 sm:p-6 space-y-5 scroll-mt-20"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-lg font-bold text-foreground">
                  {isCeo
                    ? 'Step 1 · Enter closing balances'
                    : 'Step 1 · Count today’s money'}
                </h2>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  {isCeo
                    ? 'Enter your real end-of-day Cash, MoMo, and Bank balances. Anything not recorded in the system is calculated automatically below.'
                    : 'Enter cash left at day end, plus all MoMo and Bank transfers received today (including invoice payments). Extra amounts are calculated automatically below.'}
                </p>
              </div>
              {isCeo && (
                <button
                  type="button"
                  onClick={() => {
                    setActualCashInput(String(systemRecordedCash));
                    setActualMomoInput(String(systemRecordedMomo));
                    if (perBankBase.length > 0) {
                      const nextBanks: Record<string, string> = {};
                      for (const b of perBankBase) nextBanks[b.moneyAccountId] = String(b.systemRecordedClosing);
                      setBankActualInputs(nextBanks);
                    } else {
                      setActualBankInput(String(systemRecordedBank));
                    }
                  }}
                  className="h-8 rounded-md border border-border bg-background px-3 text-xs font-medium hover:bg-secondary cursor-pointer"
                >
                  Match all to system
                </button>
              )}
            </div>

            {/* Confirmed Previous Working Day Cash Deduction Banner */}
            {openingConfirmationForDate && confirmedOpeningCash !== null && (
              <div className="rounded-lg border border-emerald-500/35 bg-emerald-500/8 px-4 py-3 text-xs tabular-nums space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-emerald-900 dark:text-emerald-200">
                    <CheckCircle2 className="size-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                    <span>
                      Confirmed money left previous working day:{' '}
                      <strong className="text-foreground">
                        {formatMoney(confirmedOpeningCash, currency)}
                      </strong>
                      <span className="ml-1.5 text-muted-foreground">
                        (by {openingConfirmationForDate.confirmedBy} ·{' '}
                        {formatDateTime(openingConfirmationForDate.confirmedAt)})
                      </span>
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="rounded bg-emerald-500/15 px-2 py-0.5 text-[10px] font-semibold text-emerald-700 dark:text-emerald-300">
                      Deducted from closing balance
                    </span>
                    {isCeo && !editingOpeningCash && (
                      <button
                        type="button"
                        onClick={() => {
                          setEditOpeningCashAmt(String(confirmedOpeningCash));
                          setEditOpeningCashNotes(openingConfirmationForDate.notes || '');
                          setEditingOpeningCash(true);
                        }}
                        className="inline-flex items-center gap-1 rounded border border-border bg-background px-2 py-0.5 text-[11px] font-medium text-foreground hover:bg-muted cursor-pointer"
                      >
                        <Pencil className="size-3" />
                        Edit
                      </button>
                    )}
                  </div>
                </div>
                {isCeo && editingOpeningCash && (
                  <div className="flex flex-wrap items-end gap-2 border-t border-emerald-500/20 pt-2">
                    <label className="space-y-0.5">
                      <span className="text-[10px] font-semibold text-muted-foreground">Corrected Amount ({currency})</span>
                      <input
                        type="number"
                        min="0"
                        step="0.01"
                        value={editOpeningCashAmt}
                        onChange={(e) => setEditOpeningCashAmt(e.target.value)}
                        className="block h-8 w-32 rounded border border-input bg-background px-2 text-xs tabular-nums"
                      />
                    </label>
                    <label className="flex-1 min-w-[160px] space-y-0.5">
                      <span className="text-[10px] font-semibold text-muted-foreground">Note</span>
                      <input
                        type="text"
                        value={editOpeningCashNotes}
                        onChange={(e) => setEditOpeningCashNotes(e.target.value)}
                        placeholder="Reason for adjustment..."
                        className="block h-8 w-full rounded border border-input bg-background px-2 text-xs"
                      />
                    </label>
                    <button
                      type="button"
                      disabled={editOpeningCashBusy}
                      onClick={(e) => void handleSaveOpeningCashEdit(e)}
                      className="h-8 rounded bg-primary px-3 text-xs font-semibold text-primary-foreground hover:opacity-90 disabled:opacity-50 cursor-pointer"
                    >
                      {editOpeningCashBusy ? 'Saving...' : 'Save'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditingOpeningCash(false)}
                      className="h-8 rounded border border-border bg-background px-2.5 text-xs font-medium hover:bg-muted cursor-pointer"
                    >
                      Cancel
                    </button>
                  </div>
                )}
              </div>
            )}

            <div className="grid gap-4 sm:grid-cols-2">
              {/* Physical cash input (CEO & Staff) */}
              <div className="space-y-1.5">
                <label className="block text-sm font-semibold text-foreground" htmlFor="dc-cash-in-hand">
                  Cash left at the end of the business day
                </label>
                <input
                  id="dc-cash-in-hand"
                  type="number"
                  step="0.01"
                  placeholder={
                    confirmedOpeningCash !== null
                      ? round2(todaySystemCashNet + confirmedOpeningCash).toFixed(2)
                      : systemRecordedCash.toFixed(2)
                  }
                  value={actualCashInput}
                  onChange={(e) => setActualCashInput(e.target.value)}
                  className="h-11 w-full rounded-md border border-input bg-background px-3.5 text-base font-medium tabular-nums focus:outline-none focus:ring-2 focus:ring-primary/40"
                />
                {confirmedOpeningCash !== null && (
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-border/70 bg-muted/30 px-2.5 py-1.5 text-[11px] tabular-nums">
                    <span className="text-muted-foreground">
                      Less confirmed prev. day cash:{' '}
                      <strong className="text-foreground">−{formatMoney(confirmedOpeningCash, currency)}</strong>
                    </span>
                    <span className="font-semibold text-foreground">
                      Net closing: {formatMoney(actualCashAfterOpeningDeduction, currency)}
                    </span>
                  </div>
                )}
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs tabular-nums">
                  <span className="text-muted-foreground">
                    {confirmedOpeningCash !== null ? "Today's system cash: " : 'System records: '}
                    <strong className="text-foreground">
                      {formatMoney(
                        confirmedOpeningCash !== null ? todaySystemCashNet : systemRecordedCash,
                        currency
                      )}
                    </strong>
                  </span>
                  <span
                    className={`font-semibold ${
                      Math.abs(cashVar) >= 0.01
                        ? 'text-destructive'
                        : cashOutsideBox > 0
                          ? 'text-emerald-700 dark:text-emerald-400'
                          : 'text-muted-foreground'
                    }`}
                  >
                    {Math.abs(cashVar) >= 0.01
                      ? `Shortage: ${formatMoney(cashVar, currency)}`
                      : `Not in system: ${formatMoney(cashOutsideBox, currency)}`}
                  </span>
                </div>
              </div>

              {/* MoMo input (ACTIVE for both CEO and Staff; different basis so Staff never sees wallet balance) */}
              <div className="space-y-1.5">
                <label className="block text-sm font-semibold text-foreground" htmlFor="dc-momo-now">
                  {isCeo
                    ? 'MoMo balance (end of day)'
                    : 'MoMo received for the day (incl. system invoice payments)'}
                </label>
                <input
                  id="dc-momo-now"
                  type="number"
                  step="0.01"
                  min={isCeo ? undefined : '0'}
                  placeholder={momoBaseline.toFixed(2)}
                  value={actualMomoInput ?? ''}
                  onChange={(e) => setActualMomoInput(e.target.value)}
                  className="h-11 w-full rounded-md border border-input bg-background px-3.5 text-base font-medium tabular-nums focus:outline-none focus:ring-2 focus:ring-primary/40"
                />
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs tabular-nums">
                  <span className="text-muted-foreground">
                    {isCeo ? 'System records: ' : 'System invoice payments today: '}
                    <strong className="text-foreground">{formatMoney(momoBaseline, currency)}</strong>
                  </span>
                  <span
                    className={`font-semibold ${
                      (isCeo ? Math.abs(momoVar) >= 0.01 : staffMomoBelowSystem)
                        ? 'text-destructive'
                        : momoOutsideBox > 0
                          ? 'text-emerald-700 dark:text-emerald-400'
                          : 'text-muted-foreground'
                    }`}
                  >
                    {isCeo
                      ? Math.abs(momoVar) >= 0.01
                        ? `Shortage: ${formatMoney(momoVar, currency)}`
                        : `Not in system: ${formatMoney(momoOutsideBox, currency)}`
                      : staffMomoBelowSystem
                        ? `Below system payments: ${formatMoney(rawMomoOutsideDiff, currency)}`
                        : `Not in system: ${formatMoney(momoOutsideBox, currency)}`}
                  </span>
                </div>
                {!isCeo && (
                  <p className="text-[11px] text-muted-foreground">
                    Enter total MoMo received today including payments for invoices that went through the system. Wallet balance remains CEO-only.
                  </p>
                )}
              </div>
            </div>

            {/* Bank Transfer input: Full reconciliation table for CEO; daily received-only (no balance!) for Staff */}
            {isCeo ? (
              perBankRows.length > 0 ? (
                <div className="rounded-lg border border-border overflow-hidden">
                  <div className="flex flex-wrap items-center justify-between gap-2 bg-muted/40 px-3.5 py-2.5 border-b border-border">
                    <span className="inline-flex items-center gap-1.5 text-xs font-semibold">
                      <Landmark className="size-4 text-primary" />
                      Bank Cash Movement &amp; Closing Balance Reconciliation
                    </span>
                    <span
                      className={`rounded px-2 py-0.5 text-[11px] font-semibold ${
                        isBankReconciled
                          ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                          : 'bg-amber-500/15 text-amber-800 dark:text-amber-300'
                      }`}
                    >
                      {isBankReconciled
                        ? bankOutsideBox > 0
                          ? `Reconciled (+${formatMoney(bankOutsideBox, currency)} not in system)`
                          : 'All banks reconciled'
                        : 'Variance detected'}
                    </span>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs tabular-nums">
                      <thead className="bg-muted/20 text-muted-foreground border-b border-border">
                        <tr>
                          <th className="px-3 py-2 text-left font-medium">Bank Account</th>
                          <th className="px-3 py-2 text-right font-medium">Opening</th>
                          <th className="px-3 py-2 text-right font-medium">In (+)</th>
                          <th className="px-3 py-2 text-right font-medium">Out (−)</th>
                          <th className="px-3 py-2 text-right font-medium">System Record</th>
                          <th className="px-3 py-2 text-right font-medium">Closing Balance</th>
                          <th className="px-3 py-2 text-right font-medium">Not in System / Var</th>
                          <th className="px-3 py-2 text-center font-medium">Status</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border">
                        {perBankRows.map((br, idx) => {
                          const baseRow = perBankBase[idx];
                          return (
                            <tr key={br.moneyAccountId}>
                              <td className="px-3 py-2 font-medium whitespace-nowrap">{br.accountName}</td>
                              <td className="px-3 py-2 text-right text-muted-foreground">
                                {formatMoney(br.openingBalance, currency)}
                              </td>
                              <td className="px-3 py-2 text-right text-emerald-700">
                                <div>+{formatMoney(br.cashIn, currency)}</div>
                                {(br.systemIn || 0) > 0 && (
                                  <div className="text-[10px] text-muted-foreground">
                                    Sys +{formatMoney(br.systemIn || 0, currency)}
                                  </div>
                                )}
                              </td>
                              <td className="px-3 py-2 text-right text-rose-700">
                                <div>−{formatMoney(br.cashOut, currency)}</div>
                                {(br.systemOut || 0) > 0 && (
                                  <div className="text-[10px] text-muted-foreground">
                                    Sys −{formatMoney(br.systemOut || 0, currency)}
                                  </div>
                                )}
                              </td>
                              <td className="px-3 py-2 text-right font-semibold">
                                {formatMoney(baseRow?.systemRecordedClosing ?? br.expectedClosing, currency)}
                              </td>
                              <td className="px-3 py-2 text-right">
                                <input
                                  type="number"
                                  step="0.01"
                                  placeholder={(baseRow?.systemRecordedClosing ?? br.expectedClosing).toFixed(2)}
                                  value={bankActualInputs[br.moneyAccountId] ?? ''}
                                  onChange={(e) =>
                                    setBankActualInputs((prev) => ({
                                      ...prev,
                                      [br.moneyAccountId]: e.target.value,
                                    }))
                                  }
                                  className="h-8 w-28 rounded-md border border-input bg-background px-2 text-right text-xs tabular-nums"
                                />
                              </td>
                              <td
                                className={`px-3 py-2 text-right font-semibold ${
                                  !br.reconciled
                                    ? 'text-destructive'
                                    : (baseRow?.derivedOutside || 0) > 0
                                      ? 'text-emerald-700'
                                      : 'text-muted-foreground'
                                }`}
                              >
                                {!br.reconciled
                                  ? formatMoney(br.variance, currency)
                                  : formatMoney(baseRow?.derivedOutside || 0, currency)}
                              </td>
                              <td className="px-3 py-2 text-center">
                                {br.reconciled ? (
                                  <span className="inline-flex items-center gap-1 rounded bg-emerald-500/15 px-2 py-0.5 text-[10px] font-semibold text-emerald-700">
                                    <CheckCircle2 className="size-3" />
                                    OK
                                  </span>
                                ) : (
                                  <span className="inline-flex items-center gap-1 rounded bg-amber-500/15 px-2 py-0.5 text-[10px] font-semibold text-amber-800">
                                    <AlertTriangle className="size-3" />
                                    Short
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
              ) : (
                <div className="space-y-1.5">
                  <label className="block text-sm font-semibold text-foreground" htmlFor="dc-bank-now">
                    Bank closing balance
                  </label>
                  <input
                    id="dc-bank-now"
                    type="number"
                    step="0.01"
                    placeholder={systemRecordedBank.toFixed(2)}
                    value={actualBankInput ?? ''}
                    onChange={(e) => setActualBankInput(e.target.value)}
                    className="h-11 w-full rounded-md border border-input bg-background px-3.5 text-base font-medium tabular-nums"
                  />
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs tabular-nums">
                    <span className="text-muted-foreground">
                      System records: <strong className="text-foreground">{formatMoney(systemRecordedBank, currency)}</strong>
                    </span>
                    <span
                      className={`font-semibold ${
                        Math.abs(bankVar) >= 0.01
                          ? 'text-destructive'
                          : bankOutsideBox > 0
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : 'text-muted-foreground'
                      }`}
                    >
                      {Math.abs(bankVar) >= 0.01
                        ? `Shortage: ${formatMoney(bankVar, currency)}`
                        : `Not in system: ${formatMoney(bankOutsideBox, currency)}`}
                    </span>
                  </div>
                </div>
              )
            ) : perBankBase.length > 0 ? (
              <div className="rounded-lg border border-border overflow-hidden">
                <div className="flex flex-wrap items-center justify-between gap-2 bg-muted/40 px-3.5 py-2.5 border-b border-border">
                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold">
                    <Landmark className="size-4 text-primary" />
                    Bank Transfers Received Today (incl. system invoice payments)
                  </span>
                  <span
                    className={`rounded px-2 py-0.5 text-[11px] font-semibold ${
                      staffBankBelowSystem
                        ? 'bg-rose-500/15 text-rose-700 dark:text-rose-300'
                        : bankOutsideBox > 0
                          ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                          : 'bg-muted text-muted-foreground'
                    }`}
                  >
                    {staffBankBelowSystem
                      ? 'Below system invoice payments'
                      : `Not in system: ${formatMoney(bankOutsideBox, currency)}`}
                  </span>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-xs tabular-nums">
                    <thead className="bg-muted/20 text-muted-foreground border-b border-border">
                      <tr>
                        <th className="px-3 py-2 text-left font-medium">Bank Account</th>
                        <th className="px-3 py-2 text-right font-medium">System Invoice Payments (Today)</th>
                        <th className="px-3 py-2 text-right font-medium">Total Received Today (incl. system)</th>
                        <th className="px-3 py-2 text-right font-medium">Not in System (Auto)</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border">
                      {perBankBase.map((b) => (
                        <tr key={b.moneyAccountId}>
                          <td className="px-3 py-2 font-medium whitespace-nowrap">{b.accountName}</td>
                          <td className="px-3 py-2 text-right text-muted-foreground">
                            {formatMoney(b.sysIn, currency)}
                          </td>
                          <td className="px-3 py-2 text-right">
                            <input
                              type="number"
                              step="0.01"
                              min="0"
                              placeholder={b.sysIn.toFixed(2)}
                              value={bankActualInputs[b.moneyAccountId] ?? ''}
                              onChange={(e) =>
                                setBankActualInputs((prev) => ({
                                  ...prev,
                                  [b.moneyAccountId]: e.target.value,
                                }))
                              }
                              className="h-9 w-32 rounded-md border border-input bg-background px-2.5 text-right text-xs font-medium tabular-nums"
                            />
                          </td>
                          <td
                            className={`px-3 py-2 text-right font-semibold ${
                              b.hasInput && b.staffRawDiff < -0.009
                                ? 'text-destructive'
                                : b.staffDerivedOutside > 0
                                  ? 'text-emerald-700 dark:text-emerald-400'
                                  : 'text-muted-foreground'
                            }`}
                          >
                            {b.hasInput && b.staffRawDiff < -0.009
                              ? formatMoney(b.staffRawDiff, currency)
                              : formatMoney(b.staffDerivedOutside, currency)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <p className="border-t border-border bg-muted/15 px-3.5 py-2 text-[11px] text-muted-foreground">
                  Include all bank transfer payments for invoices that went through the system today. Overall bank account balances are restricted to the CEO / Administrator.
                </p>
              </div>
            ) : (
              <div className="space-y-1.5">
                <label className="block text-sm font-semibold text-foreground" htmlFor="dc-bank-now">
                  Bank transfer received for the day (incl. system invoice payments)
                </label>
                <input
                  id="dc-bank-now"
                  type="number"
                  step="0.01"
                  min="0"
                  placeholder={systemReceiptsBreakdown.bank.toFixed(2)}
                  value={actualBankInput ?? ''}
                  onChange={(e) => setActualBankInput(e.target.value)}
                  className="h-11 w-full rounded-md border border-input bg-background px-3.5 text-base font-medium tabular-nums"
                />
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs tabular-nums">
                  <span className="text-muted-foreground">
                    System invoice payments today:{' '}
                    <strong className="text-foreground">{formatMoney(systemReceiptsBreakdown.bank, currency)}</strong>
                  </span>
                  <span
                    className={`font-semibold ${
                      staffBankBelowSystem
                        ? 'text-destructive'
                        : bankOutsideBox > 0
                          ? 'text-emerald-700 dark:text-emerald-400'
                          : 'text-muted-foreground'
                    }`}
                  >
                    {staffBankBelowSystem
                      ? `Below system payments: ${formatMoney(rawBankOutsideDiff, currency)}`
                      : `Not in system: ${formatMoney(bankOutsideBox, currency)}`}
                  </span>
                </div>
                <p className="text-[11px] text-muted-foreground">
                  Include all bank transfers for invoices that went through the system today. Overall bank account balances are restricted to the CEO / Administrator.
                </p>
              </div>
            )}

            {/* Auto-calculated off-system receipts per channel (STRICTLY READ-ONLY) */}
            <div className="border-t border-border/70 pt-5 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="font-semibold text-foreground inline-flex items-center gap-1.5">
                  <Lock className="size-3.5 text-muted-foreground" />
                  {isCeo
                    ? 'Auto-Calculated Money Not in System (Read-Only — Closing Balance − System Records)'
                    : 'Auto-Calculated Money Not in System (Read-Only)'}
                </span>
              </div>
              <div className="grid gap-4 sm:grid-cols-3">
                {/* Physical cash received (auto-calculated, read-only) */}
                <div className="space-y-1.5">
                  <div className="text-sm font-semibold text-foreground">
                    Physical cash (not in system)
                  </div>
                  <div
                    id="dc-cash-outside"
                    role="textbox"
                    aria-readonly="true"
                    aria-label="Physical cash not in system (auto-calculated, read-only)"
                    className={`flex h-11 w-full select-none items-center justify-between rounded-md border px-3.5 text-base font-bold tabular-nums ${
                      hasActualCashInput && rawCashOutsideDiff < -0.009
                        ? 'border-rose-500/40 bg-rose-500/10 text-rose-700 dark:text-rose-300'
                        : cashOutsideBox > 0
                          ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                          : 'border-border bg-muted/40 text-foreground'
                    }`}
                  >
                    <span>{formatMoney(cashOutsideBox, currency)}</span>
                    <span className="inline-flex items-center gap-1 text-[11px] font-medium text-muted-foreground">
                      <Lock className="size-3" />
                      Auto
                    </span>
                  </div>
                  <p className="text-xs text-muted-foreground tabular-nums">
                    {!hasActualCashInput ? (
                      <>Enter closing cash balance above (system records: {formatMoney(systemRecordedCash, currency)}).</>
                    ) : rawCashOutsideDiff < -0.009 ? (
                      <span className="text-destructive font-medium">
                        {formatMoney(Number(actualCashInput), currency)} − {formatMoney(systemRecordedCash, currency)} ={' '}
                        {formatMoney(rawCashOutsideDiff, currency)} (below system — check shortage/expense)
                      </span>
                    ) : (
                      <>
                        {formatMoney(Number(actualCashInput), currency)} − {formatMoney(systemRecordedCash, currency)} ={' '}
                        {formatMoney(cashOutsideBox, currency)}
                      </>
                    )}
                  </p>
                </div>

                {/* MoMo received (auto-calculated, read-only; active for BOTH CEO & Staff) */}
                <div className="space-y-1.5">
                  <div className="text-sm font-semibold text-foreground">
                    MoMo received (not in system)
                  </div>
                  <div
                    id="dc-momo-outside"
                    role="textbox"
                    aria-readonly="true"
                    aria-label="MoMo received not in system (auto-calculated, read-only)"
                    className={`flex h-11 w-full select-none items-center justify-between rounded-md border px-3.5 text-base font-bold tabular-nums ${
                      hasActualMomoInput && rawMomoOutsideDiff < -0.009
                        ? 'border-rose-500/40 bg-rose-500/10 text-rose-700 dark:text-rose-300'
                        : momoOutsideBox > 0
                          ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                          : 'border-border bg-muted/40 text-foreground'
                    }`}
                  >
                    <span>{formatMoney(momoOutsideBox, currency)}</span>
                    <span className="inline-flex items-center gap-1 text-[11px] font-medium text-muted-foreground">
                      <Lock className="size-3" />
                      Auto
                    </span>
                  </div>
                  <p className="text-xs text-muted-foreground tabular-nums">
                    {!hasActualMomoInput ? (
                      <>
                        {isCeo
                          ? `Enter closing MoMo balance above (system records: ${formatMoney(momoBaseline, currency)}).`
                          : `Enter total MoMo received today above (system invoice payments: ${formatMoney(momoBaseline, currency)}).`}
                      </>
                    ) : rawMomoOutsideDiff < -0.009 ? (
                      <span className="text-destructive font-medium">
                        {formatMoney(Number(actualMomoInput), currency)} − {formatMoney(momoBaseline, currency)} ={' '}
                        {formatMoney(rawMomoOutsideDiff, currency)}{' '}
                        {isCeo
                          ? '(below system — check shortage/expense)'
                          : '(must include system invoice payments)'}
                      </span>
                    ) : (
                      <>
                        {formatMoney(Number(actualMomoInput), currency)} − {formatMoney(momoBaseline, currency)} ={' '}
                        {formatMoney(momoOutsideBox, currency)}
                      </>
                    )}
                  </p>
                  {momoAccounts.length > 1 && (
                    <select
                      value={receivingMomoAccountId}
                      onChange={(e) => setReceivingMomoAccountId(e.target.value)}
                      className="h-9 w-full rounded-md border border-input bg-background px-3 text-xs text-foreground"
                    >
                      <option value="">
                        Post to: {momoAccounts[0].name}
                      </option>
                      {momoAccounts.map((acc) => (
                        <option key={acc.id} value={acc.id}>
                          {isCeo
                            ? `Post to: ${acc.name} (${formatMoney(asOfBalanceById.get(acc.id) ?? acc.balance, currency)})`
                            : `Post to: ${acc.name}`}
                        </option>
                      ))}
                    </select>
                  )}
                </div>

                {/* Bank transfer received (auto-calculated, read-only; active for BOTH CEO & Staff) */}
                <div className="space-y-1.5">
                  <div className="text-sm font-semibold text-foreground">
                    Bank transfer (not in system)
                  </div>
                  <div
                    id="dc-bank-outside"
                    role="textbox"
                    aria-readonly="true"
                    aria-label="Bank transfer not in system (auto-calculated, read-only)"
                    className={`flex h-11 w-full select-none items-center justify-between rounded-md border px-3.5 text-base font-bold tabular-nums ${
                      hasActualBankInput && (isCeo ? rawBankOutsideDiff < -0.009 : staffBankBelowSystem)
                        ? 'border-rose-500/40 bg-rose-500/10 text-rose-700 dark:text-rose-300'
                        : bankOutsideBox > 0
                          ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                          : 'border-border bg-muted/40 text-foreground'
                    }`}
                  >
                    <span>{formatMoney(bankOutsideBox, currency)}</span>
                    <span className="inline-flex items-center gap-1 text-[11px] font-medium text-muted-foreground">
                      <Lock className="size-3" />
                      Auto
                    </span>
                  </div>
                  <p className="text-xs text-muted-foreground tabular-nums">
                    {!hasActualBankInput ? (
                      <>
                        {isCeo
                          ? `Enter closing bank balance(s) above (system records: ${formatMoney(bankBaseline, currency)}).`
                          : `Enter total bank transfer(s) received today above (system invoice payments: ${formatMoney(bankBaseline, currency)}).`}
                      </>
                    ) : (isCeo ? rawBankOutsideDiff < -0.009 : staffBankBelowSystem) ? (
                      <span className="text-destructive font-medium">
                        Difference vs system {isCeo ? 'records' : 'invoice payments'}: {formatMoney(rawBankOutsideDiff, currency)}{' '}
                        {isCeo
                          ? '(below system — check shortage/expense)'
                          : '(must include system invoice payments)'}
                      </span>
                    ) : (
                      <>
                        {formatMoney(
                          perBankBase.length > 0
                            ? round2(
                                perBankBase.reduce(
                                  (s, b) =>
                                    s +
                                    (b.hasInput
                                      ? isCeo
                                        ? b.enteredClosing
                                        : b.enteredStaffReceived
                                      : isCeo
                                        ? b.systemRecordedClosing
                                        : b.sysIn),
                                  0
                                )
                              )
                            : Number(actualBankInput || 0),
                          currency
                        )}{' '}
                        − {formatMoney(bankBaseline, currency)} = {formatMoney(bankOutsideBox, currency)}
                      </>
                    )}
                  </p>
                  {perBankBase.length === 0 && bankAccounts.length > 0 && (
                    <select
                      value={receivingBankAccountId}
                      onChange={(e) => setReceivingBankAccountId(e.target.value)}
                      className="h-9 w-full rounded-md border border-input bg-background px-3 text-xs text-foreground"
                    >
                      <option value="">Bank account ({bankAccounts[0].name})</option>
                      {bankAccounts.map((acc) => (
                        <option key={acc.id} value={acc.id}>
                          {isCeo
                            ? `${acc.name} (${formatMoney(asOfBalanceById.get(acc.id) ?? acc.balance, currency)})`
                            : acc.name}
                        </option>
                      ))}
                    </select>
                  )}
                </div>
              </div>
            </div>

            {/* Live combined receipts summary (Day's Income Generated: System + Off-System) */}
            <div className="grid gap-2.5 sm:grid-cols-4 rounded-lg border border-border bg-muted/25 p-3 text-xs tabular-nums">
              <div>
                <div className="text-muted-foreground">Physical Cash Received</div>
                <div className="text-sm font-bold text-foreground mt-0.5">
                  {formatMoney(totalCashReceivedToday, currency)}
                </div>
                <div className="text-[10px] text-muted-foreground">
                  Sys {formatMoney(systemReceiptsBreakdown.cash, currency)} + Outside {formatMoney(cashOutsideBox, currency)}
                </div>
              </div>
              <div>
                <div className="text-muted-foreground">MoMo Received</div>
                <div className="text-sm font-bold text-foreground mt-0.5">
                  {formatMoney(totalMomoReceivedToday, currency)}
                </div>
                <div className="text-[10px] text-muted-foreground">
                  Sys {formatMoney(systemReceiptsBreakdown.momo, currency)} + Outside {formatMoney(momoOutsideBox, currency)}
                </div>
              </div>
              <div>
                <div className="text-muted-foreground">Bank Transfer Received</div>
                <div className="text-sm font-bold text-foreground mt-0.5">
                  {formatMoney(totalBankReceivedToday, currency)}
                </div>
                <div className="text-[10px] text-muted-foreground">
                  Sys {formatMoney(systemReceiptsBreakdown.bank, currency)} + Outside {formatMoney(bankOutsideBox, currency)}
                </div>
              </div>
              <div className="sm:border-l sm:border-border sm:pl-3">
                <div className="text-muted-foreground font-medium">Day&apos;s Income Generated</div>
                <div className="text-base font-bold text-emerald-700 dark:text-emerald-400 mt-0.5">
                  {formatMoney(effectiveTotalReceived, currency)}
                </div>
                <div className="text-[10px] text-muted-foreground">
                  Cash+MoMo {formatMoney(cashAndMomoIncomeGenerated, currency)}
                  {totalBankReceivedToday > 0 ? ` + Bank ${formatMoney(totalBankReceivedToday, currency)}` : ''}
                </div>
              </div>
            </div>

            {/* Previous Day Carry-Forward (Opening Balances — MoMo & Bank remain CEO-only!) */}
            <div className="rounded-lg border border-border bg-muted/20 p-3 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="font-semibold text-foreground">
                  Carried Forward from Previous Day (Start of {formatDate(closingDate)})
                </span>
                {previousClosingRecord && (
                  <span className="text-[11px] text-muted-foreground">
                    Previous closing: {formatDate(previousClosingRecord.closingDate)}
                  </span>
                )}
              </div>
              <div className="grid gap-2.5 sm:grid-cols-3 text-xs tabular-nums">
                <div className="rounded-md border border-border/70 bg-background px-3 py-2">
                  <div className="text-muted-foreground">Physical cash from previous day</div>
                  <div className="text-sm font-bold text-foreground mt-0.5">
                    {formatMoney(openingBeforeTodayCash, currency)}
                  </div>
                </div>
                <div className="rounded-md border border-border/70 bg-background px-3 py-2">
                  <div className="text-muted-foreground">MoMo balance (previous day)</div>
                  <div className="text-sm font-bold text-foreground mt-0.5 flex items-center gap-1">
                    {isCeo ? (
                      formatMoney(openingBeforeTodayMomo, currency)
                    ) : (
                      <span className="inline-flex items-center gap-1 text-xs font-medium text-muted-foreground">
                        <Lock className="size-3" />
                        CEO only
                      </span>
                    )}
                  </div>
                </div>
                <div className="rounded-md border border-border/70 bg-background px-3 py-2">
                  <div className="text-muted-foreground">Bank balance (previous day)</div>
                  <div className="text-sm font-bold text-foreground mt-0.5 flex items-center gap-1">
                    {isCeo ? (
                      formatMoney(openingBeforeTodayBank, currency)
                    ) : (
                      <span className="inline-flex items-center gap-1 text-xs font-medium text-muted-foreground">
                        <Lock className="size-3" />
                        CEO only
                      </span>
                    )}
                  </div>
                </div>
              </div>
            </div>
          </section>

          {/* ================================================================
              CARD 2: 2. Deposits, withdrawals & expenses
              ================================================================ */}
          <section id="dc-deposits-expenses" className="rounded-xl border border-border bg-card p-5 sm:p-6 space-y-6 scroll-mt-20">
            <div>
              <h2 className="text-lg font-bold text-foreground">Step 2 · Deposits, withdrawals &amp; expenses</h2>
              <p className="mt-0.5 text-xs text-muted-foreground">
                Add any money moved today (bank deposits or withdrawals) and any expenses paid outside the system. Skip sections with nothing to add.
              </p>
            </div>

            {/* Cash deposited to the bank */}
            <div className="space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-semibold text-foreground">Cash deposited to the bank</h3>
                {totals.cashDepositToBank > 0 && (
                  <span className="text-xs font-semibold tabular-nums text-sky-700">
                    {formatMoney(totals.cashDepositToBank, currency)}
                  </span>
                )}
              </div>
              {cashDeposits.length === 0 ? (
                <p className="text-xs text-muted-foreground">
                  No deposits yet. Tap &ldquo;Add deposit&rdquo; for each deposit you made today.
                </p>
              ) : (
                <div className="space-y-2">
                  {cashDeposits.map((row) => (
                    <div
                      key={row.id}
                      className="grid gap-2 rounded-lg border border-border bg-muted/20 p-2.5 sm:grid-cols-12 items-center"
                    >
                      <select
                        value={row.bankAccountId}
                        onChange={(e) =>
                          setCashDeposits((prev) =>
                            prev.map((x) => (x.id === row.id ? { ...x, bankAccountId: e.target.value } : x))
                          )
                        }
                        className="h-9 rounded-md border border-input bg-background px-2 text-xs sm:col-span-4"
                      >
                        <option value="">
                          {bankAccounts[0] ? `Bank: ${bankAccounts[0].name}` : 'Select bank account'}
                        </option>
                        {bankAccounts.map((ba) => (
                          <option key={ba.id} value={ba.id}>
                            {ba.name}
                          </option>
                        ))}
                      </select>
                      <input
                        type="text"
                        placeholder="Slip / ref no."
                        value={row.reference}
                        onChange={(e) =>
                          setCashDeposits((prev) =>
                            prev.map((x) => (x.id === row.id ? { ...x, reference: e.target.value } : x))
                          )
                        }
                        className="h-9 rounded-md border border-input bg-background px-2.5 text-xs sm:col-span-2"
                      />
                      <input
                        type="text"
                        placeholder="Note (e.g. afternoon deposit)"
                        value={row.note}
                        onChange={(e) =>
                          setCashDeposits((prev) =>
                            prev.map((x) => (x.id === row.id ? { ...x, note: e.target.value } : x))
                          )
                        }
                        className="h-9 rounded-md border border-input bg-background px-2.5 text-xs sm:col-span-3"
                      />
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        placeholder="0.00"
                        value={row.amount}
                        onChange={(e) =>
                          setCashDeposits((prev) =>
                            prev.map((x) => (x.id === row.id ? { ...x, amount: e.target.value } : x))
                          )
                        }
                        className="h-9 rounded-md border border-input bg-background px-2.5 text-right text-xs font-medium tabular-nums sm:col-span-2"
                      />
                      <button
                        type="button"
                        onClick={() => setCashDeposits((prev) => prev.filter((x) => x.id !== row.id))}
                        className="justify-self-end rounded p-1.5 text-muted-foreground hover:text-destructive cursor-pointer sm:col-span-1"
                        aria-label="Remove deposit"
                      >
                        <Trash2 className="size-4" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
              <button
                type="button"
                onClick={() =>
                  setCashDeposits((prev) => [
                    ...prev,
                    { id: makeId('cdep'), amount: '', bankAccountId: bankAccounts[0]?.id || '', reference: '', note: '' },
                  ])
                }
                className="inline-flex h-10 items-center gap-2 rounded-md border border-border bg-background px-4 text-xs font-semibold text-foreground shadow-2xs hover:bg-secondary cursor-pointer"
              >
                <Plus className="size-4" />
                Add deposit
              </button>
              <p className="text-xs text-muted-foreground">
                Each deposit is added to the bank account you choose.
              </p>
            </div>

            {/* MoMo deposited to the bank */}
            <div className="border-t border-border/70 pt-5 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-semibold text-foreground">MoMo deposited to the bank</h3>
                {totals.momoDepositToBank > 0 && (
                  <span className="text-xs font-semibold tabular-nums text-cyan-700">
                    {formatMoney(totals.momoDepositToBank, currency)}
                  </span>
                )}
              </div>
              {momoToBanks.length === 0 ? (
                <p className="text-xs text-muted-foreground">
                  No MoMo-to-bank deposits yet. Tap &ldquo;Add MoMo deposit&rdquo; for each one you made today.
                </p>
              ) : (
                <div className="space-y-2">
                  {momoToBanks.map((row) => (
                    <div
                      key={row.id}
                      className="grid gap-2 rounded-lg border border-border bg-muted/20 p-2.5 sm:grid-cols-12 items-center"
                    >
                      <select
                        value={row.momoAccountId}
                        onChange={(e) =>
                          setMomoToBanks((prev) =>
                            prev.map((x) => (x.id === row.id ? { ...x, momoAccountId: e.target.value } : x))
                          )
                        }
                        className="h-9 rounded-md border border-input bg-background px-2 text-xs sm:col-span-3"
                      >
                        <option value="">
                          {momoAccounts[0] ? `From: ${momoAccounts[0].name}` : 'From MoMo account'}
                        </option>
                        {momoAccounts.map((ma) => (
                          <option key={ma.id} value={ma.id}>
                            {ma.name}
                          </option>
                        ))}
                      </select>
                      <select
                        value={row.bankAccountId}
                        onChange={(e) =>
                          setMomoToBanks((prev) =>
                            prev.map((x) => (x.id === row.id ? { ...x, bankAccountId: e.target.value } : x))
                          )
                        }
                        className="h-9 rounded-md border border-input bg-background px-2 text-xs sm:col-span-3"
                      >
                        <option value="">
                          {bankAccounts[0] ? `To: ${bankAccounts[0].name}` : 'To bank account'}
                        </option>
                        {bankAccounts.map((ba) => (
                          <option key={ba.id} value={ba.id}>
                            {ba.name}
                          </option>
                        ))}
                      </select>
                      <input
                        type="text"
                        placeholder="Ref / note"
                        value={row.reference}
                        onChange={(e) =>
                          setMomoToBanks((prev) =>
                            prev.map((x) => (x.id === row.id ? { ...x, reference: e.target.value } : x))
                          )
                        }
                        className="h-9 rounded-md border border-input bg-background px-2.5 text-xs sm:col-span-3"
                      />
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        placeholder="0.00"
                        value={row.amount}
                        onChange={(e) =>
                          setMomoToBanks((prev) =>
                            prev.map((x) => (x.id === row.id ? { ...x, amount: e.target.value } : x))
                          )
                        }
                        className="h-9 rounded-md border border-input bg-background px-2.5 text-right text-xs font-medium tabular-nums sm:col-span-2"
                      />
                      <button
                        type="button"
                        onClick={() => setMomoToBanks((prev) => prev.filter((x) => x.id !== row.id))}
                        className="justify-self-end rounded p-1.5 text-muted-foreground hover:text-destructive cursor-pointer sm:col-span-1"
                        aria-label="Remove MoMo deposit"
                      >
                        <Trash2 className="size-4" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
              <button
                type="button"
                onClick={() =>
                  setMomoToBanks((prev) => [
                    ...prev,
                    {
                      id: makeId('mb'),
                      amount: '',
                      momoAccountId: momoAccounts[0]?.id || '',
                      bankAccountId: bankAccounts[0]?.id || '',
                      reference: '',
                      note: '',
                    },
                  ])
                }
                className="inline-flex h-10 items-center gap-2 rounded-md border border-border bg-background px-4 text-xs font-semibold text-foreground shadow-2xs hover:bg-secondary cursor-pointer"
              >
                <Plus className="size-4" />
                Add MoMo deposit
              </button>
              <p className="text-xs text-muted-foreground">
                This moves money from your MoMo account into the bank account you choose.
              </p>
            </div>

            {/* Bank & MoMo withdrawals / MoMo cash deposits */}
            <div className="border-t border-border/70 pt-5 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-semibold text-foreground">
                  Bank &amp; MoMo withdrawals / MoMo cash deposits
                </h3>
                {accountMovements.length > 0 && (
                  <span className="text-xs font-semibold tabular-nums text-indigo-700">
                    {formatMoney(
                      round2(
                        totals.bankDrawToCash +
                          totals.bankDrawPersonal +
                          totals.bankToBank +
                          totals.momoWithdrawToCash +
                          totals.cashDepositToMomo
                      ),
                      currency
                    )}
                  </span>
                )}
              </div>
              {accountMovements.length > 0 && (
                <div className="space-y-2">
                  {accountMovements.map((row) => {
                    const usesBank =
                      row.kind === 'bank_to_cash' || row.kind === 'bank_personal' || row.kind === 'bank_to_bank';
                    const acctOptions = usesBank ? bankAccounts : momoAccounts;
                    return (
                      <div
                        key={row.id}
                        className="grid gap-2 rounded-lg border border-border bg-muted/20 p-2.5 sm:grid-cols-12 items-center"
                      >
                        <select
                          value={row.kind}
                          onChange={(e) => {
                            const nextKind = e.target.value as AccountMovementKind;
                            setAccountMovements((prev) =>
                              prev.map((x) =>
                                x.id === row.id ? { ...x, kind: nextKind, accountId: '', targetAccountId: '' } : x
                              )
                            );
                          }}
                          className="h-9 rounded-md border border-input bg-background px-2 text-xs sm:col-span-3"
                        >
                          <option value="bank_to_cash">Bank → Shop Cash</option>
                          <option value="bank_personal">Bank Drawing (Personal)</option>
                          <option value="bank_to_bank">Bank → Bank (Internal)</option>
                          <option value="momo_to_cash">MoMo → Shop Cash</option>
                          <option value="cash_to_momo">Shop Cash → MoMo</option>
                        </select>
                        <select
                          value={row.accountId}
                          onChange={(e) =>
                            setAccountMovements((prev) =>
                              prev.map((x) => (x.id === row.id ? { ...x, accountId: e.target.value } : x))
                            )
                          }
                          className={`h-9 rounded-md border border-input bg-background px-2 text-xs ${
                            row.kind === 'bank_to_bank' ? 'sm:col-span-2' : 'sm:col-span-3'
                          }`}
                        >
                          <option value="">
                            {acctOptions[0]
                              ? `${row.kind === 'bank_to_bank' ? 'From' : 'Default'}: ${acctOptions[0].name}`
                              : usesBank
                                ? 'Select bank account'
                                : 'Select MoMo account'}
                          </option>
                          {acctOptions.map((a) => (
                            <option key={a.id} value={a.id}>
                              {a.name}
                            </option>
                          ))}
                        </select>
                        {row.kind === 'bank_to_bank' && (
                          <select
                            value={row.targetAccountId || ''}
                            onChange={(e) =>
                              setAccountMovements((prev) =>
                                prev.map((x) => (x.id === row.id ? { ...x, targetAccountId: e.target.value } : x))
                              )
                            }
                            className="h-9 rounded-md border border-input bg-background px-2 text-xs sm:col-span-2"
                          >
                            <option value="">To bank account</option>
                            {bankAccounts
                              .filter((b) => b.id !== row.accountId)
                              .map((a) => (
                                <option key={a.id} value={a.id}>
                                  {a.name}
                                </option>
                              ))}
                          </select>
                        )}
                        <input
                          type="text"
                          placeholder="Reason / slip ref"
                          value={row.note}
                          onChange={(e) =>
                            setAccountMovements((prev) =>
                              prev.map((x) => (x.id === row.id ? { ...x, note: e.target.value } : x))
                            )
                          }
                          className={`h-9 rounded-md border border-input bg-background px-2.5 text-xs ${
                            row.kind === 'bank_to_bank' ? 'sm:col-span-2' : 'sm:col-span-3'
                          }`}
                        />
                        <input
                          type="number"
                          step="0.01"
                          min="0"
                          placeholder="0.00"
                          value={row.amount}
                          onChange={(e) =>
                            setAccountMovements((prev) =>
                              prev.map((x) => (x.id === row.id ? { ...x, amount: e.target.value } : x))
                            )
                          }
                          className="h-9 rounded-md border border-input bg-background px-2.5 text-right text-xs font-medium tabular-nums sm:col-span-2"
                        />
                        <button
                          type="button"
                          onClick={() => setAccountMovements((prev) => prev.filter((x) => x.id !== row.id))}
                          className="justify-self-end rounded p-1.5 text-muted-foreground hover:text-destructive cursor-pointer sm:col-span-1"
                          aria-label="Remove account movement"
                        >
                          <Trash2 className="size-4" />
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
              <button
                type="button"
                onClick={() =>
                  setAccountMovements((prev) => [
                    ...prev,
                    {
                      id: makeId('mov'),
                      kind: 'bank_to_cash',
                      accountId: bankAccounts[0]?.id || '',
                      amount: '',
                      note: '',
                      reference: '',
                    },
                  ])
                }
                className="inline-flex h-10 items-center gap-2 rounded-md border border-border bg-background px-4 text-xs font-semibold text-foreground shadow-2xs hover:bg-secondary cursor-pointer"
              >
                <Plus className="size-4" />
                Add account movement
              </button>
            </div>

            {/* Expenses — business */}
            <div className="border-t border-border/70 pt-5 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-semibold text-foreground">Expenses — business</h3>
                {totals.officeExpTotal > 0 && (
                  <span className="text-xs font-semibold tabular-nums text-rose-700">
                    {formatMoney(totals.officeExpTotal, currency)}
                  </span>
                )}
              </div>
              {businessExpenses.length === 0 ? (
                <p className="text-xs text-muted-foreground">
                  Nothing recorded yet. Tap &ldquo;Add expense&rdquo; for each business expense of the day.
                </p>
              ) : (
                <div className="space-y-2">
                  {businessExpenses.map((row) => {
                    const sourceAccounts =
                      row.channel === 'bank' ? bankAccounts : row.channel === 'momo' ? momoAccounts : [];
                    return (
                      <div
                        key={row.id}
                        className="grid gap-2 rounded-lg border border-border bg-muted/20 p-2.5 sm:grid-cols-12 items-center"
                      >
                        <input
                          type="text"
                          placeholder="What was it used for?"
                          value={row.description}
                          onChange={(e) =>
                            setBusinessExpenses((prev) =>
                              prev.map((x) => (x.id === row.id ? { ...x, description: e.target.value } : x))
                            )
                          }
                          className="h-9 rounded-md border border-input bg-background px-2.5 text-xs sm:col-span-3"
                        />
                        <select
                          value={row.category}
                          onChange={(e) =>
                            setBusinessExpenses((prev) =>
                              prev.map((x) => (x.id === row.id ? { ...x, category: e.target.value } : x))
                            )
                          }
                          className="h-9 rounded-md border border-input bg-background px-2 text-xs sm:col-span-2"
                        >
                          {OFFICE_EXPENSE_CATEGORIES.map((cat) => (
                            <option key={cat} value={cat}>
                              {cat}
                            </option>
                          ))}
                        </select>
                        <select
                          value={row.channel}
                          onChange={(e) =>
                            setBusinessExpenses((prev) =>
                              prev.map((x) =>
                                x.id === row.id
                                  ? { ...x, channel: e.target.value as DailyClosingChannel, accountId: '' }
                                  : x
                              )
                            )
                          }
                          className="h-9 rounded-md border border-input bg-background px-2 text-xs sm:col-span-2"
                        >
                          <option value="cash">Cash</option>
                          <option value="momo">MoMo</option>
                          <option value="bank">Bank</option>
                        </select>
                        {sourceAccounts.length > 0 ? (
                          <select
                            value={row.accountId}
                            onChange={(e) =>
                              setBusinessExpenses((prev) =>
                                prev.map((x) => (x.id === row.id ? { ...x, accountId: e.target.value } : x))
                              )
                            }
                            className="h-9 rounded-md border border-input bg-background px-2 text-xs sm:col-span-2"
                          >
                            <option value="">{sourceAccounts[0].name}</option>
                            {sourceAccounts.map((a) => (
                              <option key={a.id} value={a.id}>
                                {a.name}
                              </option>
                            ))}
                          </select>
                        ) : (
                          <input
                            type="text"
                            placeholder="Ref (optional)"
                            value={row.reference}
                            onChange={(e) =>
                              setBusinessExpenses((prev) =>
                                prev.map((x) => (x.id === row.id ? { ...x, reference: e.target.value } : x))
                              )
                            }
                            className="h-9 rounded-md border border-input bg-background px-2.5 text-xs sm:col-span-2"
                          />
                        )}
                        <input
                          type="number"
                          step="0.01"
                          min="0"
                          placeholder="0.00"
                          value={row.amount}
                          onChange={(e) =>
                            setBusinessExpenses((prev) =>
                              prev.map((x) => (x.id === row.id ? { ...x, amount: e.target.value } : x))
                            )
                          }
                          className="h-9 rounded-md border border-input bg-background px-2.5 text-right text-xs font-medium tabular-nums sm:col-span-2"
                        />
                        <button
                          type="button"
                          onClick={() => setBusinessExpenses((prev) => prev.filter((x) => x.id !== row.id))}
                          className="justify-self-end rounded p-1.5 text-muted-foreground hover:text-destructive cursor-pointer sm:col-span-1"
                          aria-label="Remove business expense"
                        >
                          <Trash2 className="size-4" />
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
              <button
                type="button"
                onClick={() =>
                  setBusinessExpenses((prev) => [
                    ...prev,
                    {
                      id: makeId('bexp'),
                      description: '',
                      category: OFFICE_EXPENSE_CATEGORIES[0],
                      channel: 'cash',
                      accountId: '',
                      amount: '',
                      reference: '',
                    },
                  ])
                }
                className="inline-flex h-10 items-center gap-2 rounded-md border border-border bg-background px-4 text-xs font-semibold text-foreground shadow-2xs hover:bg-secondary cursor-pointer"
              >
                <Plus className="size-4" />
                Add expense
              </button>
              <p className="text-xs text-muted-foreground">
                e.g. paper, transport, fuel. Write what it was used for and choose the source — Cash, MoMo or Bank (then pick the bank account).
              </p>
            </div>

            {/* Expenses — personal use */}
            <div className="border-t border-border/70 pt-5 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-semibold text-foreground">Expenses — personal use</h3>
                {totals.personalExpTotal > 0 && (
                  <span className="text-xs font-semibold tabular-nums text-amber-700">
                    {formatMoney(totals.personalExpTotal, currency)}
                  </span>
                )}
              </div>
              {personalExpenses.length === 0 ? (
                <p className="text-xs text-muted-foreground">
                  Nothing recorded yet. Tap &ldquo;Add personal expense&rdquo; for each personal expense of the day.
                </p>
              ) : (
                <div className="space-y-2">
                  {personalExpenses.map((row) => {
                    const sourceAccounts =
                      row.channel === 'bank' ? bankAccounts : row.channel === 'momo' ? momoAccounts : [];
                    return (
                      <div
                        key={row.id}
                        className="grid gap-2 rounded-lg border border-border bg-muted/20 p-2.5 sm:grid-cols-12 items-center"
                      >
                        <input
                          type="text"
                          placeholder="What was it used for?"
                          value={row.description}
                          onChange={(e) =>
                            setPersonalExpenses((prev) =>
                              prev.map((x) => (x.id === row.id ? { ...x, description: e.target.value } : x))
                            )
                          }
                          className="h-9 rounded-md border border-input bg-background px-2.5 text-xs sm:col-span-5"
                        />
                        <select
                          value={row.channel}
                          onChange={(e) =>
                            setPersonalExpenses((prev) =>
                              prev.map((x) =>
                                x.id === row.id
                                  ? { ...x, channel: e.target.value as DailyClosingChannel, accountId: '' }
                                  : x
                              )
                            )
                          }
                          className="h-9 rounded-md border border-input bg-background px-2 text-xs sm:col-span-2"
                        >
                          <option value="cash">Cash</option>
                          <option value="momo">MoMo</option>
                          <option value="bank">Bank</option>
                        </select>
                        {sourceAccounts.length > 0 ? (
                          <select
                            value={row.accountId}
                            onChange={(e) =>
                              setPersonalExpenses((prev) =>
                                prev.map((x) => (x.id === row.id ? { ...x, accountId: e.target.value } : x))
                              )
                            }
                            className="h-9 rounded-md border border-input bg-background px-2 text-xs sm:col-span-2"
                          >
                            <option value="">{sourceAccounts[0].name}</option>
                            {sourceAccounts.map((a) => (
                              <option key={a.id} value={a.id}>
                                {a.name}
                              </option>
                            ))}
                          </select>
                        ) : (
                          <input
                            type="text"
                            placeholder="Ref (optional)"
                            value={row.reference}
                            onChange={(e) =>
                              setPersonalExpenses((prev) =>
                                prev.map((x) => (x.id === row.id ? { ...x, reference: e.target.value } : x))
                              )
                            }
                            className="h-9 rounded-md border border-input bg-background px-2.5 text-xs sm:col-span-2"
                          />
                        )}
                        <input
                          type="number"
                          step="0.01"
                          min="0"
                          placeholder="0.00"
                          value={row.amount}
                          onChange={(e) =>
                            setPersonalExpenses((prev) =>
                              prev.map((x) => (x.id === row.id ? { ...x, amount: e.target.value } : x))
                            )
                          }
                          className="h-9 rounded-md border border-input bg-background px-2.5 text-right text-xs font-medium tabular-nums sm:col-span-2"
                        />
                        <button
                          type="button"
                          onClick={() => setPersonalExpenses((prev) => prev.filter((x) => x.id !== row.id))}
                          className="justify-self-end rounded p-1.5 text-muted-foreground hover:text-destructive cursor-pointer sm:col-span-1"
                          aria-label="Remove personal expense"
                        >
                          <Trash2 className="size-4" />
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
              <button
                type="button"
                onClick={() =>
                  setPersonalExpenses((prev) => [
                    ...prev,
                    {
                      id: makeId('pexp'),
                      description: '',
                      category: '',
                      channel: 'cash',
                      accountId: '',
                      amount: '',
                      reference: '',
                    },
                  ])
                }
                className="inline-flex h-10 items-center gap-2 rounded-md border border-border bg-background px-4 text-xs font-semibold text-foreground shadow-2xs hover:bg-secondary cursor-pointer"
              >
                <Plus className="size-4" />
                Add personal expense
              </button>
              <p className="text-xs text-muted-foreground">
                Money taken for yourself. Write what it was used for and choose the source — Cash, MoMo or Bank (then pick the bank account).
              </p>
            </div>

          </section>

          {/* ================================================================
              CARD 3: 3. Weekly susu contributions (last entry step)
              ================================================================ */}
          <section className="rounded-xl border border-border bg-card p-5 sm:p-6 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-lg font-bold text-foreground">Weekly susu contributions <span className="text-xs font-normal text-muted-foreground">(optional)</span></h2>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  Add any susu / savings paid today from Cash or MoMo.
                </p>
              </div>
              {totals.susuTotal > 0 && (
                <span className="text-sm font-bold tabular-nums text-purple-700 dark:text-purple-400">
                  {formatMoney(totals.susuTotal, currency)}
                </span>
              )}
            </div>
            {susuRows.length === 0 && (
              <p className="text-xs text-muted-foreground">
                No weekly susu contribution recorded yet. Tap &ldquo;Add weekly susu contribution&rdquo; to add one.
              </p>
            )}
              {susuRows.length > 0 && (
                <div className="space-y-2">
                  {susuRows.map((row) => (
                    <div
                      key={row.id}
                      className="grid gap-2 rounded-lg border border-border bg-muted/20 p-2.5 sm:grid-cols-12 items-center"
                    >
                      <input
                        type="text"
                        placeholder="Collector / susu group"
                        value={row.description}
                        onChange={(e) =>
                          setSusuRows((prev) =>
                            prev.map((x) => (x.id === row.id ? { ...x, description: e.target.value } : x))
                          )
                        }
                        className="h-9 rounded-md border border-input bg-background px-2.5 text-xs sm:col-span-3"
                      />
                      <select
                        value={row.channel}
                        onChange={(e) =>
                          setSusuRows((prev) =>
                            prev.map((x) =>
                              x.id === row.id
                                ? { ...x, channel: e.target.value as 'cash' | 'momo', accountId: '' }
                                : x
                            )
                          )
                        }
                        className="h-9 rounded-md border border-input bg-background px-2 text-xs sm:col-span-2"
                      >
                        <option value="cash">Cash</option>
                        <option value="momo">MoMo</option>
                      </select>
                      {row.channel === 'momo' && momoAccounts.length > 0 ? (
                        <select
                          value={row.accountId}
                          onChange={(e) =>
                            setSusuRows((prev) =>
                              prev.map((x) => (x.id === row.id ? { ...x, accountId: e.target.value } : x))
                            )
                          }
                          className="h-9 rounded-md border border-input bg-background px-2 text-xs sm:col-span-2"
                        >
                          <option value="">{momoAccounts[0].name}</option>
                          {momoAccounts.map((a) => (
                            <option key={a.id} value={a.id}>
                              {a.name}
                            </option>
                          ))}
                        </select>
                      ) : (
                        <input
                          type="text"
                          placeholder="Card / ref"
                          value={row.reference}
                          onChange={(e) =>
                            setSusuRows((prev) =>
                              prev.map((x) => (x.id === row.id ? { ...x, reference: e.target.value } : x))
                            )
                          }
                          className="h-9 rounded-md border border-input bg-background px-2.5 text-xs sm:col-span-2"
                        />
                      )}
                      <input
                        type="text"
                        placeholder={row.channel === 'momo' ? 'Ref (optional)' : 'Note (optional)'}
                        value={row.channel === 'momo' ? row.reference : ''}
                        disabled={row.channel !== 'momo'}
                        onChange={(e) =>
                          setSusuRows((prev) =>
                            prev.map((x) => (x.id === row.id ? { ...x, reference: e.target.value } : x))
                          )
                        }
                        className={`h-9 rounded-md border border-input bg-background px-2.5 text-xs sm:col-span-2 ${
                          row.channel !== 'momo' ? 'hidden sm:block sm:invisible' : ''
                        }`}
                      />
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        placeholder="0.00"
                        value={row.amount}
                        onChange={(e) =>
                          setSusuRows((prev) =>
                            prev.map((x) => (x.id === row.id ? { ...x, amount: e.target.value } : x))
                          )
                        }
                        className="h-9 rounded-md border border-input bg-background px-2.5 text-right text-xs font-medium tabular-nums sm:col-span-2"
                      />
                      <button
                        type="button"
                        onClick={() => setSusuRows((prev) => prev.filter((x) => x.id !== row.id))}
                        className="justify-self-end rounded p-1.5 text-muted-foreground hover:text-destructive cursor-pointer sm:col-span-1"
                        aria-label="Remove susu row"
                      >
                        <Trash2 className="size-4" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
              <button
                type="button"
                onClick={() =>
                  setSusuRows((prev) => [
                    ...prev,
                    { id: makeId('susu'), description: '', channel: 'cash', accountId: '', amount: '', reference: '' },
                  ])
                }
                className="inline-flex h-10 items-center gap-2 rounded-md border border-border bg-background px-4 text-xs font-semibold text-foreground shadow-2xs hover:bg-secondary cursor-pointer"
              >
                <Plus className="size-4" />
                Add weekly susu contribution
              </button>
              <p className="text-xs text-muted-foreground">
                Weekly susu box / collector contributions paid from Cash or MoMo.
              </p>
          </section>

          {/* ================================================================
              CARD 4: 4. The system's calculation
              ================================================================ */}
          <section id="dc-review-submit" className="rounded-xl border border-border bg-card p-5 sm:p-6 space-y-4 scroll-mt-20">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-lg font-bold text-foreground">Step 3 · Review your balance</h2>
              <button
                type="button"
                onClick={() => setShowChannelBridge((v) => !v)}
                className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline cursor-pointer"
              >
                {showChannelBridge ? 'Hide' : 'Show'} channel breakdown
                {showChannelBridge ? <ChevronUp className="size-3.5" /> : <ChevronDown className="size-3.5" />}
              </button>
            </div>

            {/* Physical Cash Waterfall — adds up 100% identically to expectedCash */}
            <div className="space-y-2 text-sm tabular-nums">
              <div className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                Physical Cash Calculation
              </div>
              <div className="flex items-start justify-between gap-4 text-muted-foreground">
                <span>Physical cash from previous day</span>
                <span className="whitespace-nowrap font-medium text-foreground">
                  {formatMoney(openingBeforeTodayCash, currency)}
                </span>
              </div>
              <div className="flex items-start justify-between gap-4 text-emerald-700 dark:text-emerald-400">
                <span>
                  + Physical cash received (System {formatMoney(systemReceiptsBreakdown.cash, currency)} + Outside system{' '}
                  {formatMoney(totals.offSystemCash, currency)})
                </span>
                <span className="whitespace-nowrap font-semibold">
                  +{formatMoney(totalCashReceivedToday, currency)}
                </span>
              </div>
              {cashWithdrawalsIn > 0 && (
                <div className="flex items-start justify-between gap-4 text-emerald-700 dark:text-emerald-400">
                  <span>
                    + Withdrawals to cash (Bank→Cash {formatMoney(totals.bankDrawToCash, currency)}, MoMo→Cash{' '}
                    {formatMoney(totals.momoWithdrawToCash, currency)})
                  </span>
                  <span className="whitespace-nowrap font-semibold">
                    +{formatMoney(cashWithdrawalsIn, currency)}
                  </span>
                </div>
              )}
              <div className="flex items-start justify-between gap-4 text-muted-foreground">
                <span>− Cash deposit to the bank</span>
                <span className="whitespace-nowrap">−{formatMoney(totals.cashDepositToBank, currency)}</span>
              </div>
              {totals.cashDepositToMomo > 0 && (
                <div className="flex items-start justify-between gap-4 text-muted-foreground">
                  <span>− Cash deposited to MoMo</span>
                  <span className="whitespace-nowrap">−{formatMoney(totals.cashDepositToMomo, currency)}</span>
                </div>
              )}
              <div className="flex items-start justify-between gap-4 text-muted-foreground">
                <span>
                  − Cash expenses (System {formatMoney(systemExpensesBreakdown.cash, currency)}, Business{' '}
                  {formatMoney(totals.officeExpCash, currency)}, Personal {formatMoney(totals.personalExpCash, currency)})
                </span>
                <span className="whitespace-nowrap">−{formatMoney(cashExpensesAll, currency)}</span>
              </div>
              <div className="flex items-start justify-between gap-4 text-muted-foreground">
                <span>− Cash Susu contribution</span>
                <span className="whitespace-nowrap">−{formatMoney(totals.susuCash, currency)}</span>
              </div>

              <div className="border-t border-border pt-3 flex items-start justify-between gap-4 text-base font-bold text-foreground">
                <span>Cash left at the end of the business day</span>
                <span className="whitespace-nowrap">{formatMoney(expectedCash, currency)}</span>
              </div>
              {confirmedOpeningCash !== null && (
                <>
                  <div className="flex items-start justify-between gap-4 text-rose-700 dark:text-rose-400 text-sm">
                    <span>
                      − Confirmed money left previous working day (by{' '}
                      {openingConfirmationForDate?.confirmedBy})
                    </span>
                    <span className="whitespace-nowrap font-semibold">
                      −{formatMoney(confirmedOpeningCash, currency)}
                    </span>
                  </div>
                  <div className="border-t border-dashed border-border pt-2 flex items-start justify-between gap-4 text-base font-bold text-primary">
                    <span>Day&apos;s closing cash balance (after opening cash deduction)</span>
                    <span className="whitespace-nowrap">
                      {formatMoney(actualCashAfterOpeningDeduction, currency)}
                    </span>
                  </div>
                </>
              )}
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
                <span>
                  Today&apos;s physical cash available ({formatMoney(totalPhysicalCashAvailable, currency)}) = Deposits (
                  {formatMoney(cashDepositsOut, currency)}) + Cash Expenses &amp; Susu (
                  {formatMoney(round2(cashExpensesAll + totals.susuCash), currency)}) + Net Cash Retained (
                  {netCashRetainedActual >= 0 ? '+' : ''}
                  {formatMoney(netCashRetainedActual, currency)})
                </span>
                <span className="whitespace-nowrap">
                  Today&apos;s cash net: {expectedCashTodayNet >= 0 ? '+' : ''}
                  {formatMoney(expectedCashTodayNet, currency)}
                </span>
              </div>
            </div>

            {/* Expandable 3-channel summary showing Opening + System + Off-System + Transfers - Expenses/Susu = Closing */}
            {showChannelBridge && (
              <div className={`grid gap-3 pt-2 ${isCeo ? 'sm:grid-cols-3' : 'sm:grid-cols-1 max-w-sm'} text-xs tabular-nums`}>
                {[
                  {
                    label: 'Cash',
                    open: openingBeforeTodayCash,
                    sysIn: systemReceiptsBreakdown.cash,
                    offIn: totals.offSystemCash,
                    xferIn: cashWithdrawalsIn,
                    xferOut: cashDepositsOut,
                    sysOut: systemExpensesBreakdown.cash,
                    offOut: round2(totals.officeExpCash + totals.personalExpCash + totals.susuCash),
                    exp: expectedCash,
                  },
                  ...(isCeo
                    ? [
                        {
                          label: 'Mobile Money (MoMo)',
                          open: openingBeforeTodayMomo,
                          sysIn: systemReceiptsBreakdown.momo,
                          offIn: totals.offSystemMomo,
                          xferIn: totals.cashDepositToMomo,
                          xferOut: round2(totals.momoDepositToBank + totals.momoWithdrawToCash),
                          sysOut: systemExpensesBreakdown.momo,
                          offOut: round2(totals.officeExpMomo + totals.personalExpMomo + totals.susuMomo),
                          exp: expectedMomo,
                        },
                        {
                          label: 'Bank Transfer',
                          open: openingBeforeTodayBank,
                          sysIn: systemReceiptsBreakdown.bank,
                          offIn: totals.offSystemBank,
                          xferIn: round2(totals.cashDepositToBank + totals.momoDepositToBank),
                          xferOut: totals.bankDrawToCash,
                          sysOut: systemExpensesBreakdown.bank,
                          offOut: round2(totals.officeExpBank + totals.personalExpBank + totals.bankDrawPersonal),
                          exp: expectedBank,
                        },
                      ]
                    : []),
                ].map((ch) => (
                  <div key={ch.label} className="rounded-lg border border-border bg-muted/25 p-3 space-y-1">
                    <div className="font-semibold text-foreground">{ch.label}</div>
                    <div className="flex justify-between text-muted-foreground">
                      <span>Opening balance</span>
                      <span>{formatMoney(ch.open, currency)}</span>
                    </div>
                    <div className="flex justify-between text-emerald-700 dark:text-emerald-400">
                      <span>+ System receipts</span>
                      <span>+{formatMoney(ch.sysIn, currency)}</span>
                    </div>
                    {ch.offIn > 0 && (
                      <div className="flex justify-between text-emerald-700 dark:text-emerald-400">
                        <span>+ Off-system received</span>
                        <span>+{formatMoney(ch.offIn, currency)}</span>
                      </div>
                    )}
                    {ch.xferIn > 0 && (
                      <div className="flex justify-between text-sky-700 dark:text-sky-400">
                        <span>+ Transfers / deposits in</span>
                        <span>+{formatMoney(ch.xferIn, currency)}</span>
                      </div>
                    )}
                    {ch.xferOut > 0 && (
                      <div className="flex justify-between text-amber-700 dark:text-amber-400">
                        <span>− Transfers / withdrawals out</span>
                        <span>−{formatMoney(ch.xferOut, currency)}</span>
                      </div>
                    )}
                    <div className="flex justify-between text-rose-700 dark:text-rose-400">
                      <span>− System expenses</span>
                      <span>−{formatMoney(ch.sysOut, currency)}</span>
                    </div>
                    {ch.offOut > 0 && (
                      <div className="flex justify-between text-rose-700 dark:text-rose-400">
                        <span>− Off-sys exp / Susu / Draw</span>
                        <span>−{formatMoney(ch.offOut, currency)}</span>
                      </div>
                    )}
                    <div className="flex justify-between border-t border-border pt-1 font-bold text-foreground">
                      <span>Expected closing</span>
                      <span>{formatMoney(ch.exp, currency)}</span>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {/* Day's Income Generated Reconciliation Proof (Full Cash+MoMo+Bank for CEO; Cash-only for staff) */}
            {isCeo ? (
              <div
                className={`rounded-lg border p-3.5 text-xs tabular-nums space-y-3 ${
                  isDayBalanced
                    ? 'border-emerald-500/40 bg-emerald-500/10'
                    : 'border-rose-500/40 bg-rose-500/10'
                }`}
              >
                <div className="flex items-center justify-between font-semibold text-foreground">
                  <span className="inline-flex items-center gap-1.5">
                    {isDayBalanced ? (
                      <CheckCircle2 className="size-4 text-emerald-700 dark:text-emerald-400" />
                    ) : (
                      <AlertTriangle className="size-4 text-rose-700 dark:text-rose-400" />
                    )}
                    Day&apos;s Income Generated Balance Check
                  </span>
                  <span
                    className={
                      isDayBalanced
                        ? 'text-emerald-700 dark:text-emerald-400'
                        : 'text-rose-700 dark:text-rose-400'
                    }
                  >
                    {isDayBalanced ? 'Balanced (0.00)' : 'Not balanced'}
                  </span>
                </div>

                {/* Cash & MoMo Income Generated Proof (User's exact 6-part check) */}
                <div className="rounded-md border border-border/60 bg-background/70 p-2.5 space-y-1">
                  <div className="font-semibold text-foreground text-[11px] uppercase tracking-wide">
                    Cash &amp; MoMo Income Proof
                  </div>
                  <div className="flex flex-wrap justify-between gap-2 text-muted-foreground">
                    <span>
                      MoMo received (Sys {formatMoney(systemReceiptsBreakdown.momo, currency)} + Outside{' '}
                      {formatMoney(totals.offSystemMomo, currency)}) + Physical cash received (Sys{' '}
                      {formatMoney(systemReceiptsBreakdown.cash, currency)} + Outside{' '}
                      {formatMoney(totals.offSystemCash, currency)})
                    </span>
                    <strong className="text-foreground">{formatMoney(cashAndMomoIncomeGenerated, currency)}</strong>
                  </div>
                  <div className="flex flex-wrap justify-between gap-2 text-muted-foreground">
                    <span>
                      Cash left at end of day ({formatMoney(actualCashNum, currency)}) + Cash deposit to bank (
                      {formatMoney(totals.cashDepositToBank, currency)}) + MoMo balance left (
                      {formatMoney(actualMomoNum, currency)}) + MoMo deposit to bank (
                      {formatMoney(totals.momoDepositToBank, currency)})
                      {cashAndMomoOutflowsAndSusu > 0
                        ? ` + Cash & MoMo Expenses/Susu (${formatMoney(cashAndMomoOutflowsAndSusu, currency)})`
                        : ''}
                      {totals.bankDrawToCash > 0
                        ? ` − Bank→Cash (${formatMoney(totals.bankDrawToCash, currency)})`
                        : ''}
                      {' '}− Physical cash from previous day ({formatMoney(openingBeforeTodayCash, currency)}) − Previous MoMo balance (
                      {formatMoney(openingBeforeTodayMomo, currency)})
                    </span>
                    <strong className="text-foreground">{formatMoney(cashAndMomoAccountedIncome, currency)}</strong>
                  </div>
                  <div className="flex justify-between border-t border-border/60 pt-1 font-semibold">
                    <span>Cash &amp; MoMo Income vs. Accounted</span>
                    <span
                      className={
                        Math.abs(cashAndMomoIncomeDiff) < 0.01
                          ? 'text-emerald-700 dark:text-emerald-400'
                          : 'text-rose-700 dark:text-rose-400'
                      }
                    >
                      {cashAndMomoIncomeDiff >= 0 ? '+' : ''}
                      {formatMoney(cashAndMomoIncomeDiff, currency)}
                    </span>
                  </div>
                </div>

                {/* All-Channel Summary (includes Direct Bank Transfers) */}
                <div className="space-y-1">
                  <div className="flex flex-wrap justify-between gap-2 text-muted-foreground">
                    <span>
                      Total day&apos;s income generated (Cash {formatMoney(totalCashReceivedToday, currency)} + MoMo{' '}
                      {formatMoney(totalMomoReceivedToday, currency)} + Bank Transfer {formatMoney(totalBankReceivedToday, currency)})
                    </span>
                    <strong className="text-foreground">{formatMoney(totalMoneyReceivedForBalance, currency)}</strong>
                  </div>
                  <div className="flex flex-wrap justify-between gap-2 text-muted-foreground">
                    <span>
                      All outflows today (Expenses {formatMoney(round2(systemExpensesBreakdown.total + totals.officeExpTotal), currency)}, Personal{' '}
                      {formatMoney(round2(totals.personalExpTotal + totals.bankDrawPersonal), currency)}, Susu {formatMoney(totals.susuTotal, currency)})
                    </span>
                    <span className="text-foreground">{formatMoney(totalOutflowsToday, currency)}</span>
                  </div>
                  <div className="flex flex-wrap justify-between gap-2 text-muted-foreground">
                    <span>
                      Net counted retained change (Cash {netCashRetainedActual >= 0 ? '+' : ''}
                      {formatMoney(netCashRetainedActual, currency)}, MoMo{' '}
                      {round2(actualMomoNum - openingBeforeTodayMomo) >= 0 ? '+' : ''}
                      {formatMoney(round2(actualMomoNum - openingBeforeTodayMomo), currency)}, Bank{' '}
                      {round2(actualBankNum - openingBeforeTodayBank) >= 0 ? '+' : ''}
                      {formatMoney(round2(actualBankNum - openingBeforeTodayBank), currency)})
                    </span>
                    <span className="text-foreground">{formatMoney(totalDayMoneyRetainedActual, currency)}</span>
                  </div>
                  <div className="flex justify-between border-t border-border/70 pt-1.5 font-bold text-foreground">
                    <span>Total accounted for vs. day&apos;s income generated</span>
                    <span
                      className={
                        Math.abs(dayBalanceDiff) < 0.01
                          ? 'text-emerald-700 dark:text-emerald-400'
                          : 'text-rose-700 dark:text-rose-400'
                      }
                    >
                      {formatMoney(totalMoneyAccountedFor, currency)} (
                      {dayBalanceDiff >= 0 ? '+' : ''}
                      {formatMoney(dayBalanceDiff, currency)})
                    </span>
                  </div>
                </div>
              </div>
            ) : (
              <div
                className={`rounded-lg border p-3.5 text-xs tabular-nums space-y-1.5 ${
                  isDayBalanced
                    ? 'border-emerald-500/40 bg-emerald-500/10'
                    : 'border-rose-500/40 bg-rose-500/10'
                }`}
              >
                <div className="flex items-center justify-between font-semibold text-foreground">
                  <span className="inline-flex items-center gap-1.5">
                    {isDayBalanced ? (
                      <CheckCircle2 className="size-4 text-emerald-700 dark:text-emerald-400" />
                    ) : (
                      <AlertTriangle className="size-4 text-rose-700 dark:text-rose-400" />
                    )}
                    Physical Cash Balance Check
                  </span>
                  <span className={isDayBalanced ? 'text-emerald-700 dark:text-emerald-400' : 'text-rose-700 dark:text-rose-400'}>
                    {isDayBalanced ? 'Balanced (0.00)' : `Difference: ${cashVar >= 0 ? '+' : ''}${formatMoney(cashVar, currency)}`}
                  </span>
                </div>
                <p className="text-muted-foreground">
                  Cash left at end of day ({formatMoney(actualCashNum, currency)}) vs. expected cash ({formatMoney(expectedCash, currency)}). Recorded today: MoMo {formatMoney(totalMomoReceivedToday, currency)} (incl. {formatMoney(systemReceiptsBreakdown.momo, currency)} system) · Bank {formatMoney(totalBankReceivedToday, currency)} (incl. {formatMoney(systemReceiptsBreakdown.bank, currency)} system). Overall MoMo &amp; Bank account balances are reconciled separately by the CEO / Administrator.
                </p>
              </div>
            )}
          </section>

          {/* ================================================================
              FINAL APPROVAL & SUBMIT CARD
              ================================================================ */}
          <section className="rounded-xl border border-border bg-card p-5 sm:p-6 space-y-4">
            {!isDayBalanced ? (
              <div className="flex items-start gap-2.5 rounded-lg border border-rose-500/40 bg-rose-500/10 p-3 text-xs text-rose-900 dark:text-rose-200">
                <AlertTriangle className="size-4 shrink-0 mt-0.5" />
                <div>
                  <strong className="block">
                    {isCeo
                      ? 'Day must balance before closing'
                      : staffMomoBelowSystem || staffBankBelowSystem
                        ? 'MoMo / Bank total must include system invoice payments'
                        : 'Physical cash must balance before closing'}
                  </strong>
                  <span>
                    {isCeo
                      ? `Difference of ${dayBalanceDiff >= 0 ? '+' : ''}${formatMoney(dayBalanceDiff, currency)} detected (Cash ${cashVar >= 0 ? '+' : ''}${formatMoney(cashVar, currency)}, MoMo ${momoVar >= 0 ? '+' : ''}${formatMoney(momoVar, currency)}, Bank ${bankVar >= 0 ? '+' : ''}${formatMoney(bankVar, currency)}). Record any missing expense, deposit, or withdrawal, or recount so all channels balance to ${formatMoney(0, currency)}.`
                      : staffMomoBelowSystem || staffBankBelowSystem
                        ? 'Your entered MoMo or Bank transfer total for the day is below the invoice payments already recorded in the system today. Include all system invoice payments before closing.'
                        : `Physical cash difference of ${cashVar >= 0 ? '+' : ''}${formatMoney(cashVar, currency)} detected. Record any missing cash expense, deposit, or withdrawal, or recount cash so it balances to ${formatMoney(0, currency)}.`}
                  </span>
                </div>
              </div>
            ) : (
              <div className="flex items-start gap-2.5 rounded-lg border border-emerald-500/40 bg-emerald-500/10 p-3 text-xs text-emerald-900 dark:text-emerald-200">
                <CheckCircle2 className="size-4 shrink-0 mt-0.5" />
                <div>
                  <strong className="block">{isCeo ? 'All money received today is balanced' : 'Ready to close the day'}</strong>
                  <span>
                    {isCeo
                      ? `Total received (${formatMoney(totalMoneyReceivedForBalance, currency)}) matches all outflows plus closing Cash, MoMo & Bank balances with zero variance.`
                      : `Physical cash counted (${formatMoney(actualCashNum, currency)}) matches expected cash, and today's MoMo (${formatMoney(totalMomoReceivedToday, currency)}) & Bank (${formatMoney(totalBankReceivedToday, currency)}) totals include all system invoice payments. Overall MoMo & Bank account balances remain restricted to the CEO / Administrator.`}
                  </span>
                </div>
              </div>
            )}

            {!isCeo && !editingClosing && (
              <div className="flex items-start gap-2.5 rounded-lg border border-primary/30 bg-primary/5 p-3 text-xs">
                <Lock className="size-4 text-primary shrink-0 mt-0.5" />
                <div>
                  <strong className="block text-foreground">One-time daily submission &amp; lock</strong>
                  <span className="text-muted-foreground">
                    Once you tap &ldquo;Approve &amp; close the day&rdquo; for {formatDate(closingDate)}, all off-system transactions lock immediately — only the CEO / Administrator can view or edit them.
                  </span>
                </div>
              </div>
            )}

            {compiledEntries.length > 0 && (
              <label className="flex items-start gap-2.5 rounded-lg border border-border bg-muted/25 p-3 text-xs cursor-pointer">
                <input
                  type="checkbox"
                  checked={applyToAccounts}
                  onChange={(e) => setApplyToAccounts(e.target.checked)}
                  className="size-4 mt-0.5 accent-primary"
                />
                <span>
                  <strong className="block text-foreground">
                    Post {compiledEntries.length} off-system {compiledEntries.length === 1 ? 'entry' : 'entries'} to account balances &amp; Expenses
                  </strong>
                  <span className="text-muted-foreground">
                    Automatically updates Cash, MoMo, and Bank balances and logs unrecorded business expenses.
                  </span>
                </span>
              </label>
            )}

            {editingClosing && isCeo && (
              <label className="block space-y-1 text-xs font-medium">
                <span>Reason for CEO edit (saved in Audit Log)</span>
                <input
                  type="text"
                  value={editReason}
                  onChange={(e) => setEditReason(e.target.value)}
                  placeholder="e.g. Updated bank deposit slip amount"
                  className="h-10 w-full rounded-md border border-input bg-background px-3 text-xs"
                />
              </label>
            )}

            <label className="block space-y-1 text-xs font-medium">
              <span>Notes</span>
              <textarea
                rows={2}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Optional notes or deposit slip references..."
                className="w-full rounded-md border border-input bg-background p-3 text-sm"
              />
            </label>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <div className="text-xs text-muted-foreground tabular-nums">
                {isCeo ? 'End-of-day difference:' : 'Physical cash difference:'}{' '}
                <strong
                  className={
                    isDayBalanced
                      ? 'text-emerald-700'
                      : 'text-destructive'
                  }
                >
                  {(isCeo ? dayBalanceDiff : cashVar) >= 0 ? '+' : ''}
                  {formatMoney(isCeo ? dayBalanceDiff : cashVar, currency)}
                  {isDayBalanced ? ' (Balanced)' : ' (Must be 0.00)'}
                </strong>
              </div>
              <button
                type="submit"
                disabled={busy || !isDayBalanced}
                className="inline-flex h-11 items-center justify-center gap-2 rounded-md bg-primary px-6 text-sm font-semibold text-primary-foreground shadow-xs hover:opacity-95 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
              >
                {editingClosing ? <Pencil className="size-4" /> : <Lock className="size-4" />}
                {busy
                  ? 'Saving...'
                  : editingClosing
                    ? 'Save CEO changes'
                    : 'Approve & close the day'}
              </button>
            </div>
          </section>
        </form>
      )}

      {/* ================================================================
          PREVIOUS DAYS CARD
          ================================================================ */}
      <section className="rounded-xl border border-border bg-card overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-5 py-4">
          <div>
            <h2 className="text-base font-bold text-foreground">Previous days</h2>
            {!isCeo && closings.length > 0 && (
              <p className="text-[11px] text-muted-foreground">
                Submitted off-system records are locked and accessible only to the CEO / Administrator.
              </p>
            )}
          </div>
          {isCeo && closings.length > 0 && (
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setShowPeriodRollup((v) => !v)}
                className="inline-flex items-center gap-1.5 rounded-md border border-border bg-background px-3 py-1.5 text-xs font-medium hover:bg-secondary cursor-pointer"
              >
                {showPeriodRollup ? 'Hide' : 'Monthly / Annual'} Summary
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-1.5 rounded-md border border-border bg-background px-3 py-1.5 text-xs font-medium hover:bg-secondary cursor-pointer"
              >
                <Printer className="size-3.5" />
                Print
              </button>
              <button
                type="button"
                onClick={exportAllClosingsCsv}
                className="inline-flex items-center gap-1.5 rounded-md border border-border bg-background px-3 py-1.5 text-xs font-medium hover:bg-secondary cursor-pointer"
              >
                <Download className="size-3.5" />
                Export CSV
              </button>
            </div>
          )}
        </div>

        {/* CEO Filter Bar + Period Totals */}
        {isCeo && closings.length > 0 && (
          <div className="border-b border-border bg-muted/20 px-5 py-3 space-y-3 text-xs">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-semibold text-muted-foreground mr-1">Filter:</span>
              {(['all', 'date', 'month', 'quarter', 'year'] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setHistoryFilterMode(m)}
                  className={`rounded-md px-2.5 py-1 text-xs font-medium capitalize cursor-pointer ${
                    historyFilterMode === m
                      ? 'bg-primary text-primary-foreground'
                      : 'border border-border bg-background text-foreground hover:bg-secondary'
                  }`}
                >
                  {m}
                </button>
              ))}
              {historyFilterMode === 'date' && (
                <input
                  type="date"
                  value={historyFilterDate}
                  onChange={(e) => setHistoryFilterDate(e.target.value)}
                  className="h-8 rounded-md border border-input bg-background px-2 text-xs"
                />
              )}
              {historyFilterMode === 'month' && (
                <input
                  type="month"
                  value={historyFilterMonth}
                  onChange={(e) => setHistoryFilterMonth(e.target.value)}
                  className="h-8 rounded-md border border-input bg-background px-2 text-xs"
                />
              )}
              {historyFilterMode === 'quarter' && (
                <select
                  value={historyFilterQuarter}
                  onChange={(e) => setHistoryFilterQuarter(e.target.value)}
                  className="h-8 rounded-md border border-input bg-background px-2 text-xs"
                >
                  {Array.from(
                    new Set(
                      closings.map((c) => {
                        const y = (c.closingDate || today).slice(0, 4);
                        const q = Math.floor((Number((c.closingDate || today).slice(5, 7)) - 1) / 3) + 1;
                        return `${y}-Q${q}`;
                      })
                    )
                  )
                    .sort()
                    .reverse()
                    .map((qKey) => (
                      <option key={qKey} value={qKey}>
                        {qKey}
                      </option>
                    ))}
                </select>
              )}
              {historyFilterMode === 'year' && (
                <select
                  value={historyFilterYear}
                  onChange={(e) => setHistoryFilterYear(e.target.value)}
                  className="h-8 rounded-md border border-input bg-background px-2 text-xs"
                >
                  {Array.from(new Set(closings.map((c) => (c.closingDate || today).slice(0, 4))))
                    .sort()
                    .reverse()
                    .map((yr) => (
                      <option key={yr} value={yr}>
                        {yr}
                      </option>
                    ))}
                </select>
              )}
            </div>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-5 tabular-nums">
              <div className="rounded-md border border-border/70 bg-background px-2.5 py-1.5">
                <span className="text-muted-foreground">Days: </span>
                <strong>{filteredPeriodTotals.count}</strong>
              </div>
              <div className="rounded-md border border-border/70 bg-background px-2.5 py-1.5">
                <span className="text-muted-foreground">Receipts: </span>
                <strong className="text-emerald-700">{formatMoney(filteredPeriodTotals.receipts, currency)}</strong>
              </div>
              <div className="rounded-md border border-border/70 bg-background px-2.5 py-1.5">
                <span className="text-muted-foreground">Expenses: </span>
                <strong className="text-rose-700">{formatMoney(filteredPeriodTotals.expenses, currency)}</strong>
              </div>
              <div className="rounded-md border border-border/70 bg-background px-2.5 py-1.5">
                <span className="text-muted-foreground">Deposits: </span>
                <strong className="text-sky-700">{formatMoney(filteredPeriodTotals.deposits, currency)}</strong>
              </div>
              <div className="rounded-md border border-border/70 bg-background px-2.5 py-1.5">
                <span className="text-muted-foreground">Net Var: </span>
                <strong
                  className={
                    Math.abs(filteredPeriodTotals.netVar) < 0.01 ? 'text-emerald-700' : 'text-destructive'
                  }
                >
                  {filteredPeriodTotals.netVar >= 0 ? '+' : ''}
                  {formatMoney(filteredPeriodTotals.netVar, currency)}
                </strong>
              </div>
            </div>

            {showPeriodRollup && (
              <div className="grid gap-3 pt-1 sm:grid-cols-2 tabular-nums">
                <div className="rounded-lg border border-border bg-background overflow-hidden">
                  <div className="bg-muted/40 px-3 py-1.5 font-semibold">Monthly Summary</div>
                  <table className="w-full text-[11px]">
                    <thead className="text-muted-foreground border-b border-border/60">
                      <tr>
                        <th className="px-3 py-1 text-left">Month</th>
                        <th className="px-2 py-1 text-right">Days</th>
                        <th className="px-2 py-1 text-right">Receipts</th>
                        <th className="px-3 py-1 text-right">Net Var</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border/50">
                      {monthlyAnnualRollup.months.map((m) => (
                        <tr key={m.label}>
                          <td className="px-3 py-1 font-medium">{m.label}</td>
                          <td className="px-2 py-1 text-right">{m.days}</td>
                          <td className="px-2 py-1 text-right text-emerald-700">{formatMoney(m.receipts, currency)}</td>
                          <td className="px-3 py-1 text-right">{formatMoney(m.variance, currency)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <div className="rounded-lg border border-border bg-background overflow-hidden">
                  <div className="bg-muted/40 px-3 py-1.5 font-semibold">Annual Summary</div>
                  <table className="w-full text-[11px]">
                    <thead className="text-muted-foreground border-b border-border/60">
                      <tr>
                        <th className="px-3 py-1 text-left">Year</th>
                        <th className="px-2 py-1 text-right">Days</th>
                        <th className="px-2 py-1 text-right">Receipts</th>
                        <th className="px-3 py-1 text-right">Net Var</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border/50">
                      {monthlyAnnualRollup.years.map((y) => (
                        <tr key={y.label}>
                          <td className="px-3 py-1 font-medium">{y.label}</td>
                          <td className="px-2 py-1 text-right">{y.days}</td>
                          <td className="px-2 py-1 text-right text-emerald-700">{formatMoney(y.receipts, currency)}</td>
                          <td className="px-3 py-1 text-right">{formatMoney(y.variance, currency)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>
        )}

        {closings.length === 0 ? (
          <div className="px-5 py-6 text-sm text-muted-foreground">No days closed yet.</div>
        ) : isCeo ? (
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-muted/50 text-muted-foreground">
                <tr>
                  <th className="px-3.5 py-2.5 text-left font-medium">Day</th>
                  <th className="px-3.5 py-2.5 text-right font-medium">Off-System Sales</th>
                  <th className="px-3.5 py-2.5 text-right font-medium">Business / Personal</th>
                  <th className="px-3.5 py-2.5 text-right font-medium">Bank In / Out</th>
                  <th className="px-3.5 py-2.5 text-right font-medium">Counted (C / M / B)</th>
                  <th className="px-3.5 py-2.5 text-right font-medium">Net Var</th>
                  <th className="px-3.5 py-2.5 text-left font-medium">Closed By</th>
                  <th className="px-3.5 py-2.5 text-right font-medium">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border tabular-nums">
                {filteredClosings.map((c) => {
                  const rowNetVar = round2((c.cashVariance || 0) + (c.momoVariance || 0) + (c.bankVariance || 0));
                  const bankIn =
                    c.totalBankInflows ?? round2((c.cashDepositsToBank || 0) + (c.momoDepositsToBank || 0));
                  const bankOut =
                    c.totalBankOutflows ?? round2((c.bankDrawingsPersonal || 0) + (c.bankDrawingsToCash || 0));
                  const bankOk = Math.abs(c.bankVariance || 0) < 0.01;
                  return (
                    <tr key={c.id} className="hover:bg-muted/20">
                      <td className="px-3.5 py-2.5 whitespace-nowrap">
                        <div className="font-medium flex items-center gap-1.5 flex-wrap">
                          {formatDate(c.closingDate)}
                          {c.approvalStatus === 'pending_review' ? (
                            <span className="rounded bg-amber-500/15 px-1.5 py-0.5 text-[9px] font-semibold text-amber-800">
                              Pending Review
                            </span>
                          ) : (
                            <span className="rounded bg-emerald-500/15 px-1.5 py-0.5 text-[9px] font-semibold text-emerald-700">
                              Approved
                            </span>
                          )}
                          {(c.adjustments?.length || 0) > 0 && (
                            <span className="rounded bg-sky-500/15 px-1.5 py-0.5 text-[9px] font-semibold text-sky-700">
                              {c.adjustments!.length} Adj
                            </span>
                          )}
                          {c.lastEditedAt && (
                            <span className="rounded bg-amber-500/15 px-1.5 py-0.5 text-[9px] font-semibold text-amber-800">
                              Edited
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="px-3.5 py-2.5 text-right whitespace-nowrap">
                        <div className="font-medium text-emerald-700">
                          {formatMoney(c.offSystemTotalSales || 0, currency)}
                        </div>
                        <div className="text-[10px] text-muted-foreground">
                          Total: {formatMoney(c.totalReceiptsToday || 0, currency)}
                        </div>
                      </td>
                      <td className="px-3.5 py-2.5 text-right whitespace-nowrap">
                        <div>Bus: {formatMoney(c.officeExpensesTotal || 0, currency)}</div>
                        <div className="text-[10px] text-muted-foreground">
                          Pers: {formatMoney((c.personalExpensesTotal || 0) + (c.bankDrawingsPersonal || 0), currency)}
                        </div>
                      </td>
                      <td className="px-3.5 py-2.5 text-right whitespace-nowrap">
                        <div className="text-emerald-700">+{formatMoney(bankIn, currency)}</div>
                        <div className="text-[10px] text-rose-700">−{formatMoney(bankOut, currency)}</div>
                        <div className={`text-[9px] font-semibold ${bankOk ? 'text-emerald-700' : 'text-amber-700'}`}>
                          {bankOk ? 'Bank OK' : `Var ${c.bankVariance >= 0 ? '+' : ''}${formatMoney(c.bankVariance, currency)}`}
                        </div>
                      </td>
                      <td className="px-3.5 py-2.5 text-right whitespace-nowrap">
                        <div>{formatMoney(c.actualCash, currency)}</div>
                        <div className="text-[10px] text-muted-foreground">
                          M {formatMoney(c.actualMomo, currency)} · B {formatMoney(c.actualBank, currency)}
                        </div>
                      </td>
                      <td
                        className={`px-3.5 py-2.5 text-right font-semibold whitespace-nowrap ${
                          Math.abs(rowNetVar) < 0.01
                            ? 'text-emerald-700'
                            : rowNetVar < 0
                              ? 'text-destructive'
                              : 'text-amber-700'
                        }`}
                      >
                        {rowNetVar >= 0 ? '+' : ''}
                        {formatMoney(rowNetVar, currency)}
                      </td>
                      <td className="px-3.5 py-2.5 whitespace-nowrap">{c.closedBy}</td>
                      <td className="px-3.5 py-2.5 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => setViewingClosing(c)}
                            className="inline-flex items-center gap-1 rounded-md border border-border px-2.5 py-1 text-[11px] font-medium hover:bg-secondary cursor-pointer"
                          >
                            <Eye className="size-3" />
                            View
                          </button>
                          {c.approvalStatus === 'pending_review' && (
                            <button
                              type="button"
                              onClick={() => handleApproveClosing(c)}
                              disabled={busy}
                              className="inline-flex items-center gap-1 rounded-md bg-emerald-600 px-2.5 py-1 text-[11px] font-medium text-white hover:bg-emerald-700 cursor-pointer disabled:opacity-50"
                            >
                              <CheckCircle2 className="size-3" />
                              Approve
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => startCeoEdit(c)}
                            className="inline-flex items-center gap-1 rounded-md border border-primary/40 bg-primary/5 px-2.5 py-1 text-[11px] font-medium text-primary hover:bg-primary/10 cursor-pointer"
                          >
                            <Pencil className="size-3" />
                            Edit
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-muted/50 text-muted-foreground">
                <tr>
                  <th className="px-5 py-2.5 text-left font-medium">Day</th>
                  <th className="px-5 py-2.5 text-left font-medium">Closed By</th>
                  <th className="px-5 py-2.5 text-left font-medium">Submitted At</th>
                  <th className="px-5 py-2.5 text-right font-medium">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {closings.map((c) => (
                  <tr key={c.id}>
                    <td className="px-5 py-2.5 font-medium">{formatDate(c.closingDate)}</td>
                    <td className="px-5 py-2.5 text-muted-foreground">{c.closedBy}</td>
                    <td className="px-5 py-2.5 text-muted-foreground">{formatDateTime(c.createdAt)}</td>
                    <td className="px-5 py-2.5 text-right">
                      <span className="inline-flex items-center gap-1 rounded border border-border bg-muted/60 px-2 py-0.5 text-[10px] font-semibold text-muted-foreground">
                        <Lock className="size-3" />
                        Locked · CEO Only
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* ================================================================
          CEO DETAIL MODAL
          ================================================================ */}
      {isCeo && viewingClosing && !viewingClosing.redacted && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          onClick={() => setViewingClosing(null)}
        >
          <div
            className="w-full max-w-3xl max-h-[90vh] overflow-y-auto rounded-xl border border-border bg-card shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="sticky top-0 z-10 flex flex-wrap items-center justify-between gap-2 border-b border-border bg-card px-5 py-4">
              <div>
                <h3 className="text-base font-semibold">
                  Daily Closing — {formatDate(viewingClosing.closingDate)}
                </h3>
                <p className="text-xs text-muted-foreground">
                  Closed by {viewingClosing.closedBy} · {formatDateTime(viewingClosing.createdAt)}
                  {viewingClosing.lastEditedAt
                    ? ` · Edited by ${viewingClosing.lastEditedBy || 'CEO'} (${formatDateTime(viewingClosing.lastEditedAt)})`
                    : ''}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => startCeoEdit(viewingClosing)}
                  className="inline-flex items-center gap-1 rounded-md border border-primary/40 bg-primary/5 px-2.5 py-1.5 text-xs font-medium text-primary hover:bg-primary/10 cursor-pointer"
                >
                  <Pencil className="size-3.5" />
                  Edit
                </button>
                <button
                  type="button"
                  onClick={() => exportClosingCsv(viewingClosing)}
                  className="inline-flex items-center gap-1 rounded-md border border-border px-2.5 py-1.5 text-xs font-medium hover:bg-secondary cursor-pointer"
                >
                  <Download className="size-3.5" />
                  CSV
                </button>
                <button
                  type="button"
                  onClick={() => exportClosingPdf(viewingClosing)}
                  className="inline-flex items-center gap-1 rounded-md bg-primary px-2.5 py-1.5 text-xs font-medium text-primary-foreground cursor-pointer"
                >
                  <Download className="size-3.5" />
                  PDF
                </button>
                <button
                  type="button"
                  onClick={() => setViewingClosing(null)}
                  className="rounded-md p-1.5 text-muted-foreground hover:bg-secondary cursor-pointer"
                >
                  <X className="size-4" />
                </button>
              </div>
            </div>

            <div className="p-5 space-y-5 text-xs">
              {/* Summary cards */}
              <div className="grid gap-3 sm:grid-cols-3 tabular-nums">
                <div className="rounded-lg border border-border p-3">
                  <div className="text-muted-foreground">Total Money Received</div>
                  <div className="text-sm font-bold mt-0.5">
                    {formatMoney(viewingClosing.totalReceiptsToday || 0, currency)}
                  </div>
                </div>
                <div className="rounded-lg border border-border p-3">
                  <div className="text-muted-foreground">Off-System Sales</div>
                  <div className="text-sm font-bold text-emerald-700 mt-0.5">
                    {formatMoney(viewingClosing.offSystemTotalSales || 0, currency)}
                  </div>
                  <div className="text-[10px] text-muted-foreground mt-0.5">
                    C {formatMoney(viewingClosing.offSystemCashSales || 0, currency)} · M{' '}
                    {formatMoney(viewingClosing.offSystemMomoSales || 0, currency)}
                  </div>
                </div>
                {viewingClosing.openingCashConfirmed !== undefined && (
                  <div className="rounded-lg border border-emerald-500/35 bg-emerald-500/5 p-3">
                    <div className="text-muted-foreground">Opening Cash Deducted</div>
                    <div className="text-sm font-bold text-rose-700 dark:text-rose-400 mt-0.5">
                      −{formatMoney(Number(viewingClosing.openingCashConfirmed || 0), currency)}
                    </div>
                    <div className="text-[10px] text-muted-foreground mt-0.5">
                      Net closing:{' '}
                      <strong className="text-foreground">
                        {formatMoney(
                          Number(
                            viewingClosing.closingCashAfterOpeningDeduction ??
                              round2(
                                viewingClosing.actualCash - Number(viewingClosing.openingCashConfirmed || 0)
                              )
                          ),
                          currency
                        )}
                      </strong>
                    </div>
                  </div>
                )}
                <div className="rounded-lg border border-border p-3">
                  <div className="text-muted-foreground">Business / Personal Exp</div>
                  <div className="text-sm font-bold mt-0.5">
                    {formatMoney(
                      round2((viewingClosing.officeExpensesTotal || 0) + (viewingClosing.personalExpensesTotal || 0)),
                      currency
                    )}
                  </div>
                  <div className="text-[10px] text-muted-foreground mt-0.5">
                    Bus {formatMoney(viewingClosing.officeExpensesTotal || 0, currency)} · Pers{' '}
                    {formatMoney(viewingClosing.personalExpensesTotal || 0, currency)}
                  </div>
                </div>
              </div>

              {/* Channel table */}
              <div className="overflow-x-auto rounded-lg border border-border">
                <table className="w-full text-xs tabular-nums">
                  <thead className="bg-muted/50 text-muted-foreground">
                    <tr>
                      <th className="px-3 py-2 text-left font-medium">Channel</th>
                      <th className="px-3 py-2 text-right font-medium">Pre-Closing Bal</th>
                      <th className="px-3 py-2 text-right font-medium">Expected</th>
                      <th className="px-3 py-2 text-right font-medium">Actual</th>
                      <th className="px-3 py-2 text-right font-medium">Variance</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {[
                      { label: 'Cash', sys: viewingClosing.systemExpectedCash, exp: viewingClosing.expectedCash, act: viewingClosing.actualCash, v: viewingClosing.cashVariance },
                      { label: 'MoMo', sys: viewingClosing.systemExpectedMomo, exp: viewingClosing.expectedMomo, act: viewingClosing.actualMomo, v: viewingClosing.momoVariance },
                      { label: 'Bank', sys: viewingClosing.systemExpectedBank, exp: viewingClosing.expectedBank, act: viewingClosing.actualBank, v: viewingClosing.bankVariance },
                    ].map((r) => (
                      <tr key={r.label}>
                        <td className="px-3 py-2 font-medium">{r.label}</td>
                        <td className="px-3 py-2 text-right text-muted-foreground">
                          {r.sys !== undefined ? formatMoney(r.sys, currency) : '—'}
                        </td>
                        <td className="px-3 py-2 text-right">{formatMoney(r.exp, currency)}</td>
                        <td className="px-3 py-2 text-right font-semibold">{formatMoney(r.act, currency)}</td>
                        <td
                          className={`px-3 py-2 text-right font-semibold ${
                            Math.abs(r.v) < 0.01 ? 'text-emerald-700' : r.v < 0 ? 'text-destructive' : 'text-amber-700'
                          }`}
                        >
                          {r.v >= 0 ? '+' : ''}
                          {formatMoney(r.v, currency)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* Per-bank breakdown */}
              {viewingClosing.bankReconciliations && viewingClosing.bankReconciliations.length > 0 && (
                <div className="space-y-1.5">
                  <div className="font-semibold">Bank Account Reconciliation</div>
                  <div className="overflow-x-auto rounded-lg border border-border">
                    <table className="w-full text-xs tabular-nums">
                      <thead className="bg-muted/50 text-muted-foreground">
                        <tr>
                          <th className="px-3 py-2 text-left font-medium">Bank Account</th>
                          <th className="px-3 py-2 text-right font-medium">Opening</th>
                          <th className="px-3 py-2 text-right font-medium">In (+)</th>
                          <th className="px-3 py-2 text-right font-medium">Out (−)</th>
                          <th className="px-3 py-2 text-right font-medium">Expected</th>
                          <th className="px-3 py-2 text-right font-medium">Actual</th>
                          <th className="px-3 py-2 text-right font-medium">Variance</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border">
                        {viewingClosing.bankReconciliations.map((br) => (
                          <tr key={br.moneyAccountId}>
                            <td className="px-3 py-2 font-medium">{br.accountName}</td>
                            <td className="px-3 py-2 text-right text-muted-foreground">
                              {formatMoney(br.openingBalance, currency)}
                            </td>
                            <td className="px-3 py-2 text-right text-emerald-700">
                              +{formatMoney(br.cashIn, currency)}
                            </td>
                            <td className="px-3 py-2 text-right text-rose-700">
                              −{formatMoney(br.cashOut, currency)}
                            </td>
                            <td className="px-3 py-2 text-right">{formatMoney(br.expectedClosing, currency)}</td>
                            <td className="px-3 py-2 text-right font-semibold">
                              {formatMoney(br.actualClosing, currency)}
                            </td>
                            <td
                              className={`px-3 py-2 text-right font-semibold ${
                                br.reconciled ? 'text-emerald-700' : br.variance < 0 ? 'text-destructive' : 'text-amber-700'
                              }`}
                            >
                              {br.variance >= 0 ? '+' : ''}
                              {formatMoney(br.variance, currency)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {/* Itemized entries */}
              {viewingClosing.entries && viewingClosing.entries.length > 0 && (
                <div className="space-y-1.5">
                  <div className="font-semibold">
                    Itemized Off-System Entries ({viewingClosing.entries.length})
                  </div>
                  <div className="overflow-x-auto rounded-lg border border-border">
                    <table className="w-full text-xs">
                      <thead className="bg-muted/50 text-muted-foreground">
                        <tr>
                          <th className="px-3 py-2 text-left font-medium">Type</th>
                          <th className="px-3 py-2 text-left font-medium">Description</th>
                          <th className="px-3 py-2 text-left font-medium">Impact</th>
                          <th className="px-3 py-2 text-right font-medium">Amount</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border tabular-nums">
                        {viewingClosing.entries.map((ent) => {
                          const impact = formatImpactLabel(ent);
                          return (
                            <tr key={ent.id}>
                              <td className="px-3 py-2 font-medium whitespace-nowrap">
                                {ENTRY_TYPE_LABELS[ent.type] || ent.type}
                              </td>
                              <td className="px-3 py-2">
                                <div>{ent.description}</div>
                                {(ent.category || ent.reference) && (
                                  <div className="text-[10px] text-muted-foreground">
                                    {[ent.category, ent.reference].filter(Boolean).join(' · ')}
                                  </div>
                                )}
                              </td>
                              <td className="px-3 py-2 whitespace-nowrap">
                                <span className={`inline-block rounded border px-1.5 py-0.5 text-[10px] font-semibold ${impact.tone}`}>
                                  {impact.text}
                                </span>
                              </td>
                              <td className="px-3 py-2 text-right font-semibold whitespace-nowrap">
                                {formatMoney(ent.amount, currency)}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {/* Authorized Adjustments Trail + Form (CEO-only) */}
              <div className="space-y-2 rounded-lg border border-border bg-muted/20 p-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="font-semibold flex items-center gap-1.5">
                    <ShieldCheck className="size-4 text-primary" />
                    Authorized Adjustments ({viewingClosing.adjustments?.length || 0})
                  </div>
                  {viewingClosing.approvalStatus === 'pending_review' ? (
                    <button
                      type="button"
                      onClick={() => handleApproveClosing(viewingClosing)}
                      disabled={busy}
                      className="inline-flex items-center gap-1 rounded-md bg-emerald-600 px-3 py-1 text-[11px] font-semibold text-white hover:bg-emerald-700 cursor-pointer disabled:opacity-50"
                    >
                      <CheckCircle2 className="size-3.5" />
                      Approve closing report
                    </button>
                  ) : (
                    <span className="inline-flex items-center gap-1 rounded bg-emerald-500/15 px-2 py-0.5 text-[10px] font-semibold text-emerald-700">
                      Approved {viewingClosing.approvedBy ? `by ${viewingClosing.approvedBy}` : ''}
                    </span>
                  )}
                </div>
                {viewingClosing.adjustments && viewingClosing.adjustments.length > 0 && (
                  <div className="overflow-x-auto rounded border border-border bg-background">
                    <table className="w-full text-[11px] tabular-nums">
                      <thead className="bg-muted/40 text-muted-foreground">
                        <tr>
                          <th className="px-2.5 py-1.5 text-left">Ref</th>
                          <th className="px-2.5 py-1.5 text-left">Channel</th>
                          <th className="px-2.5 py-1.5 text-left">Reason</th>
                          <th className="px-2.5 py-1.5 text-left">By</th>
                          <th className="px-2.5 py-1.5 text-right">Amount</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border/60">
                        {viewingClosing.adjustments.map((a) => (
                          <tr key={a.id}>
                            <td className="px-2.5 py-1.5 font-medium whitespace-nowrap">{a.reference}</td>
                            <td className="px-2.5 py-1.5 uppercase">{a.channel}</td>
                            <td className="px-2.5 py-1.5">{a.reason}</td>
                            <td className="px-2.5 py-1.5 text-muted-foreground whitespace-nowrap">{a.recordedBy}</td>
                            <td className={`px-2.5 py-1.5 text-right font-semibold ${a.amount >= 0 ? 'text-emerald-700' : 'text-rose-700'}`}>
                              {a.amount >= 0 ? '+' : ''}
                              {formatMoney(a.amount, currency)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
                <form onSubmit={handleAddAdjustment} className="grid gap-2 pt-1 sm:grid-cols-12 items-center">
                  <select
                    value={adjChannel}
                    onChange={(e) => {
                      setAdjChannel(e.target.value as DailyClosingChannel);
                      setAdjAccountId('');
                    }}
                    className="h-8 rounded-md border border-input bg-background px-2 text-xs sm:col-span-2"
                  >
                    <option value="cash">Cash</option>
                    <option value="momo">MoMo</option>
                    <option value="bank">Bank</option>
                  </select>
                  <input
                    type="number"
                    step="0.01"
                    placeholder="+/- amt"
                    value={adjAmount}
                    onChange={(e) => setAdjAmount(e.target.value)}
                    className="h-8 rounded-md border border-input bg-background px-2 text-right text-xs tabular-nums sm:col-span-2"
                  />
                  <input
                    type="text"
                    placeholder="Reason for adjustment"
                    value={adjReason}
                    onChange={(e) => setAdjReason(e.target.value)}
                    className="h-8 rounded-md border border-input bg-background px-2.5 text-xs sm:col-span-4"
                  />
                  <input
                    type="text"
                    placeholder="Ref (auto)"
                    value={adjRef}
                    onChange={(e) => setAdjRef(e.target.value)}
                    className="h-8 rounded-md border border-input bg-background px-2 text-xs sm:col-span-2"
                  />
                  <button
                    type="submit"
                    disabled={adjBusy}
                    className="h-8 rounded-md bg-primary px-2.5 text-[11px] font-semibold text-primary-foreground cursor-pointer disabled:opacity-50 sm:col-span-2"
                  >
                    {adjBusy ? 'Posting...' : 'Post Adj'}
                  </button>
                </form>
              </div>

              {viewingClosing.editReason && (
                <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 p-3">
                  <div className="font-semibold mb-0.5">Last CEO Edit Reason</div>
                  <div className="text-muted-foreground">{viewingClosing.editReason}</div>
                </div>
              )}

              {viewingClosing.notes && (
                <div className="rounded-lg border border-border bg-muted/30 p-3">
                  <div className="font-semibold mb-1">Closing Notes</div>
                  <div className="text-muted-foreground whitespace-pre-wrap">{viewingClosing.notes}</div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
