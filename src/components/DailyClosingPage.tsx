import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Eye,
  Lock,
  Pencil,
  ShieldCheck,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { api } from '../lib/api';
import { exportCsv, formatDate, formatDateTime, formatMoney } from '../lib/format';
import { downloadFinancialReportPdf, type ReportPdfRow } from '../lib/receiptPdf';
import {
  DailyClosingDaybook,
  entryFlowBadge,
  entryTypeLabel,
} from './DailyClosingDaybook';
import { DailyClosingAiAssistant } from './DailyClosingAiAssistant';
import { DailyClosingHistory } from './DailyClosingHistory';
import { computeSalaryReserve } from '../lib/productionCost';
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

const fmtSigned = (n: number, currency: string) =>
  Math.abs(n) < 0.005
    ? formatMoney(0, currency)
    : `${n > 0 ? '+' : '−'}${formatMoney(Math.abs(n), currency)}`;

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
  const accountNameById = useMemo(() => {
    const m = new Map<string, string>();
    for (const a of accounts) m.set(a.id, a.name);
    return m;
  }, [accounts]);
  const closings = useMemo(
    () =>
      (workspace?.dailyClosings || [])
        .filter((c) => c.businessId === bizId)
        .sort(
          (a, b) =>
            (b.closingDate || '').localeCompare(a.closingDate || '') ||
            (b.createdAt || '').localeCompare(a.createdAt || '')
        ),
    [workspace?.dailyClosings, bizId]
  );

  // Core state
  const [closingDate, setClosingDate] = useState(today);
  const [editingClosing, setEditingClosing] = useState<DailyClosingRecord | null>(null);
  const [editReason, setEditReason] = useState('');
  const [viewingClosing, setViewingClosing] = useState<DailyClosingRecord | null>(null);

  // Step 1: Daybook entries (manual non-off-system entries)
  const [daybookEntries, setDaybookEntries] = useState<DailyClosingEntry[]>([]);
  const [showSystemActivity, setShowSystemActivity] = useState(false);

  // Step 2: Closing balance counts (or Staff daily received totals)
  const [actualCashInput, setActualCashInput] = useState('');
  const [actualMomoInput, setActualMomoInput] = useState('');
  const [actualBankInput, setActualBankInput] = useState('');
  const [bankActualInputs, setBankActualInputs] = useState<Record<string, string>>({});
  const [receivingMomoAccountId, setReceivingMomoAccountId] = useState('');
  const [receivingBankAccountId, setReceivingBankAccountId] = useState('');

  // Step 3: Extra checks toggle + final submit options
  const [showExtraChecks, setShowExtraChecks] = useState(false);
  const [applyToAccounts, setApplyToAccounts] = useState(true);
  const [notes, setNotes] = useState('');
  const [busy, setBusy] = useState(false);

  // CEO edit state for confirmed morning opening cash
  const [editingOpeningCash, setEditingOpeningCash] = useState(false);
  const [editOpeningCashAmt, setEditOpeningCashAmt] = useState('');
  const [editOpeningCashNotes, setEditOpeningCashNotes] = useState('');
  const [editOpeningCashBusy, setEditOpeningCashBusy] = useState(false);

  const existingClosingForDate = useMemo(
    () => closings.find((c) => c.closingDate === closingDate) || null,
    [closings, closingDate]
  );

  // Compute authoritative per-account balances as of closingDate BEFORE this closing's entries
  // (mirrors server.ts computeAccountBalancesAsOfClosingDate)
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

    if (
      editingClosing &&
      editingClosing.postedToAccounts !== false &&
      Array.isArray(editingClosing.entries) &&
      editingClosing.entries.length > 0
    ) {
      reverseEntries(editingClosing.entries);
    }

    for (const p of workspace?.payments || []) {
      if (p.businessId !== bizId) continue;
      const d = (p.paymentDate || '').slice(0, 10);
      if (d && d > closingDate && p.moneyAccountId && balMap.has(p.moneyAccountId)) {
        adj(p.moneyAccountId, -Number(p.amount || 0));
      }
    }

    for (const e of workspace?.expenses || []) {
      if (e.businessId !== bizId || e.source === 'daily_closing') continue;
      const d = (e.date || '').slice(0, 10);
      if (d && d > closingDate && e.moneyAccountId && balMap.has(e.moneyAccountId)) {
        adj(e.moneyAccountId, Number(e.amount || 0));
      }
    }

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

  // Preloaded system payments on closingDate
  const systemReceiptsData = useMemo(() => {
    let cash = 0;
    let momo = 0;
    let bank = 0;
    const items: Array<{ payment: Payment; channel: DailyClosingChannel; accountName: string }> = [];

    for (const p of workspace?.payments || []) {
      if (p.businessId !== bizId || !(p.paymentDate || '').startsWith(closingDate)) continue;
      const amt = Number(p.amount || 0);
      const channel = resolvePaymentChannel(p);
      if (channel === 'momo') momo += amt;
      else if (channel === 'bank') bank += amt;
      else cash += amt;

      const defaultAccName =
        accounts.find((a) => a.kind === channel)?.name ||
        (channel === 'momo' ? 'MoMo' : channel === 'bank' ? 'Bank' : 'Cash Desk');
      items.push({
        payment: p,
        channel,
        accountName: (p.moneyAccountId && accountNameById.get(p.moneyAccountId)) || defaultAccName,
      });
    }

    return {
      cash: round2(cash),
      momo: round2(momo),
      bank: round2(bank),
      total: round2(cash + momo + bank),
      items,
    };
  }, [workspace?.payments, bizId, closingDate, accountKindById, accounts, accountNameById]);

  // Preloaded system expenses on closingDate
  const systemExpensesData = useMemo(() => {
    let cash = 0;
    let momo = 0;
    let bank = 0;
    const items: Array<{ expense: ExpenseRecord; channel: DailyClosingChannel; accountName: string }> = [];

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
      cash: round2(cash),
      momo: round2(momo),
      bank: round2(bank),
      total: round2(cash + momo + bank),
      items,
    };
  }, [workspace?.expenses, bizId, closingDate, editingClosing, accountKindById, accounts, accountNameById]);

  // Invoices created today (shown separately — unpaid invoices never count as cash!)
  const invoicesOnDate = useMemo(() => {
    return (workspace?.invoices || [])
      .filter((inv) => inv.businessId === bizId && (inv.issueDate || '').startsWith(closingDate))
      .map((inv) => {
        const totalPaid = round2(Number(inv.paidAmount || 0));
        const balanceDue = Math.max(0, round2(Number(inv.total || 0) - totalPaid));
        const statusLabel =
          inv.status === 'written_off'
            ? 'Written Off'
            : balanceDue <= 0.01 && Number(inv.total || 0) > 0
              ? 'Paid'
              : totalPaid > 0.01
                ? 'Partial'
                : 'Unpaid';
        return { invoice: inv, totalPaid, balanceDue, statusLabel };
      })
      .sort((a, b) => (b.invoice.createdAt || '').localeCompare(a.invoice.createdAt || ''));
  }, [workspace?.invoices, bizId, closingDate]);

  const unpaidTodayCount = useMemo(
    () => invoicesOnDate.filter((r) => r.statusLabel === 'Unpaid' || r.statusLabel === 'Partial').length,
    [invoicesOnDate]
  );

  // Totals of manual daybook entries BEFORE auto-calculated unrecorded sales
  const baseTotals = useMemo(() => computeClosingTotals(daybookEntries), [daybookEntries]);

  // Opening balances before today's preloaded system receipts/expenses
  const openingCash = round2(systemCash - (systemReceiptsData.cash - systemExpensesData.cash));
  const openingMomo = round2(systemMomo - (systemReceiptsData.momo - systemExpensesData.momo));
  const openingBank = round2(systemBank - (systemReceiptsData.bank - systemExpensesData.bank));

  // System + daybook expected balances (before auto-calculated unrecorded receipts)
  const preCountExpectedCash = round2(systemCash + baseTotals.cashDelta);
  const preCountExpectedMomo = round2(systemMomo + baseTotals.momoDelta);
  const preCountExpectedBank = round2(systemBank + baseTotals.bankDelta);

  // Confirmed opening cash from Welcome page (first login of business day)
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

  const todaySystemCashNet = round2(preCountExpectedCash - openingCash);

  // Per-bank calculations (before auto-calculated unrecorded bank transfers)
  const perBankBase = useMemo(() => {
    const defaultBankId = bankAccounts[0]?.id;
    return bankAccounts.map((ba) => {
      let sysIn = 0;
      let sysOut = 0;
      for (const item of systemReceiptsData.items) {
        if (item.channel !== 'bank') continue;
        const targetId =
          item.payment.moneyAccountId && accountKindById.get(item.payment.moneyAccountId) === 'bank'
            ? item.payment.moneyAccountId
            : defaultBankId;
        if (targetId === ba.id) sysIn += Number(item.payment.amount || 0);
      }
      for (const item of systemExpensesData.items) {
        if (item.channel !== 'bank') continue;
        if (item.expense.moneyAccountId === ba.id) sysOut += Number(item.expense.amount || 0);
      }

      let baseOffIn = 0;
      let baseOffOut = 0;
      for (const e of daybookEntries) {
        if (e.type === 'cash_deposit' || e.type === 'momo_to_bank') {
          if ((e.targetAccountId || e.moneyAccountId || defaultBankId) === ba.id) baseOffIn += e.amount;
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

      const asOfBal = round2(asOfBalanceById.get(ba.id) ?? Number(ba.balance || 0));
      const sysInR = round2(sysIn);
      const sysOutR = round2(sysOut);
      const openBal = round2(asOfBal - sysInR + sysOutR);
      const baseInR = round2(baseOffIn);
      const baseOutR = round2(baseOffOut);
      const expectedBeforeOffSales = round2(openBal + sysInR + baseInR - sysOutR - baseOutR);
      const rawStr = bankActualInputs[ba.id];
      const hasInput = rawStr !== undefined && rawStr.trim() !== '' && Number.isFinite(Number(rawStr));
      const entered = hasInput ? round2(Number(rawStr)) : 0;

      // CEO compares ending bank balance vs expected; Staff compares today's total received vs system invoices
      const ceoDiff = hasInput ? round2(entered - expectedBeforeOffSales) : 0;
      const staffDiff = hasInput ? round2(entered - sysInR) : 0;

      return {
        moneyAccountId: ba.id,
        accountName: ba.name,
        openingBalance: openBal,
        sysIn: sysInR,
        sysOut: sysOutR,
        baseOffIn: baseInR,
        baseOffOut: baseOutR,
        expectedBeforeOffSales,
        hasInput,
        entered: hasInput ? entered : isCeo ? expectedBeforeOffSales : sysInR,
        ceoDiff,
        ceoOutside: hasInput ? Math.max(0, ceoDiff) : 0,
        staffDiff,
        staffOutside: hasInput ? Math.max(0, staffDiff) : 0,
      };
    });
  }, [
    bankAccounts,
    systemReceiptsData.items,
    systemExpensesData.items,
    accountKindById,
    daybookEntries,
    asOfBalanceById,
    bankActualInputs,
    isCeo,
  ]);

  // Auto-calculated walk-in / unrecorded receipts (strictly read-only):
  // Only positive excesses become off_system_sale; negative differences ALWAYS stay visible as real shortages!
  const hasCashInput = actualCashInput.trim() !== '' && Number.isFinite(Number(actualCashInput));
  const enteredCashNetOfOpening = hasCashInput
    ? round2(Number(actualCashInput) - (confirmedOpeningCash ?? 0))
    : 0;
  const rawCashDiff = hasCashInput
    ? confirmedOpeningCash !== null
      ? round2(enteredCashNetOfOpening - todaySystemCashNet)
      : round2(Number(actualCashInput) - preCountExpectedCash)
    : 0;
  const offSystemCash = hasCashInput ? Math.max(0, rawCashDiff) : 0;

  const hasMomoInput = actualMomoInput.trim() !== '' && Number.isFinite(Number(actualMomoInput));
  const momoBaseline = isCeo ? preCountExpectedMomo : systemReceiptsData.momo;
  const rawMomoDiff = hasMomoInput ? round2(Number(actualMomoInput) - momoBaseline) : 0;
  const offSystemMomo = hasMomoInput ? Math.max(0, rawMomoDiff) : 0;
  const staffMomoBelowSystem = !isCeo && hasMomoInput && rawMomoDiff < -0.009;

  const hasAnyPerBankInput = perBankBase.some((b) => b.hasInput);
  const hasAggBankInput = actualBankInput.trim() !== '' && Number.isFinite(Number(actualBankInput));
  const bankBaseline = isCeo ? preCountExpectedBank : systemReceiptsData.bank;
  const rawBankDiff =
    perBankBase.length > 0
      ? round2(perBankBase.reduce((s, b) => s + (b.hasInput ? (isCeo ? b.ceoDiff : b.staffDiff) : 0), 0))
      : hasAggBankInput
        ? round2(Number(actualBankInput) - bankBaseline)
        : 0;
  const offSystemBank =
    perBankBase.length > 0
      ? round2(perBankBase.reduce((s, b) => s + (isCeo ? b.ceoOutside : b.staffOutside), 0))
      : hasAggBankInput
        ? Math.max(0, rawBankDiff)
        : 0;
  const staffBankBelowSystem =
    !isCeo &&
    (perBankBase.length > 0
      ? perBankBase.some((b) => b.hasInput && b.staffDiff < -0.009)
      : hasAggBankInput && rawBankDiff < -0.009);

  // Compile canonical DailyClosingEntry[] sent to backend
  const compiledEntries: DailyClosingEntry[] = useMemo(() => {
    const autoSales: DailyClosingEntry[] = [];
    if (offSystemCash > 0) {
      autoSales.push({
        id: 'auto-offsys-cash',
        type: 'off_system_sale',
        channel: 'cash',
        description: 'Unrecorded cash sales (auto-calculated from cash count)',
        amount: offSystemCash,
      });
    }
    if (offSystemMomo > 0) {
      autoSales.push({
        id: 'auto-offsys-momo',
        type: 'off_system_sale',
        channel: 'momo',
        moneyAccountId: receivingMomoAccountId || momoAccounts[0]?.id || undefined,
        description: isCeo
          ? 'Unrecorded MoMo sales (auto-calculated from MoMo balance)'
          : 'Unrecorded MoMo received today (auto-calculated)',
        amount: offSystemMomo,
      });
    }
    if (perBankBase.length > 0) {
      for (const b of perBankBase) {
        const amt = isCeo ? b.ceoOutside : b.staffOutside;
        if (amt <= 0) continue;
        autoSales.push({
          id: `auto-offsys-bank-${b.moneyAccountId}`,
          type: 'off_system_sale',
          channel: 'bank',
          moneyAccountId: b.moneyAccountId,
          description: isCeo
            ? `Unrecorded bank transfer (${b.accountName})`
            : `Unrecorded bank transfer received (${b.accountName})`,
          amount: amt,
        });
      }
    } else if (offSystemBank > 0) {
      autoSales.push({
        id: 'auto-offsys-bank',
        type: 'off_system_sale',
        channel: 'bank',
        moneyAccountId: receivingBankAccountId || undefined,
        description: 'Unrecorded bank transfer received',
        amount: offSystemBank,
      });
    }
    return [...autoSales, ...daybookEntries];
  }, [
    offSystemCash,
    offSystemMomo,
    offSystemBank,
    receivingMomoAccountId,
    receivingBankAccountId,
    momoAccounts,
    perBankBase,
    isCeo,
    daybookEntries,
  ]);

  const totals = useMemo(() => computeClosingTotals(compiledEntries), [compiledEntries]);

  // Final Expected vs Actual & Variance per channel (matches server.ts)
  const expectedCash = round2(systemCash + totals.cashDelta);
  const expectedMomo = round2(systemMomo + totals.momoDelta);
  const expectedBank = round2(systemBank + totals.bankDelta);

  const perBankRows: DailyClosingBankReconciliation[] = useMemo(() => {
    return perBankBase.map((b) => {
      const inR = round2(b.sysIn + b.baseOffIn + b.ceoOutside);
      const outR = round2(b.sysOut + b.baseOffOut);
      const exp = round2(b.openingBalance + inR - outR);
      const act = b.hasInput ? b.entered : exp;
      const variance = round2(act - exp);
      return {
        moneyAccountId: b.moneyAccountId,
        accountName: b.accountName,
        openingBalance: b.openingBalance,
        cashIn: inR,
        cashOut: outR,
        systemIn: b.sysIn,
        systemOut: b.sysOut,
        expectedClosing: exp,
        actualClosing: act,
        variance,
        reconciled: Math.abs(variance) < 0.01,
      };
    });
  }, [perBankBase]);

  const actualCashNum = hasCashInput ? round2(Number(actualCashInput)) : expectedCash;
  const actualMomoNum = hasMomoInput ? round2(Number(actualMomoInput)) : expectedMomo;
  const actualBankNum =
    perBankRows.length > 0
      ? round2(perBankRows.reduce((s, r) => s + r.actualClosing, 0))
      : hasAggBankInput
        ? round2(Number(actualBankInput))
        : expectedBank;

  const actualCashAfterOpening =
    confirmedOpeningCash !== null ? round2(actualCashNum - confirmedOpeningCash) : actualCashNum;
  const expectedCashAfterOpening =
    confirmedOpeningCash !== null ? round2(expectedCash - openingCash) : expectedCash;

  const cashVar =
    confirmedOpeningCash !== null
      ? round2(actualCashAfterOpening - expectedCashAfterOpening)
      : round2(actualCashNum - expectedCash);
  const momoVar = isCeo ? round2(actualMomoNum - expectedMomo) : 0;
  const bankVar = isCeo ? round2(actualBankNum - expectedBank) : 0;
  const netVariance = round2(cashVar + momoVar + bankVar);

  const isBalanced = isCeo
    ? Math.abs(cashVar) < 0.01 &&
      Math.abs(momoVar) < 0.01 &&
      Math.abs(bankVar) < 0.01 &&
      perBankRows.every((r) => r.reconciled)
    : Math.abs(cashVar) < 0.01 && !staffMomoBelowSystem && !staffBankBelowSystem;

  // Cash-book row figures (internal transfers cancel out to 0.00 across Total!)
  const transferCash = round2(totals.bankDrawToCash + totals.momoWithdrawToCash - totals.cashDepositToBank - totals.cashDepositToMomo);
  const transferMomo = round2(totals.cashDepositToMomo - totals.momoDepositToBank - totals.momoWithdrawToCash);
  const transferBank = round2(totals.cashDepositToBank + totals.momoDepositToBank - totals.bankDrawToCash);
  const transferTotal = round2(transferCash + transferMomo + transferBank); // Always 0.00!

  const addedOutCash = round2(totals.officeExpCash + totals.personalExpCash + totals.susuCash);
  const addedOutMomo = round2(totals.officeExpMomo + totals.personalExpMomo + totals.susuMomo);
  const addedOutBank = round2(totals.officeExpBank + totals.personalExpBank + totals.bankDrawPersonal);

  const totalCashReceivedToday = round2(systemReceiptsData.cash + offSystemCash);
  const totalMomoReceivedToday = round2(systemReceiptsData.momo + offSystemMomo);
  const totalBankReceivedToday = round2(systemReceiptsData.bank + offSystemBank);
  const totalMoneyReceivedToday = round2(
    totalCashReceivedToday + totalMomoReceivedToday + totalBankReceivedToday
  );
  const salaryReserveBank = useMemo(
    () =>
      activeBusiness?.salaryReserveBankAccountId
        ? bankAccounts.find((a) => a.id === activeBusiness.salaryReserveBankAccountId) || null
        : null,
    [activeBusiness?.salaryReserveBankAccountId, bankAccounts]
  );
  const salaryReservePreview = useMemo(
    () => computeSalaryReserve(totalMoneyReceivedToday, activeBusiness),
    [totalMoneyReceivedToday, activeBusiness]
  );

  // Expense category breakdown (for optional extra checks)
  const expenseBuckets = useMemo(() => {
    const map = new Map<StandardExpenseBucket, number>();
    for (const b of STANDARD_EXPENSE_BUCKETS) map.set(b, 0);
    for (const { expense: ex } of systemExpensesData.items) {
      const b = categorizeExpenseBucket(ex.category, ex.description);
      map.set(b, round2((map.get(b) || 0) + Number(ex.amount || 0)));
    }
    for (const e of daybookEntries) {
      if (e.type !== 'office_expense') continue;
      const b = categorizeExpenseBucket(e.category || '', e.description);
      map.set(b, round2((map.get(b) || 0) + e.amount));
    }
    return STANDARD_EXPENSE_BUCKETS.map((bucket) => ({ bucket, amount: map.get(bucket) || 0 }));
  }, [systemExpensesData.items, daybookEntries]);

  function resetAllFormFields() {
    setDaybookEntries([]);
    setActualCashInput('');
    setActualMomoInput('');
    setActualBankInput('');
    setBankActualInputs({});
    setReceivingMomoAccountId('');
    setReceivingBankAccountId('');
    setNotes('');
    setEditReason('');
  }

  function startCeoEdit(c: DailyClosingRecord) {
    if (!isCeo || c.redacted) return;
    resetAllFormFields();
    setEditingClosing(c);
    setClosingDate(c.closingDate);

    // Keep all non-auto-off-system entries directly in the daybook!
    const editableEntries = (c.entries || []).filter((e) => e.type !== 'off_system_sale');
    setDaybookEntries(editableEntries);

    const legacyMomo = (c.entries || []).find((e) => e.type === 'off_system_sale' && e.channel === 'momo')?.moneyAccountId;
    const legacyBank = (c.entries || []).find((e) => e.type === 'off_system_sale' && e.channel === 'bank')?.moneyAccountId;
    if (legacyMomo) setReceivingMomoAccountId(legacyMomo);
    if (legacyBank) setReceivingBankAccountId(legacyBank);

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

  // Honest variance handling: balanced days close right away;
  // real shortages/overages can close ONLY with a written explanation in Notes (never forces fake entries!).
  const requiresNotesForVariance = !isBalanced && !staffMomoBelowSystem && !staffBankBelowSystem;
  const canSubmit =
    !busy &&
    !staffMomoBelowSystem &&
    !staffBankBelowSystem &&
    (isBalanced || notes.trim().length > 0);

  async function submitClosing(e: React.FormEvent) {
    e.preventDefault();
    if (staffMomoBelowSystem || staffBankBelowSystem) {
      toast(
        'MoMo or Bank received today must include all invoice payments already recorded in the system.',
        'error'
      );
      return;
    }
    if (!isBalanced && !notes.trim()) {
      toast(
        'There is a difference between expected and counted balances. Fix a missing entry or explain the difference in Closing Notes.',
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
          totalMoneyReceivedReported: totalMoneyReceivedToday,
          actualCash: actualCashNum,
          actualMomo: actualMomoNum,
          actualBank: actualBankNum,
          bankReconciliations: bankRecPayload,
          entries: compiledEntries,
          applyToAccounts,
          notes: notes.trim(),
          editReason: editReason.trim() || undefined,
        });
        const label = formatDate(editingClosing.closingDate);
        setEditingClosing(null);
        resetAllFormFields();
        await refreshWorkspace();
        toast(`Daily closing for ${label} updated.`);
      } else {
        await api.createDailyClosing({
          businessId: bizId,
          closingDate,
          totalMoneyReceivedReported: totalMoneyReceivedToday,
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
          notes: notes.trim(),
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

  async function handleApproveClosing(c: DailyClosingRecord) {
    if (!isCeo) return;
    setBusy(true);
    try {
      const res = await api.approveDailyClosing(c.id);
      setViewingClosing(res.closing);
      await refreshWorkspace();
      toast(`Daily closing for ${formatDate(c.closingDate)} approved.`);
    } catch (err) {
      toast((err as Error).message, 'error');
    } finally {
      setBusy(false);
    }
  }

  async function handleAddAdjustment(
    closingId: string,
    payload: {
      channel: DailyClosingChannel;
      moneyAccountId?: string;
      amount: number;
      reason: string;
      reference?: string;
    }
  ) {
    if (!isCeo) return;
    if (!Number.isFinite(payload.amount) || payload.amount === 0) {
      toast('Enter a non-zero adjustment amount (use negative to deduct).', 'error');
      return;
    }
    if (!payload.reason) {
      toast('Enter a reason for this adjustment.', 'error');
      return;
    }
    try {
      const res = await api.addDailyClosingAdjustment(closingId, payload);
      setViewingClosing(res.closing);
      await refreshWorkspace();
      toast('Authorized adjustment posted and audit-logged.');
    } catch (err) {
      toast((err as Error).message, 'error');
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

  function exportClosingCsv(c: DailyClosingRecord) {
    const headers = ['Section', 'Type', 'Description', 'Flow', 'Reference', `Amount (${currency})`];
    const rows: (string | number)[][] = [
      ['Summary', 'Closing Date', c.closingDate, '', '', ''],
      ['Summary', 'Closed By', c.closedBy, '', '', ''],
      ['Summary', 'Total Money Received', 'System + Walk-in', '', '', c.totalReceiptsToday],
      ['Reconciliation', 'Cash', `Expected ${c.expectedCash} | Actual ${c.actualCash}`, 'Variance', '', c.cashVariance],
      ['Reconciliation', 'MoMo', `Expected ${c.expectedMomo} | Actual ${c.actualMomo}`, 'Variance', '', c.momoVariance],
      ['Reconciliation', 'Bank', `Expected ${c.expectedBank} | Actual ${c.actualBank}`, 'Variance', '', c.bankVariance],
    ];
    for (const ent of c.entries || []) {
      rows.push([
        'Entry',
        ENTRY_TYPE_LABELS[ent.type] || entryTypeLabel(ent),
        ent.description,
        entryFlowBadge(ent).text,
        ent.reference || ent.category || '',
        ent.amount,
      ]);
    }
    exportCsv(`daily-closing-${c.closingDate}.csv`, headers, rows);
  }

  function exportClosingPdf(c: DailyClosingRecord) {
    const netV = round2((c.cashVariance || 0) + (c.momoVariance || 0) + (c.bankVariance || 0));
    const rows: ReportPdfRow[] = [
      { cells: ['DAILY SUMMARY', '', ''], isSection: true },
      {
        cells: ['Total Money Received', 'System + Walk-in', formatMoney(c.totalReceiptsToday || 0, currency)],
        isTotal: true,
        highlight: 'positive',
      },
      { cells: ['Business Expenses', 'Operating', formatMoney(c.officeExpensesTotal || 0, currency)] },
      { cells: ['Personal Use', 'Drawings', formatMoney((c.personalExpensesTotal || 0) + (c.bankDrawingsPersonal || 0), currency)] },
      ...(c.susuContributionsTotal
        ? [{ cells: ['Weekly Susu', 'Savings', formatMoney(c.susuContributionsTotal, currency)] }]
        : []),
      { cells: ['CASH BOOK RECONCILIATION', '', ''], isSection: true },
      {
        cells: ['Cash', `Exp ${formatMoney(c.expectedCash, currency)} | Act ${formatMoney(c.actualCash, currency)}`, fmtSigned(c.cashVariance, currency)],
        highlight: Math.abs(c.cashVariance) < 0.01 ? 'positive' : c.cashVariance < 0 ? 'negative' : undefined,
      },
      {
        cells: ['MoMo', `Exp ${formatMoney(c.expectedMomo, currency)} | Act ${formatMoney(c.actualMomo, currency)}`, fmtSigned(c.momoVariance, currency)],
        highlight: Math.abs(c.momoVariance) < 0.01 ? 'positive' : c.momoVariance < 0 ? 'negative' : undefined,
      },
      {
        cells: ['Bank', `Exp ${formatMoney(c.expectedBank, currency)} | Act ${formatMoney(c.actualBank, currency)}`, fmtSigned(c.bankVariance, currency)],
        highlight: Math.abs(c.bankVariance) < 0.01 ? 'positive' : c.bankVariance < 0 ? 'negative' : undefined,
      },
      {
        cells: ['Net Difference', '', fmtSigned(netV, currency)],
        isTotal: true,
        highlight: Math.abs(netV) < 0.01 ? 'positive' : netV < 0 ? 'negative' : undefined,
      },
    ];
    downloadFinancialReportPdf({
      business: activeBusiness ?? undefined,
      reportTitle: 'Daily Closing Report',
      periodLabel: `${formatDate(c.closingDate)} | Closed by ${c.closedBy}`,
      headers: ['Item / Channel', 'Details', `Amount (${currency})`],
      rows,
      filenameSlug: `daily-closing-${c.closingDate}`,
    });
  }

  function exportAllClosingsCsv() {
    const headers = ['Date', 'Money Received', 'Business Exp', 'Personal Exp', 'Susu', 'Actual Cash', 'Actual MoMo', 'Actual Bank', 'Net Diff', 'Closed By'];
    const rows = closings.map((c) => [
      c.closingDate,
      c.totalReceiptsToday,
      c.officeExpensesTotal || 0,
      round2((c.personalExpensesTotal || 0) + (c.bankDrawingsPersonal || 0)),
      c.susuContributionsTotal || 0,
      c.actualCash,
      c.actualMomo,
      c.actualBank,
      round2((c.cashVariance || 0) + (c.momoVariance || 0) + (c.bankVariance || 0)),
      c.closedBy,
    ]);
    exportCsv(`daily-closings-${today}.csv`, headers, rows);
  }

  // Silence unused invoiceById lint warning if needed while keeping quick lookup clean
  void invoiceById;

  return (
    <div className="mx-auto max-w-4xl space-y-5 pb-12">
      {/* Header */}
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-foreground">Daily Closing</h1>
          <p className="mt-0.5 text-sm text-muted-foreground">
            Opening + Money In − Money Out = Closing Balance.
          </p>
        </div>
        <div className="flex items-end gap-3">
          {!existingClosingForDate || editingClosing ? (
            <div
              className={`rounded-lg border px-3 py-2 text-xs font-semibold tabular-nums ${
                isBalanced
                  ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                  : 'border-amber-500/40 bg-amber-500/10 text-amber-800 dark:text-amber-300'
              }`}
            >
              {isBalanced
                ? 'Balanced (0.00)'
                : `Diff: ${fmtSigned(isCeo ? netVariance : cashVar, currency)}`}
            </div>
          ) : null}
          <label className="block space-y-1">
            <span className="text-[11px] font-semibold text-muted-foreground">Business day</span>
            <input
              type="date"
              value={closingDate}
              disabled={Boolean(editingClosing)}
              onChange={(e) => setClosingDate(e.target.value)}
              className="block h-10 w-40 rounded-lg border border-input bg-card px-3 text-sm font-medium text-foreground disabled:opacity-60"
            />
          </label>
        </div>
      </header>

      {/* CEO Edit Mode Banner */}
      {editingClosing && isCeo && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-xs">
          <div className="flex items-center gap-2">
            <ShieldCheck className="size-4 text-amber-700 dark:text-amber-300 shrink-0" />
            <div>
              <strong className="text-foreground">
                Editing Closed Day — {formatDate(editingClosing.closingDate)}
              </strong>
              <span className="ml-1.5 text-muted-foreground">
                Saving replaces the previous entries and updates balances.
              </span>
            </div>
          </div>
          <button
            type="button"
            onClick={cancelCeoEdit}
            className="rounded-md border border-border bg-background px-3 py-1.5 text-xs font-medium hover:bg-secondary cursor-pointer"
          >
            Cancel
          </button>
        </div>
      )}

      {/* Already Closed State */}
      {existingClosingForDate && !editingClosing ? (
        <div className="rounded-xl border border-border bg-card p-6 sm:p-8 text-center space-y-4">
          <div className="mx-auto flex size-12 items-center justify-center rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-300">
            <Lock className="size-6" />
          </div>
          <div className="space-y-1 max-w-md mx-auto">
            <h2 className="text-lg font-semibold text-foreground">
              Day closed &amp; locked ({formatDate(existingClosingForDate.closingDate)})
            </h2>
            <p className="text-xs text-muted-foreground">
              Closed by <strong>{existingClosingForDate.closedBy}</strong> on{' '}
              {formatDateTime(existingClosingForDate.createdAt)}.
              {isCeo
                ? ' You can view or edit this record anytime.'
                : ' Only the CEO / Administrator can view or edit closed days.'}
            </p>
          </div>
          {isCeo && !existingClosingForDate.redacted && (
            <div className="flex flex-wrap items-center justify-center gap-2.5">
              <button
                type="button"
                onClick={() => setViewingClosing(existingClosingForDate)}
                className="inline-flex h-9 items-center gap-1.5 rounded-md border border-border bg-background px-4 text-xs font-semibold hover:bg-secondary cursor-pointer"
              >
                <Eye className="size-3.5" />
                View Report
              </button>
              <button
                type="button"
                onClick={() => startCeoEdit(existingClosingForDate)}
                className="inline-flex h-9 items-center gap-1.5 rounded-md bg-primary px-4 text-xs font-semibold text-primary-foreground hover:opacity-90 cursor-pointer"
              >
                <Pencil className="size-3.5" />
                Edit Closing
              </button>
            </div>
          )}
        </div>
      ) : (
        <form onSubmit={submitClosing} className="space-y-5">
          {/* AI Closing Assistant — simple guided form + preview before filling */}
          <DailyClosingAiAssistant
            businessId={bizId}
            closingDate={closingDate}
            currency={currency}
            isCeo={isCeo}
            bankAccounts={bankAccounts}
            momoAccounts={momoAccounts}
            onError={(msg) => toast(msg, 'error')}
            onApply={(payload) => {
              if (payload.entries.length > 0) {
                setDaybookEntries((prev) => [...prev, ...payload.entries]);
              }
              if (payload.actualCash !== null) {
                setActualCashInput(String(payload.actualCash));
              }
              if (payload.actualMomo !== null) {
                setActualMomoInput(String(payload.actualMomo));
              }
              let multiBankNeedsPick = false;
              if (payload.bankActuals.length > 0) {
                setBankActualInputs((prev) => {
                  const next = { ...prev };
                  for (const ba of payload.bankActuals) {
                    next[ba.moneyAccountId] = String(ba.amount);
                  }
                  return next;
                });
              } else if (payload.actualBank !== null) {
                if (bankAccounts.length === 1) {
                  setBankActualInputs((prev) => ({
                    ...prev,
                    [bankAccounts[0].id]: String(payload.actualBank),
                  }));
                } else if (bankAccounts.length > 1) {
                  multiBankNeedsPick = true;
                } else {
                  setActualBankInput(String(payload.actualBank));
                }
              }
              if (payload.notes) {
                setNotes((prev) => (prev.trim() ? `${prev.trim()}\n${payload.notes}` : payload.notes));
              }
              toast(
                multiBankNeedsPick
                  ? `Form filled! You have multiple bank accounts — enter ${formatMoney(payload.actualBank!, currency)} on the matching bank account in Step 2 before submitting.`
                  : isCeo
                    ? 'Form filled from AI preview. Please review the Cash Book summary below before approving.'
                    : 'Form filled from AI preview. Please review below and submit for CEO confirmation.'
              );
              setTimeout(() => {
                document.getElementById('dc-cash-book-review')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
              }, 80);
            }}
          />

          {/* Confirmed Morning Opening Cash (when recorded on Welcome page) */}
          {confirmedOpeningCash !== null && (
            <section className="rounded-xl border border-emerald-500/35 bg-emerald-500/5 px-4 py-3 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <strong className="text-foreground">
                    Morning opening cash counted: {formatMoney(confirmedOpeningCash, currency)}
                  </strong>
                  <span className="ml-2 text-muted-foreground">
                    (by {openingConfirmationForDate?.confirmedBy || 'Staff'}) — deducted from end-of-day cash count below.
                  </span>
                </div>
                {isCeo && !editingOpeningCash && (
                  <button
                    type="button"
                    onClick={() => {
                      setEditOpeningCashAmt(String(confirmedOpeningCash));
                      setEditOpeningCashNotes(openingConfirmationForDate?.notes || '');
                      setEditingOpeningCash(true);
                    }}
                    className="inline-flex items-center gap-1 rounded-md border border-border bg-background px-2.5 py-1 text-[11px] font-medium hover:bg-secondary cursor-pointer"
                  >
                    <Pencil className="size-3" />
                    Edit
                  </button>
                )}
              </div>
              {isCeo && editingOpeningCash && (
                <div className="mt-3 flex flex-wrap items-end gap-2 pt-2 border-t border-emerald-500/20">
                  <label className="space-y-1">
                    <span className="font-medium text-foreground">Amount ({currency})</span>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      value={editOpeningCashAmt}
                      onChange={(e) => setEditOpeningCashAmt(e.target.value)}
                      className="block h-8 w-32 rounded-md border border-input bg-background px-2 text-right tabular-nums"
                    />
                  </label>
                  <label className="space-y-1 flex-1 min-w-40">
                    <span className="font-medium text-foreground">Note</span>
                    <input
                      type="text"
                      value={editOpeningCashNotes}
                      onChange={(e) => setEditOpeningCashNotes(e.target.value)}
                      className="block h-8 w-full rounded-md border border-input bg-background px-2"
                    />
                  </label>
                  <button
                    type="button"
                    disabled={editOpeningCashBusy}
                    onClick={handleSaveOpeningCashEdit}
                    className="h-8 rounded-md bg-primary px-3 font-semibold text-primary-foreground cursor-pointer disabled:opacity-50"
                  >
                    {editOpeningCashBusy ? 'Saving...' : 'Save'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setEditingOpeningCash(false)}
                    className="h-8 rounded-md border border-border bg-background px-3 font-medium cursor-pointer"
                  >
                    Cancel
                  </button>
                </div>
              )}
            </section>
          )}

          {/* ================================================================
              STEP 1: RECORD TODAY'S ACTIVITY (DAYBOOK)
              Always record expenses, deposits, transfers & susu BEFORE counting!
              ================================================================ */}
          <section className="rounded-xl border border-border bg-card p-5 space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="flex items-start gap-2.5">
                <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-primary text-xs font-bold text-primary-foreground mt-0.5">
                  1
                </span>
                <div>
                  <h2 className="text-base font-bold text-foreground">
                    Record today&apos;s expenses, deposits &amp; transfers
                  </h2>
                  <p className="text-xs text-muted-foreground">
                    Add only items not yet entered in the system. Recording these first keeps your closing balance accurate.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowSystemActivity((v) => !v)}
                className="inline-flex items-center gap-1 rounded-md border border-border bg-background px-2.5 py-1.5 text-xs font-medium text-foreground hover:bg-muted/50 cursor-pointer tabular-nums"
              >
                Already in system: {formatMoney(systemReceiptsData.total, currency)} in ·{' '}
                {formatMoney(systemExpensesData.total, currency)} out
                {showSystemActivity ? <ChevronUp className="size-3.5" /> : <ChevronDown className="size-3.5" />}
              </button>
            </div>

            {showSystemActivity && (
              <div className="rounded-lg border border-border bg-muted/20 p-3.5 space-y-3 text-xs">
                <p className="text-[11px] text-muted-foreground">
                  These payments and expenses are <strong>already counted automatically</strong> — do not add them again below.
                  {unpaidTodayCount > 0 && (
                    <> Note: <strong>{unpaidTodayCount} unpaid/partial invoice(s)</strong> from today do not count as cash received.</>
                  )}
                </p>
                {systemReceiptsData.items.length === 0 && systemExpensesData.items.length === 0 ? (
                  <p className="text-muted-foreground">No payments or expenses recorded in the system for this day.</p>
                ) : (
                  <div className="grid gap-3 sm:grid-cols-2">
                    <div>
                      <div className="font-semibold mb-1.5 text-emerald-700 dark:text-emerald-400">
                        System Payments Received ({systemReceiptsData.items.length})
                      </div>
                      {systemReceiptsData.items.length === 0 ? (
                        <p className="text-muted-foreground">None</p>
                      ) : (
                        <ul className="space-y-1 tabular-nums">
                          {systemReceiptsData.items.map(({ payment: p, channel, accountName }) => (
                            <li key={p.id} className="flex items-center justify-between gap-2 rounded bg-background px-2.5 py-1.5 border border-border/60">
                              <span className="truncate">
                                <strong>{p.customerName || 'Walk-in'}</strong> · {channel.toUpperCase()} ({accountName})
                              </span>
                              <span className="font-semibold text-emerald-700 shrink-0">
                                +{formatMoney(p.amount, currency)}
                              </span>
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                    <div>
                      <div className="font-semibold mb-1.5 text-rose-700 dark:text-rose-400">
                        System Expenses ({systemExpensesData.items.length})
                      </div>
                      {systemExpensesData.items.length === 0 ? (
                        <p className="text-muted-foreground">None</p>
                      ) : (
                        <ul className="space-y-1 tabular-nums">
                          {systemExpensesData.items.map(({ expense: ex, channel }) => (
                            <li key={ex.id} className="flex items-center justify-between gap-2 rounded bg-background px-2.5 py-1.5 border border-border/60">
                              <span className="truncate">
                                <strong>{ex.description}</strong> · {channel.toUpperCase()}
                              </span>
                              <span className="font-semibold text-rose-700 shrink-0">
                                −{formatMoney(ex.amount, currency)}
                              </span>
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                  </div>
                )}
              </div>
            )}

            <DailyClosingDaybook
              currency={currency}
              entries={daybookEntries}
              bankAccounts={bankAccounts}
              momoAccounts={momoAccounts}
              onAddEntry={(entry) => setDaybookEntries((prev) => [...prev, entry])}
              onRemoveEntry={(id) => setDaybookEntries((prev) => prev.filter((e) => e.id !== id))}
              onError={(msg) => toast(msg, 'error')}
              isLaundry={activeBusiness?.industry === 'laundry'}
              industry={activeBusiness?.industry}
            />
          </section>

          {/* ================================================================
              STEP 2: COUNT CLOSING BALANCES (Cash, MoMo, Bank)
              ================================================================ */}
          <section className="rounded-xl border border-border bg-card p-5 space-y-4">
            <div className="flex items-start gap-2.5">
              <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-primary text-xs font-bold text-primary-foreground mt-0.5">
                2
              </span>
              <div>
                <h2 className="text-base font-bold text-foreground">
                  {isCeo ? 'Enter counted closing balances' : 'Count cash & enter today’s MoMo / Bank received'}
                </h2>
                <p className="text-xs text-muted-foreground">
                  {isCeo
                    ? 'Any extra money above what the system expects is automatically recorded as unrecorded sales.'
                    : 'Count the physical cash in the drawer, then enter today’s total MoMo & Bank received (including system invoice payments).'}
                </p>
              </div>
            </div>

            <div className="grid gap-4 md:grid-cols-2">
              {/* CASH CARD */}
              <div className="rounded-xl border border-border bg-background p-4 space-y-3 text-xs">
                <div className="flex items-center justify-between">
                  <strong className="text-sm text-foreground">Physical Cash (Drawer)</strong>
                  <button
                    type="button"
                    onClick={() =>
                      setActualCashInput(
                        String(
                          confirmedOpeningCash !== null
                            ? round2(todaySystemCashNet + confirmedOpeningCash)
                            : preCountExpectedCash
                        )
                      )
                    }
                    className="text-[11px] font-medium text-primary hover:underline cursor-pointer"
                  >
                    Fill expected
                  </button>
                </div>

                <div className="space-y-1 text-[11px] tabular-nums text-muted-foreground">
                  <div className="flex justify-between">
                    <span>{confirmedOpeningCash !== null ? 'System cash in/out today' : 'Expected before count'}</span>
                    <strong className="text-foreground">
                      {formatMoney(
                        confirmedOpeningCash !== null ? todaySystemCashNet : preCountExpectedCash,
                        currency
                      )}
                    </strong>
                  </div>
                  {confirmedOpeningCash !== null && (
                    <div className="flex justify-between">
                      <span>+ Morning opening cash counted</span>
                      <span>{formatMoney(confirmedOpeningCash, currency)}</span>
                    </div>
                  )}
                </div>

                <label className="block space-y-1">
                  <span className="font-semibold text-foreground">
                    Actual cash counted ({currency})
                  </span>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    placeholder={`Expected: ${formatMoney(
                      confirmedOpeningCash !== null
                        ? round2(todaySystemCashNet + confirmedOpeningCash)
                        : preCountExpectedCash,
                      currency
                    )}`}
                    value={actualCashInput}
                    onChange={(e) => setActualCashInput(e.target.value)}
                    className="h-11 w-full rounded-lg border border-input bg-card px-3 text-right text-base font-bold tabular-nums text-foreground"
                  />
                </label>

                <div className="rounded-lg border border-border bg-muted/30 px-3 py-2 flex items-center justify-between tabular-nums">
                  <span className="text-muted-foreground flex items-center gap-1">
                    <Lock className="size-3" />
                    {hasCashInput && rawCashDiff < -0.009
                      ? 'Cash shortage'
                      : 'Walk-in cash (auto)'}
                  </span>
                  <strong
                    className={
                      hasCashInput && rawCashDiff < -0.009
                        ? 'text-destructive'
                        : offSystemCash > 0
                          ? 'text-emerald-700 dark:text-emerald-400'
                          : 'text-foreground'
                    }
                  >
                    {hasCashInput && rawCashDiff < -0.009
                      ? fmtSigned(rawCashDiff, currency)
                      : formatMoney(offSystemCash, currency)}
                  </strong>
                </div>
              </div>

              {/* MOMO CARD */}
              <div className="rounded-xl border border-border bg-background p-4 space-y-3 text-xs">
                <div className="flex items-center justify-between">
                  <strong className="text-sm text-foreground">Mobile Money (MoMo)</strong>
                  <button
                    type="button"
                    onClick={() => setActualMomoInput(String(momoBaseline))}
                    className="text-[11px] font-medium text-primary hover:underline cursor-pointer"
                  >
                    Fill {isCeo ? 'expected' : 'system'}
                  </button>
                </div>

                <div className="space-y-1 text-[11px] tabular-nums text-muted-foreground">
                  <div className="flex justify-between">
                    <span>{isCeo ? 'Expected closing balance' : 'System MoMo invoices today'}</span>
                    <strong className="text-foreground">{formatMoney(momoBaseline, currency)}</strong>
                  </div>
                </div>

                <label className="block space-y-1">
                  <span className="font-semibold text-foreground">
                    {isCeo
                      ? `Closing MoMo balance (${currency})`
                      : `Total MoMo received today (${currency})`}
                  </span>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    placeholder={`Expected: ${formatMoney(momoBaseline, currency)}`}
                    value={actualMomoInput}
                    onChange={(e) => setActualMomoInput(e.target.value)}
                    className="h-11 w-full rounded-lg border border-input bg-card px-3 text-right text-base font-bold tabular-nums text-foreground"
                  />
                </label>

                {momoAccounts.length > 1 && (
                  <select
                    value={receivingMomoAccountId}
                    onChange={(e) => setReceivingMomoAccountId(e.target.value)}
                    className="h-8 w-full rounded-md border border-input bg-card px-2 text-xs"
                  >
                    <option value="">Default MoMo wallet ({momoAccounts[0]?.name})</option>
                    {momoAccounts.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.name}
                      </option>
                    ))}
                  </select>
                )}

                <div className="rounded-lg border border-border bg-muted/30 px-3 py-2 flex items-center justify-between tabular-nums">
                  <span className="text-muted-foreground flex items-center gap-1">
                    <Lock className="size-3" />
                    {hasMomoInput && rawMomoDiff < -0.009
                      ? isCeo
                        ? 'MoMo shortage'
                        : 'Below system invoices!'
                      : 'Unrecorded MoMo (auto)'}
                  </span>
                  <strong
                    className={
                      hasMomoInput && rawMomoDiff < -0.009
                        ? 'text-destructive'
                        : offSystemMomo > 0
                          ? 'text-emerald-700 dark:text-emerald-400'
                          : 'text-foreground'
                    }
                  >
                    {hasMomoInput && rawMomoDiff < -0.009
                      ? fmtSigned(rawMomoDiff, currency)
                      : formatMoney(offSystemMomo, currency)}
                  </strong>
                </div>
              </div>
            </div>

            {/* BANK SECTION */}
            <div className="rounded-xl border border-border bg-background p-4 space-y-3 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <strong className="text-sm text-foreground">
                    {isCeo ? 'Bank Accounts' : 'Bank Transfers Received Today'}
                  </strong>
                  <p className="text-[11px] text-muted-foreground">
                    {isCeo
                      ? 'Enter each bank account’s closing statement balance.'
                      : 'Include all bank transfer invoice payments already recorded in the system today.'}
                  </p>
                </div>
                {perBankBase.length === 0 && (
                  <button
                    type="button"
                    onClick={() => setActualBankInput(String(bankBaseline))}
                    className="text-[11px] font-medium text-primary hover:underline cursor-pointer"
                  >
                    Fill {isCeo ? 'expected' : 'system'}
                  </button>
                )}
              </div>

              {perBankBase.length > 0 ? (
                <div className="overflow-x-auto rounded-lg border border-border">
                  <table className="w-full text-xs tabular-nums">
                    <thead className="bg-muted/40 text-muted-foreground border-b border-border/60">
                      <tr>
                        <th className="px-3 py-2 text-left font-medium">Bank Account</th>
                        <th className="px-3 py-2 text-right font-medium">
                          {isCeo ? 'Expected Balance' : 'System Today'}
                        </th>
                        <th className="px-3 py-2 text-right font-medium w-44">
                          {isCeo ? 'Closing Balance' : 'Total Received'}
                        </th>
                        <th className="px-3 py-2 text-right font-medium">Unrecorded / Diff</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border/60">
                      {perBankBase.map((b) => {
                        const baseline = isCeo ? b.expectedBeforeOffSales : b.sysIn;
                        const diff = isCeo ? b.ceoDiff : b.staffDiff;
                        const outside = isCeo ? b.ceoOutside : b.staffOutside;
                        return (
                          <tr key={b.moneyAccountId}>
                            <td className="px-3 py-2.5 font-medium text-foreground">
                              {b.accountName}
                            </td>
                            <td className="px-3 py-2.5 text-right text-muted-foreground">
                              {formatMoney(baseline, currency)}
                            </td>
                            <td className="px-3 py-2 text-right">
                              <input
                                type="number"
                                step="0.01"
                                min="0"
                                placeholder={formatMoney(baseline, currency)}
                                value={bankActualInputs[b.moneyAccountId] ?? ''}
                                onChange={(e) =>
                                  setBankActualInputs((prev) => ({
                                    ...prev,
                                    [b.moneyAccountId]: e.target.value,
                                  }))
                                }
                                className="h-9 w-full rounded-md border border-input bg-card px-2.5 text-right text-sm font-bold tabular-nums"
                              />
                            </td>
                            <td
                              className={`px-3 py-2.5 text-right font-semibold whitespace-nowrap ${
                                b.hasInput && diff < -0.009
                                  ? 'text-destructive'
                                  : outside > 0
                                    ? 'text-emerald-700 dark:text-emerald-400'
                                    : 'text-muted-foreground'
                              }`}
                            >
                              {b.hasInput && diff < -0.009
                                ? fmtSigned(diff, currency)
                                : formatMoney(outside, currency)}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              ) : (
                <div className="grid gap-3 sm:grid-cols-2 items-end">
                  <label className="block space-y-1">
                    <span className="font-semibold text-foreground">
                      {isCeo
                        ? `Closing bank balance (${currency})`
                        : `Total bank transfers received (${currency})`}
                    </span>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      placeholder={`Expected: ${formatMoney(bankBaseline, currency)}`}
                      value={actualBankInput}
                      onChange={(e) => setActualBankInput(e.target.value)}
                      className="h-10 w-full rounded-lg border border-input bg-card px-3 text-right text-base font-bold tabular-nums"
                    />
                  </label>
                  <div className="rounded-lg border border-border bg-muted/30 px-3 py-2 flex items-center justify-between h-10 tabular-nums">
                    <span className="text-muted-foreground">Unrecorded / Diff</span>
                    <strong
                      className={
                        hasAggBankInput && rawBankDiff < -0.009
                          ? 'text-destructive'
                          : offSystemBank > 0
                            ? 'text-emerald-700'
                            : 'text-foreground'
                      }
                    >
                      {hasAggBankInput && rawBankDiff < -0.009
                        ? fmtSigned(rawBankDiff, currency)
                        : formatMoney(offSystemBank, currency)}
                    </strong>
                  </div>
                </div>
              )}
            </div>
          </section>

          {/* ================================================================
              STEP 3: SIMPLE CASH BOOK CHECK & CLOSE THE DAY
              One single clear table following standard cash-book accounting!
              ================================================================ */}
          <section id="dc-cash-book-review" className="rounded-xl border border-border bg-card p-5 space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="flex items-start gap-2.5">
                <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-primary text-xs font-bold text-primary-foreground mt-0.5">
                  3
                </span>
                <div>
                  <h2 className="text-base font-bold text-foreground">
                    Cash book summary &amp; close the day
                  </h2>
                  <p className="text-xs text-muted-foreground">
                    Opening + Money In − Money Out ± Transfers = Expected Closing Balance.
                  </p>
                </div>
              </div>
              {isCeo && (
                <button
                  type="button"
                  onClick={() => setShowExtraChecks((v) => !v)}
                  className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline cursor-pointer"
                >
                  {showExtraChecks ? 'Hide' : 'Show'} expense categories
                  {showExtraChecks ? <ChevronUp className="size-3.5" /> : <ChevronDown className="size-3.5" />}
                </button>
              )}
            </div>

            {isCeo ? (
              <div className="overflow-x-auto rounded-lg border border-border">
                <table className="w-full text-xs tabular-nums">
                  <thead className="bg-muted/50 text-muted-foreground border-b border-border">
                    <tr>
                      <th className="px-3.5 py-2.5 text-left font-semibold">Cash Book Line</th>
                      <th className="px-3 py-2.5 text-right font-semibold">Cash</th>
                      <th className="px-3 py-2.5 text-right font-semibold">MoMo</th>
                      <th className="px-3 py-2.5 text-right font-semibold">Bank</th>
                      <th className="px-3.5 py-2.5 text-right font-semibold">Total</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/60">
                    <tr>
                      <td className="px-3.5 py-2 text-muted-foreground">Opening balance</td>
                      <td className="px-3 py-2 text-right">{formatMoney(openingCash, currency)}</td>
                      <td className="px-3 py-2 text-right">{formatMoney(openingMomo, currency)}</td>
                      <td className="px-3 py-2 text-right">{formatMoney(openingBank, currency)}</td>
                      <td className="px-3.5 py-2 text-right font-medium">
                        {formatMoney(round2(openingCash + openingMomo + openingBank), currency)}
                      </td>
                    </tr>
                    <tr>
                      <td className="px-3.5 py-2 text-emerald-700 dark:text-emerald-400">+ System payments received</td>
                      <td className="px-3 py-2 text-right text-emerald-700 dark:text-emerald-400">{formatMoney(systemReceiptsData.cash, currency)}</td>
                      <td className="px-3 py-2 text-right text-emerald-700 dark:text-emerald-400">{formatMoney(systemReceiptsData.momo, currency)}</td>
                      <td className="px-3 py-2 text-right text-emerald-700 dark:text-emerald-400">{formatMoney(systemReceiptsData.bank, currency)}</td>
                      <td className="px-3.5 py-2 text-right font-medium text-emerald-700 dark:text-emerald-400">
                        {formatMoney(systemReceiptsData.total, currency)}
                      </td>
                    </tr>
                    <tr>
                      <td className="px-3.5 py-2 text-emerald-700 dark:text-emerald-400">+ Walk-in / unrecorded sales (auto)</td>
                      <td className="px-3 py-2 text-right text-emerald-700 dark:text-emerald-400">{formatMoney(offSystemCash, currency)}</td>
                      <td className="px-3 py-2 text-right text-emerald-700 dark:text-emerald-400">{formatMoney(offSystemMomo, currency)}</td>
                      <td className="px-3 py-2 text-right text-emerald-700 dark:text-emerald-400">{formatMoney(offSystemBank, currency)}</td>
                      <td className="px-3.5 py-2 text-right font-medium text-emerald-700 dark:text-emerald-400">
                        {formatMoney(totals.offSystemTotal, currency)}
                      </td>
                    </tr>
                    <tr>
                      <td className="px-3.5 py-2 text-sky-700 dark:text-sky-400">
                        ± Internal transfers <span className="text-[10px] text-muted-foreground">(net 0)</span>
                      </td>
                      <td className="px-3 py-2 text-right">{fmtSigned(transferCash, currency)}</td>
                      <td className="px-3 py-2 text-right">{fmtSigned(transferMomo, currency)}</td>
                      <td className="px-3 py-2 text-right">{fmtSigned(transferBank, currency)}</td>
                      <td className="px-3.5 py-2 text-right font-medium text-muted-foreground">
                        {formatMoney(transferTotal, currency)}
                      </td>
                    </tr>
                    <tr>
                      <td className="px-3.5 py-2 text-rose-700 dark:text-rose-400">− System expenses</td>
                      <td className="px-3 py-2 text-right text-rose-700 dark:text-rose-400">{formatMoney(systemExpensesData.cash, currency)}</td>
                      <td className="px-3 py-2 text-right text-rose-700 dark:text-rose-400">{formatMoney(systemExpensesData.momo, currency)}</td>
                      <td className="px-3 py-2 text-right text-rose-700 dark:text-rose-400">{formatMoney(systemExpensesData.bank, currency)}</td>
                      <td className="px-3.5 py-2 text-right font-medium text-rose-700 dark:text-rose-400">
                        {formatMoney(systemExpensesData.total, currency)}
                      </td>
                    </tr>
                    <tr>
                      <td className="px-3.5 py-2 text-rose-700 dark:text-rose-400">− Added expenses, personal &amp; susu</td>
                      <td className="px-3 py-2 text-right text-rose-700 dark:text-rose-400">{formatMoney(addedOutCash, currency)}</td>
                      <td className="px-3 py-2 text-right text-rose-700 dark:text-rose-400">{formatMoney(addedOutMomo, currency)}</td>
                      <td className="px-3 py-2 text-right text-rose-700 dark:text-rose-400">{formatMoney(addedOutBank, currency)}</td>
                      <td className="px-3.5 py-2 text-right font-medium text-rose-700 dark:text-rose-400">
                        {formatMoney(round2(addedOutCash + addedOutMomo + addedOutBank), currency)}
                      </td>
                    </tr>
                    <tr className="bg-muted/30 font-semibold">
                      <td className="px-3.5 py-2.5">= Expected closing balance</td>
                      <td className="px-3 py-2.5 text-right">{formatMoney(expectedCash, currency)}</td>
                      <td className="px-3 py-2.5 text-right">{formatMoney(expectedMomo, currency)}</td>
                      <td className="px-3 py-2.5 text-right">{formatMoney(expectedBank, currency)}</td>
                      <td className="px-3.5 py-2.5 text-right">
                        {formatMoney(round2(expectedCash + expectedMomo + expectedBank), currency)}
                      </td>
                    </tr>
                    <tr className="font-bold">
                      <td className="px-3.5 py-2.5">Actual counted closing</td>
                      <td className="px-3 py-2.5 text-right">{formatMoney(actualCashNum, currency)}</td>
                      <td className="px-3 py-2.5 text-right">{formatMoney(actualMomoNum, currency)}</td>
                      <td className="px-3 py-2.5 text-right">{formatMoney(actualBankNum, currency)}</td>
                      <td className="px-3.5 py-2.5 text-right">
                        {formatMoney(round2(actualCashNum + actualMomoNum + actualBankNum), currency)}
                      </td>
                    </tr>
                    <tr className={isBalanced ? 'bg-emerald-500/10' : 'bg-rose-500/10'}>
                      <td className="px-3.5 py-2.5 font-bold">Difference (Short / Over)</td>
                      <td className={`px-3 py-2.5 text-right font-bold ${Math.abs(cashVar) < 0.01 ? 'text-emerald-700' : 'text-destructive'}`}>
                        {fmtSigned(cashVar, currency)}
                      </td>
                      <td className={`px-3 py-2.5 text-right font-bold ${Math.abs(momoVar) < 0.01 ? 'text-emerald-700' : 'text-destructive'}`}>
                        {fmtSigned(momoVar, currency)}
                      </td>
                      <td className={`px-3 py-2.5 text-right font-bold ${Math.abs(bankVar) < 0.01 ? 'text-emerald-700' : 'text-destructive'}`}>
                        {fmtSigned(bankVar, currency)}
                      </td>
                      <td className={`px-3.5 py-2.5 text-right font-bold ${Math.abs(netVariance) < 0.01 ? 'text-emerald-700' : 'text-destructive'}`}>
                        {fmtSigned(netVariance, currency)}
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>
            ) : (
              /* Staff view: Cash-only reconciliation + today's MoMo/Bank received (overall balances hidden!) */
              <div className="grid gap-3 sm:grid-cols-2 text-xs tabular-nums">
                <div className="rounded-lg border border-border p-3.5 space-y-1.5">
                  <div className="font-semibold text-foreground mb-1">Cash Drawer Check</div>
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Expected cash</span>
                    <strong>
                      {formatMoney(
                        confirmedOpeningCash !== null ? expectedCashAfterOpening : expectedCash,
                        currency
                      )}
                    </strong>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">
                      {confirmedOpeningCash !== null ? 'Counted (after opening deducted)' : 'Counted cash'}
                    </span>
                    <strong>{formatMoney(actualCashAfterOpening, currency)}</strong>
                  </div>
                  <div className="flex justify-between border-t border-border pt-1.5 font-bold">
                    <span>Cash difference</span>
                    <span className={Math.abs(cashVar) < 0.01 ? 'text-emerald-700' : 'text-destructive'}>
                      {fmtSigned(cashVar, currency)}
                    </span>
                  </div>
                </div>
                <div className="rounded-lg border border-border p-3.5 space-y-1.5">
                  <div className="font-semibold text-foreground mb-1">Today&apos;s Total Money Received</div>
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Cash received</span>
                    <strong>{formatMoney(totalCashReceivedToday, currency)}</strong>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">MoMo received</span>
                    <strong>{formatMoney(totalMomoReceivedToday, currency)}</strong>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Bank transfers received</span>
                    <strong>{formatMoney(totalBankReceivedToday, currency)}</strong>
                  </div>
                  <div className="flex justify-between border-t border-border pt-1.5 font-bold">
                    <span>Total received today</span>
                    <span className="text-emerald-700">{formatMoney(totalMoneyReceivedToday, currency)}</span>
                  </div>
                </div>
              </div>
            )}

            {/* Optional Expense Categories Breakdown (CEO) */}
            {isCeo && showExtraChecks && (
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-7 text-[11px] tabular-nums">
                {expenseBuckets.map((row) => (
                  <div key={row.bucket} className="rounded-lg border border-border bg-muted/20 p-2.5">
                    <div className="text-muted-foreground truncate">{row.bucket}</div>
                    <div className="mt-0.5 font-bold text-rose-700 dark:text-rose-400">
                      {formatMoney(row.amount, currency)}
                    </div>
                  </div>
                ))}
              </div>
            )}

            {/* Dedicated Employee Salary Reserve Preview */}
            {salaryReserveBank && (
              <div className="rounded-lg border border-primary/30 bg-primary/[0.04] p-3.5 text-xs space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 font-semibold text-foreground">
                    <ShieldCheck className="size-4 text-primary shrink-0" />
                    <span>Employee Salary Reserve (Auto-saved on close)</span>
                  </div>
                  <span className="font-bold text-primary tabular-nums text-sm">
                    {formatMoney(salaryReservePreview.totalAmount, currency)}
                  </span>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2 text-muted-foreground tabular-nums">
                  <span>
                    Destination: <strong className="text-foreground">{salaryReserveBank.name}</strong>
                  </span>
                  <span>
                    {salaryReservePreview.labourPercent}% labour ({formatMoney(salaryReservePreview.labourAmount, currency)}) +{' '}
                    {salaryReservePreview.extraPercent}% extra ({formatMoney(salaryReservePreview.extraAmount, currency)}) ={' '}
                    <strong className="text-foreground">{salaryReservePreview.totalPercent}%</strong> of{' '}
                    {formatMoney(salaryReservePreview.salesBase, currency)}
                  </span>
                </div>
              </div>
            )}

            {/* Balance Status Alert */}
            {staffMomoBelowSystem || staffBankBelowSystem ? (
              <div className="flex items-start gap-2.5 rounded-lg border border-rose-500/40 bg-rose-500/10 p-3 text-xs text-rose-900 dark:text-rose-200">
                <AlertTriangle className="size-4 shrink-0 mt-0.5" />
                <div>
                  <strong className="block">MoMo / Bank total is below system invoice payments</strong>
                  <span>
                    Make sure the total MoMo and Bank amounts entered in Step 2 include all invoice payments already recorded in the system today.
                  </span>
                </div>
              </div>
            ) : !isBalanced ? (
              <div className="flex items-start gap-2.5 rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-xs text-amber-950 dark:text-amber-200">
                <AlertTriangle className="size-4 shrink-0 mt-0.5" />
                <div>
                  <strong className="block">
                    Difference of {fmtSigned(isCeo ? netVariance : cashVar, currency)} found
                  </strong>
                  <span>
                    Either add any missing expense/deposit/transfer in Step 1, recount in Step 2, or explain this shortage/overage in <strong>Closing Notes</strong> below to record it honestly.
                  </span>
                </div>
              </div>
            ) : (
              <div className="flex items-start gap-2.5 rounded-lg border border-emerald-500/40 bg-emerald-500/10 p-3 text-xs text-emerald-900 dark:text-emerald-200">
                <CheckCircle2 className="size-4 shrink-0 mt-0.5" />
                <div>
                  <strong className="block">Balanced and ready to close</strong>
                  <span>
                    Total money received today: <strong>{formatMoney(totalMoneyReceivedToday, currency)}</strong>.
                  </span>
                </div>
              </div>
            )}

            {compiledEntries.length > 0 && (
              <label className="flex items-start gap-2.5 rounded-lg border border-border bg-muted/20 p-3 text-xs cursor-pointer">
                <input
                  type="checkbox"
                  checked={applyToAccounts}
                  onChange={(e) => setApplyToAccounts(e.target.checked)}
                  className="size-4 mt-0.5 accent-primary"
                />
                <span>
                  <strong className="block text-foreground">
                    Update account balances &amp; log expenses ({compiledEntries.length}{' '}
                    {compiledEntries.length === 1 ? 'entry' : 'entries'})
                  </strong>
                  <span className="text-muted-foreground">
                    Applies today&apos;s walk-in sales, deposits, transfers, and expenses to Cash, MoMo, and Bank balances.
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
              <span>
                Closing notes{' '}
                {requiresNotesForVariance ? (
                  <span className="text-destructive font-semibold">(required to explain the difference)</span>
                ) : (
                  <span className="text-muted-foreground">(optional)</span>
                )}
              </span>
              <textarea
                rows={2}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder={
                  requiresNotesForVariance
                    ? 'Explain why counted balance differs from expected...'
                    : 'Optional notes or deposit slip references...'
                }
                className="w-full rounded-md border border-input bg-background p-3 text-sm"
              />
            </label>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <div className="text-xs text-muted-foreground">
                {!isCeo && !editingClosing
                  ? 'Once closed, this day locks and only the CEO can view or edit it.'
                  : `Business day: ${formatDate(closingDate)}`}
              </div>
              <button
                type="submit"
                disabled={!canSubmit}
                className="inline-flex h-11 items-center justify-center gap-2 rounded-lg bg-primary px-6 text-sm font-semibold text-primary-foreground shadow-xs hover:opacity-95 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
              >
                {editingClosing ? <Pencil className="size-4" /> : <Lock className="size-4" />}
                {busy
                  ? 'Saving...'
                  : editingClosing
                    ? 'Save CEO Changes'
                    : isCeo
                      ? 'Approve & Close Day'
                      : 'Submit for CEO Confirmation'}
              </button>
            </div>
          </section>
        </form>
      )}

      {/* Previous Closed Days + CEO Detail Modal */}
      <DailyClosingHistory
        isCeo={isCeo}
        currency={currency}
        today={today}
        closings={closings}
        busy={busy}
        viewingClosing={viewingClosing}
        onSetViewingClosing={setViewingClosing}
        onStartEdit={startCeoEdit}
        onApprove={handleApproveClosing}
        onExportCsv={exportClosingCsv}
        onExportPdf={exportClosingPdf}
        onExportAllCsv={exportAllClosingsCsv}
        onAddAdjustment={handleAddAdjustment}
      />
    </div>
  );
}
