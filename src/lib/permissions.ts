import type {
  BusinessRolePermissionMap,
  IndustryKey,
  RolePermissionConfig,
  UserRoleCode,
} from '../types/ggap';

export type PermissionKey =
  | 'sales'
  | 'operations'
  | 'inventory'
  | 'finance'
  | 'hr'
  | 'reports'
  | 'settings'
  | 'suppliersPay'
  | 'audit'
  | 'deleteRecords';

export type RequiredAccess = PermissionKey | 'ceo_only' | null;

export type PermissionLockMode = 'ceo_only' | 'always_open';

export interface PermissionItemDef {
  key: string;
  label: string;
  description: string;
  parentKey: PermissionKey;
  /** When set, only display under these business industries. */
  industries?: IndustryKey[];
  /** When set, hide under these business industries. */
  excludeIndustries?: IndustryKey[];
  /** Fixed system access rule shown for complete visibility without editable checkboxes. */
  lockMode?: PermissionLockMode;
}

export interface PermissionSectionDef {
  id: string;
  label: string;
  parentKey: PermissionKey;
  description: string;
  industries?: IndustryKey[];
  excludeIndustries?: IndustryKey[];
  items: PermissionItemDef[];
}

export const PERMISSION_SECTIONS: PermissionSectionDef[] = [
  {
    id: 'sales',
    label: 'Sales & Billing',
    parentKey: 'sales',
    excludeIndustries: ['mobile_money_services'],
    description:
      'Customers, suppliers, catalog items, quotations, invoices, payments, debtors, and statements.',
    items: [
      { key: '/sales/customers', label: 'Customers', description: 'View and manage customer records', parentKey: 'sales' },
      { key: '/sales/suppliers', label: 'Suppliers', description: 'View and manage supplier profiles', parentKey: 'sales' },
      { key: '/sales/items', label: 'Products & Services', description: 'Catalog items, pricing, and bulk upload', parentKey: 'sales' },
      { key: '/sales/sample-prices', label: 'Send Sample Prices', description: 'Select sample prices and share price lists via WhatsApp or SMS', parentKey: 'sales' },
      { key: '/sales/quotations', label: 'Quotations', description: 'Create and convert price quotations', parentKey: 'sales' },
      { key: '/sales/invoices', label: 'Invoices', description: 'Create, print, and manage invoices', parentKey: 'sales' },
      { key: '/sales/payments', label: 'Payments', description: 'Record customer receipts and payments', parentKey: 'sales' },
      { key: '/sales/debtors', label: 'Debtors', description: 'Track overdue balances and receivables', parentKey: 'sales' },
      { key: '/sales/statements', label: 'Statements', description: 'Generate customer account statements', parentKey: 'sales' },
      { key: '/sales/messages', label: 'Message Center', description: 'Customer inquiries and CEO bulk SMS broadcasts', parentKey: 'settings' },
    ],
  },
  {
    id: 'inventory',
    label: 'Inventory & Stock',
    parentKey: 'inventory',
    excludeIndustries: ['mobile_money_services'],
    description: 'Stock quantities, receiving deliveries, and supplier purchase orders.',
    items: [
      { key: '/inventory/stock', label: 'Stock Levels', description: 'Track stock on hand and receive materials', parentKey: 'inventory' },
      { key: '/inventory/purchases', label: 'Purchase Orders', description: 'Create and manage supplier orders', parentKey: 'inventory' },
    ],
  },
  {
    id: 'operations',
    label: 'Printing Press Operations',
    parentKey: 'operations',
    industries: ['printing_press'],
    description: 'Workshop job orders and printing press production tracking.',
    items: [
      { key: '/industry/print-jobs', label: 'Print Jobs', description: 'Log, assign, and update print jobs', parentKey: 'operations' },
    ],
  },
  {
    id: 'printing_accounting',
    label: 'Printing Press Accounting',
    parentKey: 'finance',
    industries: ['printing_press'],
    description:
      'Complete double-entry accounting module exclusive to G’GAP Printing Press — covers accounts, sales, expenses, AR/AP, banking, payroll, assets, taxes, SSNIT, loans, statements, ledger, and audit trail.',
    items: [
      { key: '/accounting', label: 'Accounting Dashboard', description: 'Revenue, cost of sales, gross/net profit, cash/bank/MoMo, and debts overview', parentKey: 'finance' },
      { key: '/accounting/accounts', label: 'Chart of Accounts', description: 'Manage printing press asset, liability, equity, revenue, and expense accounts', parentKey: 'finance' },
      { key: '/accounting/sales', label: 'Daily Sales Account', description: 'Review daily paid and credit sales posted from orders and invoices', parentKey: 'sales' },
      { key: '/accounting/expenses', label: 'Daily Expenses Account', description: 'Record, approve, and manage daily business expenses', parentKey: 'sales' },
      { key: '/accounting/receivables', label: 'Customer Debts (AR)', description: 'Track customer balances, due dates, and partial repayments', parentKey: 'sales' },
      { key: '/accounting/payables', label: 'Supplier Debts (AP)', description: 'Track credit purchases and supplier payments due', parentKey: 'finance' },
      { key: '/accounting/cash-bank', label: 'Cash, Bank & MoMo', description: 'Track cash in hand, bank accounts, MoMo wallets, and transfers', parentKey: 'finance' },
      { key: '/accounting/payroll', label: 'Payroll Account', description: 'Payroll postings, PAYE, and SSNIT remittance accounting', parentKey: 'finance' },
      { key: '/accounting/assets', label: 'Fixed Assets & Register', description: 'Equipment register, depreciation schedules, custodians, and maintenance', parentKey: 'finance' },
      { key: '/accounting/taxes', label: 'PAYE, GRA Taxes & SSNIT', description: 'Tax schedules, SSNIT filings, and statutory obligations', parentKey: 'finance' },
      { key: '/accounting/closing', label: 'Daily Closing', description: 'End-of-day cash, MoMo, susu, and deposit reconciliation', parentKey: 'finance' },
      { key: '/accounting/year-end', label: 'Year-End / Period Close', description: 'Lock closed accounting periods and roll retained earnings', parentKey: 'finance' },
      { key: '/accounting/loans', label: 'Business Loans', description: 'Track printing press loan schedules and repayments', parentKey: 'finance' },
      { key: '/accounting/insurance', label: 'Personal Insurance', description: 'Private CEO insurance policies and premium tracking', parentKey: 'finance', lockMode: 'ceo_only' },
      { key: '/accounting/statements', label: 'Financial Statements', description: 'Income statement, balance sheet, cash flow, and trial balance', parentKey: 'reports' },
      { key: '/accounting/ledger', label: 'General Ledger & Journal', description: 'Inspect double-entry journal lines and running account balances', parentKey: 'finance' },
      { key: '/accounting/reports', label: 'Reports & Export', description: 'Daily, weekly, monthly, quarterly, and annual report exports', parentKey: 'reports' },
      { key: '/accounting/audit', label: 'Audit Trail', description: 'Inspect printing press accounting activity and automated checks', parentKey: 'audit' },
    ],
  },
  {
    id: 'laundry',
    label: 'Laundry Operations',
    parentKey: 'operations',
    industries: ['laundry'],
    description: 'Order board, ready rack, deliveries, corporate contracts, claims, and petty cash.',
    items: [
      { key: '/industry/laundry-board', label: 'Order Board', description: 'Track garments through washing, ironing, and quality stages', parentKey: 'operations' },
      { key: '/laundry/ready-rack', label: 'Ready Rack & Pickup', description: 'Manage finished orders waiting for client collection', parentKey: 'operations' },
      { key: '/laundry/deliveries', label: 'Pickup & Delivery', description: 'Schedule and confirm client pickup and drop-off runs', parentKey: 'operations' },
      { key: '/laundry/contracts', label: 'Corporate & Hotel', description: 'Manage recurring hotel, school, and corporate accounts', parentKey: 'operations' },
      { key: '/laundry/claims', label: 'Claims & Re-Wash', description: 'Log garment damage claims, complaints, and re-wash tickets', parentKey: 'operations' },
      { key: '/laundry/cashout', label: 'Cashout & Petty Cash', description: 'Record laundry branch cashouts and daily petty cash floats', parentKey: 'finance' },
    ],
  },
  {
    id: 'cold_store',
    label: 'Cold Store Operations',
    parentKey: 'operations',
    industries: ['cold_store'],
    description: 'Dispatch board, cold room temperature logs, wholesale accounts, spoilage claims, and cashouts.',
    items: [
      { key: '/cold-store/dispatch', label: 'Order & Dispatch Board', description: 'Prepare, weigh, and dispatch frozen goods orders', parentKey: 'operations' },
      { key: '/cold-store/rooms', label: 'Cold Rooms & Temp Log', description: 'Monitor cold room capacities and temperature checks', parentKey: 'operations' },
      { key: '/cold-store/wholesale', label: 'Wholesale Buyers', description: 'Manage bulk buyers and recurring cold-chain supply schedules', parentKey: 'operations' },
      { key: '/cold-store/claims', label: 'Spoilage & Claims', description: 'Log damaged/thawed cartons and buyer credit claims', parentKey: 'operations' },
      { key: '/cold-store/cashout', label: 'Cashout & Petty Cash', description: 'Record cold store cashouts and daily petty cash floats', parentKey: 'finance' },
    ],
  },
  {
    id: 'warehouse',
    label: 'Construction Warehouse Operations',
    parentKey: 'operations',
    industries: ['construction_warehouse'],
    description: 'Dispatch gate passes, yard bins, contractor projects, trucks/equipment, returns, and cashouts.',
    items: [
      { key: '/warehouse/dispatch', label: 'Dispatch & Gate Pass', description: 'Issue site dispatch notes and security gate passes', parentKey: 'operations' },
      { key: '/warehouse/yard', label: 'Yard & Bin Stock', description: 'Track cement, iron rods, timber, and yard storage bins', parentKey: 'operations' },
      { key: '/warehouse/contractors', label: 'Contractors & Projects', description: 'Manage contractor accounts and active project sites', parentKey: 'operations' },
      { key: '/warehouse/equipment', label: 'Trucks & Equipment', description: 'Track haulage trucks, loaders, fuel, and servicing', parentKey: 'operations' },
      { key: '/warehouse/claims', label: 'Returns & Breakage', description: 'Log returned materials, short deliveries, and breakage', parentKey: 'operations' },
      { key: '/warehouse/cashout', label: 'Cashout & Petty Cash', description: 'Record yard cashouts and daily petty cash floats', parentKey: 'finance' },
    ],
  },
  {
    id: 'sachet_water',
    label: 'Sachet Water Production & Distribution',
    parentKey: 'operations',
    industries: ['sachet_water'],
    description: 'Production batches, raw materials, finished goods, QC, deliveries, maintenance, reports, and plant settings.',
    items: [
      { key: '/water/production', label: 'Production Management', description: 'Plan, record, and approve sachet water batches', parentKey: 'operations' },
      { key: '/water/materials', label: 'Raw Materials Ledger', description: 'Track packaging film, chemicals, filters, and movements', parentKey: 'inventory' },
      { key: '/water/finished-goods', label: 'Finished Products', description: 'Track finished bags stock and authorised adjustments', parentKey: 'operations' },
      { key: '/water/quality', label: 'Quality Control', description: 'Log lab inspections, UV/filter checks, and approvals', parentKey: 'operations' },
      { key: '/water/deliveries', label: 'Delivery & Distribution', description: 'Dispatch invoice-linked orders and track drivers', parentKey: 'operations' },
      { key: '/water/distributors', label: 'Distributors', description: 'Manage distributor territories and commercial terms', parentKey: 'sales' },
      { key: '/water/returns', label: 'Returns & Damaged', description: 'Inspect returned bags and restock saleable goods', parentKey: 'operations' },
      { key: '/water/maintenance', label: 'Machine Maintenance', description: 'Log machine faults, repairs, downtime, and servicing', parentKey: 'operations' },
      { key: '/water/reports', label: 'Water Reports & Analytics', description: 'Production, P&L, inventory, distribution, and QC reports', parentKey: 'reports' },
      { key: '/water/settings', label: 'Water Settings', description: 'Product sizes, packaging defaults, pricing, and QC limits', parentKey: 'settings' },
    ],
  },
  {
    id: 'momo',
    label: 'Mobile Money (MoMo)',
    parentKey: 'finance',
    industries: ['mobile_money_services'],
    description: 'Daily MoMo float balances, commission reporting, and MoMo journal entries.',
    items: [
      { key: '/momo/balances', label: 'Daily Balances', description: 'Record opening/closing MoMo float balances', parentKey: 'finance' },
      { key: '/finance/momo-report', label: 'MoMo Report', description: 'View Mobile Money commission and summary reports', parentKey: 'reports' },
      { key: '/finance/journal', label: 'MoMo & General Journal', description: 'View and post MoMo journal entries', parentKey: 'finance' },
    ],
  },
  {
    id: 'finance',
    label: 'Finance & Banking',
    parentKey: 'finance',
    excludeIndustries: ['printing_press'],
    description: 'Expenses, cash & liquidity, ledgers, journals, taxes, daily closing, year-end close, assets, loans, and insurance.',
    items: [
      { key: '/finance/expense-entry', label: 'Expenses', description: 'Record office and operational expenses', parentKey: 'finance' },
      { key: '/finance/liquidity', label: 'Cash & Liquidity', description: 'Manage bank, cash, and MoMo accounts', parentKey: 'finance' },
      { key: '/finance/accounts', label: 'Chart of Accounts', description: 'Configure accounting categories', parentKey: 'finance', excludeIndustries: ['mobile_money_services'] },
      { key: '/finance/ledger', label: 'Ledger & Trial Balance', description: 'Inspect account ledgers and trial balance', parentKey: 'finance' },
      { key: '/finance/journal', label: 'General Journal', description: 'View and post journal entries', parentKey: 'finance', excludeIndustries: ['mobile_money_services'] },
      { key: '/finance/taxes', label: 'PAYE & GRA Taxes', description: 'Tax schedules and statutory filings', parentKey: 'finance', excludeIndustries: ['mobile_money_services'] },
      { key: '/finance/closing', label: 'Daily Closing', description: 'End-of-day cash, MoMo, susu & deposit reconciliation', parentKey: 'finance', excludeIndustries: ['mobile_money_services'] },
      { key: '/finance/year-end', label: 'Year-End / Period Close', description: 'Close fiscal periods and transfer net result to retained earnings', parentKey: 'finance' },
      { key: '/finance/loans', label: 'Business Loans', description: 'Track business loan schedules and repayments', parentKey: 'finance', excludeIndustries: ['mobile_money_services'] },
      { key: '/finance/assets', label: 'Fixed Assets Register', description: 'Record fixed assets, depreciation schedules, custodians, and maintenance', parentKey: 'finance' },
      { key: '/finance/insurance', label: 'Personal Insurance', description: 'Private CEO insurance policies and premium tracking', parentKey: 'finance', lockMode: 'ceo_only' },
      { key: '/finance/audit', label: 'Audit Log', description: 'Inspect system activity and audit findings', parentKey: 'audit', excludeIndustries: ['mobile_money_services'] },
      { key: '/finance/monthly', label: 'Monthly Report', description: 'Monthly income and expense comparison', parentKey: 'reports', excludeIndustries: ['mobile_money_services'] },
      { key: '/finance/reports', label: 'Financial Summary', description: 'Profit & loss and balance sheet summaries', parentKey: 'reports' },
    ],
  },
  {
    id: 'reports',
    label: 'Reports & Reviews',
    parentKey: 'reports',
    excludeIndustries: ['mobile_money_services'],
    description: 'Centralized business reports and customer service reviews.',
    items: [
      { key: '/reports', label: 'Reports Centre', description: 'Download and inspect cross-module reports', parentKey: 'reports' },
      { key: '/reports/service-reviews', label: 'Customer Reviews', description: 'View and moderate customer service ratings', parentKey: 'reports' },
    ],
  },
  {
    id: 'hr',
    label: 'HR & Payroll',
    parentKey: 'hr',
    description: 'Self-service payslips/savings/loans, employees, HR operations, payroll runs, recruitment, and apprenticeship.',
    items: [
      { key: '/payroll/my-payslip', label: 'My Payslip', description: 'Staff self-service payslip viewer', parentKey: 'hr', lockMode: 'always_open' },
      { key: '/payroll/savings', label: 'Employee Savings', description: 'Personal staff savings balances and withdrawal requests', parentKey: 'hr', lockMode: 'always_open', excludeIndustries: ['mobile_money_services'] },
      { key: '/payroll/loans', label: 'Staff Loans', description: 'Personal staff loan requests and repayment tracking', parentKey: 'hr', lockMode: 'always_open', excludeIndustries: ['mobile_money_services'] },
      { key: '/payroll/employees', label: 'Employees', description: 'Manage staff profiles and contracts', parentKey: 'hr' },
      { key: '/payroll/hr', label: 'HR Operations Centre', description: 'Attendance, leave, letters, and HR actions', parentKey: 'hr' },
      { key: '/payroll/components', label: 'Allowances & Deductions', description: 'Configure recurring pay components', parentKey: 'hr', excludeIndustries: ['mobile_money_services'] },
      { key: '/payroll/runs', label: 'Payroll Runs', description: 'Prepare, approve, and issue monthly payroll', parentKey: 'hr' },
      { key: '/payroll/journal', label: 'Payroll Journal', description: 'Review payroll accounting postings', parentKey: 'hr', excludeIndustries: ['mobile_money_services'] },
      { key: '/payroll/recruitment', label: 'Recruitment', description: 'Manage job vacancies and applications', parentKey: 'hr', excludeIndustries: ['mobile_money_services'] },
      { key: '/payroll/apprenticeship', label: 'Apprenticeship', description: 'Manage training programmes, vouchers, and applicants', parentKey: 'hr', excludeIndustries: ['mobile_money_services'] },
      { key: '/payroll/apprenticeship-free', label: 'Free Form Grants', description: 'Approve free apprenticeship form fee waivers', parentKey: 'hr', excludeIndustries: ['mobile_money_services'] },
    ],
  },
  {
    id: 'admin',
    label: 'Administration & Settings',
    parentKey: 'settings',
    description: 'Business configuration, offline sync, user management, access control, and data recovery.',
    items: [
      { key: '/businesses/settings', label: 'Business Settings', description: 'Logo, invoice layout, SMS gateway, and Paystack keys', parentKey: 'settings' },
      { key: '/settings', label: 'Website & Global Settings', description: 'Workspace-wide defaults and tax configuration', parentKey: 'settings' },
      { key: '/sales/messages', label: 'Message Center', description: 'Customer inquiries and CEO bulk SMS broadcasts', parentKey: 'settings', industries: ['mobile_money_services'] },
      { key: '/sync', label: 'Sync & Offline Outbox', description: 'View queued offline actions and sync state', parentKey: 'settings', lockMode: 'always_open' },
      { key: '/users', label: 'People & Access', description: 'Create users, transfer staff, and manage logins', parentKey: 'settings', lockMode: 'ceo_only' },
      { key: '/admin/control-access', label: 'Control Access Dashboard', description: 'Configure separate role and module permissions per business unit', parentKey: 'settings', lockMode: 'ceo_only' },
      { key: '/admin/data-restore', label: 'Data Reset & Restore', description: 'Reset transactional data and restore backups', parentKey: 'settings', lockMode: 'ceo_only' },
    ],
  },
];

export const ACTION_PERMISSIONS: { key: PermissionKey; label: string; description: string }[] = [
  {
    key: 'suppliersPay',
    label: 'Pay Suppliers',
    description: 'Allow recording supplier payouts and bank/MoMo disbursements.',
  },
  {
    key: 'audit',
    label: 'Run System Audit',
    description: 'Allow running automated accounting checks and inspecting audit trail logs.',
  },
  {
    key: 'deleteRecords',
    label: 'Delete / Archive Records',
    description: 'Allow deleting or archiving existing invoices, expenses, and records.',
  },
];

function matchesIndustryFilter(
  entry: { industries?: IndustryKey[]; excludeIndustries?: IndustryKey[] },
  industry?: IndustryKey
): boolean {
  if (!industry) return true;
  if (entry.industries && !entry.industries.includes(industry)) return false;
  if (entry.excludeIndustries && entry.excludeIndustries.includes(industry)) return false;
  return true;
}

/** Return every section and page in the system relevant to a specific business unit industry. */
export function getPermissionSectionsForIndustry(industry?: IndustryKey): PermissionSectionDef[] {
  return PERMISSION_SECTIONS.filter((sec) => matchesIndustryFilter(sec, industry))
    .map((sec) => ({
      ...sec,
      items: sec.items.filter((it) => matchesIndustryFilter(it, industry)),
    }))
    .filter((sec) => sec.items.length > 0);
}

export const ITEM_DEF_BY_KEY: Record<string, PermissionItemDef> = (() => {
  const map: Record<string, PermissionItemDef> = {};
  for (const section of PERMISSION_SECTIONS) {
    for (const item of section.items) {
      if (!map[item.key]) {
        map[item.key] = item;
      }
    }
  }
  return map;
})();

export const ALL_PERMISSION_ITEM_KEYS: string[] = Object.keys(ITEM_DEF_BY_KEY);

/** Editable item keys only (excludes CEO-only and always-open locked routes). */
export const CONFIGURABLE_PERMISSION_ITEM_KEYS: string[] = ALL_PERMISSION_ITEM_KEYS.filter(
  (key) => !ITEM_DEF_BY_KEY[key]?.lockMode
);

export const PERMISSION_LABELS: Record<PermissionKey | 'ceo_only', string> = {
  sales: 'Sales & Invoicing',
  operations: 'Operations & Production',
  inventory: 'Inventory & Stock',
  finance: 'Finance & Banking',
  hr: 'HR & Payroll Administration',
  reports: 'Reports & Analytics',
  settings: 'System & Business Settings',
  suppliersPay: 'Supplier Payments',
  audit: 'Audit Log & Trail',
  deleteRecords: 'Delete Records',
  ceo_only: 'CEO / Administrator Access',
};

export const FALLBACK_ROLE_PERMISSIONS: RolePermissionConfig = {
  ceo: {
    sales: true,
    operations: true,
    inventory: true,
    finance: true,
    hr: true,
    reports: true,
    settings: true,
    suppliersPay: true,
    audit: true,
    deleteRecords: true,
  },
  business_manager: {
    sales: true,
    operations: true,
    inventory: true,
    finance: true,
    hr: true,
    reports: true,
    settings: false,
    suppliersPay: true,
    audit: true,
    deleteRecords: false,
  },
  branch_manager: {
    sales: true,
    operations: true,
    inventory: true,
    finance: false,
    hr: false,
    reports: true,
    settings: false,
    suppliersPay: false,
    audit: false,
    deleteRecords: false,
  },
  accountant: {
    sales: true,
    operations: false,
    inventory: false,
    finance: true,
    hr: true,
    reports: true,
    settings: false,
    suppliersPay: true,
    audit: true,
    deleteRecords: false,
  },
  account_officer: {
    sales: true,
    operations: false,
    inventory: false,
    finance: true,
    hr: false,
    reports: true,
    settings: false,
    suppliersPay: false,
    audit: false,
    deleteRecords: false,
  },
  hr_manager: {
    sales: false,
    operations: false,
    inventory: false,
    finance: false,
    hr: true,
    reports: false,
    settings: false,
    suppliersPay: false,
    audit: false,
    deleteRecords: false,
  },
  sales_officer: {
    sales: true,
    operations: true,
    inventory: true,
    finance: false,
    hr: false,
    reports: false,
    settings: false,
    suppliersPay: false,
    audit: false,
    deleteRecords: false,
  },
  cashier: {
    sales: true,
    operations: false,
    inventory: false,
    finance: false,
    hr: false,
    reports: false,
    settings: false,
    suppliersPay: false,
    audit: false,
    deleteRecords: false,
  },
  supervisor: {
    sales: false,
    operations: true,
    inventory: true,
    finance: false,
    hr: false,
    reports: false,
    settings: false,
    suppliersPay: false,
    audit: false,
    deleteRecords: false,
  },
  staff: {
    sales: false,
    operations: true,
    inventory: false,
    finance: false,
    hr: false,
    reports: false,
    settings: false,
    suppliersPay: false,
    audit: false,
    deleteRecords: false,
  },
};

/** Deep-clone a RolePermissionConfig so edits never leak between business units. */
export function cloneRolePermissions(source?: RolePermissionConfig): RolePermissionConfig {
  const result: RolePermissionConfig = {};
  const roleKeys = new Set([
    ...Object.keys(FALLBACK_ROLE_PERMISSIONS),
    ...Object.keys(source || {}),
  ]);
  for (const roleKey of roleKeys) {
    if (roleKey === '__proto__' || roleKey === 'constructor' || roleKey === 'prototype') continue;
    const base = FALLBACK_ROLE_PERMISSIONS[roleKey] || {};
    const incoming = source && Object.prototype.hasOwnProperty.call(source, roleKey) ? source[roleKey] : undefined;
    const cleanItems: Record<string, boolean> = {};
    if (incoming?.items && typeof incoming.items === 'object') {
      for (const [itemKey, itemVal] of Object.entries(incoming.items)) {
        if (
          itemKey !== '__proto__' &&
          itemKey !== 'constructor' &&
          itemKey !== 'prototype' &&
          typeof itemVal === 'boolean'
        ) {
          cleanItems[itemKey] = itemVal;
        }
      }
    }
    result[roleKey] = {
      sales: typeof incoming?.sales === 'boolean' ? incoming.sales : Boolean(base.sales),
      operations: typeof incoming?.operations === 'boolean' ? incoming.operations : Boolean(base.operations),
      inventory: typeof incoming?.inventory === 'boolean' ? incoming.inventory : Boolean(base.inventory),
      finance: typeof incoming?.finance === 'boolean' ? incoming.finance : Boolean(base.finance),
      hr: typeof incoming?.hr === 'boolean' ? incoming.hr : Boolean(base.hr),
      reports: typeof incoming?.reports === 'boolean' ? incoming.reports : Boolean(base.reports),
      settings: typeof incoming?.settings === 'boolean' ? incoming.settings : Boolean(base.settings),
      suppliersPay: typeof incoming?.suppliersPay === 'boolean' ? incoming.suppliersPay : Boolean(base.suppliersPay),
      audit: typeof incoming?.audit === 'boolean' ? incoming.audit : Boolean(base.audit),
      deleteRecords: typeof incoming?.deleteRecords === 'boolean' ? incoming.deleteRecords : Boolean(base.deleteRecords),
      items: cleanItems,
    };
  }
  return result;
}

/** Resolve the effective permission matrix for a given business unit, falling back to global defaults. */
export function resolveRolePermissionsForBusiness(
  globalPermissions: RolePermissionConfig | undefined,
  byBusinessPermissions: BusinessRolePermissionMap | undefined,
  businessId?: string | null
): RolePermissionConfig {
  if (
    businessId &&
    byBusinessPermissions &&
    Object.prototype.hasOwnProperty.call(byBusinessPermissions, businessId) &&
    byBusinessPermissions[businessId] &&
    typeof byBusinessPermissions[businessId] === 'object'
  ) {
    return byBusinessPermissions[businessId];
  }
  return globalPermissions || FALLBACK_ROLE_PERMISSIONS;
}

export function normalizePermissionPath(rawPath: string): string {
  const clean = (rawPath || '/').split('?')[0].replace(/\/+$/, '') || '/';
  if (/^\/businesses\/[^/]+\/settings(\/|$)/.test(clean)) {
    return '/businesses/settings';
  }
  if (clean === '/service-reviews' || clean.startsWith('/service-reviews/')) {
    return '/reports/service-reviews';
  }
  return clean;
}

export function matchPermissionItemKey(rawPath: string): string | null {
  const path = normalizePermissionPath(rawPath);
  if (ITEM_DEF_BY_KEY[path]) return path;
  // Longest-prefix match so nested routes (e.g. /sales/invoices/123) inherit /sales/invoices
  let best: string | null = null;
  for (const key of ALL_PERMISSION_ITEM_KEYS) {
    if (path.startsWith(`${key}/`) && (!best || key.length > best.length)) {
      best = key;
    }
  }
  return best;
}

export function hasRolePermission(
  role: UserRoleCode | string | undefined,
  rolePermissions: RolePermissionConfig | undefined,
  key: PermissionKey
): boolean {
  if (!role) return false;
  if (role === 'ceo') return true;
  const live = rolePermissions?.[role];
  if (live && typeof live[key] === 'boolean') {
    return Boolean(live[key]);
  }
  return Boolean(FALLBACK_ROLE_PERMISSIONS[role]?.[key]);
}

export function hasItemPermission(
  role: UserRoleCode | string | undefined,
  rolePermissions: RolePermissionConfig | undefined,
  itemKey: string,
  fallbackSectionKey?: PermissionKey
): boolean {
  if (!role) return false;
  if (role === 'ceo') return true;
  const def = ITEM_DEF_BY_KEY[itemKey];
  if (def?.lockMode === 'ceo_only') return false;
  if (def?.lockMode === 'always_open') return true;
  const liveItems = rolePermissions?.[role]?.items;
  if (liveItems && typeof liveItems[itemKey] === 'boolean') {
    return Boolean(liveItems[itemKey]);
  }
  const parentKey = fallbackSectionKey || def?.parentKey;
  if (!parentKey) return true;
  return hasRolePermission(role, rolePermissions, parentKey);
}

export function getSectionPermissionState(
  role: UserRoleCode | string | undefined,
  rolePermissions: RolePermissionConfig | undefined,
  section: PermissionSectionDef
): {
  state: 'all' | 'some' | 'none';
  enabledCount: number;
  totalCount: number;
  configurableCount: number;
  lockedCount: number;
} {
  const configurable = section.items.filter((it) => !it.lockMode);
  const lockedCount = section.items.length - configurable.length;
  const totalCount = configurable.length;
  if (totalCount === 0) {
    return {
      state: role === 'ceo' ? 'all' : section.items.some((it) => it.lockMode === 'always_open') ? 'some' : 'none',
      enabledCount: 0,
      totalCount: 0,
      configurableCount: 0,
      lockedCount,
    };
  }
  if (role === 'ceo') {
    return { state: 'all', enabledCount: totalCount, totalCount, configurableCount: totalCount, lockedCount };
  }
  let enabledCount = 0;
  for (const item of configurable) {
    if (hasItemPermission(role, rolePermissions, item.key, item.parentKey)) {
      enabledCount += 1;
    }
  }
  const state = enabledCount === 0 ? 'none' : enabledCount === totalCount ? 'all' : 'some';
  return { state, enabledCount, totalCount, configurableCount: totalCount, lockedCount };
}

export function getRequiredPermissionForPath(rawPath: string): RequiredAccess {
  const path = (rawPath || '/').split('?')[0].replace(/\/+$/, '') || '/';

  // CEO-only administration & document edit pages
  if (
    path === '/users' ||
    path.startsWith('/users/') ||
    path === '/admin/control-access' ||
    path.startsWith('/admin/control-access/') ||
    path === '/admin/data-restore' ||
    path.startsWith('/admin/data-restore/') ||
    path === '/businesses/new' ||
    path === '/finance/insurance' ||
    path.startsWith('/finance/insurance/') ||
    path === '/accounting/insurance' ||
    path.startsWith('/accounting/insurance/') ||
    /^\/sales\/(invoices|quotations)\/[^/]+\/edit$/.test(path)
  ) {
    return 'ceo_only';
  }

  // Self-service & core landing routes always open to authenticated users
  if (
    path === '/hub' ||
    path === '/businesses' ||
    path === '/profile' ||
    path === '/sync' ||
    path === '/payroll/my-payslip' ||
    path === '/payroll/savings' ||
    path === '/payroll/loans'
  ) {
    return null;
  }

  // Business settings tab vs general overview
  if (/^\/businesses\/[^/]+\/settings(\/|$)/.test(path)) {
    return 'settings';
  }
  if (path.startsWith('/businesses/')) {
    return null;
  }

  // Exact item match
  const itemKey = matchPermissionItemKey(path);
  if (itemKey && ITEM_DEF_BY_KEY[itemKey]) {
    if (ITEM_DEF_BY_KEY[itemKey].lockMode === 'ceo_only') return 'ceo_only';
    if (ITEM_DEF_BY_KEY[itemKey].lockMode === 'always_open') return null;
    return ITEM_DEF_BY_KEY[itemKey].parentKey;
  }

  // Global settings
  if (path === '/settings' || path.startsWith('/settings/')) {
    return 'settings';
  }

  // Sales
  if (path === '/sales/messages' || path.startsWith('/sales/messages/')) {
    return 'settings';
  }
  if (path.startsWith('/sales/')) {
    return 'sales';
  }

  // Inventory
  if (path.startsWith('/inventory/')) {
    return 'inventory';
  }

  // Laundry Cashout (finance) & Laundry Operations
  if (path === '/laundry/cashout' || path.startsWith('/laundry/cashout/')) {
    return 'finance';
  }
  if (path.startsWith('/laundry/')) {
    return 'operations';
  }

  // Cold Store Cashout (finance) & Operations
  if (path === '/cold-store/cashout' || path.startsWith('/cold-store/cashout/')) {
    return 'finance';
  }
  if (path.startsWith('/cold-store/')) {
    return 'operations';
  }

  // Construction Warehouse Cashout (finance) & Operations
  if (path === '/warehouse/cashout' || path.startsWith('/warehouse/cashout/')) {
    return 'finance';
  }
  if (path.startsWith('/warehouse/')) {
    return 'operations';
  }

  // Sachet Water Production & Distribution
  if (path === '/water/reports' || path.startsWith('/water/reports/')) {
    return 'reports';
  }
  if (path === '/water/settings' || path.startsWith('/water/settings/')) {
    return 'settings';
  }
  if (path === '/water/materials' || path.startsWith('/water/materials/')) {
    return 'inventory';
  }
  if (path === '/water/distributors' || path.startsWith('/water/distributors/')) {
    return 'sales';
  }
  if (path.startsWith('/water/')) {
    return 'operations';
  }

  // Operations / Print Jobs
  if (path.startsWith('/industry/')) {
    return 'operations';
  }

  // Reports
  if (
    path === '/reports' ||
    path.startsWith('/reports/') ||
    path === '/service-reviews' ||
    path === '/finance/reports' ||
    path === '/finance/monthly' ||
    path === '/finance/momo-report' ||
    path === '/accounting/reports' ||
    path === '/accounting/statements'
  ) {
    return 'reports';
  }

  // Audit log
  if (
    path === '/finance/audit' ||
    path.startsWith('/finance/audit/') ||
    path === '/accounting/audit' ||
    path.startsWith('/accounting/audit/')
  ) {
    return 'audit';
  }

  // G'GAP Printing Press Accounting Module
  if (path === '/accounting' || path.startsWith('/accounting/')) {
    if (
      path === '/accounting/sales' ||
      path === '/accounting/receivables' ||
      path === '/accounting/expenses'
    ) {
      return 'sales';
    }
    return 'finance';
  }

  // Finance & Mobile Money
  if (path.startsWith('/finance/') || path.startsWith('/momo/')) {
    return 'finance';
  }

  // HR & Payroll admin pages
  if (path.startsWith('/payroll/')) {
    return 'hr';
  }

  return null;
}

export function canAccessPath(
  role: UserRoleCode | string | undefined,
  rolePermissions: RolePermissionConfig | undefined,
  rawPath: string
): boolean {
  if (!role) return false;
  if (role === 'ceo') return true;
  const req = getRequiredPermissionForPath(rawPath);
  if (!req) return true;
  if (req === 'ceo_only') return false;

  const itemKey = matchPermissionItemKey(rawPath);
  if (itemKey) {
    return hasItemPermission(role, rolePermissions, itemKey, req);
  }
  return hasRolePermission(role, rolePermissions, req);
}
