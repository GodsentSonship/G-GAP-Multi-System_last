import React, { useEffect, useState } from 'react';
import {
  BadgeCent,
  Bell,
  BookOpen,
  BookOpenCheck,
  Boxes,
  Briefcase,
  Building2,
  ChartColumn,
  ChevronDown,
  ChevronRight,
  CloudOff,
  Coins,
  Contact,
  FileChartColumn,
  FilePenLine,
  FileSpreadsheet,
  Gift,
  Globe,
  HandCoins,
  Landmark,
  LayoutGrid,
  LogOut,
  Menu,
  MessageSquare,
  Moon,
  NotebookPen,
  Package,
  PanelLeftClose,
  PanelLeftOpen,
  Printer,
  Receipt,
  RefreshCw,
  Scale,
  Search,
  Settings,
  ShieldCheck,
  ShoppingCart,
  Smartphone,
  Sun,
  Truck,
  UserCheck,
  Users,
  Wallet,
  Wifi,
  X,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { INDUSTRY_LABELS, formatDateTime } from '../lib/format';
import { readOutbox } from '../lib/outbox';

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
    signOut,
  } = useApp();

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

  useEffect(() => {
    setMobileOpen(false);
    setBizMenuOpen(false);
    setNotifOpen(false);
    setSearchOpen(false);
  }, [path]);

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

  const topItems: NavItem[] = [
    ...(canCreateBusiness ? [{ to: '/hub', label: 'Dashboards', icon: LayoutGrid }] : []),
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
            { to: '/finance/liquidity', label: 'Cash & Liquidity', icon: Landmark },
            { to: '/finance/ledger', label: 'Ledger & Trial Balance', icon: Scale },
            { to: '/finance/reports', label: 'Financial Summary', icon: FileChartColumn },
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
            { to: '/sync', label: 'Sync & Offline Outbox', icon: RefreshCw },
            { to: '/users', label: 'People & Access', icon: Users, adminOnly: true },
            ...(activeBusiness
              ? [{ to: `/businesses/${activeBusiness.id}/settings`, label: 'Business Settings', icon: Building2, adminOnly: true }]
              : []),
            { to: '/settings', label: 'Global Settings', icon: Settings, adminOnly: true },
          ],
        },
      ]
    : [
        {
          label: 'Sales',
          icon: ShoppingCart,
          items: [
            { to: '/sales/customers', label: 'Customers', icon: Contact },
            { to: '/sales/suppliers', label: 'Suppliers', icon: Truck },
            { to: '/sales/items', label: 'Products & Services', icon: Package },
            { to: '/sales/quotations', label: 'Quotations', icon: FilePenLine },
            { to: '/sales/invoices', label: 'Invoices', icon: FileSpreadsheet },
            { to: '/sales/payments', label: 'Payments', icon: Receipt },
            { to: '/sales/debtors', label: 'Debtors', icon: HandCoins },
            { to: '/sales/statements', label: 'Statements', icon: NotebookPen },
            { to: '/sales/messages', label: 'Customer Messages', icon: MessageSquare, adminOnly: true },
          ],
        },
        {
          label: 'Inventory',
          icon: Boxes,
          items: [
            { to: '/inventory/stock', label: 'Stock Levels', icon: Boxes },
            { to: '/inventory/purchases', label: 'Purchase Orders', icon: ShoppingCart },
          ],
        },
        ...(isPrinting
          ? [
              {
                label: 'Printing Press',
                icon: Printer,
                items: [{ to: '/industry/print-jobs', label: 'Print Jobs', icon: Printer }],
              },
            ]
          : []),
        {
          label: 'Reports',
          icon: FileChartColumn,
          items: [
            { to: '/reports/service-reviews', label: 'Customer Reviews', icon: MessageSquare },
            { to: '/reports', label: 'Reports Centre', icon: FileChartColumn },
          ],
        },
        {
          label: 'Finance',
          icon: Wallet,
          items: [
            { to: '/finance/expense-entry', label: 'Expenses', icon: Wallet },
            { to: '/finance/liquidity', label: 'Cash & Liquidity', icon: Landmark },
            { to: '/finance/accounts', label: 'Chart of Accounts', icon: BookOpen },
            { to: '/finance/ledger', label: 'Ledger & Trial Balance', icon: Scale },
            { to: '/finance/journal', label: 'MoMo & General Journal', icon: BookOpenCheck },
            { to: '/finance/momo-report', label: 'MoMo Report', icon: Smartphone },
            { to: '/finance/taxes', label: 'PAYE & GRA Taxes', icon: Landmark },
            { to: '/finance/audit', label: 'Audit Log', icon: ShieldCheck },
            { to: '/finance/monthly', label: 'Monthly Report', icon: ChartColumn },
            { to: '/finance/reports', label: 'Financial Summary', icon: FileChartColumn },
            { to: '/finance/closing', label: 'Daily Closing', icon: HandCoins },
            { to: '/finance/loans', label: 'Business Loans', icon: Landmark },
          ],
        },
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
            { to: '/sync', label: 'Sync & Offline Outbox', icon: RefreshCw },
            { to: '/users', label: 'People & Access', icon: Users, adminOnly: true },
            ...(activeBusiness
              ? [{ to: `/businesses/${activeBusiness.id}/settings`, label: 'Business Settings', icon: Building2, adminOnly: true }]
              : []),
            { to: '/settings', label: 'Global Settings', icon: Settings, adminOnly: true },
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

  const today = new Date();
  const bulletinDay = today.toLocaleDateString('en-GB', { weekday: 'short' });
  const bulletinDate = today.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });

  const pendingInquiries = (workspace?.inquiries || []).filter((i) => i.status === 'new').length;
  const unpaidInvoices = (workspace?.invoices || []).filter((i) => i.paidAmount < i.total).length;
  const alertCount = pendingInquiries + unpaidInvoices;

  const trimmedQuery = searchQuery.trim().toLowerCase();
  const routeSuggestions = [
    ...topItems,
    ...groups.flatMap((g) => g.items.filter((i) => !i.adminOnly || isAdmin)),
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
      ]
    : [];

  const renderSidebarContent = (isMobile: boolean) => {
    const compact = !isMobile && collapsed;
    const bizName = activeBusiness?.name || "G'GAP Multi-System";
    const bizIndustry = activeBusiness ? INDUSTRY_LABELS[activeBusiness.industry] : 'Multi-System';
    const displayName = user?.fullName || 'User';

    return (
      <div className="glass-sidebar flex h-full w-full flex-col overflow-hidden rounded-2xl">
        {/* Top Business Identity */}
        <div className={`flex items-center gap-2.5 p-3.5 ${compact ? 'justify-center' : 'justify-between'}`}>
          {!compact && (
            <div className="min-w-0 flex items-center gap-2.5">
              <div className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-sidebar-primary text-sm font-black text-sidebar-primary-foreground">
                G
              </div>
              <div className="min-w-0">
                <div className="truncate text-sm font-semibold" title={bizName}>
                  {bizName}
                </div>
                <div className="truncate text-[10px] opacity-65">{bizIndustry}</div>
              </div>
            </div>
          )}
          <button
            type="button"
            onClick={isMobile ? () => setMobileOpen(false) : toggleCollapsed}
            aria-label={isMobile ? 'Close menu' : compact ? 'Expand sidebar' : 'Minimise sidebar'}
            title={isMobile ? 'Close menu' : compact ? 'Expand sidebar' : 'Minimise sidebar'}
            className="nav-icon-tile grid size-9 shrink-0 place-items-center rounded-lg opacity-85 hover:opacity-100 cursor-pointer"
          >
            {isMobile ? (
              <X className="size-4" />
            ) : compact ? (
              <PanelLeftOpen className="size-4" />
            ) : (
              <PanelLeftClose className="size-4" />
            )}
          </button>
        </div>

        {/* Profile Card */}
        <button
          type="button"
          onClick={() => navigate('/profile')}
          title="My profile"
          className={`profile-card flex shrink-0 items-center gap-3 rounded-2xl text-left transition-opacity hover:opacity-90 cursor-pointer ${
            compact ? 'mx-auto p-1.5' : 'mx-3 p-2.5'
          }`}
        >
          <span className="relative shrink-0">
            <span
              className={`grid place-items-center rounded-full bg-sidebar-accent font-semibold ring-2 ring-sidebar-primary/70 ${
                compact ? 'size-10 text-sm' : 'size-11 text-base'
              }`}
            >
              {displayName.slice(0, 1).toUpperCase()}
            </span>
          </span>
          {!compact && (
            <span className="min-w-0 flex-1">
              <span className="flex min-w-0 items-center gap-1.5">
                <span className="truncate text-sm font-semibold">{displayName}</span>
                <span className="role-badge shrink-0 rounded px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wider">
                  {isAdmin ? 'CEO' : 'Team'}
                </span>
              </span>
              <span className="block truncate text-[11px] opacity-65">{user?.email}</span>
            </span>
          )}
        </button>

        {/* Compact Daily Bulletin */}
        {!compact && (
          <button
            type="button"
            onClick={() => navigate(isAdmin ? '/hub' : '/businesses')}
            title="Open executive bulletin & hub"
            className="bulletin-card bulletin-art mx-3 mt-2 flex shrink-0 items-center justify-between gap-2 rounded-xl px-2.5 py-1.5 text-left transition-opacity hover:opacity-95 cursor-pointer"
          >
            <span className="flex min-w-0 items-center gap-2">
              <span className="grid size-6 shrink-0 place-items-center rounded-md bg-sidebar-primary/15 text-sidebar-primary">
                <Briefcase className="size-3.5" />
              </span>
              <span className="min-w-0">
                <span className="block truncate text-[9px] font-semibold uppercase tracking-[0.16em] opacity-65">
                  Bulletin · {bulletinDay}
                </span>
                <span className="block truncate text-[11px] font-bold uppercase leading-tight tracking-tight">
                  {bulletinDate}
                </span>
              </span>
            </span>
            <span className="shrink-0 text-[10px] font-semibold uppercase tracking-wider text-sidebar-primary">
              Hub →
            </span>
          </button>
        )}

        {!compact ? (
          <div className="mt-3.5 flex items-center gap-2 px-5 text-[10px] font-medium uppercase tracking-[0.25em] opacity-55">
            <span>Menu</span>
            <span className="glass-divider h-px flex-1 border-t" />
          </div>
        ) : (
          <div className="glass-divider mx-3 mt-3 border-t" />
        )}

        {/* Navigation Links */}
        <nav
          aria-label={isMobile ? 'Mobile navigation' : 'Main navigation'}
          className={`sidebar-scroll min-h-0 flex-1 space-y-1 overflow-y-auto py-2 ${
            compact ? 'px-2' : 'px-3'
          }`}
        >
          {topItems.map((item) => {
            const active = isActive(item.to);
            const Icon = item.icon;
            return (
              <button
                key={item.to}
                type="button"
                data-active={active}
                onClick={() => navigate(item.to)}
                title={compact ? item.label : undefined}
                className={`glass-nav-item flex w-full items-center gap-3 rounded-xl text-sm transition-all cursor-pointer ${
                  compact ? 'mx-auto size-11 justify-center' : 'px-2.5 py-2'
                }`}
              >
                <span className="nav-icon-tile grid size-8 shrink-0 place-items-center rounded-lg">
                  <Icon className="size-4" />
                </span>
                {!compact && <span className="min-w-0 flex-1 truncate text-left">{item.label}</span>}
              </button>
            );
          })}

          {groups.map((grp) => {
            const visibleItems = grp.items.filter((i) => !i.adminOnly || isAdmin);
            if (visibleItems.length === 0) return null;
            if (compact) {
              return (
                <div key={grp.label} className="glass-divider mt-2 space-y-1 border-t pt-2">
                  {visibleItems.map((item) => {
                    const Icon = item.icon;
                    return (
                      <button
                        key={item.to}
                        type="button"
                        data-active={isActive(item.to)}
                        onClick={() => navigate(item.to)}
                        title={item.label}
                        className="glass-nav-item mx-auto flex size-11 items-center justify-center rounded-xl cursor-pointer"
                      >
                        <span className="nav-icon-tile grid size-8 place-items-center rounded-lg">
                          <Icon className="size-4" />
                        </span>
                      </button>
                    );
                  })}
                </div>
              );
            }
            const expanded = !!openGroups[grp.label];
            const GroupIcon = grp.icon;
            return (
              <div key={grp.label} className="pt-0.5">
                <button
                  type="button"
                  onClick={() =>
                    setOpenGroups((prev) => ({ ...prev, [grp.label]: !prev[grp.label] }))
                  }
                  aria-expanded={expanded}
                  className="glass-nav-item flex w-full items-center gap-3 rounded-xl px-2.5 py-2 text-sm cursor-pointer"
                >
                  <span className="nav-icon-tile grid size-8 shrink-0 place-items-center rounded-lg">
                    <GroupIcon className="size-4" />
                  </span>
                  <span className="min-w-0 flex-1 truncate text-left font-medium">{grp.label}</span>
                  <ChevronDown
                    className={`size-3.5 shrink-0 opacity-70 transition-transform ${
                      expanded ? 'rotate-180' : ''
                    }`}
                  />
                </button>
                {expanded && (
                  <div className="mt-1 space-y-0.5 pl-4">
                    {visibleItems.map((item) => {
                      const Icon = item.icon;
                      const active = isActive(item.to);
                      return (
                        <button
                          key={item.to}
                          type="button"
                          data-active={active}
                          onClick={() => navigate(item.to)}
                          className="glass-nav-item flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-xs transition-all cursor-pointer"
                        >
                          <Icon className="size-3.5 shrink-0 opacity-80" />
                          <span className="min-w-0 flex-1 truncate text-left">{item.label}</span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </nav>

        {/* Bottom Actions */}
        <div className={`shrink-0 space-y-1 pt-2 pb-3 ${compact ? 'px-2' : 'px-3'}`}>
          <button
            type="button"
            onClick={() => navigate('/')}
            title="Public website"
            className={`glass-nav-item flex w-full items-center gap-3 rounded-xl text-sm cursor-pointer ${
              compact ? 'mx-auto size-11 justify-center' : 'px-2.5 py-2'
            }`}
          >
            <span className="nav-icon-tile grid size-8 shrink-0 place-items-center rounded-lg">
              <Globe className="size-4" />
            </span>
            {!compact && (
              <>
                <span className="min-w-0 flex-1 truncate text-left">Public website</span>
                <ChevronRight className="size-3.5 shrink-0 opacity-60" />
              </>
            )}
          </button>

          <button
            type="button"
            onClick={() => void signOut()}
            title="Log out"
            className={`glass-nav-item flex w-full items-center gap-3 rounded-xl text-sm cursor-pointer ${
              compact ? 'mx-auto size-11 justify-center' : 'px-2.5 py-2'
            }`}
          >
            <span className="nav-icon-tile grid size-8 shrink-0 place-items-center rounded-lg">
              <LogOut className="size-4" />
            </span>
            {!compact && <span className="min-w-0 flex-1 truncate text-left">Log out</span>}
          </button>
        </div>
      </div>
    );
  };

  return (
    <div className="business-shell flex min-h-screen min-w-0 bg-background text-foreground">
      {/* Desktop Sidebar */}
      <aside
        className={`sticky top-0 z-20 hidden h-screen shrink-0 p-3 pr-1 transition-[width] duration-200 md:flex ${
          collapsed ? 'w-[5.75rem]' : 'w-[17.5rem]'
        }`}
      >
        {renderSidebarContent(false)}
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex md:hidden">
          <div
            className="fixed inset-0 bg-black/60"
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
        <header className="business-toolbar sticky top-0 z-20 flex min-w-0 items-center justify-between gap-2 border-b border-border bg-card/95 backdrop-blur-sm px-3 py-2.5 sm:px-5">
          <div className="flex min-w-0 items-center gap-2">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              aria-label="Open navigation menu"
              className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-md border border-border bg-background md:hidden cursor-pointer"
            >
              <Menu className="size-5" />
            </button>

            {/* Business Switcher */}
            <div className="relative min-w-0">
              <button
                type="button"
                onClick={() => setBizMenuOpen((o) => !o)}
                className="inline-flex min-h-[40px] max-w-[210px] sm:max-w-xs items-center gap-2 rounded-md border border-border bg-background px-3 py-1.5 text-sm font-medium hover:bg-secondary cursor-pointer"
              >
                <Building2 className="size-4 shrink-0 text-primary" />
                <span className="truncate">{activeBusiness?.name || 'Select Business'}</span>
                <ChevronDown className="size-3.5 shrink-0 text-muted-foreground" />
              </button>

              {bizMenuOpen && (
                <div className="absolute left-0 top-full z-40 mt-1.5 w-72 rounded-xl border border-border bg-popover p-1.5 shadow-xl">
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

        <main className="business-main min-w-0 flex-1 px-3 py-4 sm:px-5 md:p-6">
          <div className="mx-auto max-w-7xl">{children}</div>
        </main>
      </div>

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
            className="w-full max-w-xl overflow-hidden rounded-xl border border-border bg-card text-card-foreground shadow-2xl"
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
