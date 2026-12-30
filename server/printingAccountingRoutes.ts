import type { Express, NextFunction, Request, Response } from 'express';
import type { DatabaseState } from './store.ts';
import type {
  AccountTransfer,
  ExpenseRecord,
  JournalEntry,
  JournalLine,
  LedgerAccount,
  PayrollRun,
  SupplierBill,
  UserAccount,
} from '../src/types/ggap.ts';
import {
  GGAP_PRINTING_COA_TEMPLATE,
  PRINTING_COA_BY_CODE,
  buildPrintingAccountingReport,
  getMoneyAccountLedgerCode,
  inferPrintingExpenseCode,
  inferPrintingRevenueCode,
  isJournalBalanced,
  normalizeJournalLines,
  resolveAccountingDateRange,
  type AccountingDatePreset,
} from '../src/lib/printingAccounting.ts';
import {
  hasItemPermission,
  hasRolePermission,
  resolveRolePermissionsForBusiness,
} from '../src/lib/permissions.ts';

type AuthedRequest = Request & { authUser?: UserAccount };

interface Deps {
  requireAuth: (req: AuthedRequest, res: Response, next: NextFunction) => void;
  assertBusinessAccess: (db: DatabaseState, user: UserAccount, businessId: string, res: Response) => boolean;
  getDb: () => DatabaseState;
  saveDb: (db: DatabaseState) => void;
  appendAudit: (
    db: DatabaseState,
    user: UserAccount,
    action: string,
    entity: string,
    detail: string
  ) => void;
}

const round2 = (n: number) => Math.round((Number.isFinite(n) ? n : 0) * 100) / 100;

const FULL_ACCOUNTING_ROLES = new Set(['ceo', 'accountant', 'account_officer', 'business_manager']);
const APPROVER_ROLES = new Set(['ceo', 'business_manager']);
const CASHIER_ALLOWED_ROLES = new Set(['ceo', 'accountant', 'account_officer', 'business_manager', 'cashier']);

function assertPrintingPressOnly(db: DatabaseState, businessId: string, res: Response) {
  const biz = db.businesses.find((b) => b.id === businessId);
  if (!biz) {
    res.status(404).json({ error: 'Business unit not found.' });
    return null;
  }
  if (biz.industry !== 'printing_press') {
    res.status(403).json({
      error: "This accounting module applies exclusively to G'GAP Printing Press.",
    });
    return null;
  }
  return biz;
}

function isDateInClosedPeriod(db: DatabaseState, businessId: string, dateIso: string): boolean {
  const d = String(dateIso || '').slice(0, 10);
  if (!d) return false;
  return (db.fiscalPeriodClosings || []).some(
    (c) => c.businessId === businessId && c.status === 'closed' && d >= c.startDate && d <= c.endDate
  );
}

function nextJournalNo(db: DatabaseState, dateIso?: string): string {
  const yr = (dateIso || new Date().toISOString()).slice(0, 4);
  const seq = db.journalEntries.length + 1;
  return `PP-JV-${yr}-${String(seq).padStart(4, '0')}`;
}

function applyLinesToLedgerBalances(
  db: DatabaseState,
  businessId: string,
  lines: JournalLine[]
) {
  for (const ln of lines) {
    const code = String(ln.accountCode || '').trim();
    if (!code) continue;
    let acc = db.ledgerAccounts.find((a) => a.businessId === businessId && a.code === code);
    if (!acc) {
      const tpl = PRINTING_COA_BY_CODE.get(code);
      if (!tpl) continue;
      acc = {
        id: `la-pp-${code}-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
        businessId,
        code: tpl.code,
        name: tpl.name,
        type: tpl.type,
        subtype: tpl.subtype,
        description: tpl.description,
        balance: 0,
        active: true,
        isSystem: true,
      };
      db.ledgerAccounts.push(acc);
    }
    const isDebitNormal = acc.type === 'asset' || acc.type === 'expense';
    const delta = isDebitNormal ? ln.debit - ln.credit : ln.credit - ln.debit;
    acc.balance = round2(Number(acc.balance || 0) + delta);
  }
}

function buildJournalEntry(
  db: DatabaseState,
  params: {
    businessId: string;
    entryDate: string;
    memo: string;
    lines: JournalLine[];
    sourceType: NonNullable<JournalEntry['sourceType']>;
    sourceId?: string;
    recordedBy: string;
    reversalOfId?: string;
  }
): JournalEntry {
  const cleanedLines = params.lines
    .map((l) => ({
      accountCode: String(l.accountCode || '').trim(),
      accountName: String(
        l.accountName || PRINTING_COA_BY_CODE.get(l.accountCode)?.name || l.accountCode
      ).trim(),
      debit: round2(Math.max(0, Number(l.debit || 0))),
      credit: round2(Math.max(0, Number(l.credit || 0))),
      memo: l.memo,
    }))
    .filter((l) => l.debit > 0 || l.credit > 0);

  if (!isJournalBalanced(cleanedLines)) {
    throw new Error('Journal entry is unbalanced. Total Debits must equal Total Credits.');
  }

  const totalDebit = round2(cleanedLines.reduce((s, l) => s + l.debit, 0));
  const firstDr = cleanedLines.find((l) => l.debit > 0);
  const firstCr = cleanedLines.find((l) => l.credit > 0);

  return {
    id: `je-pp-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    businessId: params.businessId,
    entryNo: nextJournalNo(db, params.entryDate),
    entryDate: params.entryDate,
    debitAccount: firstDr ? `${firstDr.accountCode} ${firstDr.accountName}` : '—',
    creditAccount: firstCr ? `${firstCr.accountCode} ${firstCr.accountName}` : '—',
    amount: totalDebit,
    memo: params.memo,
    lines: cleanedLines,
    sourceType: params.sourceType,
    sourceId: params.sourceId,
    reversalOfId: params.reversalOfId,
    status: 'posted',
    recordedBy: params.recordedBy,
    createdAt: new Date().toISOString(),
  };
}

function getLedgerLabel(db: DatabaseState, businessId: string, code: string) {
  const stored = db.ledgerAccounts.find((a) => a.businessId === businessId && a.code === code);
  const tpl = PRINTING_COA_BY_CODE.get(code);
  return stored?.name || tpl?.name || code;
}

/**
 * Idempotently posts a balanced double-entry journal for a G'GAP Printing Press payroll run.
 * Debits 6010 Staff Salaries (Gross + Employer 13% SSNIT)
 * Credits 1010 Bank (if paid) or 2200 Outstanding Salaries (if approved),
 * 2300 PAYE & Tax Payable (GRA), 2310 SSNIT Payable (18.5% = Emp 5.5% + Er 13%),
 * and 2400 Other Liabilities (employee savings / loan deductions).
 */
export function postPrintingPayrollJournalIfNeeded(
  db: DatabaseState,
  run: PayrollRun,
  recordedBy: string
): JournalEntry | null {
  const biz = db.businesses.find((b) => b.id === run.businessId);
  if (!biz || biz.industry !== 'printing_press') return null;
  if (run.status === 'draft' || Number(run.totalGross || 0) <= 0) return null;
  const already = db.journalEntries.some(
    (j) =>
      j.businessId === run.businessId &&
      j.sourceType === 'payroll' &&
      j.sourceId === run.id &&
      j.status !== 'reversed'
  );
  if (already) return null;

  const gross = round2(run.totalGross);
  const empSsnit = round2(run.totalSsnitEmployee);
  const employerSsnit = round2(run.totalSsnitEmployer);
  const ssnitTotal = round2(empSsnit + employerSsnit);
  const paye = round2(run.totalPaye);
  const netPay = round2(run.totalNet);
  const totalDebit = round2(gross + employerSsnit);
  const otherDeductions = round2(Math.max(0, totalDebit - paye - ssnitTotal - netPay));
  const payDate = run.paidDate || run.runDate;
  const isPaid = run.status === 'paid';
  const netCreditCode = isPaid ? '1010' : '2200';

  const lines: JournalLine[] = [
    {
      accountCode: '6010',
      accountName: getLedgerLabel(db, run.businessId, '6010'),
      debit: totalDebit,
      credit: 0,
      memo: `Gross salaries + employer 13% SSNIT (${run.monthLabel})`,
    },
    ...(netPay > 0
      ? [
          {
            accountCode: netCreditCode,
            accountName: getLedgerLabel(db, run.businessId, netCreditCode),
            debit: 0,
            credit: netPay,
            memo: `Net salary ${isPaid ? 'paid' : 'payable'} (${run.monthLabel})`,
          },
        ]
      : []),
    ...(paye > 0
      ? [
          {
            accountCode: '2300',
            accountName: getLedgerLabel(db, run.businessId, '2300'),
            debit: 0,
            credit: paye,
            memo: `PAYE withheld (${run.monthLabel})`,
          },
        ]
      : []),
    ...(ssnitTotal > 0
      ? [
          {
            accountCode: '2310',
            accountName: getLedgerLabel(db, run.businessId, '2310'),
            debit: 0,
            credit: ssnitTotal,
            memo: `SSNIT 18.5% payable [Emp 5.5%: ${empSsnit.toFixed(2)} + Er 13%: ${employerSsnit.toFixed(2)}] (${run.monthLabel})`,
          },
        ]
      : []),
    ...(otherDeductions > 0
      ? [
          {
            accountCode: '2400',
            accountName: getLedgerLabel(db, run.businessId, '2400'),
            debit: 0,
            credit: otherDeductions,
            memo: `Employee savings & loan deductions (${run.monthLabel})`,
          },
        ]
      : []),
  ];

  // Guarantee exact rounding balance on the largest credit line if off by <= 0.02
  const sumCr = round2(lines.reduce((s, l) => s + l.credit, 0));
  const diff = round2(totalDebit - sumCr);
  if (Math.abs(diff) > 0 && Math.abs(diff) <= 0.05 && lines.length > 1) {
    lines[1].credit = round2(lines[1].credit + diff);
  }

  const journal = buildJournalEntry(db, {
    businessId: run.businessId,
    entryDate: payDate,
    memo: `Payroll ${run.monthLabel} (${run.staffCount} staff · SSNIT 18.5%: ${ssnitTotal.toFixed(2)} · PAYE: ${paye.toFixed(2)})`,
    sourceType: 'payroll',
    sourceId: run.id,
    recordedBy,
    lines,
  });
  db.journalEntries.unshift(journal);
  applyLinesToLedgerBalances(db, run.businessId, lines);
  return journal;
}

export function registerPrintingAccountingRoutes(app: Express, deps: Deps) {
  const { requireAuth, assertBusinessAccess, getDb, saveDb, appendAudit } = deps;

  // 1. OVERVIEW & FULL RECONCILED REPORT (G'GAP Printing Press ONLY)
  app.get('/api/printing-accounting/overview', requireAuth, (req: AuthedRequest, res) => {
    const db = getDb();
    const user = req.authUser!;
    const businessId = String(req.query.businessId || '').trim();
    const biz = assertPrintingPressOnly(db, businessId, res);
    if (!biz) return;
    if (!assertBusinessAccess(db, user, businessId, res)) return;

    const effectivePerms = resolveRolePermissionsForBusiness(
      db.rolePermissions,
      db.businessRolePermissions,
      businessId
    );
    const hasFinancePerm =
      hasRolePermission(user.role, effectivePerms, 'finance') ||
      hasItemPermission(user.role, effectivePerms, '/accounting', 'finance');
    const canViewFull = FULL_ACCOUNTING_ROLES.has(user.role) || hasFinancePerm;
    const isCashierOnly = !canViewFull && CASHIER_ALLOWED_ROLES.has(user.role);
    if (!canViewFull && !isCashierOnly) {
      res.status(403).json({
        error: "You do not have permission to access G'GAP Printing Press accounting records.",
      });
      return;
    }

    const preset = String(req.query.preset || 'this_month') as AccountingDatePreset;
    const range = resolveAccountingDateRange(
      ['today', 'yesterday', 'this_week', 'this_month', 'this_quarter', 'this_year', 'custom'].includes(preset)
        ? preset
        : 'this_month',
      String(req.query.startDate || ''),
      String(req.query.endDate || '')
    );

    const byBiz = <T extends { businessId: string }>(arr: T[] | undefined) =>
      (arr || []).filter((x) => x.businessId === businessId);

    const moneyAccounts = byBiz(db.moneyAccounts);
    const safeMoneyAccounts = isCashierOnly
      ? moneyAccounts.map((a) => (a.kind === 'cash' ? a : { ...a, balance: 0 }))
      : moneyAccounts;

    const report = buildPrintingAccountingReport(
      {
        businessId,
        businessName: biz.tradingName || biz.name || "G'GAP Printing Press",
        currency: biz.currency || 'GHS',
        range,
        ledgerAccounts: byBiz(db.ledgerAccounts),
        moneyAccounts: safeMoneyAccounts,
        invoices: byBiz(db.invoices),
        payments: byBiz(db.payments),
        expenses: byBiz(db.expenses),
        suppliers: byBiz(db.suppliers),
        supplierPayments: byBiz(db.supplierPayments),
        supplierBills: byBiz(db.supplierBills),
        purchaseOrders: byBiz(db.purchaseOrders),
        payrollRuns: isCashierOnly ? [] : byBiz(db.payrollRuns),
        fixedAssets: isCashierOnly ? [] : byBiz(db.assets),
        businessLoans: isCashierOnly ? [] : byBiz(db.businessLoans),
        journalEntries: isCashierOnly ? [] : byBiz(db.journalEntries),
        accountTransfers: byBiz(db.accountTransfers),
        salaryReserveTransfers: isCashierOnly ? [] : byBiz(db.salaryReserveTransfers),
        fiscalPeriodClosings: byBiz(db.fiscalPeriodClosings),
        auditLogs: (db.auditLogs || []).slice(0, 120),
      },
      biz.salaryReserveBankAccountId
    );

    const accountingAuditLogs = (db.auditLogs || [])
      .filter((l) =>
        /account|journal|expense|supplier|bill|transfer|payroll|invoice|payment|receipt|revers|fiscal|close|ledger|asset/i.test(
          `${l.action} ${l.entity} ${l.detail}`
        )
      )
      .slice(0, 100);

    res.json({
      accessLevel: canViewFull ? 'full' : 'cashier',
      canApproveExpenses: APPROVER_ROLES.has(user.role),
      canManageAccounts: user.role === 'ceo' || user.role === 'accountant',
      canReverseEntries: APPROVER_ROLES.has(user.role) || user.role === 'accountant',
      report,
      ledgerAccounts: byBiz(db.ledgerAccounts).slice().sort((a, b) => a.code.localeCompare(b.code)),
      journalEntries: isCashierOnly ? [] : byBiz(db.journalEntries).slice(0, 250),
      accountTransfers: byBiz(db.accountTransfers).slice(0, 150),
      suppliers: byBiz(db.suppliers),
      payrollRuns: isCashierOnly ? [] : byBiz(db.payrollRuns),
      auditLogs: isCashierOnly ? [] : accountingAuditLogs,
    });
  });

  // 2. SEED FULL 50-ACCOUNT G'GAP PRINTING PRESS CHART OF ACCOUNTS
  app.post('/api/printing-accounting/accounts/seed', requireAuth, (req: AuthedRequest, res) => {
    const db = getDb();
    const user = req.authUser!;
    const businessId = String(req.body.businessId || '');
    const biz = assertPrintingPressOnly(db, businessId, res);
    if (!biz) return;
    if (!FULL_ACCOUNTING_ROLES.has(user.role)) {
      res.status(403).json({ error: 'Only CEO / Accountant can manage the Chart of Accounts.' });
      return;
    }

    const existingByCode = new Map(
      db.ledgerAccounts.filter((a) => a.businessId === businessId).map((a) => [a.code, a])
    );
    let addedCount = 0;
    let updatedCount = 0;

    for (const tpl of GGAP_PRINTING_COA_TEMPLATE) {
      const existing = existingByCode.get(tpl.code);
      if (!existing) {
        db.ledgerAccounts.push({
          id: `la-pp-${tpl.code}-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
          businessId,
          code: tpl.code,
          name: tpl.name,
          type: tpl.type,
          subtype: tpl.subtype,
          description: tpl.description,
          balance: 0,
          active: true,
          isSystem: true,
        });
        addedCount += 1;
      } else {
        if (!existing.subtype) existing.subtype = tpl.subtype;
        if (!existing.description) existing.description = tpl.description;
        if (existing.active === undefined) existing.active = true;
        updatedCount += 1;
      }
    }
    db.ledgerAccounts.sort((a, b) => a.code.localeCompare(b.code));
    appendAudit(
      db,
      user,
      'seeded printing press chart of accounts',
      biz.name,
      `${addedCount} added, ${updatedCount} enriched`
    );
    saveDb(db);
    res.json({ addedCount, updatedCount });
  });

  // 3. CREATE / EDIT / DEACTIVATE CHART OF ACCOUNTS
  app.post('/api/printing-accounting/accounts', requireAuth, (req: AuthedRequest, res) => {
    const db = getDb();
    const user = req.authUser!;
    const businessId = String(req.body.businessId || '');
    const biz = assertPrintingPressOnly(db, businessId, res);
    if (!biz) return;
    if (!FULL_ACCOUNTING_ROLES.has(user.role)) {
      res.status(403).json({ error: 'Only CEO / Accountant can create ledger accounts.' });
      return;
    }

    const code = String(req.body.code || '').trim();
    const name = String(req.body.name || '').trim();
    const type = String(req.body.type || '') as LedgerAccount['type'];
    const subtype = req.body.subtype as LedgerAccount['subtype'] | undefined;
    if (!code || !name || !['asset', 'liability', 'equity', 'income', 'expense'].includes(type)) {
      res.status(400).json({ error: 'Account code, name, and valid category are required.' });
      return;
    }
    if (db.ledgerAccounts.some((a) => a.businessId === businessId && a.code === code)) {
      res.status(409).json({ error: `Account code ${code} already exists.` });
      return;
    }

    const acc: LedgerAccount = {
      id: `la-pp-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      businessId,
      code,
      name,
      type,
      subtype,
      description: String(req.body.description || '').trim(),
      balance: round2(Number(req.body.balance || 0)),
      active: true,
      isSystem: false,
    };
    db.ledgerAccounts.push(acc);
    db.ledgerAccounts.sort((a, b) => a.code.localeCompare(b.code));
    appendAudit(db, user, 'created ledger account', `${code} ${name}`, `${type} · ${biz.name}`);
    saveDb(db);
    res.status(201).json(acc);
  });

  app.patch('/api/printing-accounting/accounts/:id', requireAuth, (req: AuthedRequest, res) => {
    const db = getDb();
    const user = req.authUser!;
    const acc = db.ledgerAccounts.find((a) => a.id === req.params.id);
    if (!acc) {
      res.status(404).json({ error: 'Ledger account not found.' });
      return;
    }
    if (!assertPrintingPressOnly(db, acc.businessId, res)) return;
    if (!FULL_ACCOUNTING_ROLES.has(user.role)) {
      res.status(403).json({ error: 'Only CEO / Accountant can modify ledger accounts.' });
      return;
    }

    if (req.body.name !== undefined && String(req.body.name).trim()) {
      acc.name = String(req.body.name).trim();
    }
    if (req.body.description !== undefined) {
      acc.description = String(req.body.description).trim();
    }
    if (req.body.subtype !== undefined) {
      acc.subtype = req.body.subtype as LedgerAccount['subtype'];
    }
    if (typeof req.body.active === 'boolean') {
      acc.active = req.body.active;
    }
    appendAudit(
      db,
      user,
      acc.active === false ? 'deactivated ledger account' : 'updated ledger account',
      `${acc.code} ${acc.name}`,
      acc.type
    );
    saveDb(db);
    res.json(acc);
  });

  // 4. DAILY EXPENSES WITH APPROVAL WORKFLOW & AUTHORIZED REVERSAL (NO DELETE!)
  app.post('/api/printing-accounting/expenses', requireAuth, (req: AuthedRequest, res) => {
    const db = getDb();
    const user = req.authUser!;
    const businessId = String(req.body.businessId || '');
    const biz = assertPrintingPressOnly(db, businessId, res);
    if (!biz) return;
    const effectivePerms = resolveRolePermissionsForBusiness(
      db.rolePermissions,
      db.businessRolePermissions,
      businessId
    );
    if (
      !CASHIER_ALLOWED_ROLES.has(user.role) &&
      !hasRolePermission(user.role, effectivePerms, 'finance') &&
      !hasItemPermission(user.role, effectivePerms, '/accounting/expenses', 'sales')
    ) {
      res.status(403).json({ error: 'You are not permitted to record expenses.' });
      return;
    }

    const amount = round2(Number(req.body.amount || 0));
    const description = String(req.body.description || '').trim();
    const date = String(req.body.date || new Date().toISOString().slice(0, 10)).slice(0, 10);
    if (!description || amount <= 0) {
      res.status(400).json({ error: 'Description and a positive amount are required.' });
      return;
    }
    if (isDateInClosedPeriod(db, businessId, date)) {
      res.status(409).json({ error: `Accounting period for ${date} is closed. Reopen or choose an open date.` });
      return;
    }

    const accountCode = inferPrintingExpenseCode({
      accountCode: String(req.body.accountCode || ''),
      category: String(req.body.category || ''),
      description,
      source: 'manual',
    });
    const paymentMethod = (req.body.paymentMethod || 'cash') as ExpenseRecord['paymentMethod'];
    const moneyAccountId = String(req.body.moneyAccountId || '').trim();
    const ma = moneyAccountId
      ? db.moneyAccounts.find((m) => m.id === moneyAccountId && m.businessId === businessId)
      : db.moneyAccounts.find((m) => m.businessId === businessId && (paymentMethod === 'bank_transfer' ? m.kind === 'bank' : paymentMethod === 'mobile_money' ? m.kind === 'momo' : m.kind === 'cash'));

    const canAutoApprove = APPROVER_ROLES.has(user.role);
    const approveImmediately = canAutoApprove && req.body.approveNow !== false;
    const nowIso = new Date().toISOString();

    const expense: ExpenseRecord = {
      id: `exp-pp-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      businessId,
      date,
      category: String(req.body.category || getLedgerLabel(db, businessId, accountCode)).trim(),
      description,
      amount,
      accountCode,
      moneyAccountId: ma?.id || '',
      vendor: String(req.body.vendor || '').trim(),
      paymentMethod,
      responsiblePerson: String(req.body.responsiblePerson || user.fullName).trim(),
      receiptUrl: req.body.receiptUrl ? String(req.body.receiptUrl) : undefined,
      receiptFileName: req.body.receiptFileName ? String(req.body.receiptFileName) : undefined,
      approvalStatus: approveImmediately ? 'approved' : 'pending',
      approvedBy: approveImmediately ? user.fullName : undefined,
      approvedAt: approveImmediately ? nowIso : undefined,
      reference: req.body.reference ? String(req.body.reference).trim() : undefined,
      recordedBy: user.fullName,
      source: 'manual',
      createdAt: nowIso,
    };

    db.expenses.unshift(expense);

    let journal: JournalEntry | undefined;
    if (approveImmediately) {
      if (ma) {
        ma.balance = Math.max(0, round2(ma.balance - amount));
      }
      const crCode = paymentMethod === 'credit' ? '2210' : getMoneyAccountLedgerCode(ma);
      journal = buildJournalEntry(db, {
        businessId,
        entryDate: date,
        memo: `Expense: ${description}${expense.vendor ? ` (${expense.vendor})` : ''}`,
        sourceType: 'expense',
        sourceId: expense.id,
        recordedBy: user.fullName,
        lines: [
          { accountCode, accountName: getLedgerLabel(db, businessId, accountCode), debit: amount, credit: 0 },
          { accountCode: crCode, accountName: getLedgerLabel(db, businessId, crCode), debit: 0, credit: amount },
        ],
      });
      db.journalEntries.unshift(journal);
      applyLinesToLedgerBalances(db, businessId, journal.lines!);
    }

    appendAudit(
      db,
      user,
      approveImmediately ? 'approved & posted expense' : 'submitted expense for approval',
      `GHS ${amount.toFixed(2)}`,
      `${description} (${biz.name})`
    );
    saveDb(db);
    res.status(201).json({ expense, journal });
  });

  app.post('/api/printing-accounting/expenses/:id/approve', requireAuth, (req: AuthedRequest, res) => {
    const db = getDb();
    const user = req.authUser!;
    const exp = db.expenses.find((e) => e.id === req.params.id);
    if (!exp) {
      res.status(404).json({ error: 'Expense not found.' });
      return;
    }
    if (!assertPrintingPressOnly(db, exp.businessId, res)) return;
    if (!APPROVER_ROLES.has(user.role)) {
      res.status(403).json({ error: 'Only the CEO / Business Manager can approve expenses.' });
      return;
    }
    if (exp.approvalStatus === 'approved') {
      res.status(409).json({ error: 'Expense is already approved.' });
      return;
    }
    if (exp.approvalStatus === 'reversed') {
      res.status(409).json({ error: 'Cannot approve a reversed expense.' });
      return;
    }
    if (isDateInClosedPeriod(db, exp.businessId, exp.date)) {
      res.status(409).json({ error: `Accounting period for ${exp.date} is closed.` });
      return;
    }

    exp.approvalStatus = 'approved';
    exp.approvedBy = user.fullName;
    exp.approvedAt = new Date().toISOString();

    const ma = db.moneyAccounts.find((m) => m.id === exp.moneyAccountId && m.businessId === exp.businessId);
    if (ma && exp.paymentMethod !== 'credit') {
      ma.balance = Math.max(0, round2(ma.balance - exp.amount));
    }
    const drCode = inferPrintingExpenseCode(exp);
    const crCode = exp.paymentMethod === 'credit' ? '2210' : getMoneyAccountLedgerCode(ma);
    const alreadyPosted = db.journalEntries.some(
      (j) => j.businessId === exp.businessId && j.sourceType === 'expense' && j.sourceId === exp.id && j.status !== 'reversed'
    );
    let journal: JournalEntry | undefined;
    if (!alreadyPosted) {
      journal = buildJournalEntry(db, {
        businessId: exp.businessId,
        entryDate: exp.date,
        memo: `Approved expense: ${exp.description}${exp.vendor ? ` (${exp.vendor})` : ''}`,
        sourceType: 'expense',
        sourceId: exp.id,
        recordedBy: user.fullName,
        lines: [
          { accountCode: drCode, accountName: getLedgerLabel(db, exp.businessId, drCode), debit: exp.amount, credit: 0 },
          { accountCode: crCode, accountName: getLedgerLabel(db, exp.businessId, crCode), debit: 0, credit: exp.amount },
        ],
      });
      db.journalEntries.unshift(journal);
      applyLinesToLedgerBalances(db, exp.businessId, journal.lines!);
    }

    appendAudit(db, user, 'approved expense', `GHS ${exp.amount.toFixed(2)}`, exp.description);
    saveDb(db);
    res.json({ expense: exp, journal });
  });

  app.post('/api/printing-accounting/expenses/:id/reject', requireAuth, (req: AuthedRequest, res) => {
    const db = getDb();
    const user = req.authUser!;
    const exp = db.expenses.find((e) => e.id === req.params.id);
    if (!exp) {
      res.status(404).json({ error: 'Expense not found.' });
      return;
    }
    if (!assertPrintingPressOnly(db, exp.businessId, res)) return;
    if (!APPROVER_ROLES.has(user.role)) {
      res.status(403).json({ error: 'Only the CEO / Business Manager can reject expenses.' });
      return;
    }
    if (exp.approvalStatus === 'approved') {
      res.status(409).json({ error: 'Approved expenses cannot be rejected — use Reverse instead.' });
      return;
    }
    exp.approvalStatus = 'rejected';
    exp.rejectedBy = user.fullName;
    exp.rejectedAt = new Date().toISOString();
    exp.rejectionReason = String(req.body.reason || 'Rejected during review').trim();
    appendAudit(db, user, 'rejected expense', `GHS ${exp.amount.toFixed(2)}`, `${exp.description} — ${exp.rejectionReason}`);
    saveDb(db);
    res.json({ expense: exp });
  });

  app.post('/api/printing-accounting/expenses/:id/reverse', requireAuth, (req: AuthedRequest, res) => {
    const db = getDb();
    const user = req.authUser!;
    const exp = db.expenses.find((e) => e.id === req.params.id);
    if (!exp) {
      res.status(404).json({ error: 'Expense not found.' });
      return;
    }
    if (!assertPrintingPressOnly(db, exp.businessId, res)) return;
    if (!APPROVER_ROLES.has(user.role) && user.role !== 'accountant') {
      res.status(403).json({ error: 'Only CEO / Accountant can reverse posted expenses.' });
      return;
    }
    if (exp.approvalStatus === 'reversed') {
      res.status(409).json({ error: 'Expense has already been reversed.' });
      return;
    }
    const reason = String(req.body.reason || '').trim();
    if (!reason) {
      res.status(400).json({ error: 'A reversal reason is required for the audit trail.' });
      return;
    }

    const ma = db.moneyAccounts.find((m) => m.id === exp.moneyAccountId && m.businessId === exp.businessId);
    if (ma && exp.approvalStatus !== 'pending' && exp.approvalStatus !== 'rejected' && exp.paymentMethod !== 'credit') {
      ma.balance = round2(ma.balance + exp.amount);
    }

    const origJournal = db.journalEntries.find(
      (j) => j.businessId === exp.businessId && j.sourceType === 'expense' && j.sourceId === exp.id && j.status !== 'reversed'
    );
    let reversalJournal: JournalEntry | undefined;
    if (origJournal) {
      const origLines = normalizeJournalLines(origJournal);
      const revLines = origLines.map((l) => ({
        accountCode: l.accountCode,
        accountName: l.accountName,
        debit: l.credit,
        credit: l.debit,
        memo: `Reversal of ${origJournal.entryNo}: ${reason}`,
      }));
      reversalJournal = buildJournalEntry(db, {
        businessId: exp.businessId,
        entryDate: new Date().toISOString().slice(0, 10),
        memo: `REVERSAL — ${exp.description} (${reason})`,
        sourceType: 'reversal',
        sourceId: origJournal.id,
        reversalOfId: origJournal.id,
        recordedBy: user.fullName,
        lines: revLines,
      });
      origJournal.status = 'reversed';
      origJournal.reversedById = reversalJournal.id;
      origJournal.reversedAt = new Date().toISOString();
      origJournal.reversedBy = user.fullName;
      origJournal.reversalReason = reason;
      db.journalEntries.unshift(reversalJournal);
      applyLinesToLedgerBalances(db, exp.businessId, revLines);
    }

    exp.approvalStatus = 'reversed';
    exp.reversedAt = new Date().toISOString();
    exp.reversedBy = user.fullName;
    exp.reversalReason = reason;
    exp.reversalJournalId = reversalJournal?.id;

    appendAudit(db, user, 'reversed expense', `GHS ${exp.amount.toFixed(2)}`, `${exp.description} — Reason: ${reason}`);
    saveDb(db);
    res.json({ expense: exp, reversalJournal });
  });

  // 5. ACCOUNTS PAYABLE — SUPPLIER CREDIT BILLS & PARTIAL PAYMENTS
  app.post('/api/printing-accounting/supplier-bills', requireAuth, (req: AuthedRequest, res) => {
    const db = getDb();
    const user = req.authUser!;
    const businessId = String(req.body.businessId || '');
    const biz = assertPrintingPressOnly(db, businessId, res);
    if (!biz) return;
    if (!FULL_ACCOUNTING_ROLES.has(user.role)) {
      res.status(403).json({ error: 'Only CEO / Accountant can record supplier credit bills.' });
      return;
    }

    const totalAmount = round2(Number(req.body.totalAmount || 0));
    const supplierName = String(req.body.supplierName || '').trim();
    const description = String(req.body.description || '').trim();
    const billDate = String(req.body.billDate || new Date().toISOString().slice(0, 10)).slice(0, 10);
    const dueDate = String(req.body.dueDate || billDate).slice(0, 10);
    if (!supplierName || !description || totalAmount <= 0) {
      res.status(400).json({ error: 'Supplier name, description, and a positive total amount are required.' });
      return;
    }
    if (isDateInClosedPeriod(db, businessId, billDate)) {
      res.status(409).json({ error: `Accounting period for ${billDate} is closed.` });
      return;
    }

    const accountCode = String(req.body.accountCode || '5070').trim();
    const billId = `sb-pp-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`;
    const invoiceNumber =
      String(req.body.invoiceNumber || '').trim() ||
      `SUP-INV-${String((db.supplierBills || []).length + 1).padStart(4, '0')}`;

    const journal = buildJournalEntry(db, {
      businessId,
      entryDate: billDate,
      memo: `Credit purchase from ${supplierName}: ${description} (${invoiceNumber})`,
      sourceType: 'supplier_bill',
      sourceId: billId,
      recordedBy: user.fullName,
      lines: [
        { accountCode, accountName: getLedgerLabel(db, businessId, accountCode), debit: totalAmount, credit: 0 },
        { accountCode: '2000', accountName: getLedgerLabel(db, businessId, '2000'), debit: 0, credit: totalAmount },
      ],
    });

    const bill: SupplierBill = {
      id: billId,
      businessId,
      supplierId: req.body.supplierId ? String(req.body.supplierId) : undefined,
      supplierName,
      invoiceNumber,
      description,
      accountCode,
      billDate,
      dueDate,
      totalAmount,
      paidAmount: 0,
      status: 'unpaid',
      payments: [],
      notes: req.body.notes ? String(req.body.notes).trim() : undefined,
      recordedBy: user.fullName,
      journalEntryId: journal.id,
      createdAt: new Date().toISOString(),
    };

    if (!Array.isArray(db.supplierBills)) db.supplierBills = [];
    db.supplierBills.unshift(bill);
    db.journalEntries.unshift(journal);
    applyLinesToLedgerBalances(db, businessId, journal.lines!);

    appendAudit(
      db,
      user,
      'recorded supplier credit bill',
      invoiceNumber,
      `${supplierName} — GHS ${totalAmount.toFixed(2)}`
    );
    saveDb(db);
    res.status(201).json({ bill, journal });
  });

  app.post('/api/printing-accounting/supplier-bills/:id/pay', requireAuth, (req: AuthedRequest, res) => {
    const db = getDb();
    const user = req.authUser!;
    if (!Array.isArray(db.supplierBills)) db.supplierBills = [];
    const bill = db.supplierBills.find((b) => b.id === req.params.id);
    if (!bill) {
      res.status(404).json({ error: 'Supplier bill not found.' });
      return;
    }
    if (!assertPrintingPressOnly(db, bill.businessId, res)) return;
    if (!FULL_ACCOUNTING_ROLES.has(user.role)) {
      res.status(403).json({ error: 'Only CEO / Accountant can pay supplier bills.' });
      return;
    }
    if (bill.status === 'reversed') {
      res.status(409).json({ error: 'Cannot pay a reversed bill.' });
      return;
    }

    const remaining = round2(Math.max(0, bill.totalAmount - bill.paidAmount));
    const amount = round2(Number(req.body.amount || 0));
    if (amount <= 0 || amount > remaining + 0.01) {
      res.status(400).json({ error: `Payment amount must be between 0.01 and ${remaining.toFixed(2)}.` });
      return;
    }

    const paymentDate = String(req.body.paymentDate || new Date().toISOString().slice(0, 10)).slice(0, 10);
    if (isDateInClosedPeriod(db, bill.businessId, paymentDate)) {
      res.status(409).json({ error: `Accounting period for ${paymentDate} is closed.` });
      return;
    }

    const ma = db.moneyAccounts.find(
      (m) => m.id === req.body.moneyAccountId && m.businessId === bill.businessId
    );
    if (!ma) {
      res.status(400).json({ error: 'Select a valid G’GAP Printing Press payment account.' });
      return;
    }
    if (ma.balance < amount) {
      res.status(400).json({
        error: `Insufficient balance in ${ma.name} (available: GHS ${ma.balance.toFixed(2)}).`,
      });
      return;
    }

    ma.balance = round2(ma.balance - amount);
    const crCode = getMoneyAccountLedgerCode(ma);
    const payId = `sbp-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`;

    const journal = buildJournalEntry(db, {
      businessId: bill.businessId,
      entryDate: paymentDate,
      memo: `Supplier bill payment: ${bill.supplierName} (${bill.invoiceNumber})`,
      sourceType: 'supplier_bill_payment',
      sourceId: payId,
      recordedBy: user.fullName,
      lines: [
        { accountCode: '2000', accountName: getLedgerLabel(db, bill.businessId, '2000'), debit: amount, credit: 0 },
        { accountCode: crCode, accountName: getLedgerLabel(db, bill.businessId, crCode), debit: 0, credit: amount },
      ],
    });
    db.journalEntries.unshift(journal);
    applyLinesToLedgerBalances(db, bill.businessId, journal.lines!);

    bill.payments.push({
      id: payId,
      amount,
      paymentDate,
      moneyAccountId: ma.id,
      moneyAccountName: ma.name,
      method: ma.kind === 'bank' ? 'bank_transfer' : ma.kind === 'momo' ? 'mobile_money' : 'cash',
      reference: req.body.reference ? String(req.body.reference).trim() : undefined,
      notes: req.body.notes ? String(req.body.notes).trim() : undefined,
      recordedBy: user.fullName,
      journalEntryId: journal.id,
      createdAt: new Date().toISOString(),
    });
    bill.paidAmount = round2(bill.paidAmount + amount);
    bill.status = bill.paidAmount >= bill.totalAmount - 0.01 ? 'paid' : 'partial';

    appendAudit(
      db,
      user,
      'paid supplier credit bill',
      bill.invoiceNumber,
      `${bill.supplierName} — GHS ${amount.toFixed(2)} from ${ma.name}`
    );
    saveDb(db);
    res.json({ bill, journal });
  });

  // 6. INTERNAL CASH, BANK & MOMO TRANSFERS (NEVER REVENUE OR EXPENSE!)
  app.post('/api/printing-accounting/transfers', requireAuth, (req: AuthedRequest, res) => {
    const db = getDb();
    const user = req.authUser!;
    const businessId = String(req.body.businessId || '');
    const biz = assertPrintingPressOnly(db, businessId, res);
    if (!biz) return;
    if (!FULL_ACCOUNTING_ROLES.has(user.role)) {
      res.status(403).json({ error: 'Only CEO / Accountant can record account transfers or capital entries.' });
      return;
    }

    const kind = String(req.body.kind || 'transfer') as AccountTransfer['kind'];
    const amount = round2(Number(req.body.amount || 0));
    const transferDate = String(req.body.transferDate || new Date().toISOString().slice(0, 10)).slice(0, 10);
    const description = String(req.body.description || '').trim() || `Treasury ${kind.replace(/_/g, ' ')}`;
    if (amount <= 0) {
      res.status(400).json({ error: 'Amount must be greater than zero.' });
      return;
    }
    if (isDateInClosedPeriod(db, businessId, transferDate)) {
      res.status(409).json({ error: `Accounting period for ${transferDate} is closed.` });
      return;
    }

    const fromAcc = req.body.fromAccountId
      ? db.moneyAccounts.find((m) => m.id === req.body.fromAccountId && m.businessId === businessId)
      : undefined;
    const toAcc = req.body.toAccountId
      ? db.moneyAccounts.find((m) => m.id === req.body.toAccountId && m.businessId === businessId)
      : undefined;

    let lines: JournalLine[] = [];
    if (kind === 'transfer' || kind === 'deposit' || kind === 'withdrawal') {
      if (!fromAcc || !toAcc || fromAcc.id === toAcc.id) {
        res.status(400).json({ error: 'Select two different Printing Press accounts for the transfer.' });
        return;
      }
      if (fromAcc.balance < amount) {
        res.status(400).json({ error: `Insufficient balance in ${fromAcc.name}.` });
        return;
      }
      fromAcc.balance = round2(fromAcc.balance - amount);
      toAcc.balance = round2(toAcc.balance + amount);
      const drCode = getMoneyAccountLedgerCode(toAcc);
      const crCode = getMoneyAccountLedgerCode(fromAcc);
      lines = [
        { accountCode: drCode, accountName: getLedgerLabel(db, businessId, drCode), debit: amount, credit: 0 },
        { accountCode: crCode, accountName: getLedgerLabel(db, businessId, crCode), debit: 0, credit: amount },
      ];
    } else if (kind === 'capital_injection') {
      if (!toAcc) {
        res.status(400).json({ error: 'Select the receiving account for owner capital.' });
        return;
      }
      toAcc.balance = round2(toAcc.balance + amount);
      const drCode = getMoneyAccountLedgerCode(toAcc);
      lines = [
        { accountCode: drCode, accountName: getLedgerLabel(db, businessId, drCode), debit: amount, credit: 0 },
        { accountCode: '3010', accountName: getLedgerLabel(db, businessId, '3010'), debit: 0, credit: amount },
      ];
    } else if (kind === 'owner_drawings') {
      if (!fromAcc) {
        res.status(400).json({ error: 'Select the source account for owner drawings.' });
        return;
      }
      if (fromAcc.balance < amount) {
        res.status(400).json({ error: `Insufficient balance in ${fromAcc.name}.` });
        return;
      }
      fromAcc.balance = round2(fromAcc.balance - amount);
      const crCode = getMoneyAccountLedgerCode(fromAcc);
      lines = [
        { accountCode: '3200', accountName: getLedgerLabel(db, businessId, '3200'), debit: amount, credit: 0 },
        { accountCode: crCode, accountName: getLedgerLabel(db, businessId, crCode), debit: 0, credit: amount },
      ];
    } else {
      res.status(400).json({ error: 'Invalid transfer type.' });
      return;
    }

    if (!Array.isArray(db.accountTransfers)) db.accountTransfers = [];
    const trId = `atr-pp-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`;
    const transferNo = `PP-TR-${transferDate.slice(0, 4)}-${String(db.accountTransfers.length + 1).padStart(4, '0')}`;
    const journal = buildJournalEntry(db, {
      businessId,
      entryDate: transferDate,
      memo: `${transferNo}: ${description}`,
      sourceType: 'transfer',
      sourceId: trId,
      recordedBy: user.fullName,
      lines,
    });
    const transfer: AccountTransfer = {
      id: trId,
      businessId,
      transferNo,
      transferDate,
      kind,
      fromAccountId: fromAcc?.id,
      fromAccountName: fromAcc?.name,
      toAccountId: toAcc?.id,
      toAccountName: toAcc?.name,
      amount,
      reference: req.body.reference ? String(req.body.reference).trim() : undefined,
      description,
      recordedBy: user.fullName,
      journalEntryId: journal.id,
      status: 'posted',
      createdAt: new Date().toISOString(),
    };

    db.accountTransfers.unshift(transfer);
    db.journalEntries.unshift(journal);
    applyLinesToLedgerBalances(db, businessId, lines);
    appendAudit(db, user, `recorded ${kind.replace(/_/g, ' ')}`, transferNo, `GHS ${amount.toFixed(2)} — ${description}`);
    saveDb(db);
    res.status(201).json({ transfer, journal });
  });

  // 7. BALANCED DOUBLE-ENTRY JOURNAL ENTRY (REJECTS UNBALANCED!) & REVERSAL (NO DELETE!)
  app.post('/api/printing-accounting/journal-entries', requireAuth, (req: AuthedRequest, res) => {
    const db = getDb();
    const user = req.authUser!;
    const businessId = String(req.body.businessId || '');
    const biz = assertPrintingPressOnly(db, businessId, res);
    if (!biz) return;
    if (!FULL_ACCOUNTING_ROLES.has(user.role)) {
      res.status(403).json({ error: 'Only CEO / Accountant can post journal vouchers.' });
      return;
    }

    const entryDate = String(req.body.entryDate || new Date().toISOString().slice(0, 10)).slice(0, 10);
    const memo = String(req.body.memo || '').trim();
    if (!memo) {
      res.status(400).json({ error: 'Enter a memo / description for the journal voucher.' });
      return;
    }
    if (isDateInClosedPeriod(db, businessId, entryDate)) {
      res.status(409).json({ error: `Accounting period for ${entryDate} is closed.` });
      return;
    }

    const rawLines = Array.isArray(req.body.lines) ? (req.body.lines as JournalLine[]) : [];
    if (rawLines.length < 2) {
      res.status(400).json({ error: 'A double-entry journal requires at least two lines (debit & credit).' });
      return;
    }
    if (!isJournalBalanced(rawLines)) {
      res.status(400).json({ error: 'Unbalanced entry rejected: Total Debits must equal Total Credits.' });
      return;
    }

    try {
      const entry = buildJournalEntry(db, {
        businessId,
        entryDate,
        memo,
        sourceType: 'manual',
        recordedBy: user.fullName,
        lines: rawLines,
      });
      db.journalEntries.unshift(entry);
      applyLinesToLedgerBalances(db, businessId, entry.lines!);
      appendAudit(db, user, 'posted double-entry journal', entry.entryNo, `GHS ${entry.amount.toFixed(2)} — ${memo}`);
      saveDb(db);
      res.status(201).json(entry);
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  app.post('/api/printing-accounting/journal-entries/:id/reverse', requireAuth, (req: AuthedRequest, res) => {
    const db = getDb();
    const user = req.authUser!;
    const orig = db.journalEntries.find((j) => j.id === req.params.id);
    if (!orig) {
      res.status(404).json({ error: 'Journal entry not found.' });
      return;
    }
    if (!assertPrintingPressOnly(db, orig.businessId, res)) return;
    if (!APPROVER_ROLES.has(user.role) && user.role !== 'accountant') {
      res.status(403).json({ error: 'Only CEO / Accountant can reverse posted journal entries.' });
      return;
    }
    if (orig.status === 'reversed') {
      res.status(409).json({ error: 'This journal entry is already reversed.' });
      return;
    }
    const reason = String(req.body.reason || '').trim();
    if (!reason) {
      res.status(400).json({ error: 'A reversal reason is required.' });
      return;
    }

    const origLines = normalizeJournalLines(orig);
    const revLines = origLines.map((l) => ({
      accountCode: l.accountCode,
      accountName: l.accountName,
      debit: l.credit,
      credit: l.debit,
      memo: `Reversal of ${orig.entryNo}: ${reason}`,
    }));
    const rev = buildJournalEntry(db, {
      businessId: orig.businessId,
      entryDate: new Date().toISOString().slice(0, 10),
      memo: `REVERSAL of ${orig.entryNo}: ${reason}`,
      sourceType: 'reversal',
      sourceId: orig.id,
      reversalOfId: orig.id,
      recordedBy: user.fullName,
      lines: revLines,
    });
    orig.status = 'reversed';
    orig.reversedById = rev.id;
    orig.reversedAt = new Date().toISOString();
    orig.reversedBy = user.fullName;
    orig.reversalReason = reason;
    db.journalEntries.unshift(rev);
    applyLinesToLedgerBalances(db, orig.businessId, revLines);

    appendAudit(db, user, 'reversed journal entry', orig.entryNo, `By ${rev.entryNo} — ${reason}`);
    saveDb(db);
    res.json({ original: orig, reversal: rev });
  });

  // 8. POST A SPECIFIC PAYROLL RUN TO DOUBLE-ENTRY ACCOUNTING (IDEMPOTENT)
  app.post('/api/printing-accounting/payroll/:id/post', requireAuth, (req: AuthedRequest, res) => {
    const db = getDb();
    const user = req.authUser!;
    const run = db.payrollRuns.find((r) => r.id === req.params.id);
    if (!run) {
      res.status(404).json({ error: 'Payroll run not found.' });
      return;
    }
    if (!assertPrintingPressOnly(db, run.businessId, res)) return;
    if (!FULL_ACCOUNTING_ROLES.has(user.role)) {
      res.status(403).json({ error: 'Only CEO / Accountant can post payroll entries.' });
      return;
    }
    if (run.status === 'draft') {
      res.status(400).json({ error: 'Approve the payroll run before posting to accounting.' });
      return;
    }
    const already = db.journalEntries.some(
      (j) => j.businessId === run.businessId && j.sourceType === 'payroll' && j.sourceId === run.id && j.status !== 'reversed'
    );
    if (already) {
      res.status(409).json({ error: 'This payroll run has already been posted to the accounting journal.' });
      return;
    }

    const journal = postPrintingPayrollJournalIfNeeded(db, run, user.fullName);
    if (!journal) {
      res.status(409).json({ error: 'This payroll run has already been posted to the accounting journal.' });
      return;
    }
    appendAudit(
      db,
      user,
      'posted payroll journal',
      run.monthLabel,
      `GHS ${round2(run.totalGross + run.totalSsnitEmployer).toFixed(2)} (incl. SSNIT 18.5% GHS ${round2(run.totalSsnitEmployee + run.totalSsnitEmployer).toFixed(2)}) — ${journal.entryNo}`
    );
    saveDb(db);
    res.status(201).json({ journal });
  });

  // 9. ONE-CLICK IDEMPOTENT SYNC-POST (NO DUPLICATES!)
  app.post('/api/printing-accounting/sync-post', requireAuth, (req: AuthedRequest, res) => {
    const db = getDb();
    const user = req.authUser!;
    const businessId = String(req.body.businessId || '');
    const biz = assertPrintingPressOnly(db, businessId, res);
    if (!biz) return;
    if (!FULL_ACCOUNTING_ROLES.has(user.role)) {
      res.status(403).json({ error: 'Only CEO / Accountant can run accounting sync-posting.' });
      return;
    }

    const postedKeys = new Set(
      db.journalEntries
        .filter((j) => j.businessId === businessId && j.sourceType && j.sourceId && j.status !== 'reversed')
        .map((j) => `${j.sourceType}:${j.sourceId}`)
    );
    const created: JournalEntry[] = [];

    // Invoices (Sales on account / Debit AR, Credit Printing Service Revenue)
    for (const inv of db.invoices.filter((i) => i.businessId === businessId && i.status !== 'draft' && i.status !== 'written_off' && i.total > 0)) {
      if (postedKeys.has(`invoice:${inv.id}`)) continue;
      const revCode = inferPrintingRevenueCode(inv);
      const amt = round2(inv.total);
      const je = buildJournalEntry(db, {
        businessId,
        entryDate: inv.issueDate,
        memo: `Invoice ${inv.invoiceNumber} — ${inv.customerName}`,
        sourceType: 'invoice',
        sourceId: inv.id,
        recordedBy: user.fullName,
        lines: [
          { accountCode: '1100', accountName: getLedgerLabel(db, businessId, '1100'), debit: amt, credit: 0 },
          { accountCode: revCode, accountName: getLedgerLabel(db, businessId, revCode), debit: 0, credit: amt },
        ],
      });
      db.journalEntries.unshift(je);
      applyLinesToLedgerBalances(db, businessId, je.lines!);
      created.push(je);
      postedKeys.add(`invoice:${inv.id}`);
    }

    // Payments (Debit Cash/Bank/MoMo, Credit AR)
    for (const pay of db.payments.filter((p) => p.businessId === businessId && p.amount > 0)) {
      if (postedKeys.has(`payment:${pay.id}`)) continue;
      const ma = db.moneyAccounts.find((m) => m.id === pay.moneyAccountId && m.businessId === businessId);
      const drCode = ma
        ? getMoneyAccountLedgerCode(ma)
        : pay.method === 'bank_transfer'
        ? '1010'
        : pay.method === 'mobile_money'
        ? '1020'
        : '1000';
      const amt = round2(pay.amount);
      const je = buildJournalEntry(db, {
        businessId,
        entryDate: pay.paymentDate,
        memo: `Receipt ${pay.receiptNumber} (${pay.invoiceNumber}) — ${pay.customerName}`,
        sourceType: 'payment',
        sourceId: pay.id,
        recordedBy: user.fullName,
        lines: [
          { accountCode: drCode, accountName: getLedgerLabel(db, businessId, drCode), debit: amt, credit: 0 },
          { accountCode: '1100', accountName: getLedgerLabel(db, businessId, '1100'), debit: 0, credit: amt },
        ],
      });
      db.journalEntries.unshift(je);
      applyLinesToLedgerBalances(db, businessId, je.lines!);
      created.push(je);
      postedKeys.add(`payment:${pay.id}`);
    }

    // Approved expenses (Debit Expense/COS, Credit Cash/Bank/MoMo)
    for (const exp of db.expenses.filter(
      (e) =>
        e.businessId === businessId &&
        e.amount > 0 &&
        e.approvalStatus !== 'pending' &&
        e.approvalStatus !== 'rejected' &&
        e.approvalStatus !== 'reversed' &&
        e.source !== 'supplier_bill_payment'
    )) {
      if (postedKeys.has(`expense:${exp.id}`)) continue;
      // Remittances settle liability accounts (2310 SSNIT / 2300 PAYE), never operating expense 6010
      const drCode =
        exp.source === 'ssnit_payment'
          ? '2310'
          : exp.source === 'paye_payment'
          ? '2300'
          : inferPrintingExpenseCode(exp);
      const ma = db.moneyAccounts.find((m) => m.id === exp.moneyAccountId && m.businessId === businessId);
      const crCode = exp.paymentMethod === 'credit' ? '2210' : getMoneyAccountLedgerCode(ma);
      const amt = round2(exp.amount);
      const je = buildJournalEntry(db, {
        businessId,
        entryDate: exp.date,
        memo: `${exp.source === 'ssnit_payment' ? 'SSNIT Remittance' : exp.source === 'paye_payment' ? 'PAYE Remittance' : 'Expense'}: ${exp.description}${exp.vendor ? ` (${exp.vendor})` : ''}`,
        sourceType: 'expense',
        sourceId: exp.id,
        recordedBy: user.fullName,
        lines: [
          { accountCode: drCode, accountName: getLedgerLabel(db, businessId, drCode), debit: amt, credit: 0 },
          { accountCode: crCode, accountName: getLedgerLabel(db, businessId, crCode), debit: 0, credit: amt },
        ],
      });
      db.journalEntries.unshift(je);
      applyLinesToLedgerBalances(db, businessId, je.lines!);
      created.push(je);
      postedKeys.add(`expense:${exp.id}`);
    }

    // Approved / paid payroll runs (split PAYE 2300 + SSNIT 18.5% 2310)
    for (const run of db.payrollRuns.filter((r) => r.businessId === businessId && r.status !== 'draft' && r.totalGross > 0)) {
      if (postedKeys.has(`payroll:${run.id}`)) continue;
      const je = postPrintingPayrollJournalIfNeeded(db, run, user.fullName);
      if (je) {
        created.push(je);
        postedKeys.add(`payroll:${run.id}`);
      }
    }

    if (created.length > 0) {
      appendAudit(
        db,
        user,
        'synced printing press journals',
        `${created.length} entries posted`,
        biz.name
      );
      saveDb(db);
    }

    res.json({ createdCount: created.length });
  });
}
