import type { RolePermissionConfig, UserRoleCode } from '../types/ggap';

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

export interface PermissionItemDef {
  key: string;
  label: string;
  description: string;
  parentKey: PermissionKey;
}

export interface PermissionSectionDef {
  id: string;
  label: string;
  parentKey: PermissionKey;
  description: string;
  items: PermissionItemDef[];
}

export const PERMISSION_SECTIONS: PermissionSectionDef[] = [
  {
    id: 'sales',
    label: 'Sales & Billing',
    parentKey: 'sales',
    description: 'Customers, suppliers, catalog items, quotations, invoices, payments, and statements.',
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
    description: 'Stock quantities, receiving deliveries, and supplier purchase orders.',
    items: [
      { key: '/inventory/stock', label: 'Stock Levels', description: 'Track stock on hand and receive materials', parentKey: 'inventory' },
      { key: '/inventory/purchases', label: 'Purchase Orders', description: 'Create and manage supplier orders', parentKey: 'inventory' },
    ],
  },
  {
    id: 'operations',
    label: 'Operations & Print Jobs',
    parentKey: 'operations',
    description: 'Workshop job orders and printing press production tracking.',
    items: [
      { key: '/industry/print-jobs', label: 'Print Jobs', description: 'Log, assign, and update print jobs', parentKey: 'operations' },
    ],
  },
  {
    id: 'sachet_water',
    label: 'Sachet Water Production & Distribution',
    parentKey: 'operations',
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
    description: 'Daily MoMo float balances and MoMo business reporting.',
    items: [
      { key: '/momo/balances', label: 'Daily Balances', description: 'Record opening/closing MoMo float balances', parentKey: 'finance' },
      { key: '/finance/momo-report', label: 'MoMo Report', description: 'View Mobile Money commission and summary reports', parentKey: 'reports' },
    ],
  },
  {
    id: 'finance',
    label: 'Finance & Banking',
    parentKey: 'finance',
    description: 'Expenses, cash & liquidity, ledgers, journals, taxes, daily closing, and loans.',
    items: [
      { key: '/finance/expense-entry', label: 'Expenses', description: 'Record office and operational expenses', parentKey: 'finance' },
      { key: '/finance/liquidity', label: 'Cash & Liquidity', description: 'Manage bank, cash, and MoMo accounts', parentKey: 'finance' },
      { key: '/finance/accounts', label: 'Chart of Accounts', description: 'Configure accounting categories', parentKey: 'finance' },
      { key: '/finance/ledger', label: 'Ledger & Trial Balance', description: 'Inspect account ledgers and trial balance', parentKey: 'finance' },
      { key: '/finance/journal', label: 'General Journal', description: 'View and post journal entries', parentKey: 'finance' },
      { key: '/finance/taxes', label: 'PAYE & GRA Taxes', description: 'Tax schedules and statutory filings', parentKey: 'finance' },
      { key: '/finance/closing', label: 'Daily Closing', description: 'End-of-day cash, MoMo, susu & deposit reconciliation', parentKey: 'finance' },
      { key: '/finance/loans', label: 'Business Loans', description: 'Track business loan schedules and repayments', parentKey: 'finance' },
      { key: '/finance/assets', label: 'Fixed Assets Register', description: 'Record fixed assets, depreciation schedules, custodians, and maintenance', parentKey: 'finance' },
      { key: '/finance/audit', label: 'Audit Log', description: 'Inspect system activity and audit findings', parentKey: 'audit' },
      { key: '/finance/monthly', label: 'Monthly Report', description: 'Monthly income and expense comparison', parentKey: 'reports' },
      { key: '/finance/reports', label: 'Financial Summary', description: 'Profit & loss and balance sheet summaries', parentKey: 'reports' },
    ],
  },
  {
    id: 'hr',
    label: 'HR & Payroll',
    parentKey: 'hr',
    description: 'Employees, HR operations, payroll runs, recruitment, and apprenticeship.',
    items: [
      { key: '/payroll/employees', label: 'Employees', description: 'Manage staff profiles and contracts', parentKey: 'hr' },
      { key: '/payroll/hr', label: 'HR Operations Centre', description: 'Attendance, leave, letters, and HR actions', parentKey: 'hr' },
      { key: '/payroll/components', label: 'Allowances & Deductions', description: 'Configure recurring pay components', parentKey: 'hr' },
      { key: '/payroll/runs', label: 'Payroll Runs', description: 'Prepare, approve, and issue monthly payroll', parentKey: 'hr' },
      { key: '/payroll/journal', label: 'Payroll Journal', description: 'Review payroll accounting postings', parentKey: 'hr' },
      { key: '/payroll/recruitment', label: 'Recruitment', description: 'Manage job vacancies and applications', parentKey: 'hr' },
      { key: '/payroll/apprenticeship', label: 'Apprenticeship', description: 'Manage training programmes, vouchers, and applicants', parentKey: 'hr' },
      { key: '/payroll/apprenticeship-free', label: 'Free Form Grants', description: 'Approve free apprenticeship form fee waivers', parentKey: 'hr' },
    ],
  },
  {
    id: 'reports',
    label: 'Reports & Reviews',
    parentKey: 'reports',
    description: 'Centralized business reports and customer service reviews.',
    items: [
      { key: '/reports', label: 'Reports Centre', description: 'Download and inspect cross-module reports', parentKey: 'reports' },
      { key: '/reports/service-reviews', label: 'Customer Reviews', description: 'View and moderate customer service ratings', parentKey: 'reports' },
    ],
  },
  {
    id: 'settings',
    label: 'Settings & Configuration',
    parentKey: 'settings',
    description: 'Business logos, Paystack/SMS setup, and global workspace preferences.',
    items: [
      { key: '/businesses/settings', label: 'Business Settings', description: 'Logo, invoice layout, SMS gateway, and Paystack keys', parentKey: 'settings' },
      { key: '/settings', label: 'Global Settings', description: 'Workspace-wide defaults and tax configuration', parentKey: 'settings' },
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

export const ITEM_DEF_BY_KEY: Record<string, PermissionItemDef> = Object.fromEntries(
  PERMISSION_SECTIONS.flatMap((section) => section.items.map((item) => [item.key, item]))
);

export const ALL_PERMISSION_ITEM_KEYS: string[] = Object.keys(ITEM_DEF_BY_KEY);

export const PERMISSION_LABELS: Record<PermissionKey | 'ceo_only', string> = {
  sales: 'Sales & Invoicing',
  operations: 'Operations & Print Jobs',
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
  const liveItems = rolePermissions?.[role]?.items;
  if (liveItems && typeof liveItems[itemKey] === 'boolean') {
    return Boolean(liveItems[itemKey]);
  }
  const def = ITEM_DEF_BY_KEY[itemKey];
  const parentKey = fallbackSectionKey || def?.parentKey;
  if (!parentKey) return true;
  return hasRolePermission(role, rolePermissions, parentKey);
}

export function getSectionPermissionState(
  role: UserRoleCode | string | undefined,
  rolePermissions: RolePermissionConfig | undefined,
  section: PermissionSectionDef
): { state: 'all' | 'some' | 'none'; enabledCount: number; totalCount: number } {
  const totalCount = section.items.length;
  if (totalCount === 0) return { state: 'none', enabledCount: 0, totalCount: 0 };
  if (role === 'ceo') return { state: 'all', enabledCount: totalCount, totalCount };
  let enabledCount = 0;
  for (const item of section.items) {
    if (hasItemPermission(role, rolePermissions, item.key, item.parentKey)) {
      enabledCount += 1;
    }
  }
  const state = enabledCount === 0 ? 'none' : enabledCount === totalCount ? 'all' : 'some';
  return { state, enabledCount, totalCount };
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
    path === '/finance/momo-report'
  ) {
    return 'reports';
  }

  // Audit log
  if (path === '/finance/audit' || path.startsWith('/finance/audit/')) {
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
