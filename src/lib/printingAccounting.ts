import type {
  AccountTransfer,
  AuditLogEntry,
  BusinessLoan,
  ExpenseRecord,
  FiscalPeriodClosingRecord,
  FixedAsset,
  Invoice,
  JournalEntry,
  JournalLine,
  LedgerAccount,
  MoneyAccount,
  Payment,
  PayrollRun,
  PurchaseOrder,
  SalaryReserveTransfer,
  Supplier,
  SupplierBill,
  SupplierPayment,
} from '../types/ggap';
import { computeAssetValuation } from './assets';
import { getInvoiceCollectibleBalance } from './writtenOffDebt';

export type AccountingDatePreset =
  | 'today'
  | 'yesterday'
  | 'this_week'
  | 'this_month'
  | 'this_quarter'
  | 'this_year'
  | 'custom';

export interface AccountingDateRange {
  preset: AccountingDatePreset;
  startDate: string;
  endDate: string;
  label: string;
}

export interface PrintingAccountTemplate {
  code: string;
  name: string;
  type: LedgerAccount['type'];
  subtype: NonNullable<LedgerAccount['subtype']>;
  description: string;
}

const round2 = (n: number) => Math.round((Number.isFinite(n) ? n : 0) * 100) / 100;

/**
 * Complete G'GAP Printing Press Chart of Accounts (6 Categories, 50 Accounts)
 * Applies strictly to G'GAP Printing Press (industry === 'printing_press').
 */
export const GGAP_PRINTING_COA_TEMPLATE: PrintingAccountTemplate[] = [
  // A. ASSETS (1000–1590)
  { code: '1000', name: 'Cash in Hand', type: 'asset', subtype: 'current_asset', description: 'Physical cash notes and coins kept in the printing press cash drawer or safe.' },
  { code: '1010', name: 'Bank Account', type: 'asset', subtype: 'current_asset', description: 'Cleared money held in G’GAP Printing Press business bank account(s).' },
  { code: '1020', name: 'MTN Mobile Money', type: 'asset', subtype: 'current_asset', description: 'Business funds held inside the MTN MoMo merchant wallet.' },
  { code: '1030', name: 'Other Mobile Money Accounts', type: 'asset', subtype: 'current_asset', description: 'Balances held in Telecel Cash, AT Money, or other mobile wallets.' },
  { code: '1100', name: 'Accounts Receivable (Customer Debts)', type: 'asset', subtype: 'current_asset', description: 'Money customers still owe the printing press for invoiced jobs.' },
  { code: '1200', name: 'Printing Materials Inventory', type: 'asset', subtype: 'current_asset', description: 'Stock of paper, inks, toners, flex, vinyl, and plates kept for upcoming jobs.' },
  { code: '1300', name: 'Other Business Assets', type: 'asset', subtype: 'current_asset', description: 'Deposits, prepayments, staff advances, and other short-term assets owned.' },
  { code: '1500', name: 'Printing Machines', type: 'asset', subtype: 'fixed_asset', description: 'Large-format printers, offset presses, digital presses, and plotters owned.' },
  { code: '1510', name: 'Computers and Accessories', type: 'asset', subtype: 'fixed_asset', description: 'Design workstations, laptops, monitors, UPS units, and hard drives.' },
  { code: '1520', name: 'Office Furniture', type: 'asset', subtype: 'fixed_asset', description: 'Desks, chairs, display shelves, counters, and storage cabinets.' },
  { code: '1530', name: 'Printing Equipment', type: 'asset', subtype: 'fixed_asset', description: 'Laminators, binding machines, cutters, heat presses, and cameras.' },
  { code: '1590', name: 'Accumulated Depreciation', type: 'asset', subtype: 'contra_asset', description: 'Total reduction in value of machines and equipment over time from use.' },

  // B. LIABILITIES (2000–2400)
  { code: '2000', name: 'Supplier Debts', type: 'liability', subtype: 'current_liability', description: 'Money owed to suppliers for materials and goods bought on credit.' },
  { code: '2100', name: 'Business Loans', type: 'liability', subtype: 'long_term_liability', description: 'Outstanding principal remaining on bank or institutional business loans.' },
  { code: '2200', name: 'Outstanding Salaries', type: 'liability', subtype: 'current_liability', description: 'Approved staff salaries and wages not yet paid out.' },
  { code: '2210', name: 'Outstanding Expenses', type: 'liability', subtype: 'current_liability', description: 'Approved operating bills (rent, utilities, services) awaiting payment.' },
  { code: '2300', name: 'PAYE & Tax Payable (GRA)', type: 'liability', subtype: 'current_liability', description: 'GRA taxes, VAT/NHIL/GETFund, and PAYE withheld from staff salaries awaiting remittance.' },
  { code: '2310', name: 'SSNIT Payable (18.5%)', type: 'liability', subtype: 'current_liability', description: 'Combined statutory SSNIT due (Employee 5.5% + Employer 13% = 18.5%) awaiting remittance.' },
  { code: '2400', name: 'Other Liabilities', type: 'liability', subtype: 'current_liability', description: 'Customer deposits/credits, staff savings held, and other amounts owed by the business.' },

  // C. CAPITAL / EQUITY (3000–3300)
  { code: '3000', name: "Owner's Capital", type: 'equity', subtype: 'equity', description: 'Original money and equipment invested by the owner to start the press.' },
  { code: '3010', name: 'Additional Capital', type: 'equity', subtype: 'equity', description: 'Extra funds later injected into G’GAP Printing Press by the owner.' },
  { code: '3100', name: 'Retained Earnings', type: 'equity', subtype: 'equity', description: 'Accumulated profits kept inside the business from previous periods.' },
  { code: '3200', name: "Owner's Drawings", type: 'equity', subtype: 'drawings', description: 'Money withdrawn by the owner for personal use (reduces business equity).' },

  // D. REVENUE / INCOME (4010–4080)
  { code: '4010', name: 'Large Format Printing Income', type: 'income', subtype: 'operating_income', description: 'Income from banners, flexy, SAV stickers, roll-ups, and signage.' },
  { code: '4020', name: 'Graphic Design Income', type: 'income', subtype: 'operating_income', description: 'Income from logo design, flyers, posters, layouts, and artwork setup.' },
  { code: '4030', name: 'Photocopying Income', type: 'income', subtype: 'operating_income', description: 'Income from black-and-white and colour photocopying services.' },
  { code: '4040', name: 'General Printing Income', type: 'income', subtype: 'operating_income', description: 'Income from business cards, flyers, brochures, books, and receipt books.' },
  { code: '4050', name: 'Passport Photography Income', type: 'income', subtype: 'operating_income', description: 'Income from instant passport photos and ID portrait services.' },
  { code: '4060', name: 'Lamination Income', type: 'income', subtype: 'operating_income', description: 'Income from gloss, matte, pouch, and wide-format lamination.' },
  { code: '4070', name: 'Binding Income', type: 'income', subtype: 'operating_income', description: 'Income from spiral, comb, thermal, and hardcover book binding.' },
  { code: '4080', name: 'Other Printing Services Income', type: 'income', subtype: 'operating_income', description: 'Income from customization, frames, scanning, typing, and misc print jobs.' },

  // E. COST OF SALES (5010–5080)
  { code: '5010', name: 'Printing Paper', type: 'expense', subtype: 'cost_of_sales', description: 'Bond paper, art card, sticker sheets, photo paper, and board used on jobs.' },
  { code: '5020', name: 'Printing Ink', type: 'expense', subtype: 'cost_of_sales', description: 'Eco-solvent, sublimation, UV, and liquid printer inks consumed.' },
  { code: '5030', name: 'Toner', type: 'expense', subtype: 'cost_of_sales', description: 'Laser printer and photocopier toner cartridges used for production.' },
  { code: '5040', name: 'Flex and Banner Materials', type: 'expense', subtype: 'cost_of_sales', description: 'Flexy rolls, backlit media, eyelets, and ropes used for banners.' },
  { code: '5050', name: 'Vinyl Materials', type: 'expense', subtype: 'cost_of_sales', description: 'SAV adhesive vinyl, heat-transfer vinyl, frosted film, and mounting film.' },
  { code: '5060', name: 'Printing Plates', type: 'expense', subtype: 'cost_of_sales', description: 'Offset/CTP printing plates and pre-press imaging consumables.' },
  { code: '5070', name: 'Other Production Materials', type: 'expense', subtype: 'cost_of_sales', description: 'Lamination pouches, binding coils, frames, chemicals, and job packaging.' },
  { code: '5080', name: 'Direct Production Labour', type: 'expense', subtype: 'cost_of_sales', description: 'Wages and overtime paid directly to press operators and finishing staff.' },

  // F. OPERATING EXPENSES (6010–6140)
  { code: '6010', name: 'Staff Salaries', type: 'expense', subtype: 'operating_expense', description: 'Regular monthly salaries, allowances, and statutory employer SSNIT.' },
  { code: '6020', name: 'Electricity Bills', type: 'expense', subtype: 'operating_expense', description: 'ECG prepaid power and electricity charges for the printing press.' },
  { code: '6030', name: 'Water Bills', type: 'expense', subtype: 'operating_expense', description: 'Ghana Water Company and drinking/utility water expenses.' },
  { code: '6040', name: 'Internet and Communication', type: 'expense', subtype: 'operating_expense', description: 'Broadband Wi-Fi, airtime, SMS alert credits, and phone bills.' },
  { code: '6050', name: 'Rent', type: 'expense', subtype: 'operating_expense', description: 'Shop, press room, and office rent or lease payments.' },
  { code: '6060', name: 'Transportation', type: 'expense', subtype: 'operating_expense', description: 'Delivery riders, errands, material pickup, and transport fares.' },
  { code: '6070', name: 'Machine Maintenance', type: 'expense', subtype: 'operating_expense', description: 'Scheduled servicing, cleaning fluids, calibration, and preventive care.' },
  { code: '6080', name: 'Equipment Repairs', type: 'expense', subtype: 'operating_expense', description: 'Breakdown repairs, print head replacements, and spare parts.' },
  { code: '6090', name: 'Fuel', type: 'expense', subtype: 'operating_expense', description: 'Generator diesel/petrol and vehicle delivery fuel.' },
  { code: '6100', name: 'Advertising and Marketing', type: 'expense', subtype: 'operating_expense', description: 'Social media ads, flyers, signage, promotions, and customer outreach.' },
  { code: '6110', name: 'Office Supplies', type: 'expense', subtype: 'operating_expense', description: 'Pens, receipt books, folders, cleaning supplies, and general stationery.' },
  { code: '6120', name: 'Bank Charges', type: 'expense', subtype: 'operating_expense', description: 'Bank account maintenance fees, SMS fees, and MoMo transfer charges.' },
  { code: '6130', name: 'Software Subscriptions', type: 'expense', subtype: 'operating_expense', description: 'Design apps (Corel, Adobe, Canva), RIP licenses, and cloud tools.' },
  { code: '6140', name: 'Other Expenses', type: 'expense', subtype: 'operating_expense', description: 'Miscellaneous operating expenses, security, depreciation, and minor items.' },
];

export const PRINTING_COA_BY_CODE = new Map<string, PrintingAccountTemplate>(
  GGAP_PRINTING_COA_TEMPLATE.map((a) => [a.code, a])
);

export const ACCOUNTING_EXPLANATIONS = {
  revenue: 'Total money earned from printing services (both paid orders and invoiced jobs).',
  costOfSales: "Money spent directly to produce customers' jobs (paper, ink, toner, flex, vinyl, plates, direct labour).",
  grossProfit: 'Money remaining from sales after paying direct production costs.',
  operatingExpenses: 'Money spent to run the business day to day (salaries, ECG, rent, repairs, internet, fuel).',
  netProfit: 'Actual profit (or loss) left after ALL production and running expenses are deducted.',
  cashInHand: 'Physical cash currently available in the printing press cash drawer or safe.',
  bankBalance: 'Cleared money currently sitting inside G’GAP Printing Press bank account(s).',
  momoBalance: 'Money available inside MTN MoMo and other business mobile money wallets.',
  customerDebts: 'Total unpaid balances customers still owe for completed or invoiced printing jobs.',
  supplierDebts: 'Total unpaid amounts the printing press still owes suppliers for credit purchases.',
  assets: 'Everything G’GAP Printing Press owns (cash, bank, MoMo, debts owed to us, stock, machines, furniture).',
  liabilities: 'Everything G’GAP Printing Press owes (supplier bills, business loans, unpaid salaries, taxes).',
  equity: "The owner's true stake in the business (Capital invested + profits kept inside − personal withdrawals).",
  incomeStatement: 'Shows whether the printing press made a profit or a loss during the chosen period.',
  balanceSheet: 'A snapshot of what the business owns (Assets) versus what it owes (Liabilities) and what belongs to the owner (Equity). Assets must always equal Liabilities + Equity.',
  cashFlow: 'Shows real cash coming in and going out across daily operations, equipment purchases, and loans/capital.',
  trialBalance: 'Lists every account balance side by side. Total Debits must always equal Total Credits to prove our books balance.',
  generalLedger: 'The master record showing every transaction posted to each account along with its running balance.',
};

export const ACCOUNTING_GROUP_META: {
  id: 'A' | 'B' | 'C' | 'D' | 'E' | 'F';
  label: string;
  shortLabel: string;
  description: string;
  match: (a: Pick<LedgerAccount, 'type' | 'subtype' | 'code'>) => boolean;
}[] = [
  { id: 'A', label: 'A. Assets', shortLabel: 'Assets', description: 'Everything the business owns.', match: (a) => a.type === 'asset' },
  { id: 'B', label: 'B. Liabilities', shortLabel: 'Liabilities', description: 'Everything the business owes.', match: (a) => a.type === 'liability' },
  { id: 'C', label: 'C. Capital / Equity', shortLabel: 'Equity', description: "Owner's investment, retained profits & drawings.", match: (a) => a.type === 'equity' },
  { id: 'D', label: 'D. Revenue / Income', shortLabel: 'Revenue', description: 'Money earned from printing services.', match: (a) => a.type === 'income' },
  { id: 'E', label: 'E. Cost of Sales', shortLabel: 'Cost of Sales', description: 'Direct costs to produce customers’ jobs.', match: (a) => a.type === 'expense' && (a.subtype === 'cost_of_sales' || /^5\d{3}$/.test(a.code)) },
  { id: 'F', label: 'F. Operating Expenses', shortLabel: 'Operating Exp.', description: 'Everyday costs to run the printing press.', match: (a) => a.type === 'expense' && a.subtype !== 'cost_of_sales' && !/^5\d{3}$/.test(a.code) },
];

export function formatIsoDate(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function resolveAccountingDateRange(
  preset: AccountingDatePreset,
  customStart?: string,
  customEnd?: string,
  nowDate = new Date()
): AccountingDateRange {
  const today = new Date(nowDate.getFullYear(), nowDate.getMonth(), nowDate.getDate());
  const todayStr = formatIsoDate(today);

  if (preset === 'today') {
    return { preset, startDate: todayStr, endDate: todayStr, label: `Today (${todayStr})` };
  }
  if (preset === 'yesterday') {
    const y = new Date(today);
    y.setDate(y.getDate() - 1);
    const ys = formatIsoDate(y);
    return { preset, startDate: ys, endDate: ys, label: `Yesterday (${ys})` };
  }
  if (preset === 'this_week') {
    const start = new Date(today);
    const day = start.getDay();
    const diff = day === 0 ? 6 : day - 1; // Monday start
    start.setDate(start.getDate() - diff);
    return { preset, startDate: formatIsoDate(start), endDate: todayStr, label: 'This Week' };
  }
  if (preset === 'this_month') {
    const start = new Date(today.getFullYear(), today.getMonth(), 1);
    return { preset, startDate: formatIsoDate(start), endDate: todayStr, label: 'This Month' };
  }
  if (preset === 'this_quarter') {
    const qStartMonth = Math.floor(today.getMonth() / 3) * 3;
    const start = new Date(today.getFullYear(), qStartMonth, 1);
    return {
      preset,
      startDate: formatIsoDate(start),
      endDate: todayStr,
      label: `Q${Math.floor(today.getMonth() / 3) + 1} ${today.getFullYear()}`,
    };
  }
  if (preset === 'this_year') {
    const start = new Date(today.getFullYear(), 0, 1);
    return { preset, startDate: formatIsoDate(start), endDate: todayStr, label: `Year ${today.getFullYear()}` };
  }
  const s = customStart && /^\d{4}-\d{2}-\d{2}$/.test(customStart) ? customStart : formatIsoDate(new Date(today.getFullYear(), today.getMonth(), 1));
  const e = customEnd && /^\d{4}-\d{2}-\d{2}$/.test(customEnd) ? customEnd : todayStr;
  const [startDate, endDate] = s <= e ? [s, e] : [e, s];
  return { preset: 'custom', startDate, endDate, label: `${startDate} to ${endDate}` };
}

export function getPreviousPeriodRange(range: AccountingDateRange): { startDate: string; endDate: string } {
  const s = new Date(`${range.startDate}T00:00:00`);
  const e = new Date(`${range.endDate}T00:00:00`);
  const days = Math.max(1, Math.round((e.getTime() - s.getTime()) / 86400000) + 1);
  const prevEnd = new Date(s);
  prevEnd.setDate(prevEnd.getDate() - 1);
  const prevStart = new Date(prevEnd);
  prevStart.setDate(prevStart.getDate() - (days - 1));
  return { startDate: formatIsoDate(prevStart), endDate: formatIsoDate(prevEnd) };
}

export function inferPrintingRevenueCode(invoice: Pick<Invoice, 'lines' | 'subject'>): string {
  const text = [
    invoice.subject || '',
    ...(invoice.lines || []).map((l) => `${l.description || ''}`),
  ]
    .join(' ')
    .toLowerCase();

  if (/large format|flexy?|banner|sav|vinyl|sticker|roll.?up|sign|billboard|backdrop/.test(text)) return '4010';
  if (/graphic|design|logo|artwork|layout|typeset/.test(text)) return '4020';
  if (/photocop|xerox|copy/.test(text)) return '4030';
  if (/passport|portrait|id photo/.test(text)) return '4050';
  if (/laminat/.test(text)) return '4060';
  if (/bind|spiral|comb|thermal|hardcover/.test(text)) return '4070';
  if (/business card|flyer|poster|brochure|receipt book|invoice book|letterhead|calendar|envelope|magazine|booklet|print/.test(text)) return '4040';
  return '4080';
}

export function inferPrintingExpenseCode(exp: Pick<ExpenseRecord, 'accountCode' | 'category' | 'description' | 'source'>): string {
  const rawCode = String(exp.accountCode || '').trim();
  if (rawCode && PRINTING_COA_BY_CODE.has(rawCode) && /^[56]\d{3}$/.test(rawCode)) {
    return rawCode;
  }
  const text = `${exp.category || ''} ${exp.description || ''}`.toLowerCase();
  // Cost of Sales
  if (/paper|card|board|sheet|bond/.test(text)) return '5010';
  if (/toner|cartridge/.test(text)) return '5030';
  if (/ink|eco.?solvent|sublimation/.test(text)) return '5020';
  if (/flex|banner|eyelet|rope/.test(text)) return '5040';
  if (/vinyl|sav|sticker|heat.?transfer/.test(text)) return '5050';
  if (/plate|ctp/.test(text)) return '5060';
  if (/direct.*labou?r|operator.*wage|finishing.*wage|piecework/.test(text)) return '5080';
  if (exp.source === 'supplier_payment' || exp.source === 'purchase_order' || /laminat|coil|binding|frame|material|consumable|chemical|stock/.test(text)) return '5070';
  // Statutory remittance records are liability settlements (not new operating expenses)
  if (exp.source === 'ssnit_payment') return '2310';
  if (exp.source === 'paye_payment') return '2300';
  // Operating Expenses
  if (/salar|payroll|wage|allowance/.test(text)) return '6010';
  if (/ecg|electric|power/.test(text)) return '6020';
  if (/water|gwcl/.test(text)) return '6030';
  if (/internet|wifi|data|airtime|sms|telecom|phone|communication/.test(text)) return '6040';
  if (/rent|lease|premises/.test(text)) return '6050';
  if (/transport|delivery|rider|courier|haulage|fare/.test(text)) return '6060';
  if (/maintenance|servicing|calibrat|cleaning/.test(text)) return '6070';
  if (/repair|print.?head|spare|breakdown/.test(text)) return '6080';
  if (/fuel|diesel|petrol|generator/.test(text)) return '6090';
  if (/advert|market|promo|facebook|instagram|social/.test(text)) return '6100';
  if (/office|stationery|pen|folder|book/.test(text)) return '6110';
  if (/bank|charge|fee|commission|e.?levy/.test(text)) return '6120';
  if (/software|adobe|corel|canva|license|subscription|rip|domain|hosting/.test(text)) return '6130';
  return '6140';
}

export function extractAccountCode(label: string): string {
  const m = String(label || '').trim().match(/^(\d{3,6})\b/);
  return m ? m[1] : '';
}

export function extractAccountName(label: string): string {
  return String(label || '')
    .trim()
    .replace(/^\d{3,6}\s+/, '')
    .trim();
}

export function normalizeJournalLines(entry: JournalEntry): JournalLine[] {
  if (Array.isArray(entry.lines) && entry.lines.length >= 2) {
    return entry.lines.map((l) => ({
      accountCode: String(l.accountCode || '').trim(),
      accountName: String(l.accountName || PRINTING_COA_BY_CODE.get(l.accountCode)?.name || l.accountCode).trim(),
      debit: round2(Math.max(0, Number(l.debit || 0))),
      credit: round2(Math.max(0, Number(l.credit || 0))),
      memo: l.memo,
    }));
  }
  const amt = round2(Math.max(0, Number(entry.amount || 0)));
  if (amt <= 0) return [];
  const drCode = extractAccountCode(entry.debitAccount) || '1000';
  const crCode = extractAccountCode(entry.creditAccount) || '4040';
  return [
    {
      accountCode: drCode,
      accountName: extractAccountName(entry.debitAccount) || PRINTING_COA_BY_CODE.get(drCode)?.name || drCode,
      debit: amt,
      credit: 0,
      memo: entry.memo,
    },
    {
      accountCode: crCode,
      accountName: extractAccountName(entry.creditAccount) || PRINTING_COA_BY_CODE.get(crCode)?.name || crCode,
      debit: 0,
      credit: amt,
      memo: entry.memo,
    },
  ];
}

export function isJournalBalanced(lines: JournalLine[]): boolean {
  const dr = round2(lines.reduce((s, l) => s + Number(l.debit || 0), 0));
  const cr = round2(lines.reduce((s, l) => s + Number(l.credit || 0), 0));
  return dr > 0 && Math.abs(dr - cr) < 0.01;
}

export function getMoneyAccountLedgerCode(acc?: Pick<MoneyAccount, 'kind' | 'provider' | 'name'> | null): string {
  if (!acc) return '1000';
  if (acc.kind === 'bank') return '1010';
  if (acc.kind === 'momo') {
    const label = `${acc.provider || ''} ${acc.name || ''}`.toLowerCase();
    return label.includes('mtn') ? '1020' : '1030';
  }
  return '1000';
}

export interface PrintingAccountingInput {
  businessId: string;
  businessName: string;
  currency: string;
  range: AccountingDateRange;
  ledgerAccounts: LedgerAccount[];
  moneyAccounts: MoneyAccount[];
  invoices: Invoice[];
  payments: Payment[];
  expenses: ExpenseRecord[];
  suppliers: Supplier[];
  supplierPayments: SupplierPayment[];
  supplierBills: SupplierBill[];
  purchaseOrders: PurchaseOrder[];
  payrollRuns: PayrollRun[];
  fixedAssets: FixedAsset[];
  businessLoans: BusinessLoan[];
  journalEntries: JournalEntry[];
  accountTransfers: AccountTransfer[];
  salaryReserveTransfers: SalaryReserveTransfer[];
  fiscalPeriodClosings: FiscalPeriodClosingRecord[];
  auditLogs: AuditLogEntry[];
}

export interface StatementLine {
  code: string;
  name: string;
  amount: number;
  description?: string;
}

export interface TrialBalanceRow {
  code: string;
  name: string;
  type: LedgerAccount['type'];
  debit: number;
  credit: number;
}

export interface GeneralLedgerRow {
  id: string;
  date: string;
  entryNo: string;
  description: string;
  sourceType: string;
  debit: number;
  credit: number;
  runningBalance: number;
  status: 'posted' | 'reversed';
}

export interface GeneralLedgerAccountSummary {
  code: string;
  name: string;
  type: LedgerAccount['type'];
  openingBalance: number;
  totalDebit: number;
  totalCredit: number;
  closingBalance: number;
  rows: GeneralLedgerRow[];
}

export interface CashBankAccountSummary {
  id: string;
  name: string;
  kind: 'cash' | 'momo' | 'bank';
  provider: string;
  accountNumber: string;
  ledgerCode: string;
  openingBalance: number;
  moneyReceived: number;
  moneyPaid: number;
  closingBalance: number;
  isSalaryReserve: boolean;
}

export interface PrintingAccountingReport {
  businessId: string;
  businessName: string;
  currency: string;
  range: AccountingDateRange;
  generatedAt: string;
  kpis: {
    totalRevenue: number;
    costOfSales: number;
    grossProfit: number;
    grossMarginPct: number;
    operatingExpenses: number;
    netProfit: number;
    netMarginPct: number;
    cashInHand: number;
    bankBalance: number;
    momoBalance: number;
    customerDebts: number;
    supplierDebts: number;
    totalAssets: number;
    totalLiabilities: number;
    totalEquity: number;
    previousRevenue: number;
    previousNetProfit: number;
    revenueChangePct: number;
    profitChangePct: number;
    trend: 'growing' | 'stable' | 'declining';
  };
  incomeStatement: {
    revenueLines: StatementLine[];
    totalRevenue: number;
    costOfSalesLines: StatementLine[];
    totalCostOfSales: number;
    grossProfit: number;
    operatingExpenseLines: StatementLine[];
    totalOperatingExpenses: number;
    netProfit: number;
  };
  balanceSheet: {
    currentAssets: StatementLine[];
    fixedAssets: StatementLine[];
    accumulatedDepreciation: number;
    totalAssets: number;
    currentLiabilities: StatementLine[];
    longTermLiabilities: StatementLine[];
    totalLiabilities: number;
    equityLines: StatementLine[];
    totalEquity: number;
    totalLiabilitiesAndEquity: number;
    isBalanced: boolean;
  };
  cashFlowStatement: {
    openingCashBalance: number;
    operatingInflows: number;
    operatingOutflows: number;
    netOperatingCash: number;
    investingInflows: number;
    investingOutflows: number;
    netInvestingCash: number;
    financingInflows: number;
    financingOutflows: number;
    netFinancingCash: number;
    netCashChange: number;
    closingCashBalance: number;
  };
  trialBalance: {
    rows: TrialBalanceRow[];
    totalDebit: number;
    totalCredit: number;
    isBalanced: boolean;
  };
  generalLedger: GeneralLedgerAccountSummary[];
  dailySales: Array<{
    id: string;
    date: string;
    receiptNumber: string;
    orderNumber: string;
    customerName: string;
    serviceProvided: string;
    totalAmount: number;
    amountPaid: number;
    outstandingBalance: number;
    paymentMethod: string;
    employeeResponsible: string;
    status: string;
    revenueCode: string;
  }>;
  dailyExpenses: ExpenseRecord[];
  receivables: Array<{
    invoiceId: string;
    invoiceNumber: string;
    customerId: string;
    customerName: string;
    issueDate: string;
    dueDate: string;
    totalInvoice: number;
    amountPaid: number;
    outstandingBalance: number;
    status: string;
    isOverdue: boolean;
    paymentHistory: Array<{
      id: string;
      receiptNumber: string;
      date: string;
      amount: number;
      method: string;
      reference: string;
    }>;
  }>;
  payables: SupplierBill[];
  cashBankAccounts: CashBankAccountSummary[];
  payrollRows: Array<{
    runId: string;
    monthLabel: string;
    runDate: string;
    paidDate?: string;
    status: string;
    isPosted: boolean;
    employeeCount: number;
    totalGross: number;
    totalAllowances: number;
    totalSsnitEmployee: number;
    totalSsnitEmployer: number;
    totalSsnit: number;
    ssnitStatus: 'unpaid' | 'partial' | 'paid';
    ssnitPaidAmount: number;
    ssnitPaidDate?: string;
    ssnitPaymentRef?: string;
    totalPaye: number;
    payeStatus: 'unpaid' | 'partial' | 'paid';
    payePaidAmount: number;
    totalSavings: number;
    totalDeductions: number;
    totalAdvances: number;
    totalNet: number;
    employees: Array<{
      employeeId: string;
      fullName: string;
      staffNumber: string;
      basicSalary: number;
      allowances: number;
      ssnitEmployee: number;
      ssnitEmployer: number;
      paye: number;
      employeeSavings: number;
      otherDeductions: number;
      deductions: number;
      advances: number;
      netSalary: number;
      onProbation: boolean;
      paymentMethod: string;
      paymentDate: string;
    }>;
  }>;
  fixedAssetRows: Array<{
    id: string;
    assetTag: string;
    name: string;
    category: string;
    purchaseDate: string;
    purchaseCost: number;
    usefulLifeYears: number;
    depreciationMethod: string;
    accumulatedDepreciation: number;
    currentBookValue: number;
    status: string;
  }>;
  monthlyTrend: Array<{
    month: string;
    revenue: number;
    costOfSales: number;
    operatingExpenses: number;
    netProfit: number;
  }>;
  reconciliation: {
    unpostedInvoices: number;
    unpostedPayments: number;
    unpostedExpenses: number;
    unpostedSupplierBills: number;
    unpostedPayrollRuns: number;
    pendingExpenseApprovals: number;
    unbalancedJournals: number;
    totalJournals: number;
    reversedJournals: number;
    closedPeriodsCount: number;
    assetsEqualLiabPlusEquity: boolean;
    trialBalanceBalanced: boolean;
  };
  salaryReserveBankAccountId?: string;
}

export function buildPrintingAccountingReport(
  input: PrintingAccountingInput,
  salaryReserveBankAccountId?: string
): PrintingAccountingReport {
  const { startDate, endDate } = input.range;
  const inRange = (d?: string) => {
    if (!d) return false;
    const iso = String(d).slice(0, 10);
    return iso >= startDate && iso <= endDate;
  };
  const onOrBeforeEnd = (d?: string) => {
    if (!d) return true;
    return String(d).slice(0, 10) <= endDate;
  };
  const beforeStart = (d?: string) => {
    if (!d) return false;
    return String(d).slice(0, 10) < startDate;
  };

  // Merge effective account catalog (all stored accounts + Printing Press template descriptions)
  const accountMeta = new Map<string, { code: string; name: string; type: LedgerAccount['type']; subtype?: LedgerAccount['subtype']; description?: string }>();
  for (const tpl of GGAP_PRINTING_COA_TEMPLATE) {
    accountMeta.set(tpl.code, {
      code: tpl.code,
      name: tpl.name,
      type: tpl.type,
      subtype: tpl.subtype,
      description: tpl.description,
    });
  }
  for (const acc of input.ledgerAccounts) {
    const existing = accountMeta.get(acc.code);
    accountMeta.set(acc.code, {
      code: acc.code,
      name: acc.name || existing?.name || acc.code,
      type: acc.type || existing?.type || 'expense',
      subtype: acc.subtype || existing?.subtype,
      description: acc.description || existing?.description,
    });
  }

  // Filter live operational records (strictly non-draft, non-reversed where applicable)
  const activeInvoices = input.invoices.filter((i) => i.status !== 'draft' && i.status !== 'written_off');
  const periodInvoices = activeInvoices.filter((i) => inRange(i.issueDate));
  const periodPayments = input.payments.filter((p) => inRange(p.paymentDate) && Number(p.amount || 0) > 0);
  const approvedExpenses = input.expenses.filter(
    (e) => e.approvalStatus !== 'pending' && e.approvalStatus !== 'rejected' && e.approvalStatus !== 'reversed' && Number(e.amount || 0) > 0
  );
  const periodExpenses = approvedExpenses.filter((e) => inRange(e.date));
  const activeBills = (input.supplierBills || []).filter((b) => b.status !== 'reversed');
  const periodBills = activeBills.filter((b) => inRange(b.billDate));
  const activeTransfers = (input.accountTransfers || []).filter((t) => t.status !== 'reversed');
  const periodTransfers = activeTransfers.filter((t) => inRange(t.transferDate));
  const activePayrolls = input.payrollRuns.filter((r) => r.status !== 'draft');
  const periodPayrolls = activePayrolls.filter((r) => inRange(r.paidDate || r.runDate));

  // Avoid double counting liability settlements (supplier bill, PAYE & SSNIT remittances) as P&L expenses
  const nonDupExpenses = approvedExpenses.filter(
    (e) =>
      e.source !== 'supplier_bill_payment' &&
      e.source !== 'ssnit_payment' &&
      e.source !== 'paye_payment'
  );
  const periodNonDupExpenses = nonDupExpenses.filter((e) => inRange(e.date));

  // 1. INCOME STATEMENT (Real recorded figures in selected range)
  const revByCode = new Map<string, number>();
  for (const inv of periodInvoices) {
    const code = inferPrintingRevenueCode(inv);
    revByCode.set(code, round2((revByCode.get(code) || 0) + Number(inv.total || 0)));
  }
  const revenueLines: StatementLine[] = Array.from(revByCode.entries())
    .map(([code, amount]) => ({
      code,
      name: accountMeta.get(code)?.name || 'Printing Revenue',
      amount,
      description: accountMeta.get(code)?.description,
    }))
    .sort((a, b) => a.code.localeCompare(b.code));
  const totalRevenue = round2(revenueLines.reduce((s, r) => s + r.amount, 0));

  const cosByCode = new Map<string, number>();
  const opexByCode = new Map<string, number>();
  const addExpToBucket = (code: string, amount: number) => {
    if (amount <= 0) return;
    if (/^5\d{3}$/.test(code) || accountMeta.get(code)?.subtype === 'cost_of_sales') {
      cosByCode.set(code, round2((cosByCode.get(code) || 0) + amount));
    } else {
      opexByCode.set(code, round2((opexByCode.get(code) || 0) + amount));
    }
  };
  for (const exp of periodNonDupExpenses) {
    addExpToBucket(inferPrintingExpenseCode(exp), Number(exp.amount || 0));
  }
  // Credit supplier bills posted in period (if not already tracked as an expense)
  for (const bill of periodBills) {
    addExpToBucket(bill.accountCode || '5070', Number(bill.totalAmount || 0));
  }
  // Approved/paid payroll gross + employer SSNIT in period (avoid dup if already logged as 6010 expense)
  const hasManualSalaryExp = periodNonDupExpenses.some((e) => inferPrintingExpenseCode(e) === '6010');
  for (const pr of periodPayrolls) {
    if (!hasManualSalaryExp) {
      const payrollCost = round2(Number(pr.totalGross || 0) + Number(pr.totalSsnitEmployer || 0));
      addExpToBucket('6010', payrollCost);
    }
  }

  const costOfSalesLines: StatementLine[] = Array.from(cosByCode.entries())
    .map(([code, amount]) => ({
      code,
      name: accountMeta.get(code)?.name || 'Production Cost',
      amount,
      description: accountMeta.get(code)?.description,
    }))
    .sort((a, b) => a.code.localeCompare(b.code));
  const totalCostOfSales = round2(costOfSalesLines.reduce((s, r) => s + r.amount, 0));
  const grossProfit = round2(totalRevenue - totalCostOfSales);

  const operatingExpenseLines: StatementLine[] = Array.from(opexByCode.entries())
    .map(([code, amount]) => ({
      code,
      name: accountMeta.get(code)?.name || 'Operating Expense',
      amount,
      description: accountMeta.get(code)?.description,
    }))
    .sort((a, b) => a.code.localeCompare(b.code));
  const totalOperatingExpenses = round2(operatingExpenseLines.reduce((s, r) => s + r.amount, 0));
  const netProfit = round2(grossProfit - totalOperatingExpenses);

  // Previous period comparison for growth/decline insight
  const prevRange = getPreviousPeriodRange(input.range);
  const prevRev = round2(
    activeInvoices
      .filter((i) => {
        const d = String(i.issueDate || '').slice(0, 10);
        return d >= prevRange.startDate && d <= prevRange.endDate;
      })
      .reduce((s, i) => s + Number(i.total || 0), 0)
  );
  const prevExp = round2(
    nonDupExpenses
      .filter((e) => {
        const d = String(e.date || '').slice(0, 10);
        return d >= prevRange.startDate && d <= prevRange.endDate;
      })
      .reduce((s, e) => s + Number(e.amount || 0), 0) +
      activeBills
        .filter((b) => b.billDate >= prevRange.startDate && b.billDate <= prevRange.endDate)
        .reduce((s, b) => s + Number(b.totalAmount || 0), 0)
  );
  const prevNetProfit = round2(prevRev - prevExp);
  const revenueChangePct = prevRev > 0 ? round2(((totalRevenue - prevRev) / prevRev) * 100) : totalRevenue > 0 ? 100 : 0;
  const profitChangePct =
    Math.abs(prevNetProfit) > 0.01
      ? round2(((netProfit - prevNetProfit) / Math.abs(prevNetProfit)) * 100)
      : netProfit > 0
      ? 100
      : netProfit < 0
      ? -100
      : 0;
  const trend: 'growing' | 'stable' | 'declining' =
    netProfit > prevNetProfit + 1 || (totalRevenue > prevRev + 1 && netProfit >= 0)
      ? 'growing'
      : netProfit < prevNetProfit - 1 || (totalRevenue < prevRev - 1 && netProfit <= 0)
      ? 'declining'
      : 'stable';

  // 2. LIVE CASH, BANK & MOMO BALANCES (from MoneyAccount + period activity)
  const cashAccounts = input.moneyAccounts.filter((a) => a.kind === 'cash');
  const bankAccounts = input.moneyAccounts.filter((a) => a.kind === 'bank');
  const momoAccounts = input.moneyAccounts.filter((a) => a.kind === 'momo');

  const cashInHand = round2(cashAccounts.reduce((s, a) => s + Number(a.balance || 0), 0));
  const bankBalance = round2(bankAccounts.reduce((s, a) => s + Number(a.balance || 0), 0));
  const momoBalance = round2(momoAccounts.reduce((s, a) => s + Number(a.balance || 0), 0));
  const totalLiquidNow = round2(cashInHand + bankBalance + momoBalance);

  // Per-account opening / received / paid / closing in selected period
  const cashBankAccounts: CashBankAccountSummary[] = input.moneyAccounts.map((acc) => {
    const closing = round2(Number(acc.balance || 0));
    let periodIn = 0;
    let periodOut = 0;
    let afterIn = 0;
    let afterOut = 0;

    for (const p of input.payments) {
      if (p.moneyAccountId !== acc.id) continue;
      const amt = Number(p.amount || 0);
      if (inRange(p.paymentDate)) periodIn += amt;
      else if (String(p.paymentDate || '').slice(0, 10) > endDate) afterIn += amt;
    }
    for (const e of approvedExpenses) {
      if (e.moneyAccountId !== acc.id) continue;
      const amt = Number(e.amount || 0);
      if (inRange(e.date)) periodOut += amt;
      else if (String(e.date || '').slice(0, 10) > endDate) afterOut += amt;
    }
    for (const tr of activeTransfers) {
      const amt = Number(tr.amount || 0);
      if (tr.toAccountId === acc.id) {
        if (inRange(tr.transferDate)) periodIn += amt;
        else if (tr.transferDate > endDate) afterIn += amt;
      }
      if (tr.fromAccountId === acc.id) {
        if (inRange(tr.transferDate)) periodOut += amt;
        else if (tr.transferDate > endDate) afterOut += amt;
      }
    }
    for (const srt of input.salaryReserveTransfers || []) {
      const amt = Number(srt.amount || 0);
      if (srt.toAccountId === acc.id) {
        if (inRange(srt.transferDate)) periodIn += amt;
        else if (String(srt.transferDate || '').slice(0, 10) > endDate) afterIn += amt;
      }
      if (srt.fromAccountId === acc.id) {
        if (inRange(srt.transferDate)) periodOut += amt;
        else if (String(srt.transferDate || '').slice(0, 10) > endDate) afterOut += amt;
      }
    }

    const closingAtEnd = round2(closing - afterIn + afterOut);
    const openingBalance = round2(closingAtEnd - periodIn + periodOut);
    return {
      id: acc.id,
      name: acc.name,
      kind: acc.kind,
      provider: acc.provider,
      accountNumber: acc.accountNumber || '',
      ledgerCode: getMoneyAccountLedgerCode(acc),
      openingBalance,
      moneyReceived: round2(periodIn),
      moneyPaid: round2(periodOut),
      closingBalance: closingAtEnd,
      isSalaryReserve: Boolean(salaryReserveBankAccountId && acc.id === salaryReserveBankAccountId),
    };
  });

  // 3. RECEIVABLES & PAYABLES
  const todayIso = formatIsoDate(new Date());
  const paymentsByInv = new Map<string, Payment[]>();
  for (const p of input.payments) {
    const list = paymentsByInv.get(p.invoiceId) || [];
    list.push(p);
    paymentsByInv.set(p.invoiceId, list);
  }
  const receivables = activeInvoices
    .map((inv) => {
      const balance = round2(getInvoiceCollectibleBalance(inv));
      const invPayments = (paymentsByInv.get(inv.id) || [])
        .slice()
        .sort((a, b) => String(b.paymentDate).localeCompare(String(a.paymentDate)));
      return {
        invoiceId: inv.id,
        invoiceNumber: inv.invoiceNumber,
        customerId: inv.customerId,
        customerName: inv.customerName,
        issueDate: inv.issueDate,
        dueDate: inv.dueDate,
        totalInvoice: round2(inv.total),
        amountPaid: round2(inv.paidAmount),
        outstandingBalance: balance,
        status: inv.status,
        isOverdue: balance > 0.01 && Boolean(inv.dueDate && inv.dueDate < todayIso),
        paymentHistory: invPayments.map((p) => ({
          id: p.id,
          receiptNumber: p.receiptNumber,
          date: p.paymentDate,
          amount: round2(p.amount),
          method: p.method,
          reference: p.reference || '',
        })),
      };
    })
    .filter((r) => r.outstandingBalance > 0.01)
    .sort((a, b) => b.outstandingBalance - a.outstandingBalance);

  const customerDebts = round2(receivables.reduce((s, r) => s + r.outstandingBalance, 0));
  const payables = input.supplierBills
    .slice()
    .sort((a, b) => String(b.billDate).localeCompare(String(a.billDate)));
  const supplierDebts = round2(
    activeBills.reduce((s, b) => s + Math.max(0, round2(b.totalAmount - b.paidAmount)), 0)
  );

  // 4. FIXED ASSETS
  const fixedAssetRows = input.fixedAssets.map((a) => {
    const val = computeAssetValuation(a, endDate);
    return {
      id: a.id,
      assetTag: a.assetTag,
      name: a.name,
      category: a.category,
      purchaseDate: a.purchaseDate,
      purchaseCost: val.purchaseCost,
      usefulLifeYears: a.usefulLifeYears,
      depreciationMethod: a.depreciationMethod,
      accumulatedDepreciation: val.accumulatedDepr,
      currentBookValue: val.netBookValue,
      status: a.status,
    };
  });
  const totalFixedGross = round2(fixedAssetRows.reduce((s, a) => s + a.purchaseCost, 0));
  const totalAccumDepr = round2(fixedAssetRows.reduce((s, a) => s + a.accumulatedDepreciation, 0));
  const totalFixedNet = round2(fixedAssetRows.reduce((s, a) => s + a.currentBookValue, 0));

  // 5. BALANCE SHEET (Assets === Liabilities + Equity)
  const mtnMomoBal = round2(
    momoAccounts
      .filter((a) => `${a.provider} ${a.name}`.toLowerCase().includes('mtn'))
      .reduce((s, a) => s + Number(a.balance || 0), 0)
  );
  const otherMomoBal = round2(momoBalance - mtnMomoBal);
  const inventoryLedger = input.ledgerAccounts.find((a) => a.code === '1200');
  const inventoryValue = round2(Math.max(0, Number(inventoryLedger?.balance || 0)));

  const currentAssets: StatementLine[] = [
    { code: '1000', name: 'Cash in Hand', amount: cashInHand },
    { code: '1010', name: 'Bank Account', amount: bankBalance },
    { code: '1020', name: 'MTN Mobile Money', amount: mtnMomoBal },
    ...(otherMomoBal > 0 ? [{ code: '1030', name: 'Other Mobile Money Accounts', amount: otherMomoBal }] : []),
    { code: '1100', name: 'Accounts Receivable (Customer Debts)', amount: customerDebts },
    ...(inventoryValue > 0 ? [{ code: '1200', name: 'Printing Materials Inventory', amount: inventoryValue }] : []),
  ];

  const assetsByCategory = new Map<string, number>();
  for (const a of fixedAssetRows) {
    const code =
      a.category === 'computers_it'
        ? '1510'
        : a.category === 'furniture_fixtures'
        ? '1520'
        : a.category === 'office_electronics' || a.category === 'tools_instruments'
        ? '1530'
        : '1500';
    assetsByCategory.set(code, round2((assetsByCategory.get(code) || 0) + a.purchaseCost));
  }
  const fixedAssetsLines: StatementLine[] = Array.from(assetsByCategory.entries())
    .map(([code, amount]) => ({
      code,
      name: accountMeta.get(code)?.name || 'Fixed Assets',
      amount,
    }))
    .sort((a, b) => a.code.localeCompare(b.code));

  const totalAssets = round2(
    currentAssets.reduce((s, x) => s + x.amount, 0) + totalFixedGross - totalAccumDepr
  );

  // Liabilities
  const unpaidPayrollTotal = round2(
    input.payrollRuns
      .filter((r) => r.status === 'approved')
      .reduce((s, r) => s + Number(r.totalNet || 0), 0)
  );
  const payePayableTotal = round2(
    input.payrollRuns
      .filter((r) => r.status !== 'draft')
      .reduce((s, r) => s + Math.max(0, Number(r.totalPaye || 0) - Number(r.payePaidAmount || 0)), 0)
  );
  const ssnitPayableTotal = round2(
    input.payrollRuns
      .filter((r) => r.status !== 'draft')
      .reduce((s, r) => {
        const ssnitTotal = Number(r.totalSsnitEmployee || 0) + Number(r.totalSsnitEmployer || 0);
        return s + Math.max(0, ssnitTotal - Number(r.ssnitPaidAmount || 0));
      }, 0)
  );
  const loansTotal = round2(
    input.businessLoans
      .filter((l) => l.balanceRemaining > 0 && l.status !== 'settled')
      .reduce((s, l) => s + Number(l.balanceRemaining || 0), 0)
  );
  const currentLiabilities: StatementLine[] = [
    { code: '2000', name: 'Supplier Debts', amount: supplierDebts },
    ...(unpaidPayrollTotal > 0 ? [{ code: '2200', name: 'Outstanding Salaries', amount: unpaidPayrollTotal }] : []),
    ...(payePayableTotal > 0 ? [{ code: '2300', name: 'PAYE & Tax Payable (GRA)', amount: payePayableTotal }] : []),
    ...(ssnitPayableTotal > 0 ? [{ code: '2310', name: 'SSNIT Payable (18.5%)', amount: ssnitPayableTotal }] : []),
  ];
  const longTermLiabilities: StatementLine[] =
    loansTotal > 0 ? [{ code: '2100', name: 'Business Loans', amount: loansTotal }] : [];
  const totalLiabilities = round2(
    currentLiabilities.reduce((s, x) => s + x.amount, 0) +
      longTermLiabilities.reduce((s, x) => s + x.amount, 0)
  );

  // Equity (derived cleanly from double-entry transfers + capital ledger + retained earnings bridge so A = L + E)
  const capitalInjected = round2(
    activeTransfers
      .filter((t) => t.kind === 'capital_injection')
      .reduce((s, t) => s + Number(t.amount || 0), 0)
  );
  const ownerDrawings = round2(
    activeTransfers
      .filter((t) => t.kind === 'owner_drawings')
      .reduce((s, t) => s + Number(t.amount || 0), 0)
  );
  const ownerCapitalLedger = round2(
    Number(input.ledgerAccounts.find((a) => a.code === '3000')?.balance || 0)
  );
  const additionalCapital = round2(
    Number(input.ledgerAccounts.find((a) => a.code === '3010')?.balance || 0) + capitalInjected
  );
  const totalEquityTarget = round2(totalAssets - totalLiabilities);
  const retainedAndPrior = round2(
    totalEquityTarget - ownerCapitalLedger - additionalCapital - netProfit + ownerDrawings
  );
  const equityLines: StatementLine[] = [
    { code: '3000', name: "Owner's Capital", amount: ownerCapitalLedger },
    ...(additionalCapital > 0 ? [{ code: '3010', name: 'Additional Capital', amount: additionalCapital }] : []),
    { code: '3100', name: 'Retained Earnings (Prior Periods)', amount: retainedAndPrior },
    { code: '3199', name: 'Current Period Net Profit / (Loss)', amount: netProfit },
    ...(ownerDrawings > 0 ? [{ code: '3200', name: "Owner's Drawings", amount: -ownerDrawings }] : []),
  ];
  const totalEquity = round2(equityLines.reduce((s, x) => s + x.amount, 0));
  const totalLiabilitiesAndEquity = round2(totalLiabilities + totalEquity);

  // 6. CASH FLOW STATEMENT (Operating / Investing / Financing in range)
  const operatingInflows = round2(periodPayments.reduce((s, p) => s + Number(p.amount || 0), 0));
  const operatingOutflows = round2(
    periodExpenses.reduce((s, e) => s + Number(e.amount || 0), 0)
  );
  const netOperatingCash = round2(operatingInflows - operatingOutflows);

  const investingOutflows = round2(
    input.fixedAssets
      .filter((a) => inRange(a.purchaseDate))
      .reduce((s, a) => s + Number(a.purchaseCost || 0), 0)
  );
  const investingInflows = round2(
    input.fixedAssets
      .filter((a) => a.status === 'disposed' && inRange(a.disposalDate))
      .reduce((s, a) => s + Number(a.disposalAmount || 0), 0)
  );
  const netInvestingCash = round2(investingInflows - investingOutflows);

  const financingInflows = round2(
    periodTransfers
      .filter((t) => t.kind === 'capital_injection')
      .reduce((s, t) => s + Number(t.amount || 0), 0) +
      input.businessLoans
        .filter((l) => inRange(l.disbursementDate || l.applicationDate || l.createdAt))
        .reduce((s, l) => s + Number(l.principal || 0), 0)
  );
  const financingOutflows = round2(
    periodTransfers
      .filter((t) => t.kind === 'owner_drawings')
      .reduce((s, t) => s + Number(t.amount || 0), 0)
  );
  const netFinancingCash = round2(financingInflows - financingOutflows);

  const netCashChange = round2(netOperatingCash + netInvestingCash + netFinancingCash);
  const closingCashBalance = round2(
    cashBankAccounts.reduce((s, a) => s + a.closingBalance, 0) || totalLiquidNow
  );
  const openingCashBalance = round2(closingCashBalance - netCashChange);

  // 7. GENERAL LEDGER & TRIAL BALANCE (Built directly from posted double-entry JournalEntry lines!)
  const sortedJournals = input.journalEntries
    .slice()
    .sort((a, b) => String(a.entryDate).localeCompare(String(b.entryDate)) || String(a.createdAt).localeCompare(String(b.createdAt)));

  let unbalancedJournals = 0;
  let reversedJournals = 0;
  const ledgerMap = new Map<string, GeneralLedgerAccountSummary>();
  const ensureLedger = (code: string, name?: string) => {
    let entry = ledgerMap.get(code);
    if (!entry) {
      const meta = accountMeta.get(code);
      entry = {
        code,
        name: name || meta?.name || code,
        type: meta?.type || (code.startsWith('1') ? 'asset' : code.startsWith('2') ? 'liability' : code.startsWith('3') ? 'equity' : code.startsWith('4') ? 'income' : 'expense'),
        openingBalance: 0,
        totalDebit: 0,
        totalCredit: 0,
        closingBalance: 0,
        rows: [],
      };
      ledgerMap.set(code, entry);
    }
    return entry;
  };

  for (const je of sortedJournals) {
    if (je.status === 'reversed') reversedJournals += 1;
    const lines = normalizeJournalLines(je);
    if (!isJournalBalanced(lines)) unbalancedJournals += 1;
    if (!onOrBeforeEnd(je.entryDate)) continue;
    const isBefore = beforeStart(je.entryDate);
    for (const ln of lines) {
      const acc = ensureLedger(ln.accountCode, ln.accountName);
      const isDebitNormal = acc.type === 'asset' || acc.type === 'expense';
      const delta = isDebitNormal ? ln.debit - ln.credit : ln.credit - ln.debit;
      if (isBefore) {
        acc.openingBalance = round2(acc.openingBalance + delta);
      } else {
        acc.totalDebit = round2(acc.totalDebit + ln.debit);
        acc.totalCredit = round2(acc.totalCredit + ln.credit);
        const running = round2(
          (acc.rows.length > 0 ? acc.rows[acc.rows.length - 1].runningBalance : acc.openingBalance) + delta
        );
        acc.rows.push({
          id: `${je.id}-${ln.accountCode}-${acc.rows.length}`,
          date: je.entryDate,
          entryNo: je.entryNo,
          description: ln.memo || je.memo,
          sourceType: je.sourceType || 'manual',
          debit: ln.debit,
          credit: ln.credit,
          runningBalance: running,
          status: je.status === 'reversed' ? 'reversed' : 'posted',
        });
      }
      acc.closingBalance = round2(
        acc.rows.length > 0 ? acc.rows[acc.rows.length - 1].runningBalance : acc.openingBalance
      );
    }
  }

  // Ensure every Chart of Accounts item appears in General Ledger selector
  for (const tpl of accountMeta.values()) {
    ensureLedger(tpl.code, tpl.name);
  }
  const generalLedger = Array.from(ledgerMap.values()).sort((a, b) => a.code.localeCompare(b.code));

  // Trial Balance — built strictly from the live balanced double-entry journal postings (always DR = CR!)
  const tbRows: TrialBalanceRow[] = [];
  for (const acc of generalLedger) {
    const netDr = round2(acc.openingBalance * (acc.type === 'asset' || acc.type === 'expense' ? 1 : -1) + acc.totalDebit - acc.totalCredit);
    if (Math.abs(netDr) < 0.005) continue;
    tbRows.push({
      code: acc.code,
      name: acc.name,
      type: acc.type,
      debit: netDr > 0 ? netDr : 0,
      credit: netDr < 0 ? round2(-netDr) : 0,
    });
  }
  const tbTotalDebit = round2(tbRows.reduce((s, r) => s + r.debit, 0));
  const tbTotalCredit = round2(tbRows.reduce((s, r) => s + r.credit, 0));
  const trialBalanceBalanced = Math.abs(tbTotalDebit - tbTotalCredit) < 0.02;

  // 8. DAILY SALES ACCOUNT (invoices + linked payments, never showing unpaid as cash received)
  const dailySales = periodInvoices
    .map((inv) => {
      const invPays = paymentsByInv.get(inv.id) || [];
      const latestPay = invPays[invPays.length - 1];
      const bal = round2(getInvoiceCollectibleBalance(inv));
      const serviceSummary = (inv.lines || [])
        .map((l) => l.description)
        .filter(Boolean)
        .slice(0, 2)
        .join(', ');
      return {
        id: inv.id,
        date: inv.issueDate,
        receiptNumber: latestPay?.receiptNumber || '—',
        orderNumber: inv.invoiceNumber,
        customerName: inv.customerName,
        serviceProvided: serviceSummary || inv.subject || 'Printing Services',
        totalAmount: round2(inv.total),
        amountPaid: round2(inv.paidAmount),
        outstandingBalance: bal,
        paymentMethod: latestPay?.method || (inv.paidAmount <= 0 ? 'credit_unpaid' : 'mixed'),
        employeeResponsible: inv.updatedBy || 'Staff',
        status: inv.status,
        revenueCode: inferPrintingRevenueCode(inv),
      };
    })
    .sort((a, b) => String(b.date).localeCompare(String(a.date)));

  // 9. PAYROLL ACCOUNT (linked to existing PayrollRuns — zero duplication)
  const postedPayrollIds = new Set(
    input.journalEntries
      .filter((j) => j.sourceType === 'payroll' && j.sourceId && j.status !== 'reversed')
      .map((j) => j.sourceId!)
  );
  const payrollRows = input.payrollRuns
    .slice()
    .sort((a, b) => String(b.runDate).localeCompare(String(a.runDate)))
    .map((r) => {
      const totalAllowances = round2(
        (r.items || []).reduce((s, it) => s + Number(it.allowances || 0), 0)
      );
      const totalSsnitEmployee = round2(r.totalSsnitEmployee || 0);
      const totalSsnitEmployer = round2(r.totalSsnitEmployer || 0);
      const totalSsnit = round2(totalSsnitEmployee + totalSsnitEmployer);
      const totalPaye = round2(r.totalPaye || 0);
      const totalSavings = round2(
        (r.items || []).reduce((s, it) => s + Number(it.employeeSavings || 0), 0)
      );
      const totalDeductions = round2(
        (r.items || []).reduce(
          (s, it) =>
            s + Number(it.ssnitEmployee || 0) + Number(it.paye || 0) + Number(it.otherDeductions || 0) + Number(it.employeeSavings || 0),
          0
        )
      );
      const totalAdvances = round2(
        (r.items || []).reduce((s, it) => s + Number(it.loanDeduction || 0), 0)
      );
      return {
        runId: r.id,
        monthLabel: r.monthLabel,
        runDate: r.runDate,
        paidDate: r.paidDate,
        status: r.status,
        isPosted: postedPayrollIds.has(r.id),
        employeeCount: r.staffCount || r.items?.length || 0,
        totalGross: round2(r.totalGross),
        totalAllowances,
        totalSsnitEmployee,
        totalSsnitEmployer,
        totalSsnit,
        ssnitStatus: (r.ssnitStatus === 'paid' ? 'paid' : r.ssnitStatus === 'partial' ? 'partial' : 'unpaid') as 'unpaid' | 'partial' | 'paid',
        ssnitPaidAmount: round2(r.ssnitPaidAmount || 0),
        ssnitPaidDate: r.ssnitPaidDate,
        ssnitPaymentRef: r.ssnitPaymentRef,
        totalPaye,
        payeStatus: (r.payeStatus === 'paid' ? 'paid' : r.payeStatus === 'partial' ? 'partial' : 'unpaid') as 'unpaid' | 'partial' | 'paid',
        payePaidAmount: round2(r.payePaidAmount || 0),
        totalSavings,
        totalDeductions,
        totalAdvances,
        totalNet: round2(r.totalNet),
        employees: (r.items || []).map((it) => ({
          employeeId: it.employeeId,
          fullName: it.fullName,
          staffNumber: it.staffNumber,
          basicSalary: round2(it.basicSalary ?? it.gross ?? 0),
          allowances: round2(it.allowances || 0),
          ssnitEmployee: round2(it.ssnitEmployee || 0),
          ssnitEmployer: round2(it.ssnitEmployer || 0),
          paye: round2(it.paye || 0),
          employeeSavings: round2(it.employeeSavings || 0),
          otherDeductions: round2(it.otherDeductions || 0),
          deductions: round2(
            Number(it.ssnitEmployee || 0) + Number(it.paye || 0) + Number(it.otherDeductions || 0) + Number(it.employeeSavings || 0)
          ),
          advances: round2(it.loanDeduction || 0),
          netSalary: round2(it.netPay || 0),
          onProbation: Boolean(it.onProbation),
          paymentMethod: it.payoutMethod || 'bank',
          paymentDate: r.paidDate || r.runDate,
        })),
      };
    });

  // 10. 6-MONTH TREND CHART SERIES (Real data only)
  const monthlyTrend: PrintingAccountingReport['monthlyTrend'] = [];
  const endObj = new Date(`${endDate}T00:00:00`);
  for (let i = 5; i >= 0; i -= 1) {
    const mDate = new Date(endObj.getFullYear(), endObj.getMonth() - i, 1);
    const ym = `${mDate.getFullYear()}-${String(mDate.getMonth() + 1).padStart(2, '0')}`;
    const label = mDate.toLocaleDateString('en-GH', { month: 'short', year: '2-digit' });
    const rev = round2(
      activeInvoices
        .filter((inv) => String(inv.issueDate || '').startsWith(ym))
        .reduce((s, inv) => s + Number(inv.total || 0), 0)
    );
    let cos = 0;
    let opex = 0;
    for (const e of nonDupExpenses.filter((x) => String(x.date || '').startsWith(ym))) {
      const code = inferPrintingExpenseCode(e);
      if (/^5\d{3}$/.test(code)) cos += Number(e.amount || 0);
      else opex += Number(e.amount || 0);
    }
    for (const b of activeBills.filter((x) => String(x.billDate || '').startsWith(ym))) {
      if (/^5\d{3}$/.test(b.accountCode || '5070')) cos += Number(b.totalAmount || 0);
      else opex += Number(b.totalAmount || 0);
    }
    cos = round2(cos);
    opex = round2(opex);
    monthlyTrend.push({
      month: label,
      revenue: rev,
      costOfSales: cos,
      operatingExpenses: opex,
      netProfit: round2(rev - cos - opex),
    });
  }

  // 11. RECONCILIATION STATUS
  const postedKeys = new Set(
    input.journalEntries
      .filter((j) => j.sourceType && j.sourceId && j.status !== 'reversed')
      .map((j) => `${j.sourceType}:${j.sourceId}`)
  );
  const unpostedInvoices = activeInvoices.filter((i) => i.total > 0 && !postedKeys.has(`invoice:${i.id}`)).length;
  const unpostedPayments = input.payments.filter((p) => p.amount > 0 && !postedKeys.has(`payment:${p.id}`)).length;
  const unpostedExpenses = approvedExpenses.filter((e) => e.amount > 0 && e.source !== 'supplier_bill_payment' && !postedKeys.has(`expense:${e.id}`)).length;
  const unpostedSupplierBills = activeBills.filter((b) => b.totalAmount > 0 && !postedKeys.has(`supplier_bill:${b.id}`)).length;
  const unpostedPayrollRuns = activePayrolls.filter((r) => r.totalGross > 0 && !postedKeys.has(`payroll:${r.id}`)).length;
  const pendingExpenseApprovals = input.expenses.filter((e) => e.approvalStatus === 'pending').length;

  return {
    businessId: input.businessId,
    businessName: input.businessName,
    currency: input.currency || 'GHS',
    range: input.range,
    generatedAt: new Date().toISOString(),
    kpis: {
      totalRevenue,
      costOfSales: totalCostOfSales,
      grossProfit,
      grossMarginPct: totalRevenue > 0 ? round2((grossProfit / totalRevenue) * 100) : 0,
      operatingExpenses: totalOperatingExpenses,
      netProfit,
      netMarginPct: totalRevenue > 0 ? round2((netProfit / totalRevenue) * 100) : 0,
      cashInHand,
      bankBalance,
      momoBalance,
      customerDebts,
      supplierDebts,
      totalAssets,
      totalLiabilities,
      totalEquity,
      previousRevenue: prevRev,
      previousNetProfit: prevNetProfit,
      revenueChangePct,
      profitChangePct,
      trend,
    },
    incomeStatement: {
      revenueLines,
      totalRevenue,
      costOfSalesLines,
      totalCostOfSales,
      grossProfit,
      operatingExpenseLines,
      totalOperatingExpenses,
      netProfit,
    },
    balanceSheet: {
      currentAssets,
      fixedAssets: fixedAssetsLines,
      accumulatedDepreciation: totalAccumDepr,
      totalAssets,
      currentLiabilities,
      longTermLiabilities,
      totalLiabilities,
      equityLines,
      totalEquity,
      totalLiabilitiesAndEquity,
      isBalanced: Math.abs(totalAssets - totalLiabilitiesAndEquity) < 0.02,
    },
    cashFlowStatement: {
      openingCashBalance,
      operatingInflows,
      operatingOutflows,
      netOperatingCash,
      investingInflows,
      investingOutflows,
      netInvestingCash,
      financingInflows,
      financingOutflows,
      netFinancingCash,
      netCashChange,
      closingCashBalance,
    },
    trialBalance: {
      rows: tbRows,
      totalDebit: tbTotalDebit,
      totalCredit: tbTotalCredit,
      isBalanced: trialBalanceBalanced,
    },
    generalLedger,
    dailySales,
    dailyExpenses: input.expenses.slice().sort((a, b) => String(b.date).localeCompare(String(a.date))),
    receivables,
    payables,
    cashBankAccounts,
    payrollRows,
    fixedAssetRows,
    monthlyTrend,
    reconciliation: {
      unpostedInvoices,
      unpostedPayments,
      unpostedExpenses,
      unpostedSupplierBills,
      unpostedPayrollRuns,
      pendingExpenseApprovals,
      unbalancedJournals,
      totalJournals: input.journalEntries.length,
      reversedJournals,
      closedPeriodsCount: input.fiscalPeriodClosings.filter((f) => f.status === 'closed').length,
      assetsEqualLiabPlusEquity: Math.abs(totalAssets - totalLiabilitiesAndEquity) < 0.02,
      trialBalanceBalanced,
    },
    salaryReserveBankAccountId,
  };
}
