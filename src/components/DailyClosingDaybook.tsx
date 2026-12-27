import React, { useState } from 'react';
import {
  ArrowLeftRight,
  Landmark,
  Plus,
  Receipt,
  Trash2,
  User,
  Wallet,
  X,
} from 'lucide-react';
import { formatMoney } from '../lib/format';
import { LAUNDRY_EXPENSE_CATEGORIES } from '../lib/laundryConfig';
import { COLD_STORE_EXPENSE_CATEGORIES } from '../lib/coldStoreConfig';
import { WAREHOUSE_EXPENSE_CATEGORIES } from '../lib/warehouseConfig';
import type { DailyClosingChannel, DailyClosingEntry, MoneyAccount } from '../types/ggap';

export const OFFICE_EXPENSE_CATEGORIES = [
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

export type QuickEntryMode =
  | null
  | 'business_expense'
  | 'personal_expense'
  | 'bank_deposit'
  | 'transfer'
  | 'susu';

export type DepositKind = 'cash_to_bank' | 'momo_to_bank';
export type TransferKind =
  | 'bank_to_cash'
  | 'momo_to_cash'
  | 'cash_to_momo'
  | 'bank_to_bank'
  | 'bank_personal';

export interface DaybookDraft {
  id: string;
  entryType:
    | 'office_expense'
    | 'personal_expense'
    | 'cash_deposit'
    | 'momo_to_bank'
    | 'bank_to_bank'
    | 'bank_drawing'
    | 'momo_withdrawal'
    | 'cash_to_momo'
    | 'susu';
  channel: DailyClosingChannel;
  drawingPurpose?: 'to_cash' | 'personal';
  moneyAccountId?: string;
  targetAccountId?: string;
  category?: string;
  description: string;
  reference?: string;
  amount: number;
}

const makeId = (prefix: string) =>
  `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;

const round2 = (n: number) => Math.round(n * 100) / 100;

export function entryFlowBadge(e: DailyClosingEntry): { text: string; tone: string; isTransfer: boolean } {
  const ch = e.channel === 'momo' ? 'MoMo' : e.channel === 'bank' ? 'Bank' : 'Cash';
  switch (e.type) {
    case 'off_system_sale':
      return {
        text: `+${ch} In`,
        tone: 'text-emerald-700 bg-emerald-50 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800',
        isTransfer: false,
      };
    case 'office_expense':
      return {
        text: `−${ch}`,
        tone: 'text-rose-700 bg-rose-50 border-rose-200 dark:bg-rose-950/40 dark:text-rose-300 dark:border-rose-800',
        isTransfer: false,
      };
    case 'personal_expense':
      return {
        text: `−${ch} (Personal)`,
        tone: 'text-amber-800 bg-amber-50 border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-800',
        isTransfer: false,
      };
    case 'bank_drawing':
      return e.drawingPurpose === 'to_cash'
        ? {
            text: 'Bank → Cash',
            tone: 'text-sky-700 bg-sky-50 border-sky-200 dark:bg-sky-950/40 dark:text-sky-300 dark:border-sky-800',
            isTransfer: true,
          }
        : {
            text: '−Bank (Personal)',
            tone: 'text-amber-800 bg-amber-50 border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-800',
            isTransfer: false,
          };
    case 'cash_deposit':
      return {
        text: 'Cash → Bank',
        tone: 'text-sky-700 bg-sky-50 border-sky-200 dark:bg-sky-950/40 dark:text-sky-300 dark:border-sky-800',
        isTransfer: true,
      };
    case 'momo_to_bank':
      return {
        text: 'MoMo → Bank',
        tone: 'text-sky-700 bg-sky-50 border-sky-200 dark:bg-sky-950/40 dark:text-sky-300 dark:border-sky-800',
        isTransfer: true,
      };
    case 'bank_to_bank':
      return {
        text: 'Bank → Bank',
        tone: 'text-sky-700 bg-sky-50 border-sky-200 dark:bg-sky-950/40 dark:text-sky-300 dark:border-sky-800',
        isTransfer: true,
      };
    case 'momo_withdrawal':
      return {
        text: 'MoMo → Cash',
        tone: 'text-sky-700 bg-sky-50 border-sky-200 dark:bg-sky-950/40 dark:text-sky-300 dark:border-sky-800',
        isTransfer: true,
      };
    case 'cash_to_momo':
      return {
        text: 'Cash → MoMo',
        tone: 'text-sky-700 bg-sky-50 border-sky-200 dark:bg-sky-950/40 dark:text-sky-300 dark:border-sky-800',
        isTransfer: true,
      };
    case 'susu':
      return {
        text: `−${ch} (Susu)`,
        tone: 'text-purple-700 bg-purple-50 border-purple-200 dark:bg-purple-950/40 dark:text-purple-300 dark:border-purple-800',
        isTransfer: false,
      };
  }
}

export function entryTypeLabel(e: DailyClosingEntry): string {
  switch (e.type) {
    case 'off_system_sale':
      return 'Unrecorded Sale';
    case 'office_expense':
      return 'Business Expense';
    case 'personal_expense':
      return 'Personal Expense';
    case 'cash_deposit':
      return 'Cash Deposit to Bank';
    case 'momo_to_bank':
      return 'MoMo Transfer to Bank';
    case 'bank_to_bank':
      return 'Bank-to-Bank Transfer';
    case 'bank_drawing':
      return e.drawingPurpose === 'to_cash' ? 'Bank Withdrawal to Cash' : 'Personal Bank Drawing';
    case 'momo_withdrawal':
      return 'MoMo Withdrawal to Cash';
    case 'cash_to_momo':
      return 'Cash Deposit to MoMo';
    case 'susu':
      return 'Weekly Susu';
  }
}

interface DailyClosingDaybookProps {
  currency: string;
  entries: DailyClosingEntry[];
  bankAccounts: MoneyAccount[];
  momoAccounts: MoneyAccount[];
  onAddEntry: (entry: DailyClosingEntry) => void;
  onRemoveEntry: (id: string) => void;
  onError: (msg: string) => void;
  isLaundry?: boolean;
  industry?: string;
}

export function DailyClosingDaybook({
  currency,
  entries,
  bankAccounts,
  momoAccounts,
  onAddEntry,
  onRemoveEntry,
  onError,
  isLaundry = false,
  industry,
}: DailyClosingDaybookProps) {
  const isColdStore = industry === 'cold_store';
  const isWarehouse = industry === 'construction_warehouse';
  const expenseCategories = isLaundry
    ? LAUNDRY_EXPENSE_CATEGORIES
    : isColdStore
    ? ([...COLD_STORE_EXPENSE_CATEGORIES] as string[])
    : isWarehouse
    ? ([...WAREHOUSE_EXPENSE_CATEGORIES] as string[])
    : OFFICE_EXPENSE_CATEGORIES;
  const [mode, setMode] = useState<QuickEntryMode>(null);

  // Shared draft state for the single clean inline form
  const [amount, setAmount] = useState('');
  const [description, setDescription] = useState('');
  const [reference, setReference] = useState('');
  const [channel, setChannel] = useState<DailyClosingChannel>('cash');
  const [category, setCategory] = useState(expenseCategories[0]);
  const [depositKind, setDepositKind] = useState<DepositKind>('cash_to_bank');
  const [transferKind, setTransferKind] = useState<TransferKind>('bank_to_cash');
  const [sourceAccountId, setSourceAccountId] = useState('');
  const [targetAccountId, setTargetAccountId] = useState('');

  React.useEffect(() => {
    setCategory((prev) => (expenseCategories.includes(prev) ? prev : expenseCategories[0]));
  }, [isLaundry, isColdStore, isWarehouse]);

  const accountNameById = new Map<string, string>();
  for (const a of [...bankAccounts, ...momoAccounts]) accountNameById.set(a.id, a.name);

  function openMode(next: QuickEntryMode) {
    if (mode === next) {
      setMode(null);
      return;
    }
    setMode(next);
    setAmount('');
    setDescription('');
    setReference('');
    setChannel('cash');
    setCategory(expenseCategories[0]);
    setDepositKind('cash_to_bank');
    setTransferKind('bank_to_cash');
    setSourceAccountId(
      next === 'bank_deposit'
        ? momoAccounts[0]?.id || ''
        : next === 'transfer'
          ? bankAccounts[0]?.id || ''
          : ''
    );
    setTargetAccountId(
      next === 'bank_deposit'
        ? bankAccounts[0]?.id || ''
        : bankAccounts[1]?.id || bankAccounts[0]?.id || ''
    );
  }

  function handleAdd() {
    const amt = round2(Number(amount || 0));
    if (!Number.isFinite(amt) || amt <= 0) {
      onError('Enter an amount greater than 0.');
      return;
    }

    if (mode === 'business_expense') {
      const paidAccId =
        channel === 'momo'
          ? sourceAccountId || momoAccounts[0]?.id
          : channel === 'bank'
            ? sourceAccountId || bankAccounts[0]?.id
            : undefined;
      onAddEntry({
        id: makeId('exp'),
        type: 'office_expense',
        channel,
        moneyAccountId: paidAccId,
        category,
        description: description.trim() || category,
        reference: reference.trim() || undefined,
        amount: amt,
      });
    } else if (mode === 'personal_expense') {
      const paidAccId =
        channel === 'momo'
          ? sourceAccountId || momoAccounts[0]?.id
          : channel === 'bank'
            ? sourceAccountId || bankAccounts[0]?.id
            : undefined;
      onAddEntry({
        id: makeId('pexp'),
        type: 'personal_expense',
        channel,
        moneyAccountId: paidAccId,
        description: description.trim() || 'Personal expense',
        reference: reference.trim() || undefined,
        amount: amt,
      });
    } else if (mode === 'bank_deposit') {
      const bankId = targetAccountId || bankAccounts[0]?.id || undefined;
      if (depositKind === 'cash_to_bank') {
        onAddEntry({
          id: makeId('cdep'),
          type: 'cash_deposit',
          channel: 'cash',
          moneyAccountId: bankId,
          targetAccountId: bankId,
          description: description.trim() || 'Cash deposited to bank',
          reference: reference.trim() || undefined,
          amount: amt,
        });
      } else {
        const momoId = sourceAccountId || momoAccounts[0]?.id || undefined;
        onAddEntry({
          id: makeId('mdep'),
          type: 'momo_to_bank',
          channel: 'momo',
          moneyAccountId: momoId,
          targetAccountId: bankId,
          description: description.trim() || 'MoMo deposited to bank',
          reference: reference.trim() || undefined,
          amount: amt,
        });
      }
    } else if (mode === 'transfer') {
      if (transferKind === 'bank_to_cash') {
        const bankId = sourceAccountId || bankAccounts[0]?.id || undefined;
        onAddEntry({
          id: makeId('b2c'),
          type: 'bank_drawing',
          channel: 'bank',
          drawingPurpose: 'to_cash',
          moneyAccountId: bankId,
          description: description.trim() || 'Bank withdrawal to shop cash',
          reference: reference.trim() || undefined,
          amount: amt,
        });
      } else if (transferKind === 'bank_personal') {
        const bankId = sourceAccountId || bankAccounts[0]?.id || undefined;
        onAddEntry({
          id: makeId('bpers'),
          type: 'bank_drawing',
          channel: 'bank',
          drawingPurpose: 'personal',
          moneyAccountId: bankId,
          description: description.trim() || 'Personal withdrawal from bank',
          reference: reference.trim() || undefined,
          amount: amt,
        });
      } else if (transferKind === 'bank_to_bank') {
        const fromId = sourceAccountId || bankAccounts[0]?.id || '';
        const toId = targetAccountId || '';
        if (!fromId || !toId || fromId === toId) {
          onError('Choose two different bank accounts for a bank-to-bank transfer.');
          return;
        }
        onAddEntry({
          id: makeId('b2b'),
          type: 'bank_to_bank',
          channel: 'bank',
          moneyAccountId: fromId,
          targetAccountId: toId,
          description: description.trim() || 'Bank-to-bank internal transfer',
          reference: reference.trim() || undefined,
          amount: amt,
        });
      } else if (transferKind === 'momo_to_cash') {
        const momoId = sourceAccountId || momoAccounts[0]?.id || undefined;
        onAddEntry({
          id: makeId('m2c'),
          type: 'momo_withdrawal',
          channel: 'momo',
          moneyAccountId: momoId,
          description: description.trim() || 'MoMo withdrawal to shop cash',
          reference: reference.trim() || undefined,
          amount: amt,
        });
      } else {
        const momoId = targetAccountId || momoAccounts[0]?.id || undefined;
        onAddEntry({
          id: makeId('c2m'),
          type: 'cash_to_momo',
          channel: 'cash',
          moneyAccountId: momoId,
          targetAccountId: momoId,
          description: description.trim() || 'Cash deposited to MoMo',
          reference: reference.trim() || undefined,
          amount: amt,
        });
      }
    } else if (mode === 'susu') {
      const ch = channel === 'momo' ? 'momo' : 'cash';
      const accId = ch === 'momo' ? sourceAccountId || momoAccounts[0]?.id : undefined;
      onAddEntry({
        id: makeId('susu'),
        type: 'susu',
        channel: ch,
        moneyAccountId: accId,
        description: description.trim() || 'Weekly susu contribution',
        reference: reference.trim() || undefined,
        amount: amt,
      });
    }

    setMode(null);
    setAmount('');
    setDescription('');
    setReference('');
  }

  const quickButtons: Array<{
    key: Exclude<QuickEntryMode, null>;
    label: string;
    icon: React.ReactNode;
  }> = [
    { key: 'business_expense', label: 'Business Expense', icon: <Receipt className="size-3.5" /> },
    { key: 'bank_deposit', label: 'Bank Deposit', icon: <Landmark className="size-3.5" /> },
    { key: 'transfer', label: 'Transfer / Withdrawal', icon: <ArrowLeftRight className="size-3.5" /> },
    { key: 'personal_expense', label: 'Personal Use', icon: <User className="size-3.5" /> },
    { key: 'susu', label: 'Susu', icon: <Wallet className="size-3.5" /> },
  ];

  const isInternalTransferForm =
    mode === 'bank_deposit' || (mode === 'transfer' && transferKind !== 'bank_personal');

  return (
    <div className="space-y-3">
      {/* Quick-add button strip */}
      <div className="flex flex-wrap gap-2">
        {quickButtons.map((btn) => {
          const active = mode === btn.key;
          return (
            <button
              key={btn.key}
              type="button"
              onClick={() => openMode(btn.key)}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-semibold transition cursor-pointer ${
                active
                  ? 'border-primary bg-primary text-primary-foreground shadow-2xs'
                  : 'border-border bg-background text-foreground hover:bg-muted/60'
              }`}
            >
              <Plus className="size-3.5" />
              {btn.icon}
              {btn.label}
            </button>
          );
        })}
      </div>

      {/* Single clean inline entry drawer */}
      {mode && (
        <div className="rounded-xl border border-primary/35 bg-primary/5 p-4 space-y-3 text-xs">
          <div className="flex items-center justify-between gap-2">
            <div>
              <strong className="text-sm text-foreground">
                {mode === 'business_expense'
                  ? 'Add Business Expense (not yet in system)'
                  : mode === 'personal_expense'
                    ? 'Add Personal Expense / Owner Use'
                    : mode === 'bank_deposit'
                      ? 'Record Deposit to Bank'
                      : mode === 'transfer'
                        ? 'Record Transfer or Withdrawal'
                        : 'Record Weekly Susu Contribution'}
              </strong>
              {isInternalTransferForm && (
                <p className="text-[11px] text-muted-foreground mt-0.5">
                  Internal transfer — moves money between accounts without changing total company money or income.
                </p>
              )}
            </div>
            <button
              type="button"
              onClick={() => setMode(null)}
              className="rounded-md p-1 text-muted-foreground hover:bg-background cursor-pointer"
              aria-label="Cancel entry"
            >
              <X className="size-4" />
            </button>
          </div>

          <div className="grid gap-3 sm:grid-cols-12">
            {/* Mode-specific selectors */}
            {mode === 'bank_deposit' && (
              <>
                <label className="space-y-1 sm:col-span-4">
                  <span className="font-medium text-foreground">From</span>
                  <select
                    value={depositKind}
                    onChange={(e) => {
                      const next = e.target.value as DepositKind;
                      setDepositKind(next);
                      setSourceAccountId(next === 'momo_to_bank' ? momoAccounts[0]?.id || '' : '');
                    }}
                    className="h-9 w-full rounded-md border border-input bg-background px-2.5 text-xs"
                  >
                    <option value="cash_to_bank">Shop Cash → Bank</option>
                    <option value="momo_to_bank">MoMo → Bank</option>
                  </select>
                </label>
                {depositKind === 'momo_to_bank' && momoAccounts.length > 0 && (
                  <label className="space-y-1 sm:col-span-4">
                    <span className="font-medium text-foreground">MoMo Account</span>
                    <select
                      value={sourceAccountId}
                      onChange={(e) => setSourceAccountId(e.target.value)}
                      className="h-9 w-full rounded-md border border-input bg-background px-2.5 text-xs"
                    >
                      {momoAccounts.map((a) => (
                        <option key={a.id} value={a.id}>
                          {a.name}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
                {bankAccounts.length > 0 && (
                  <label className="space-y-1 sm:col-span-4">
                    <span className="font-medium text-foreground">To Bank Account</span>
                    <select
                      value={targetAccountId}
                      onChange={(e) => setTargetAccountId(e.target.value)}
                      className="h-9 w-full rounded-md border border-input bg-background px-2.5 text-xs"
                    >
                      {bankAccounts.map((a) => (
                        <option key={a.id} value={a.id}>
                          {a.name}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
              </>
            )}

            {mode === 'transfer' && (
              <>
                <label className="space-y-1 sm:col-span-4">
                  <span className="font-medium text-foreground">Movement Type</span>
                  <select
                    value={transferKind}
                    onChange={(e) => {
                      const next = e.target.value as TransferKind;
                      setTransferKind(next);
                      if (next === 'momo_to_cash') setSourceAccountId(momoAccounts[0]?.id || '');
                      else if (next === 'cash_to_momo') setTargetAccountId(momoAccounts[0]?.id || '');
                      else if (next === 'bank_to_bank') {
                        setSourceAccountId(bankAccounts[0]?.id || '');
                        setTargetAccountId(bankAccounts[1]?.id || bankAccounts[0]?.id || '');
                      } else {
                        setSourceAccountId(bankAccounts[0]?.id || '');
                      }
                    }}
                    className="h-9 w-full rounded-md border border-input bg-background px-2.5 text-xs"
                  >
                    <option value="bank_to_cash">Bank → Shop Cash</option>
                    <option value="momo_to_cash">MoMo → Shop Cash</option>
                    <option value="cash_to_momo">Shop Cash → MoMo</option>
                    {bankAccounts.length >= 2 && <option value="bank_to_bank">Bank → Bank</option>}
                    <option value="bank_personal">Bank Withdrawal (Personal Use)</option>
                  </select>
                </label>

                {(transferKind === 'bank_to_cash' ||
                  transferKind === 'bank_personal' ||
                  transferKind === 'bank_to_bank') &&
                  bankAccounts.length > 0 && (
                    <label className="space-y-1 sm:col-span-4">
                      <span className="font-medium text-foreground">From Bank Account</span>
                      <select
                        value={sourceAccountId}
                        onChange={(e) => setSourceAccountId(e.target.value)}
                        className="h-9 w-full rounded-md border border-input bg-background px-2.5 text-xs"
                      >
                        {bankAccounts.map((a) => (
                          <option key={a.id} value={a.id}>
                            {a.name}
                          </option>
                        ))}
                      </select>
                    </label>
                  )}

                {transferKind === 'bank_to_bank' && bankAccounts.length >= 2 && (
                  <label className="space-y-1 sm:col-span-4">
                    <span className="font-medium text-foreground">To Bank Account</span>
                    <select
                      value={targetAccountId}
                      onChange={(e) => setTargetAccountId(e.target.value)}
                      className="h-9 w-full rounded-md border border-input bg-background px-2.5 text-xs"
                    >
                      {bankAccounts.map((a) => (
                        <option key={a.id} value={a.id}>
                          {a.name}
                        </option>
                      ))}
                    </select>
                  </label>
                )}

                {transferKind === 'momo_to_cash' && momoAccounts.length > 0 && (
                  <label className="space-y-1 sm:col-span-4">
                    <span className="font-medium text-foreground">From MoMo Account</span>
                    <select
                      value={sourceAccountId}
                      onChange={(e) => setSourceAccountId(e.target.value)}
                      className="h-9 w-full rounded-md border border-input bg-background px-2.5 text-xs"
                    >
                      {momoAccounts.map((a) => (
                        <option key={a.id} value={a.id}>
                          {a.name}
                        </option>
                      ))}
                    </select>
                  </label>
                )}

                {transferKind === 'cash_to_momo' && momoAccounts.length > 0 && (
                  <label className="space-y-1 sm:col-span-4">
                    <span className="font-medium text-foreground">To MoMo Account</span>
                    <select
                      value={targetAccountId}
                      onChange={(e) => setTargetAccountId(e.target.value)}
                      className="h-9 w-full rounded-md border border-input bg-background px-2.5 text-xs"
                    >
                      {momoAccounts.map((a) => (
                        <option key={a.id} value={a.id}>
                          {a.name}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
              </>
            )}

            {(mode === 'business_expense' || mode === 'personal_expense' || mode === 'susu') && (
              <>
                <label className="space-y-1 sm:col-span-3">
                  <span className="font-medium text-foreground">Paid From</span>
                  <select
                    value={channel}
                    onChange={(e) => {
                      const next = e.target.value as DailyClosingChannel;
                      setChannel(next);
                      setSourceAccountId(
                        next === 'momo'
                          ? momoAccounts[0]?.id || ''
                          : next === 'bank'
                            ? bankAccounts[0]?.id || ''
                            : ''
                      );
                    }}
                    className="h-9 w-full rounded-md border border-input bg-background px-2.5 text-xs"
                  >
                    <option value="cash">Cash</option>
                    <option value="momo">MoMo</option>
                    {mode !== 'susu' && <option value="bank">Bank</option>}
                  </select>
                </label>

                {channel === 'momo' && momoAccounts.length > 1 && (
                  <label className="space-y-1 sm:col-span-3">
                    <span className="font-medium text-foreground">MoMo Wallet</span>
                    <select
                      value={sourceAccountId}
                      onChange={(e) => setSourceAccountId(e.target.value)}
                      className="h-9 w-full rounded-md border border-input bg-background px-2.5 text-xs"
                    >
                      {momoAccounts.map((a) => (
                        <option key={a.id} value={a.id}>
                          {a.name}
                        </option>
                      ))}
                    </select>
                  </label>
                )}

                {channel === 'bank' && mode !== 'susu' && bankAccounts.length > 0 && (
                  <label className="space-y-1 sm:col-span-3">
                    <span className="font-medium text-foreground">Bank Account</span>
                    <select
                      value={sourceAccountId}
                      onChange={(e) => setSourceAccountId(e.target.value)}
                      className="h-9 w-full rounded-md border border-input bg-background px-2.5 text-xs"
                    >
                      {bankAccounts.map((a) => (
                        <option key={a.id} value={a.id}>
                          {a.name}
                        </option>
                      ))}
                    </select>
                  </label>
                )}

                {mode === 'business_expense' && (
                  <label className="space-y-1 sm:col-span-3">
                    <span className="font-medium text-foreground">Category</span>
                    <select
                      value={category}
                      onChange={(e) => setCategory(e.target.value)}
                      className="h-9 w-full rounded-md border border-input bg-background px-2.5 text-xs"
                    >
                      {expenseCategories.map((cat) => (
                        <option key={cat} value={cat}>
                          {cat}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
              </>
            )}

            {/* Common Amount, Description, Reference */}
            <label className="space-y-1 sm:col-span-3">
              <span className="font-medium text-foreground">Amount ({currency})</span>
              <input
                type="number"
                step="0.01"
                min="0"
                autoFocus
                placeholder="0.00"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                className="h-9 w-full rounded-md border border-input bg-background px-2.5 text-right text-sm font-semibold tabular-nums"
              />
            </label>

            <label className="space-y-1 sm:col-span-5">
              <span className="font-medium text-foreground">Description</span>
              <input
                type="text"
                placeholder={
                  mode === 'business_expense'
                    ? isLaundry
                      ? 'e.g. Detergent, hangers, water, fuel'
                      : isColdStore
                      ? 'e.g. ECG prepaid, diesel, offloading, ice'
                      : isWarehouse
                      ? 'e.g. Loader wages, truck diesel, weighbridge'
                      : 'e.g. Fuel, paper, lunch'
                    : mode === 'bank_deposit'
                      ? 'e.g. Deposit slip #123'
                      : mode === 'susu'
                        ? 'e.g. Weekly susu'
                        : 'Short note (optional)'
                }
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                className="h-9 w-full rounded-md border border-input bg-background px-2.5 text-xs"
              />
            </label>

            <label className="space-y-1 sm:col-span-2">
              <span className="font-medium text-foreground">Ref #</span>
              <input
                type="text"
                placeholder="Optional"
                value={reference}
                onChange={(e) => setReference(e.target.value)}
                className="h-9 w-full rounded-md border border-input bg-background px-2.5 text-xs"
              />
            </label>

            <div className="flex items-end gap-2 sm:col-span-2">
              <button
                type="button"
                onClick={handleAdd}
                className="h-9 w-full rounded-md bg-primary px-3 text-xs font-semibold text-primary-foreground hover:opacity-95 cursor-pointer"
              >
                Add Entry
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Unified Daybook Table */}
      {entries.length === 0 ? (
        <div className="rounded-lg border border-dashed border-border bg-muted/15 px-4 py-4 text-xs text-muted-foreground">
          No extra expenses, bank deposits, transfers, or susu added for today yet. Use the buttons above only for money movements that are <strong>not already recorded</strong> in the system.
        </div>
      ) : (
        <div className="overflow-x-auto rounded-lg border border-border bg-background">
          <table className="w-full text-xs">
            <thead className="bg-muted/40 text-muted-foreground border-b border-border/60">
              <tr>
                <th className="px-3.5 py-2 text-left font-medium">Type</th>
                <th className="px-3.5 py-2 text-left font-medium">Details</th>
                <th className="px-3.5 py-2 text-left font-medium">Account Flow</th>
                <th className="px-3.5 py-2 text-right font-medium">Amount</th>
                <th className="px-2 py-2 w-9" aria-label="Remove" />
              </tr>
            </thead>
            <tbody className="divide-y divide-border/60 tabular-nums">
              {entries.map((entry) => {
                const badge = entryFlowBadge(entry);
                const accMeta = [
                  entry.category,
                  entry.moneyAccountId ? accountNameById.get(entry.moneyAccountId) : undefined,
                  entry.targetAccountId && entry.targetAccountId !== entry.moneyAccountId
                    ? `→ ${accountNameById.get(entry.targetAccountId) || ''}`
                    : undefined,
                  entry.reference ? `Ref: ${entry.reference}` : undefined,
                ]
                  .filter(Boolean)
                  .join(' · ');

                return (
                  <tr key={entry.id} className="hover:bg-muted/20">
                    <td className="px-3.5 py-2.5 font-medium text-foreground whitespace-nowrap">
                      {entryTypeLabel(entry)}
                    </td>
                    <td className="px-3.5 py-2.5">
                      <div className="text-foreground">{entry.description}</div>
                      {accMeta && (
                        <div className="text-[11px] text-muted-foreground">{accMeta}</div>
                      )}
                    </td>
                    <td className="px-3.5 py-2.5 whitespace-nowrap">
                      <span
                        className={`inline-block rounded border px-2 py-0.5 text-[10px] font-semibold ${badge.tone}`}
                      >
                        {badge.text}
                      </span>
                    </td>
                    <td className="px-3.5 py-2.5 text-right font-semibold text-foreground whitespace-nowrap">
                      {formatMoney(entry.amount, currency)}
                    </td>
                    <td className="px-2 py-2.5 text-right">
                      <button
                        type="button"
                        onClick={() => onRemoveEntry(entry.id)}
                        className="rounded-md p-1 text-muted-foreground hover:bg-destructive/10 hover:text-destructive cursor-pointer"
                        title="Remove entry"
                      >
                        <Trash2 className="size-3.5" />
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
