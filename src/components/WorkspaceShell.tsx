import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Archive,
  BadgeCent,
  Banknote,
  Bell,
  BookOpen,
  BookOpenCheck,
  Boxes,
  Briefcase,
  Building2,
  CalendarCheck,
  ChartColumn,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  ClipboardCheck,
  CloudOff,
  Coins,
  Contact,
  DatabaseBackup,
  Droplets,
  Factory,
  FileChartColumn,
  FilePenLine,
  FileSpreadsheet,
  FlaskConical,
  Gift,
  Globe,
  HandCoins,
  HardDrive,
  HardHat,
  Landmark,
  LayoutGrid,
  LogOut,
  Menu,
  MessageSquare,
  Moon,
  NotebookPen,
  Package,
  Plus,
  Printer,
  Receipt,
  RefreshCw,
  RotateCcw,
  Scale,
  Search,
  Send,
  Settings,
  ShieldAlert,
  ShieldCheck,
  Shirt,
  ShoppingCart,
  Smartphone,
  Snowflake,
  Sun,
  Thermometer,
  Truck,
  User,
  UserCheck,
  Users,
  Wallet,
  Warehouse,
  Wifi,
  Wrench,
  X,
  Zap,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { INDUSTRY_LABELS, formatDateTime } from '../lib/format';
import { readOutbox } from '../lib/outbox';
import { canAccessPath, resolveRolePermissionsForBusiness } from '../lib/permissions';
import {
  collectPendingPrintJobReminders,
  getDebtorCollectibleBalance,
} from '../lib/invoiceJobGate';
import { AnnouncementTickerBar } from './AnnouncementTickerBar';
import { PendingPrintJobsReminderModal } from './PendingPrintJobsReminderModal';

interface NavItem {
  to: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  adminOnly?: boolean;
}

interface NavGroup {
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  items: NavItem[];
}

export function WorkspaceShell({ children }: { children: React.ReactNode }) {
  const {
    path,
    navigate,
    user,
    workspace,
    activeBusiness,
    setActiveBusinessId,
    isAdmin,
    canCreateBusiness,
    dark,
    toggleDark,
    refreshTick,
    refreshApp,
    toast,
    signOut,
  } = useApp();
  const [refreshing, setRefreshing] = useState(false);

  const [collapsed, setCollapsed] = useState<boolean>(() => {
    try {
      return localStorage.getItem('ggap-sidebar-collapsed') === '1';
    } catch {
      return false;
    }
  });
  const [mobileOpen, setMobileOpen] = useState(false);
  const [bizMenuOpen, setBizMenuOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [online, setOnline] = useState(() => (typeof navigator !== 'undefined' ? navigator.onLine : true));
  const [outboxCount, setOutboxCount] = useState(() => readOutbox().length);
  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>({
    Sales: true,
    'Printing Press': true,
  });
  const [sidebarPanel, setSidebarPanel] = useState<'nav' | 'messages'>('nav');
  const [sidebarFilter, setSidebarFilter] = useState('');
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);
  const [readAlertIds, setReadAlertIds] = useState<string[]>(() => {
    try {
      const raw = localStorage.getItem('ggap-sidebar-read-msgs');
      return raw ? (JSON.parse(raw) as string[]) : [];
    } catch {
      return [];
    }
  });
  const [hoverTip, setHoverTip] = useState<{
    label: string;
    badge?: number | string;
    top: number;
    left: number;
  } | null>(null);
  const sidebarSearchRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setMobileOpen(false);
    setBizMenuOpen(false);
    setNotifOpen(false);
    setSearchOpen(false);
    setProfileMenuOpen(false);
  }, [path]);

  useEffect(() => {
    if (collapsed) {
      setSidebarPanel('nav');
      setProfileMenuOpen(false);
      setSidebarFilter('');
    } else {
      setHoverTip(null);
    }
  }, [collapsed]);

  function showHoverTip(
    el: HTMLElement | null,
    label: string,
    badge?: number | string
  ) {
    if (!el) return;
    const rect = el.getBoundingClientRect();
    setHoverTip({
      label,
      badge,
      top: rect.top + rect.height / 2,
      left: rect.right + 12,
    });
  }

  function hideHoverTip() {
    setHoverTip(null);
  }

  function markSidebarMsgRead(id: string) {
    setReadAlertIds((prev) => {
      if (prev.includes(id)) return prev;
      const next = [...prev.slice(-100), id];
      try {
        localStorage.setItem('ggap-sidebar-read-msgs', JSON.stringify(next));
      } catch {
        // ignore
      }
      return next;
    });
  }

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSearchOpen((prev) => !prev);
      } else if (e.key === 'Escape') {
        setSearchOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  useEffect(() => {
    const syncState = () => setOutboxCount(readOutbox().length);
    const onNet = () => setOnline(navigator.onLine);
    window.addEventListener('ggap-outbox-changed', syncState);
    window.addEventListener('online', onNet);
    window.addEventListener('offline', onNet);
    return () => {
      window.removeEventListener('ggap-outbox-changed', syncState);
      window.removeEventListener('online', onNet);
      window.removeEventListener('offline', onNet);
    };
  }, []);

  async function handleRefreshApp() {
    if (refreshing) return;
    setRefreshing(true);
    try {
      await refreshApp();
      toast('Application refreshed with latest data.');
    } catch (err) {
      toast((err as Error).message || 'Could not refresh application.', 'error');
    } finally {
      setRefreshing(false);
    }
  }

  function toggleCollapsed() {
    setCollapsed((c) => {
      const next = !c;
      try {
        localStorage.setItem('ggap-sidebar-collapsed', next ? '1' : '0');
      } catch {
        // ignore
      }
      return next;
    });
  }

  const isMomo = activeBusiness?.industry === 'mobile_money_services';
  const isPrinting = activeBusiness?.industry === 'printing_press';
  const isLaundry = activeBusiness?.industry === 'laundry';
  const isColdStore = activeBusiness?.industry === 'cold_store';
  const isWarehouse = activeBusiness?.industry === 'construction_warehouse';
  const isSachetWater = activeBusiness?.industry === 'sachet_water';

  const isCeo = user?.role === 'ceo';
  const topItems: NavItem[] = [
    ...(isCeo ? [{ to: '/hub', label: 'Dashboards', icon: LayoutGrid }] : []),
    { to: '/businesses', label: 'Businesses', icon: Building2 },
    ...(activeBusiness
      ? [{ to: `/businesses/${activeBusiness.id}`, label: 'Business Overview', icon: ChartColumn }]
      : []),
  ];

  const groups: NavGroup[] = isMomo
    ? [
        {
          label: 'Mobile Money',
          icon: Smartphone,
          items: [
            { to: '/momo/balances', label: 'Daily Balances', icon: Smartphone },
            { to: '/finance/momo-report', label: 'MoMo Report', icon: FileChartColumn },
            { to: '/finance/journal', label: 'MoMo & General Journal', icon: BookOpenCheck },
          ],
        },
        {
          label: 'Finance',
          icon: Wallet,
          items: [
            { to: '/finance/expense-entry', label: 'Expenses', icon: Wallet },
            { to: '/finance/liquidity', label: 'Bank, MoMo & Liquidity', icon: Landmark },
            { to: '/finance/assets', label: 'Fixed Assets', icon: HardDrive },
            { to: '/finance/ledger', label: 'Ledger & Trial Balance', icon: Scale },
            { to: '/finance/reports', label: 'Financial Summary', icon: FileChartColumn },
            { to: '/finance/year-end', label: 'Year-End / Period Close', icon: CalendarCheck },
            { to: '/finance/insurance', label: 'Personal Insurance', icon: ShieldCheck },
          ],
        },
        {
          label: 'Payroll',
          icon: BadgeCent,
          items: [
            { to: '/payroll/my-payslip', label: 'My Payslip', icon: BadgeCent },
            { to: '/payroll/employees', label: 'Employees', icon: UserCheck },
            { to: '/payroll/hr', label: 'HR Operations', icon: Briefcase },
            { to: '/payroll/runs', label: 'Payroll Runs', icon: Coins },
          ],
        },
        {
          label: 'Admin',
          icon: Users,
          items: [
            { to: '/admin/control-access', label: 'Control Access', icon: ShieldCheck, adminOnly: true },
            { to: '/admin/data-restore', label: 'Data Reset & Restore', icon: DatabaseBackup, adminOnly: true },
            { to: '/sync', label: 'Sync & Offline Outbox', icon: RefreshCw },
            { to: '/users', label: 'People & Access', icon: Users, adminOnly: true },
            ...(activeBusiness
              ? [{ to: `/businesses/${activeBusiness.id}/settings`, label: 'Business Settings', icon: Building2 }]
              : []),
            { to: '/sales/messages', label: 'Message Center', icon: MessageSquare },
            { to: '/settings', label: 'Website & Settings', icon: Settings },
          ],
        },
      ]
    : [
        {
          label: 'Sales',
          icon: ShoppingCart,
          items: [
            { to: '/sales/customers', label: isLaundry ? 'Clients' : isColdStore ? 'Buyers' : isWarehouse ? 'Contractors' : isSachetWater ? 'Customers & Buyers' : 'Customers', icon: Contact },
            { to: '/sales/suppliers', label: isLaundry ? 'Laundry Suppliers' : isColdStore ? 'Cold-Chain Suppliers' : isWarehouse ? 'Mills & Suppliers' : isSachetWater ? 'Raw Material Suppliers' : 'Suppliers', icon: Truck },
            { to: '/sales/items', label: isLaundry ? 'Services & Rates' : isColdStore ? 'Frozen Goods & Prices' : isWarehouse ? 'Materials Catalog' : isSachetWater ? 'Water Products & Prices' : 'Products & Services', icon: Package },
            { to: '/sales/sample-prices', label: isLaundry ? 'Send Rate Cards' : isColdStore ? 'Send Price Sheet' : isWarehouse ? 'Send Material Rates' : isSachetWater ? 'Water Price Sheets' : 'Send Sample Prices', icon: Send },
            { to: '/sales/quotations', label: isLaundry ? 'Laundry Quotes' : isColdStore ? 'Bulk Quotes' : isWarehouse ? 'BOQ Quotations' : isSachetWater ? 'Supply Quotations' : 'Quotations', icon: FilePenLine },
            { to: '/sales/invoices', label: isLaundry ? 'Order Tickets' : isColdStore ? 'Order Invoices' : isWarehouse ? 'Dispatch Invoices' : isSachetWater ? 'Water Sales & Invoices' : 'Invoices', icon: FileSpreadsheet },
            { to: '/sales/payments', label: isSachetWater ? 'Sales Payments' : 'Payments', icon: Receipt },
            { to: '/sales/debtors', label: isLaundry ? 'Debtors & Recovery' : isColdStore ? 'Credit Buyers' : isWarehouse ? 'Credit Recovery' : isSachetWater ? 'Credit & Debtors' : 'Debtors', icon: HandCoins },
            { to: '/sales/statements', label: isLaundry ? 'Client Statements' : isColdStore ? 'Buyer Statements' : isWarehouse ? 'Project Statements' : isSachetWater ? 'Buyer Statements' : 'Statements', icon: NotebookPen },
            { to: '/sales/messages', label: isSachetWater ? 'Buyer Alerts & SMS' : 'Message Center', icon: MessageSquare },
          ],
        },
        {
          label: isLaundry ? 'Supplies & Stock' : isColdStore ? 'Cold Stock' : isWarehouse ? 'Yard & Stock' : isSachetWater ? 'Raw Materials' : 'Inventory',
          icon: Boxes,
          items: [
            { to: '/inventory/stock', label: isLaundry ? 'Consumables Stock' : isColdStore ? 'Frozen Cartons Stock' : isWarehouse ? 'Yard & Bin Locator' : isSachetWater ? 'Raw Materials Stock' : 'Stock Levels', icon: Boxes },
            { to: '/inventory/purchases', label: isLaundry ? 'Supply Orders' : isColdStore ? 'Shipments & Restock' : isWarehouse ? 'Mill / Quarry POs' : 'Purchase Orders', icon: ShoppingCart },
          ],
        },
        ...(isLaundry
          ? [
              {
                label: 'Laundry Operations',
                icon: Shirt,
                items: [
                  { to: '/industry/laundry-board', label: 'Order Board', icon: Shirt },
                  { to: '/laundry/ready-rack', label: 'Ready Rack & Pickup', icon: Archive },
                  { to: '/laundry/deliveries', label: 'Pickup & Delivery', icon: Truck },
                  { to: '/laundry/contracts', label: 'Corporate & Hotel', icon: Building2 },
                  { to: '/laundry/claims', label: 'Claims & Re-Wash', icon: ShieldAlert },
                  { to: '/laundry/cashout', label: 'Cashout & Petty Cash', icon: Banknote },
                ],
              },
            ]
          : []),
        ...(isColdStore
          ? [
              {
                label: 'Cold Store Operations',
                icon: Snowflake,
                items: [
                  { to: '/cold-store/dispatch', label: 'Order & Dispatch Board', icon: Snowflake },
                  { to: '/cold-store/rooms', label: 'Cold Rooms & Temp Log', icon: Thermometer },
                  { to: '/cold-store/wholesale', label: 'Wholesale Buyers', icon: Building2 },
                  { to: '/cold-store/claims', label: 'Spoilage & Claims', icon: ShieldAlert },
                  { to: '/cold-store/cashout', label: 'Cashout & Petty Cash', icon: Banknote },
                ],
              },
            ]
          : []),
        ...(isWarehouse
          ? [
              {
                label: 'Warehouse Operations',
                icon: Warehouse,
                items: [
                  { to: '/warehouse/dispatch', label: 'Dispatch & Gate Pass', icon: ClipboardCheck },
                  { to: '/warehouse/yard', label: 'Yard & Bin Stock', icon: Warehouse },
                  { to: '/warehouse/contractors', label: 'Contractors & Projects', icon: HardHat },
                  { to: '/warehouse/equipment', label: 'Trucks & Equipment', icon: Wrench },
                  { to: '/warehouse/claims', label: 'Returns & Breakage', icon: ShieldAlert },
                  { to: '/warehouse/cashout', label: 'Cashout & Petty Cash', icon: Banknote },
                ],
              },
            ]
          : []),
        ...(isSachetWater
          ? [
              {
                label: 'Sachet Water Ops',
                icon: Droplets,
                items: [
                  { to: '/water/production', label: 'Production Management', icon: Factory },
                  { to: '/water/materials', label: 'Raw Materials Ledger', icon: Boxes },
                  { to: '/water/finished-goods', label: 'Finished Products', icon: Package },
                  { to: '/water/quality', label: 'Quality Control', icon: FlaskConical },
                  { to: '/water/deliveries', label: 'Delivery & Distribution', icon: Truck },
                  { to: '/water/distributors', label: 'Distributors', icon: Users },
                  { to: '/water/returns', label: 'Returns & Damaged', icon: RotateCcw },
                  { to: '/water/maintenance', label: 'Machine Maintenance', icon: Wrench },
                  { to: '/water/reports', label: 'Reports & Analytics', icon: FileChartColumn },
                  { to: '/water/settings', label: 'Water Settings', icon: Settings },
                ],
              },
            ]
          : []),
        ...(isPrinting
          ? [
              {
                label: 'Printing Press',
                icon: Printer,
                items: [{ to: '/industry/print-jobs', label: 'Print Jobs', icon: Printer }],
              },
              {
                label: 'Printing Press Accounting',
                icon: BookOpenCheck,
                items: [
                  { to: '/accounting', label: 'Accounting Dashboard', icon: LayoutGrid },
                  { to: '/accounting/accounts', label: 'Chart of Accounts', icon: BookOpen },
                  { to: '/accounting/sales', label: 'Daily Sales Account', icon: Receipt },
                  { to: '/accounting/expenses', label: 'Daily Expenses Account', icon: Wallet },
                  { to: '/accounting/receivables', label: 'Customer Debts (AR)', icon: HandCoins },
                  { to: '/accounting/payables', label: 'Supplier Debts (AP)', icon: Truck },
                  { to: '/accounting/cash-bank', label: 'Cash, Bank & MoMo', icon: Landmark },
                  { to: '/accounting/payroll', label: 'Payroll Account', icon: BadgeCent },
                  { to: '/accounting/assets', label: 'Fixed Assets & Register', icon: HardDrive },
                  { to: '/accounting/taxes', label: 'PAYE, GRA Taxes & SSNIT', icon: Landmark },
                  { to: '/accounting/closing', label: 'Daily Closing', icon: HandCoins },
                  { to: '/accounting/year-end', label: 'Year-End / Period Close', icon: CalendarCheck },
                  { to: '/accounting/loans', label: 'Business Loans', icon: Landmark },
                  { to: '/accounting/insurance', label: 'Personal Insurance', icon: ShieldCheck },
                  { to: '/accounting/statements', label: 'Financial Statements', icon: FileChartColumn },
                  { to: '/accounting/ledger', label: 'General Ledger & Journal', icon: Scale },
                  { to: '/accounting/reports', label: 'Reports & Export', icon: FileSpreadsheet },
                  { to: '/accounting/audit', label: 'Audit Trail', icon: ShieldCheck },
                ],
              },
            ]
          : []),
        {
          label: 'Reports',
          icon: FileChartColumn,
          items: [
            { to: '/reports/service-reviews', label: isLaundry ? 'Client Reviews' : 'Customer Reviews', icon: MessageSquare },
            {
              to: '/reports',
              label: isLaundry ? 'Laundry Reports' : isSachetWater ? 'Water Reports & Analytics' : 'Reports Centre',
              icon: FileChartColumn,
            },
          ],
        },
        ...(!isPrinting
          ? [
              {
                label: 'Finance',
                icon: Wallet,
                items: [
                  { to: '/finance/expense-entry', label: 'Expenses', icon: Wallet },
                  { to: '/finance/liquidity', label: 'Bank, MoMo & Liquidity', icon: Landmark },
                  { to: '/finance/accounts', label: 'Chart of Accounts', icon: BookOpen },
                  { to: '/finance/ledger', label: 'Ledger & Trial Balance', icon: Scale },
                  { to: '/finance/journal', label: 'General Journal', icon: BookOpenCheck },
                  { to: '/finance/taxes', label: 'PAYE & GRA Taxes', icon: Landmark },
                  { to: '/finance/audit', label: 'Audit Log', icon: ShieldCheck },
                  { to: '/finance/monthly', label: 'Monthly Report', icon: ChartColumn },
                  { to: '/finance/reports', label: 'Financial Summary', icon: FileChartColumn },
                  { to: '/finance/closing', label: 'Daily Closing', icon: HandCoins },
                  { to: '/finance/year-end', label: 'Year-End / Period Close', icon: CalendarCheck },
                  { to: '/finance/assets', label: 'Fixed Assets', icon: HardDrive },
                  { to: '/finance/loans', label: 'Business Loans', icon: Landmark },
                  { to: '/finance/insurance', label: 'Personal Insurance', icon: ShieldCheck },
                ],
              },
            ]
          : []),
        {
          label: 'Payroll',
          icon: BadgeCent,
          items: [
            { to: '/payroll/my-payslip', label: 'My Payslip', icon: BadgeCent },
            { to: '/payroll/savings', label: 'Employee Savings', icon: Coins },
            { to: '/payroll/employees', label: 'Employees', icon: UserCheck },
            { to: '/payroll/hr', label: 'HR Operations Centre', icon: Briefcase },
            { to: '/payroll/components', label: 'Allowances & Deductions', icon: Coins },
            { to: '/payroll/runs', label: 'Payroll Runs', icon: BadgeCent },
            { to: '/payroll/journal', label: 'Payroll Journal', icon: Landmark },
            { to: '/payroll/loans', label: 'Staff Loans', icon: HandCoins },
            { to: '/payroll/recruitment', label: 'Recruitment', icon: Briefcase },
            { to: '/payroll/apprenticeship', label: 'Apprenticeship', icon: BookOpen },
            { to: '/payroll/apprenticeship-free', label: 'Free Form Grants', icon: Gift },
          ],
        },
        {
          label: 'Admin',
          icon: Users,
          items: [
            { to: '/admin/control-access', label: 'Control Access', icon: ShieldCheck, adminOnly: true },
            { to: '/admin/data-restore', label: 'Data Reset & Restore', icon: DatabaseBackup, adminOnly: true },
            { to: '/sync', label: 'Sync & Offline Outbox', icon: RefreshCw },
            { to: '/users', label: 'People & Access', icon: Users, adminOnly: true },
            ...(activeBusiness
              ? [{ to: `/businesses/${activeBusiness.id}/settings`, label: 'Business Settings', icon: Building2 }]
              : []),
            { to: '/settings', label: 'Website & Settings', icon: Settings },
          ],
        },
      ];

  useEffect(() => {
    const activeGroup = groups.find((g) =>
      g.items.some((i) => path === i.to || path.startsWith(`${i.to}/`))
    );
    if (activeGroup) {
      setOpenGroups((prev) => ({ ...prev, [activeGroup.label]: true }));
    }
  }, [path]);

  const isActive = (to: string) =>
    path === to || (to !== '/businesses' && path.startsWith(`${to}/`));

  const pendingInquiries = (workspace?.inquiries || []).filter((i) => i.status === 'new').length;
  const allPrintJobs = workspace?.printJobs || [];
  const unpaidInvoices = (workspace?.invoices || []).filter(
    (i) => getDebtorCollectibleBalance(i, allPrintJobs) > 0.01
  ).length;
  const pendingPrintJobReminders = useMemo(
    () =>
      collectPendingPrintJobReminders({
        allowedBizIds: new Set((workspace?.businesses || []).map((b) => b.id)),
        invoices: workspace?.invoices || [],
        printJobs: workspace?.printJobs || [],
      }),
    [workspace?.businesses, workspace?.invoices, workspace?.printJobs]
  );
  const heldInvoiceReminderCount = useMemo(
    () => pendingPrintJobReminders.filter((r) => r.isHeldFromDebtors).length,
    [pendingPrintJobReminders]
  );
  const acceptedQuotations = useMemo(
    () => (workspace?.quotations || []).filter((q) => q.status === 'accepted'),
    [workspace?.quotations]
  );
  const overdueSupplierReceipts = (workspace?.supplierPayments || []).filter(
    (sp) => !sp.inventoryReceived && Date.now() >= new Date(sp.receiveAlertAt).getTime()
  );
  const alertCount =
    pendingInquiries +
    unpaidInvoices +
    acceptedQuotations.length +
    (isAdmin ? overdueSupplierReceipts.length : 0);

  const sidebarMessages = useMemo(() => {
    const palette = [
      'bg-[#c8f542] text-[#122116]',
      'bg-amber-400 text-neutral-950',
      'bg-indigo-400 text-white',
      'bg-sky-400 text-neutral-950',
      'bg-emerald-400 text-neutral-950',
      'bg-rose-400 text-white',
    ];
    const relTime = (iso?: string) => {
      if (!iso) return 'now';
      const diffMin = Math.max(1, Math.round((Date.now() - new Date(iso).getTime()) / 60000));
      if (diffMin < 60) return `${diffMin}m`;
      const diffH = Math.round(diffMin / 60);
      if (diffH < 24) return `${diffH}h`;
      return `${Math.round(diffH / 24)}d`;
    };
    const list: Array<{
      id: string;
      sender: string;
      preview: string;
      time: string;
      avatarClass: string;
      unread: boolean;
      to: string;
    }> = [];

    acceptedQuotations.slice(0, 6).forEach((aq) => {
      const id = `qt-acc-${aq.id}`;
      list.push({
        id,
        sender: `Quotation Accepted · ${aq.quoteNumber}`,
        preview: isLaundry
          ? `${aq.customerName} accepted quote — click to convert to order ticket`
          : `${aq.customerName} accepted quote — click to convert to invoice`,
        time: relTime(aq.respondedAt),
        avatarClass: 'bg-emerald-400 text-neutral-950',
        unread: !readAlertIds.includes(id),
        to: `/sales/quotations/${aq.id}`,
      });
    });

    (workspace?.inquiries || []).slice(0, 8).forEach((inq, i) => {
      const id = `inq-${inq.id}`;
      list.push({
        id,
        sender: inq.name || 'Customer inquiry',
        preview: inq.message || inq.subject || 'New website inquiry',
        time: relTime(inq.createdAt),
        avatarClass: palette[i % palette.length],
        unread: inq.status === 'new' && !readAlertIds.includes(id),
        to: '/sales/messages',
      });
    });

    if (isAdmin && overdueSupplierReceipts.length > 0) {
      const id = `ovd-${overdueSupplierReceipts.length}`;
      list.push({
        id,
        sender: 'Inventory Alert',
        preview: `${overdueSupplierReceipts.length} paid supplier order(s) awaiting receipt`,
        time: '12h+',
        avatarClass: 'bg-amber-400 text-neutral-950',
        unread: !readAlertIds.includes(id),
        to: '/inventory/stock',
      });
    }

    if (unpaidInvoices > 0) {
      const id = `unp-${unpaidInvoices}`;
      list.push({
        id,
        sender: 'Debtors Desk',
        preview: `${unpaidInvoices} unpaid invoice(s) awaiting settlement`,
        time: 'today',
        avatarClass: 'bg-sky-400 text-neutral-950',
        unread: !readAlertIds.includes(id),
        to: '/sales/debtors',
      });
    }

    if (list.length === 0) {
      (workspace?.auditLogs || []).slice(0, 5).forEach((log, i) => {
        const id = `log-${log.id}`;
        list.push({
          id,
          sender: log.userName || 'System',
          preview: `${log.action}${log.entity ? ` · ${log.entity}` : ''}`,
          time: relTime(log.createdAt),
          avatarClass: palette[(i + 2) % palette.length],
          unread: !readAlertIds.includes(id),
          to: isPrinting ? '/accounting/audit' : '/finance/audit',
        });
      });
    }

    return list;
  }, [acceptedQuotations, workspace?.inquiries, workspace?.auditLogs, overdueSupplierReceipts.length, unpaidInvoices, isAdmin, readAlertIds]);

  const unreadSidebarMsgCount = sidebarMessages.filter((m) => m.unread).length;

  const effectiveRolePermissions = resolveRolePermissionsForBusiness(
    workspace?.rolePermissions,
    workspace?.businessRolePermissions,
    activeBusiness?.id
  );
  const canSeeNav = (item: NavItem) => {
    if (item.adminOnly && !isAdmin) return false;
    return canAccessPath(user?.role, effectiveRolePermissions, item.to);
  };

  const trimmedQuery = searchQuery.trim().toLowerCase();
  const routeSuggestions = [
    ...topItems,
    ...groups.flatMap((g) => g.items.filter(canSeeNav)),
  ]
    .filter((item) => !trimmedQuery || item.label.toLowerCase().includes(trimmedQuery))
    .slice(0, 6);

  const searchResults = trimmedQuery
    ? [
        ...(workspace?.businesses || [])
          .filter((b) => b.name.toLowerCase().includes(trimmedQuery) || b.tradingName.toLowerCase().includes(trimmedQuery))
          .slice(0, 3)
          .map((b) => ({
            id: `biz-${b.id}`,
            kind: 'Business',
            title: b.name,
            subtitle: INDUSTRY_LABELS[b.industry],
            businessId: b.id,
            to: `/businesses/${b.id}`,
          })),
        ...(workspace?.customers || [])
          .filter((c) => c.name.toLowerCase().includes(trimmedQuery) || c.phone.toLowerCase().includes(trimmedQuery))
          .slice(0, 4)
          .map((c) => ({
            id: `cust-${c.id}`,
            kind: 'Customer',
            title: c.name,
            subtitle: c.phone || c.email || 'Customer',
            businessId: c.businessId,
            to: '/sales/customers',
          })),
        ...(workspace?.invoices || [])
          .filter(
            (inv) =>
              inv.invoiceNumber.toLowerCase().includes(trimmedQuery) ||
              inv.customerName.toLowerCase().includes(trimmedQuery)
          )
          .slice(0, 4)
          .map((inv) => ({
            id: `inv-${inv.id}`,
            kind: 'Invoice',
            title: inv.invoiceNumber,
            subtitle: `${inv.customerName} · ${inv.status}`,
            businessId: inv.businessId,
            to: `/sales/invoices/${inv.id}`,
          })),
        ...(workspace?.printJobs || [])
          .filter(
            (j) =>
              j.jobNumber.toLowerCase().includes(trimmedQuery) ||
              j.title.toLowerCase().includes(trimmedQuery) ||
              j.customerName.toLowerCase().includes(trimmedQuery)
          )
          .slice(0, 3)
          .map((j) => ({
            id: `job-${j.id}`,
            kind: 'Print Job',
            title: `${j.jobNumber} · ${j.title}`,
            subtitle: `${j.customerName} · ${j.status}`,
            businessId: j.businessId,
            to: '/industry/print-jobs',
          })),
        ...(workspace?.items || [])
          .filter((it) => it.name.toLowerCase().includes(trimmedQuery) || it.code.toLowerCase().includes(trimmedQuery))
          .slice(0, 3)
          .map((it) => ({
            id: `itm-${it.id}`,
            kind: 'Catalog',
            title: it.name,
            subtitle: `${it.code} · ${it.unitPrice}`,
            businessId: it.businessId,
            to: '/sales/items',
          })),
        ...(workspace?.employees || [])
          .filter((emp) => emp.fullName.toLowerCase().includes(trimmedQuery) || emp.jobTitle.toLowerCase().includes(trimmedQuery))
          .slice(0, 3)
          .map((emp) => ({
            id: `emp-${emp.id}`,
            kind: 'Employee',
            title: emp.fullName,
            subtitle: `${emp.jobTitle} · ${emp.staffNumber}`,
            businessId: emp.businessId,
            to: '/payroll/employees',
          })),
        ...(workspace?.assets || [])
          .filter(
            (ast) =>
              ast.name.toLowerCase().includes(trimmedQuery) ||
              ast.assetTag.toLowerCase().includes(trimmedQuery) ||
              (ast.serialNumber || '').toLowerCase().includes(trimmedQuery)
          )
          .slice(0, 3)
          .map((ast) => ({
            id: `ast-${ast.id}`,
            kind: 'Fixed Asset',
            title: `${ast.assetTag} · ${ast.name}`,
            subtitle: `${ast.location} · ${ast.status}`,
            businessId: ast.businessId,
            to: isPrinting ? '/accounting/assets' : '/finance/assets',
          })),
      ]
    : [];

  const renderSidebarContent = (isMobile: boolean) => {
    const compact = !isMobile && collapsed;
    const bizName = activeBusiness?.name || "G'GAP Multi-System";
    const bizIndustry = activeBusiness ? INDUSTRY_LABELS[activeBusiness.industry] : 'Multi-System';
    const displayName = user?.fullName || 'User';
    const handleText = user?.email
      ? `@${user.email.split('@')[0]}`
      : isAdmin
        ? 'Administrator'
        : 'Team member';
    const filterQ = sidebarFilter.trim().toLowerCase();

    const filteredTopItems = topItems.filter(
      (item) => !filterQ || item.label.toLowerCase().includes(filterQ)
    );

    const groupBadge = (label: string): number => {
      if (label === 'Sales') return unpaidInvoices;
      if (label === 'Inventory' && isAdmin) return overdueSupplierReceipts.length;
      return 0;
    };

    const itemBadge = (to: string): number => {
      if (to === '/sales/debtors') return unpaidInvoices;
      if (to === '/sales/messages') return pendingInquiries;
      if (to === '/inventory/stock' && isAdmin) return overdueSupplierReceipts.length;
      if (to === '/sync') return outboxCount;
      return 0;
    };

    return (
      <div
        className={`glass-sidebar relative flex h-full w-full flex-col ${
          compact ? 'rounded-[34px]' : 'rounded-[24px]'
        }`}
      >
        {/* Floating White Circular Edge Toggle (> / <) — Matches Video */}
        {!isMobile && (
          <button
            type="button"
            onClick={() => {
              hideHoverTip();
              toggleCollapsed();
            }}
            onMouseEnter={(e) =>
              showHoverTip(e.currentTarget, compact ? 'Expand' : 'Collapse')
            }
            onMouseLeave={hideHoverTip}
            aria-label={compact ? 'Expand sidebar' : 'Collapse sidebar'}
            className="glass-edge-toggle absolute -right-3 top-[23px] z-30 flex size-6 items-center justify-center rounded-full cursor-pointer"
          >
            <ChevronRight
              className={`size-3.5 stroke-[2.5] transition-transform duration-300 ${
                compact ? '' : 'rotate-180'
              }`}
            />
          </button>
        )}

        {/* Inner Clipped Dual-Pane Slide Container (Nav ↔ Messages) */}
        <div
          className={`flex h-full w-full flex-col overflow-hidden ${
            compact ? 'rounded-[34px]' : 'rounded-[24px]'
          }`}
        >
          <div
            className="glass-slide-track"
            data-panel={!compact && sidebarPanel === 'messages' ? 'messages' : 'nav'}
          >
            {/* ═══════════════ PANE 1: MAIN NAVIGATION ═══════════════ */}
            <div className="flex h-full w-1/2 shrink-0 flex-col min-w-0">
              {/* Top Brand / Business Logo */}
              <div
                className={`flex shrink-0 items-center ${
                  compact ? 'justify-center px-2 pt-3.5 pb-2' : 'justify-between gap-2.5 px-4 pt-4 pb-3'
                }`}
              >
                <button
                  type="button"
                  onClick={() =>
                    navigate(
                      isCeo
                        ? '/hub'
                        : activeBusiness
                          ? `/businesses/${activeBusiness.id}`
                          : '/businesses'
                    )
                  }
                  onMouseEnter={
                    compact
                      ? (e) => showHoverTip(e.currentTarget, bizName)
                      : undefined
                  }
                  onMouseLeave={compact ? hideHoverTip : undefined}
                  className="flex min-w-0 items-center gap-2.5 text-left cursor-pointer group"
                >
                  {activeBusiness?.logoUrl || workspace?.settings?.logoUrl ? (
                    <span className="flex size-10 shrink-0 items-center justify-center overflow-hidden rounded-full bg-white p-1 shadow-[0_2px_10px_rgba(0,0,0,0.28)] ring-2 ring-[#c8f542]/70 transition-transform duration-200 group-hover:scale-105">
                      <img
                        src={activeBusiness?.logoUrl || workspace?.settings?.logoUrl}
                        alt={bizName}
                        className="size-full rounded-full object-contain"
                      />
                    </span>
                  ) : (
                    <span className="glass-lime-accent flex size-10 shrink-0 items-center justify-center rounded-full shadow-[0_4px_14px_rgba(200,245,66,0.35)] transition-transform duration-200 group-hover:scale-105">
                      <Zap className="size-4.5 fill-current stroke-[2.2]" />
                    </span>
                  )}
                  {!compact && (
                    <span className="min-w-0">
                      <span className="block truncate text-[14.5px] font-bold tracking-tight text-white leading-tight">
                        {bizName}
                      </span>
                      <span className="block truncate text-[11px] text-white/55 leading-tight mt-0.5">
                        {bizIndustry}
                      </span>
                    </span>
                  )}
                </button>
                {isMobile && (
                  <button
                    type="button"
                    onClick={() => setMobileOpen(false)}
                    aria-label="Close menu"
                    className="flex size-8 shrink-0 items-center justify-center rounded-full bg-white/10 text-white/85 hover:bg-white/20 cursor-pointer"
                  >
                    <X className="size-4" />
                  </button>
                )}
              </div>

              {/* Search Pill (Expanded) / Search Icon (Collapsed) */}
              <div className={`shrink-0 ${compact ? 'px-2.5 pb-2' : 'px-3.5 pb-3'}`}>
                {compact ? (
                  <button
                    type="button"
                    onClick={() => {
                      hideHoverTip();
                      setCollapsed(false);
                      try {
                        localStorage.setItem('ggap-sidebar-collapsed', '0');
                      } catch {
                        // ignore
                      }
                      setTimeout(() => sidebarSearchRef.current?.focus(), 220);
                    }}
                    onMouseEnter={(e) => showHoverTip(e.currentTarget, 'Search')}
                    onMouseLeave={hideHoverTip}
                    aria-label="Search tools"
                    className="glass-nav-item mx-auto flex size-10 items-center justify-center rounded-full cursor-pointer"
                  >
                    <Search className="size-[17px]" />
                  </button>
                ) : (
                  <div className="glass-search-pill flex h-9 items-center gap-2 rounded-xl px-2.5">
                    <Search className="size-3.5 shrink-0 text-white/55" />
                    <input
                      ref={sidebarSearchRef}
                      value={sidebarFilter}
                      onChange={(e) => setSidebarFilter(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' && sidebarFilter.trim()) {
                          setSearchQuery(sidebarFilter);
                          setSearchOpen(true);
                        }
                      }}
                      placeholder="Search tools"
                      className="min-w-0 flex-1 bg-transparent text-[12.5px] text-white placeholder:text-white/45 outline-none"
                    />
                    {sidebarFilter ? (
                      <button
                        type="button"
                        onClick={() => setSidebarFilter('')}
                        className="text-white/50 hover:text-white cursor-pointer"
                        aria-label="Clear filter"
                      >
                        <X className="size-3" />
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => {
                          setSearchQuery('');
                          setSearchOpen(true);
                        }}
                        title="Open global search (⌘K)"
                        className="rounded-md bg-white/10 px-1.5 py-0.5 font-mono text-[10px] text-white/60 hover:bg-white/20 hover:text-white cursor-pointer"
                      >
                        ⌘K
                      </button>
                    )}
                  </div>
                )}
              </div>

              {/* Scrollable Navigation */}
              <nav
                aria-label={isMobile ? 'Mobile navigation' : 'Main navigation'}
                className={`sidebar-scroll min-h-0 flex-1 overflow-y-auto ${
                  compact ? 'space-y-1.5 px-2.5 py-1' : 'space-y-0.5 px-3 py-1'
                }`}
              >
                {/* MAIN Section */}
                {!compact && filteredTopItems.length > 0 && (
                  <div className="px-2.5 pt-1 pb-1 text-[10px] font-semibold uppercase tracking-[0.14em] text-white/45">
                    Main
                  </div>
                )}

                {filteredTopItems.map((item) => {
                  const active = isActive(item.to);
                  const Icon = item.icon;
                  return (
                    <button
                      key={item.to}
                      type="button"
                      data-active={active}
                      onClick={() => navigate(item.to)}
                      onMouseEnter={
                        compact
                          ? (e) => showHoverTip(e.currentTarget, item.label)
                          : undefined
                      }
                      onMouseLeave={compact ? hideHoverTip : undefined}
                      className={`glass-nav-item relative flex items-center text-[13px] cursor-pointer ${
                        compact
                          ? 'mx-auto size-10 justify-center rounded-full'
                          : 'w-full gap-2.5 rounded-xl px-2.5 py-2'
                      }`}
                    >
                      <Icon className="size-[17px] shrink-0" />
                      {!compact && (
                        <span className="min-w-0 flex-1 truncate text-left">{item.label}</span>
                      )}
                    </button>
                  );
                })}

                {/* WORKSPACE Section */}
                {!compact ? (
                  <div className="px-2.5 pt-4 pb-1 text-[10px] font-semibold uppercase tracking-[0.14em] text-white/45">
                    Workspace
                  </div>
                ) : (
                  <div className="glass-divider mx-2 my-1.5 border-t" />
                )}

                {/* Messages / Inbox Trigger → Slides In Panel (Matches Video 00:04–00:07!) */}
                {(!filterQ || 'messages inbox alerts'.includes(filterQ)) && (
                  <button
                    type="button"
                    onClick={() => {
                      hideHoverTip();
                      if (compact) {
                        setCollapsed(false);
                        try {
                          localStorage.setItem('ggap-sidebar-collapsed', '0');
                        } catch {
                          // ignore
                        }
                      }
                      setSidebarPanel('messages');
                    }}
                    onMouseEnter={
                      compact
                        ? (e) =>
                            showHoverTip(
                              e.currentTarget,
                              'Messages',
                              unreadSidebarMsgCount > 0 ? unreadSidebarMsgCount : undefined
                            )
                        : undefined
                    }
                    onMouseLeave={compact ? hideHoverTip : undefined}
                    className={`glass-nav-item relative flex items-center text-[13px] cursor-pointer ${
                      compact
                        ? 'mx-auto size-10 justify-center rounded-full'
                        : 'w-full gap-2.5 rounded-xl px-2.5 py-2'
                    }`}
                  >
                    <span className="relative flex items-center justify-center shrink-0">
                      <MessageSquare className="size-[17px]" />
                      {compact && unreadSidebarMsgCount > 0 && (
                        <span className="absolute -right-1 -top-1 size-2 rounded-full bg-[#c8f542] ring-2 ring-[#16261e]" />
                      )}
                    </span>
                    {!compact && (
                      <>
                        <span className="min-w-0 flex-1 truncate text-left">Messages</span>
                        {unreadSidebarMsgCount > 0 && (
                          <span className="glass-lime-accent flex min-w-5 h-5 items-center justify-center rounded-full px-1.5 text-[10.5px] font-bold tabular-nums">
                            {unreadSidebarMsgCount}
                          </span>
                        )}
                      </>
                    )}
                  </button>
                )}

                {/* Collapsible Tree-Branch Groups */}
                {groups.map((grp) => {
                  const visibleItems = grp.items
                    .filter(canSeeNav)
                    .filter(
                      (i) =>
                        !filterQ ||
                        i.label.toLowerCase().includes(filterQ) ||
                        grp.label.toLowerCase().includes(filterQ)
                    );
                  if (visibleItems.length === 0) return null;

                  const GroupIcon = grp.icon;
                  const hasActiveChild = visibleItems.some((i) => isActive(i.to));
                  const badge = groupBadge(grp.label);
                  const expanded = filterQ ? true : !!openGroups[grp.label];

                  if (compact) {
                    return (
                      <button
                        key={grp.label}
                        type="button"
                        data-active={hasActiveChild}
                        onClick={() => {
                          hideHoverTip();
                          if (visibleItems.length === 1) {
                            navigate(visibleItems[0].to);
                            return;
                          }
                          setCollapsed(false);
                          try {
                            localStorage.setItem('ggap-sidebar-collapsed', '0');
                          } catch {
                            // ignore
                          }
                          setOpenGroups((prev) => ({ ...prev, [grp.label]: true }));
                        }}
                        onMouseEnter={(e) =>
                          showHoverTip(
                            e.currentTarget,
                            grp.label,
                            badge > 0 ? badge : undefined
                          )
                        }
                        onMouseLeave={hideHoverTip}
                        className="glass-nav-item relative mx-auto flex size-10 items-center justify-center rounded-full cursor-pointer"
                      >
                        <span className="relative flex items-center justify-center">
                          <GroupIcon className="size-[17px]" />
                          {badge > 0 && (
                            <span className="absolute -right-1 -top-1 size-2 rounded-full bg-[#c8f542] ring-2 ring-[#16261e]" />
                          )}
                        </span>
                      </button>
                    );
                  }

                  // Single-item groups like Printing Press render directly without extra nesting
                  if (visibleItems.length === 1 && !filterQ) {
                    const only = visibleItems[0];
                    const active = isActive(only.to);
                    const b = itemBadge(only.to);
                    return (
                      <button
                        key={grp.label}
                        type="button"
                        data-active={active}
                        onClick={() => navigate(only.to)}
                        className="glass-nav-item flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-[13px] cursor-pointer"
                      >
                        <GroupIcon className="size-[17px] shrink-0" />
                        <span className="min-w-0 flex-1 truncate text-left">{only.label}</span>
                        {b > 0 && (
                          <span className="flex min-w-5 h-5 items-center justify-center rounded-full bg-white/15 px-1.5 text-[10.5px] font-semibold text-white tabular-nums">
                            {b}
                          </span>
                        )}
                      </button>
                    );
                  }

                  return (
                    <div key={grp.label} className="pt-0.5">
                      <button
                        type="button"
                        data-active={hasActiveChild && !expanded}
                        onClick={() =>
                          setOpenGroups((prev) => ({ ...prev, [grp.label]: !prev[grp.label] }))
                        }
                        aria-expanded={expanded}
                        className="glass-nav-item flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-[13px] cursor-pointer"
                      >
                        <GroupIcon className="size-[17px] shrink-0" />
                        <span className="min-w-0 flex-1 truncate text-left font-medium">
                          {grp.label}
                        </span>
                        {badge > 0 && !expanded && (
                          <span className="flex min-w-5 h-5 items-center justify-center rounded-full bg-white/15 px-1.5 text-[10.5px] font-semibold text-white tabular-nums">
                            {badge}
                          </span>
                        )}
                        <ChevronDown
                          className={`size-3.5 shrink-0 text-white/55 transition-transform duration-250 ${
                            expanded ? 'rotate-180 text-white/85' : ''
                          }`}
                        />
                      </button>

                      {/* Smooth Animated Tree-Branch Children (Matches Video 00:08–00:09!) */}
                      <div className="glass-accordion" data-open={expanded}>
                        <div>
                          <div className="ml-[18px] mt-0.5 mb-1 border-l border-white/18 pl-3 space-y-0.5">
                            {visibleItems.map((item) => {
                              const active = isActive(item.to);
                              const b = itemBadge(item.to);
                              return (
                                <button
                                  key={item.to}
                                  type="button"
                                  data-active={active}
                                  onClick={() => navigate(item.to)}
                                  className={`group flex w-full items-center gap-2.5 rounded-lg px-2 py-1.5 text-[12.5px] transition-colors cursor-pointer ${
                                    active
                                      ? 'bg-white/16 text-white font-semibold'
                                      : 'text-white/70 hover:bg-white/9 hover:text-white'
                                  }`}
                                >
                                  <span
                                    className={`size-1.5 shrink-0 rounded-full transition-colors ${
                                      active
                                        ? 'bg-[#c8f542] shadow-[0_0_6px_rgba(200,245,66,0.85)]'
                                        : 'bg-white/35 group-hover:bg-white/75'
                                    }`}
                                  />
                                  <span className="min-w-0 flex-1 truncate text-left">
                                    {item.label}
                                  </span>
                                  {b > 0 && (
                                    <span className="rounded-full bg-white/14 px-1.5 py-0.5 text-[10px] font-semibold text-white/90 tabular-nums leading-none">
                                      {b}
                                    </span>
                                  )}
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </nav>

              {/* Night Mode Toggle Row (Matches Video 00:09–00:10!) */}
              <div className={`shrink-0 ${compact ? 'px-2.5 py-1.5' : 'px-3 pt-2 pb-1.5'}`}>
                {compact ? (
                  <button
                    type="button"
                    onClick={toggleDark}
                    onMouseEnter={(e) =>
                      showHoverTip(e.currentTarget, dark ? 'Light mode' : 'Night mode')
                    }
                    onMouseLeave={hideHoverTip}
                    aria-label={dark ? 'Switch to light mode' : 'Switch to night mode'}
                    className="glass-nav-item mx-auto flex size-10 items-center justify-center rounded-full cursor-pointer"
                  >
                    {dark ? <Moon className="size-[17px] text-[#c8f542]" /> : <Sun className="size-[17px]" />}
                  </button>
                ) : (
                  <button
                    type="button"
                    role="switch"
                    aria-checked={dark}
                    onClick={toggleDark}
                    className="glass-nav-item flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-[13px] cursor-pointer"
                  >
                    {dark ? (
                      <Moon className="size-[17px] shrink-0 text-[#c8f542]" />
                    ) : (
                      <Sun className="size-[17px] shrink-0" />
                    )}
                    <span className="min-w-0 flex-1 text-left">Night mode</span>
                    <span
                      className={`relative inline-flex h-[20px] w-[36px] shrink-0 items-center rounded-full transition-colors duration-250 ${
                        dark ? 'bg-[#c8f542]' : 'bg-white/25'
                      }`}
                    >
                      <span
                        className={`inline-block size-[14px] rounded-full bg-white shadow-sm transition-transform duration-250 ${
                          dark ? 'translate-x-[19px]' : 'translate-x-[3px]'
                        }`}
                      />
                    </span>
                  </button>
                )}
              </div>

              {/* Bottom Divider + User Profile Footer Card */}
              <div className={`glass-divider shrink-0 border-t ${compact ? 'p-2.5' : 'px-3 py-2.5'}`}>
                {/* Inline Quick Menu when profile expanded */}
                {!compact && profileMenuOpen && (
                  <div className="mb-2 space-y-0.5 rounded-xl border border-white/14 bg-white/8 p-1.5 text-[12.5px]">
                    <button
                      type="button"
                      onClick={() => navigate('/profile')}
                      className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-white/85 hover:bg-white/12 hover:text-white cursor-pointer"
                    >
                      <User className="size-3.5" />
                      My profile
                    </button>
                    <button
                      type="button"
                      onClick={() => navigate('/')}
                      className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-white/85 hover:bg-white/12 hover:text-white cursor-pointer"
                    >
                      <Globe className="size-3.5" />
                      Public website
                    </button>
                    <button
                      type="button"
                      onClick={() => void signOut()}
                      className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-rose-300 hover:bg-rose-500/20 hover:text-rose-100 cursor-pointer"
                    >
                      <LogOut className="size-3.5" />
                      Log out
                    </button>
                  </div>
                )}

                <button
                  type="button"
                  onClick={() => {
                    if (compact) {
                      navigate('/profile');
                    } else {
                      setProfileMenuOpen((o) => !o);
                    }
                  }}
                  onMouseEnter={
                    compact
                      ? (e) => showHoverTip(e.currentTarget, `${displayName} · ${isAdmin ? 'CEO' : 'Team'}`)
                      : undefined
                  }
                  onMouseLeave={compact ? hideHoverTip : undefined}
                  className={`flex items-center rounded-xl transition-colors hover:bg-white/10 cursor-pointer ${
                    compact ? 'mx-auto justify-center p-0.5' : 'w-full gap-2.5 px-2 py-1.5 text-left'
                  }`}
                >
                  <span className="relative shrink-0">
                    {user?.avatarUrl ? (
                      <img
                        src={user.avatarUrl}
                        alt={displayName}
                        className="size-9 rounded-full object-cover ring-1 ring-white/30"
                      />
                    ) : (
                      <span className="grid size-9 place-items-center rounded-full bg-black/40 text-sm font-bold text-white ring-1 ring-white/25">
                        {displayName.slice(0, 1).toUpperCase()}
                      </span>
                    )}
                    <span className="absolute -bottom-0.5 -right-0.5 size-2.5 rounded-full bg-emerald-400 ring-2 ring-[#15241c]" />
                  </span>
                  {!compact && (
                    <>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[13px] font-semibold text-white leading-tight">
                          {displayName}
                        </span>
                        <span className="block truncate text-[11px] text-white/55 leading-tight mt-0.5">
                          {handleText}
                        </span>
                      </span>
                      <span className="flex flex-col text-white/45">
                        <ChevronUp className="size-3 -mb-0.5" />
                        <ChevronDown className="size-3 -mt-0.5" />
                      </span>
                    </>
                  )}
                </button>
              </div>
            </div>

            {/* ═══════════════ PANE 2: SLIDE-IN MESSAGES / ALERTS PANEL ═══════════════ */}
            <div className="flex h-full w-1/2 shrink-0 flex-col min-w-0 px-3.5 py-4">
              {/* Sub-panel header with circular < back button */}
              <div className="flex items-center gap-2.5 pb-3 border-b border-white/12">
                <button
                  type="button"
                  onClick={() => setSidebarPanel('nav')}
                  aria-label="Back to navigation"
                  className="flex size-8 shrink-0 items-center justify-center rounded-full border border-white/18 bg-white/10 text-white hover:bg-white/20 transition-colors cursor-pointer"
                >
                  <ChevronLeft className="size-4" />
                </button>
                <div className="min-w-0 flex-1">
                  <div className="text-[14.5px] font-bold text-white leading-tight">Messages</div>
                  <div className="text-[11px] text-white/55 leading-tight mt-0.5">
                    {unreadSidebarMsgCount > 0
                      ? `${unreadSidebarMsgCount} unread`
                      : 'All caught up'}
                  </div>
                </div>
              </div>

              {/* Message / Alert Rows */}
              <div className="sidebar-scroll min-h-0 flex-1 overflow-y-auto py-3 space-y-1">
                {sidebarMessages.length === 0 ? (
                  <div className="py-10 text-center text-xs text-white/55">
                    No messages or alerts right now.
                  </div>
                ) : (
                  sidebarMessages.map((msg) => (
                    <button
                      key={msg.id}
                      type="button"
                      onClick={() => {
                        if (msg.unread) {
                          markSidebarMsgRead(msg.id);
                        } else {
                          setSidebarPanel('nav');
                          navigate(msg.to);
                        }
                      }}
                      className="flex w-full items-center gap-2.5 rounded-xl px-2 py-2.5 text-left transition-colors hover:bg-white/12 cursor-pointer"
                    >
                      <span
                        className={`flex size-9 shrink-0 items-center justify-center rounded-full text-xs font-bold ${msg.avatarClass}`}
                      >
                        {msg.sender.slice(0, 1).toUpperCase()}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="flex items-center justify-between gap-2">
                          <span className="truncate text-[13px] font-semibold text-white">
                            {msg.sender}
                          </span>
                          <span className="shrink-0 text-[10.5px] text-white/45 tabular-nums">
                            {msg.time}
                          </span>
                        </span>
                        <span className="flex items-center justify-between gap-2 mt-0.5">
                          <span className="truncate text-[11.5px] text-white/65">
                            {msg.preview}
                          </span>
                          {msg.unread && (
                            <span className="size-2 shrink-0 rounded-full bg-[#c8f542] shadow-[0_0_6px_rgba(200,245,66,0.8)]" />
                          )}
                        </span>
                      </span>
                    </button>
                  ))
                )}
              </div>

              {/* Lime Pill CTA Button + Sync Caption (Matches Video 00:05–00:07!) */}
              <div className="shrink-0 space-y-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => {
                    setSidebarPanel('nav');
                    navigate(isAdmin ? '/sales/messages' : '/sales/debtors');
                  }}
                  className="glass-lime-accent flex h-10 w-full items-center justify-center gap-1.5 rounded-full text-[13px] font-bold shadow-[0_6px_18px_rgba(200,245,66,0.28)] transition-all cursor-pointer"
                >
                  <Plus className="size-4 stroke-[2.5]" />
                  {isAdmin ? 'Open Message Center' : 'View debtors'}
                </button>
                <p className="text-center text-[10.5px] text-white/45">
                  Synced with {activeBusiness?.name || "G'GAP Workspace"}
                </p>
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  };

  return (
    <div className="business-shell flex min-h-screen min-w-0 bg-background text-foreground">
      {/* Desktop Floating Glass Sidebar */}
      <aside
        className={`glass-sidebar-rail-transition no-print sticky top-0 z-30 hidden h-screen shrink-0 overflow-visible py-3 pl-3 pr-2 md:flex ${
          collapsed ? 'w-[86px]' : 'w-[288px]'
        }`}
      >
        {renderSidebarContent(false)}
      </aside>

      {/* Floating Frosted-Glass Hover Tooltip for Collapsed Rail (Never clipped by scroll!) */}
      {hoverTip && collapsed && (
        <div
          role="tooltip"
          style={{ top: hoverTip.top, left: hoverTip.left }}
          className="glass-tooltip pointer-events-none fixed z-50 hidden -translate-y-1/2 items-center gap-2 rounded-xl px-3 py-1.5 text-xs font-medium md:inline-flex whitespace-nowrap"
        >
          <span>{hoverTip.label}</span>
          {hoverTip.badge !== undefined && (
            <span className="rounded-md bg-white/18 px-1.5 py-0.5 text-[10px] font-bold text-white tabular-nums">
              {hoverTip.badge}
            </span>
          )}
        </div>
      )}

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="no-print fixed inset-0 z-50 flex md:hidden">
          <div
            className="fixed inset-0 bg-black/60 backdrop-blur-xs"
            onClick={() => setMobileOpen(false)}
            aria-hidden="true"
          />
          <div className="relative z-10 flex h-full w-[18.5rem] max-w-[88vw] p-3">
            {renderSidebarContent(true)}
          </div>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex min-w-0 flex-1 flex-col overflow-x-clip">
        <div className="no-print sticky top-0 z-20">
          <header className="business-toolbar flex min-w-0 items-center justify-between gap-2 border-b border-border bg-card/95 backdrop-blur-sm px-3 py-2.5 sm:px-5">
          <div className="flex min-w-0 flex-1 items-center gap-2">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              aria-label="Open navigation menu"
              className="inline-flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-md border border-border bg-background md:hidden cursor-pointer"
            >
              <Menu className="size-5" />
            </button>

            {/* Business Switcher */}
            <div className="relative min-w-0 flex-1 sm:flex-initial">
              <button
                type="button"
                onClick={() => setBizMenuOpen((o) => !o)}
                className="inline-flex min-h-[40px] w-full max-w-full sm:w-auto sm:max-w-xs items-center gap-2 rounded-md border border-border bg-background px-2.5 sm:px-3 py-1.5 text-sm font-medium hover:bg-secondary cursor-pointer"
              >
                <Building2 className="size-4 shrink-0 text-primary" />
                <span className="truncate">{activeBusiness?.name || 'Select Business'}</span>
                <ChevronDown className="size-3.5 shrink-0 text-muted-foreground" />
              </button>

              {bizMenuOpen && (
                <div className="absolute left-0 top-full z-40 mt-1.5 w-72 max-w-[calc(100vw-2rem)] rounded-xl border border-border bg-popover p-1.5 shadow-xl">
                  <div className="px-2.5 py-1.5 text-xs font-medium text-muted-foreground">
                    Switch active business
                  </div>
                  {(workspace?.businesses || []).map((biz) => (
                    <button
                      key={biz.id}
                      type="button"
                      onClick={() => {
                        setActiveBusinessId(biz.id);
                        setBizMenuOpen(false);
                      }}
                      className={`flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-left text-sm hover:bg-secondary cursor-pointer ${
                        biz.id === activeBusiness?.id ? 'bg-primary/10 font-semibold text-primary' : ''
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="truncate">{biz.name}</div>
                        <div className="text-xs text-muted-foreground">
                          {INDUSTRY_LABELS[biz.industry]}
                        </div>
                      </div>
                    </button>
                  ))}
                  {canCreateBusiness && (
                    <button
                      type="button"
                      onClick={() => {
                        setBizMenuOpen(false);
                        navigate('/businesses/new');
                      }}
                      className="mt-1 flex w-full items-center gap-2 border-t border-border px-2.5 py-2 text-xs font-medium text-primary hover:bg-secondary cursor-pointer"
                    >
                      + Register new business
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
            <button
              type="button"
              onClick={() => {
                setSearchQuery('');
                setSearchOpen(true);
              }}
              aria-label="Global workspace search"
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-md border border-border bg-background px-2.5 text-xs font-medium text-muted-foreground hover:bg-secondary hover:text-foreground cursor-pointer whitespace-nowrap shrink-0"
            >
              <Search className="size-3.5 text-primary" />
              <span className="hidden md:inline">Search</span>
              <kbd className="hidden lg:inline rounded border border-border bg-muted px-1 py-0.5 font-mono text-[10px] text-muted-foreground">
                ⌘K
              </kbd>
            </button>

            <button
              type="button"
              onClick={() => navigate('/sync')}
              title={online ? 'Online · Open sync outbox' : 'Offline · Pending sync'}
              className={`hidden sm:inline-flex min-h-[40px] items-center gap-1.5 rounded-md border px-2.5 text-xs font-medium cursor-pointer whitespace-nowrap shrink-0 ${
                !online
                  ? 'border-amber-500/40 bg-amber-500/10 text-amber-600'
                  : 'border-border bg-background text-muted-foreground hover:bg-secondary'
              }`}
            >
              {online ? <Wifi className="size-3.5 text-primary" /> : <CloudOff className="size-3.5" />}
              <span>{outboxCount > 0 ? `Sync (${outboxCount})` : online ? 'Synced' : 'Offline'}</span>
            </button>

            <button
              type="button"
              onClick={() => void handleRefreshApp()}
              disabled={refreshing}
              aria-label="Refresh application"
              title="Refresh application data and views"
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-md border border-border bg-background px-2.5 text-xs font-medium text-foreground hover:bg-secondary disabled:opacity-60 cursor-pointer whitespace-nowrap shrink-0"
            >
              <RefreshCw className={`size-3.5 text-primary ${refreshing ? 'animate-spin' : ''}`} />
              <span className="hidden md:inline">{refreshing ? 'Refreshing...' : 'Refresh'}</span>
            </button>

            {/* Theme toggle */}
            <button
              type="button"
              onClick={toggleDark}
              aria-label={dark ? 'Switch to light mode' : 'Switch to dark mode'}
              title={dark ? 'Light mode' : 'Dark mode'}
              className="inline-flex min-h-[40px] min-w-[40px] items-center justify-center rounded-md border border-border bg-background hover:bg-secondary cursor-pointer"
            >
              {dark ? <Sun className="size-4" /> : <Moon className="size-4" />}
            </button>

            {/* Notifications */}
            <div className="relative">
              <button
                type="button"
                onClick={() => setNotifOpen((o) => !o)}
                aria-label="Notifications"
                className="relative inline-flex min-h-[40px] min-w-[40px] items-center justify-center rounded-md border border-border bg-background hover:bg-secondary cursor-pointer"
              >
                <Bell className="size-4" />
                {alertCount > 0 && (
                  <span className="absolute -right-1 -top-1 flex min-w-4 items-center justify-center rounded-full bg-primary px-1 text-[10px] font-semibold text-primary-foreground tabular-nums">
                    {alertCount}
                  </span>
                )}
              </button>
              {notifOpen && (
                <div className="absolute right-0 top-full z-40 mt-1.5 w-80 max-w-[90vw] rounded-xl border border-border bg-popover p-3 shadow-xl space-y-2.5">
                  <div className="flex items-center justify-between border-b border-border pb-2">
                    <span className="text-sm font-semibold">Workspace Alerts</span>
                    <span className="text-xs text-muted-foreground tabular-nums">{alertCount} active</span>
                  </div>
                  {acceptedQuotations.slice(0, 3).map((aq) => (
                    <button
                      key={aq.id}
                      type="button"
                      onClick={() => {
                        setNotifOpen(false);
                        navigate(`/sales/quotations/${aq.id}`);
                      }}
                      className="block w-full rounded-lg border border-emerald-500/35 bg-emerald-500/10 p-2.5 text-left text-xs hover:bg-emerald-500/15 cursor-pointer"
                    >
                      <span className="font-semibold text-emerald-900 dark:text-emerald-200">
                        {aq.quoteNumber} accepted by {aq.customerName}
                      </span>
                      <p className="mt-0.5 text-emerald-800/80 dark:text-emerald-300/80">
                        Ready to convert into an invoice →
                      </p>
                    </button>
                  ))}
                  {isAdmin && overdueSupplierReceipts.length > 0 && (
                    <button
                      type="button"
                      onClick={() => navigate('/inventory/stock')}
                      className="block w-full rounded-lg border border-amber-500/30 bg-amber-500/10 p-2.5 text-left text-xs hover:bg-amber-500/15 cursor-pointer"
                    >
                      <span className="font-semibold text-amber-900 dark:text-amber-200">
                        {overdueSupplierReceipts.length} supplier order(s) awaiting inventory receipt (&gt;12h)
                      </span>
                      <p className="mt-0.5 text-amber-800/80 dark:text-amber-300/80">
                        Paid supplier materials should be received under Stock Levels.
                      </p>
                    </button>
                  )}
                  {unpaidInvoices > 0 && (
                    <button
                      type="button"
                      onClick={() => navigate('/sales/debtors')}
                      className="block w-full rounded-lg bg-secondary/60 p-2.5 text-left text-xs hover:bg-secondary cursor-pointer"
                    >
                      <span className="font-semibold text-foreground">{unpaidInvoices} unpaid invoice(s)</span>
                      <p className="mt-0.5 text-muted-foreground">Open Debtors to record payments.</p>
                    </button>
                  )}
                  {pendingInquiries > 0 && (
                    <button
                      type="button"
                      onClick={() => navigate('/sales/messages')}
                      className="block w-full rounded-lg bg-secondary/60 p-2.5 text-left text-xs hover:bg-secondary cursor-pointer"
                    >
                      <span className="font-semibold text-foreground">{pendingInquiries} new customer message(s)</span>
                      <p className="mt-0.5 text-muted-foreground">Submitted from public Contact page.</p>
                    </button>
                  )}
                  <div className="border-t border-border pt-2">
                    <div className="text-[11px] font-medium text-muted-foreground mb-1">Latest activity</div>
                    {(workspace?.auditLogs || []).slice(0, 2).map((log) => (
                      <div key={log.id} className="text-xs py-1">
                        <span className="font-medium">{log.userName}</span> {log.action} ·{' '}
                        <span className="text-muted-foreground">{formatDateTime(log.createdAt)}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={() => void signOut()}
              className="hidden sm:inline-flex min-h-[40px] items-center gap-1.5 rounded-md px-3 text-xs font-medium text-muted-foreground hover:bg-secondary hover:text-foreground cursor-pointer"
            >
              <LogOut className="size-4" />
              Sign out
            </button>
          </div>
        </header>
        <AnnouncementTickerBar />
        </div>

        <main className="business-main min-w-0 flex-1 px-3 py-4 sm:px-5 md:p-6">
          <div className="mx-auto w-full min-w-0 max-w-7xl space-y-4">
            {acceptedQuotations.length > 0 && !path.startsWith(`/sales/quotations/${acceptedQuotations[0].id}`) && (
              <div className="no-print flex flex-wrap items-center justify-between gap-2 rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-4 py-2.5 text-xs text-emerald-900 dark:text-emerald-200">
                <span>
                  <strong>Accepted Quotation Alert:</strong> {acceptedQuotations.length} quotation(s) accepted by customer (
                  {acceptedQuotations
                    .map((q) => `${q.quoteNumber} · ${q.customerName}`)
                    .slice(0, 2)
                    .join(', ')}
                  {acceptedQuotations.length > 2 ? '…' : ''}). Convert to an invoice.
                </span>
                <button
                  type="button"
                  onClick={() => navigate(`/sales/quotations/${acceptedQuotations[0].id}`)}
                  className="rounded-md bg-emerald-600 px-3 py-1 font-semibold text-white hover:bg-emerald-700 cursor-pointer"
                >
                  Open &amp; Convert →
                </button>
              </div>
            )}
            {isAdmin && overdueSupplierReceipts.length > 0 && path !== '/inventory/stock' && (
              <div className="no-print flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-500/40 bg-amber-500/10 px-4 py-2.5 text-xs text-amber-900 dark:text-amber-200">
                <span>
                  <strong>12-Hour Inventory Alert:</strong> {overdueSupplierReceipts.length} paid supplier purchase(s) (
                  {overdueSupplierReceipts.map((s) => s.supplierName).slice(0, 2).join(', ')}
                  {overdueSupplierReceipts.length > 2 ? '…' : ''}) have not been received into Inventory yet.
                </span>
                <button
                  type="button"
                  onClick={() => navigate('/inventory/stock')}
                  className="rounded-md bg-amber-600 px-3 py-1 font-semibold text-white hover:bg-amber-700 cursor-pointer"
                >
                  Receive Inventory
                </button>
              </div>
            )}
            {pendingPrintJobReminders.length > 0 && path !== '/industry/print-jobs' && (
              <div className="no-print flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-500/40 bg-amber-500/10 px-4 py-2.5 text-xs text-amber-900 dark:text-amber-200">
                <span>
                  <strong>Pending Print Jobs Reminder:</strong> {pendingPrintJobReminders.length} job
                  {pendingPrintJobReminders.length === 1 ? '' : 's'} not yet completed and delivered
                  {heldInvoiceReminderCount > 0
                    ? ` (${heldInvoiceReminderCount} linked to unpaid invoices held from Debtors & debt recovery SMS)`
                    : ''}
                  .
                </span>
                <button
                  type="button"
                  onClick={() => {
                    const targetBiz = pendingPrintJobReminders[0]?.job.businessId;
                    if (targetBiz) setActiveBusinessId(targetBiz);
                    navigate('/industry/print-jobs');
                  }}
                  className="rounded-md bg-amber-600 px-3 py-1 font-semibold text-white hover:bg-amber-700 cursor-pointer"
                >
                  Open Print Jobs →
                </button>
              </div>
            )}
            <div key={refreshTick}>{children}</div>
          </div>
        </main>
      </div>

      <PendingPrintJobsReminderModal />

      {/* Global Search Modal */}
      {searchOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Workspace search"
          className="fixed inset-0 z-50 flex items-start justify-center bg-black/60 p-4 pt-16 sm:pt-24"
          onClick={() => setSearchOpen(false)}
        >
          <div
            className="flex max-h-[85vh] w-full max-w-xl flex-col overflow-hidden rounded-xl border border-border bg-card text-card-foreground shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center gap-2 border-b border-border px-4 py-3">
              <Search className="size-4 shrink-0 text-primary" />
              <input
                autoFocus
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search modules, customers, invoices, print jobs, items, or staff..."
                className="w-full bg-transparent text-sm outline-none placeholder:text-muted-foreground"
              />
              <button
                type="button"
                onClick={() => setSearchOpen(false)}
                aria-label="Close search"
                className="rounded p-1 text-muted-foreground hover:bg-secondary hover:text-foreground cursor-pointer"
              >
                <X className="size-4" />
              </button>
            </div>
            <div className="max-h-[60vh] overflow-y-auto p-3 space-y-4">
              {routeSuggestions.length > 0 && (
                <div>
                  <div className="px-2 pb-1.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                    Pages &amp; Modules
                  </div>
                  <div className="grid gap-1 sm:grid-cols-2">
                    {routeSuggestions.map((item) => {
                      const Icon = item.icon;
                      return (
                        <button
                          key={item.to}
                          type="button"
                          onClick={() => {
                            setSearchOpen(false);
                            navigate(item.to);
                          }}
                          className="flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-sm hover:bg-secondary cursor-pointer"
                        >
                          <Icon className="size-4 shrink-0 text-primary" />
                          <span className="truncate">{item.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {trimmedQuery && (
                <div>
                  <div className="px-2 pb-1.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                    Matching Records ({searchResults.length})
                  </div>
                  {searchResults.length === 0 ? (
                    <p className="px-2 py-4 text-center text-xs text-muted-foreground">
                      No matching business records found for &ldquo;{searchQuery}&rdquo;.
                    </p>
                  ) : (
                    <div className="divide-y divide-border rounded-lg border border-border">
                      {searchResults.map((hit) => (
                        <button
                          key={hit.id}
                          type="button"
                          onClick={() => {
                            setSearchOpen(false);
                            if (hit.businessId) setActiveBusinessId(hit.businessId);
                            navigate(hit.to);
                          }}
                          className="flex w-full items-center justify-between gap-3 px-3 py-2.5 text-left text-sm hover:bg-secondary/60 cursor-pointer"
                        >
                          <div className="min-w-0">
                            <div className="truncate font-medium">{hit.title}</div>
                            <div className="truncate text-xs text-muted-foreground">{hit.subtitle}</div>
                          </div>
                          <span className="shrink-0 text-[11px] font-medium text-primary">{hit.kind}</span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
