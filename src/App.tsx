import React, { useEffect } from 'react';
import { AppProvider, useApp } from './context/AppContext';
import {
  AboutPage,
  AdvertisementPage,
  ApprenticeshipPage,
  BoardPage,
  ContactPage,
  HomePage,
  LocationPage,
  PublicPayPage,
  SetupHelpPage,
  VacanciesPage,
} from './components/PublicWebsite';
import {
  ApplyVacancyPage,
  ApprenticeshipDocPage,
  PublicOfferPage,
  PublicPriceSamplePage,
  PublicQrPayPage,
  PublicQuotationPage,
  PublicReceiptPage,
  PublicReviewPage,
} from './components/PublicExtras';
import { PublicPickupPage } from './components/PublicPickupPage';
import { AuthPage, OnboardingPage, RecoverAccessPage, SetPasswordPage } from './components/AuthViews';
import { OpeningWelcomePage } from './components/OpeningWelcomePage';
import { NewYearGreetingModal } from './components/NewYearGreetingModal';
import { YearEndClosePage } from './components/YearEndClosePage';
import { WorkspaceShell } from './components/WorkspaceShell';
import {
  BusinessDetailPage,
  BusinessesListPage,
  GlobalHubPage,
  NewBusinessPage,
} from './components/HubAndBusinesses';
import {
  CustomerMessagesPage,
  CustomersPage,
  DebtorsPage,
  EditInvoicePage,
  EditQuotationPage,
  InvoiceDetailPage,
  InvoicesPage,
  ItemsPage,
  NewInvoicePage,
  NewQuotationPage,
  PaymentsPage,
  QuotationDetailPage,
  QuotationsPage,
  StatementsPage,
  SuppliersPage,
} from './components/SalesModules';
import {
  NewSamplePriceListPage,
  SamplePriceDetailPage,
  SamplePricesListPage,
} from './components/SamplePricesPage';
import {
  MomoBalancesPage,
  PrintJobsPage,
  PurchaseOrderDetailPage,
  PurchaseOrdersPage,
  StockLevelsPage,
} from './components/OperationsModules';
import {
  AuditLogPage,
  BusinessLoansPage,
  ChartOfAccountsPage,
  DailyClosingPage,
  ExpensesPage,
  FinancialReportsPage,
  GraTaxesPage,
  LedgerTrialBalancePage,
  ServiceReviewsPage,
} from './components/FinanceModules';
import { AssetRegisterPage } from './components/AssetRegisterPage';
import { PrintingAccountingPage } from './components/PrintingAccountingPage';
import { InsuranceManagementPage } from './components/InsuranceManagementPage';
import {
  GlobalSettingsPage,
  PayrollExtrasPage,
  PayrollRunDetailPage,
  PayrollRunsPage,
  ProfilePage,
} from './components/PayrollAndAdminModules';
import { PeopleAccessPage } from './components/PeopleAccessPage';
import { DataRestoreResetPage } from './components/DataRestoreResetPage';
import {
  AllowancesDeductionsView,
  EmployeeSavingsView,
  EmployeesDirectoryView,
  MyPayslipView,
  StaffLoansView,
} from './components/PayrollPages';
import {
  ApprenticeshipAdminPage,
  RecruitmentAdminPage,
} from './components/RecruitmentAndApprenticeship';
import {
  FreeApprenticeshipPage,
  HrCentrePage,
  JournalPage,
  LiquidityPage,
  MomoReportPage,
  SyncOutboxPage,
} from './components/AdvancedModules';
import { ControlAccessPage } from './components/ControlAccessPage';
import {
  FinancialSummaryPage,
  MonthlyReportPage,
  ReportsCentrePage,
} from './components/ReportsAndAnalytics';
import { ShieldAlert } from 'lucide-react';
import {
  PERMISSION_LABELS,
  canAccessPath,
  getRequiredPermissionForPath,
  resolveRolePermissionsForBusiness,
} from './lib/permissions';
import { InitializingScreen } from './components/InitializingScreen';
import { isLaundryBusiness } from './lib/laundryConfig';
import {
  LaundryCustomersPage,
  LaundryItemsPage,
  LaundryNewSamplePriceListPage,
  LaundrySamplePriceDetailPage,
  LaundrySamplePricesListPage,
  LaundrySuppliersPage,
} from './components/LaundrySalesPages';
import {
  LaundryDebtorsPage,
  LaundryInvoiceDetailPage,
  LaundryInvoiceFormPage,
  LaundryInvoicesPage,
  LaundryMessagesPage,
  LaundryPaymentsPage,
  LaundryQuotationDetailPage,
  LaundryQuotationFormPage,
  LaundryQuotationsPage,
  LaundryStatementsPage,
} from './components/LaundryOrdersPages';
import {
  LaundryBoardPage,
  LaundryPurchaseOrderDetailPage,
  LaundryPurchaseOrdersPage,
  LaundryReportsCentrePage,
  LaundryServiceReviewsPage,
  LaundryStockPage,
} from './components/LaundryOperationsPages';
import {
  LaundryCashoutPage,
  LaundryClaimsPage,
  LaundryContractsPage,
  LaundryDeliveriesPage,
  LaundryReadyRackPage,
} from './components/LaundryExtraPages';
import { isColdStoreBusiness } from './lib/coldStoreConfig';
import { isWarehouseBusiness } from './lib/warehouseConfig';
import { isSachetWaterBusiness } from './lib/sachetWaterConfig';
import {
  ColdStoreAccountsPage,
  ColdStoreBoardPage,
  ColdStoreCashoutPage,
  ColdStoreClaimsPage,
  ColdStoreRoomsPage,
  ColdStoreStockPage,
} from './components/ColdStorePages';
import {
  WarehouseCashoutPage,
  WarehouseClaimsPage,
  WarehouseContractorsPage,
  WarehouseDispatchPage,
  WarehouseFleetPage,
  WarehouseStockPage,
} from './components/WarehousePages';
import { SachetWaterSettingsPage } from './components/SachetWaterPages';
import {
  WaterMaterialsPage,
  WaterProductionPage,
} from './components/SachetWaterOpsPages';
import {
  WaterFinishedGoodsPage,
  WaterQualityPage,
} from './components/SachetWaterQualityStockPages';
import {
  WaterDeliveriesPage,
  WaterDistributorsPage,
  WaterReturnsPage,
} from './components/SachetWaterDistributionPages';
import {
  WaterMaintenancePage,
  WaterReportsPage,
} from './components/SachetWaterMaintenanceReportsPages';
import {
  WaterCustomersPage,
  WaterItemsPage,
  WaterNewPriceSheetPage,
  WaterPriceSheetDetailPage,
  WaterPriceSheetsListPage,
  WaterSuppliersPage,
} from './components/SachetWaterSalesPages';
import {
  WaterDebtorsPage,
  WaterInvoiceDetailPage,
  WaterInvoiceFormPage,
  WaterInvoicesPage,
  WaterMessagesPage,
  WaterPaymentsPage,
  WaterQuotationDetailPage,
  WaterQuotationFormPage,
  WaterQuotationsPage,
  WaterStatementsPage,
} from './components/SachetWaterOrdersPages';

function ProtectedRoute({ children }: { children: React.ReactNode }) {
  const { user, authLoading, workspaceLoading, workspace, activeBusiness, path, navigate } = useApp();

  useEffect(() => {
    if (!authLoading && !user) {
      navigate('/auth', { replace: true });
    }
  }, [authLoading, user, navigate]);

  if (authLoading || (!workspace && workspaceLoading)) {
    return <InitializingScreen />;
  }

  if (!user) return null;

  if (user.needsOnboarding && user.role !== 'ceo') {
    return <OnboardingPage />;
  }

  // First login of the working day gate: require counting & confirming physical cash left previous working day
  const bizIdForWelcome = activeBusiness?.id || workspace?.businesses?.[0]?.id || '';
  const todayIso = new Date().toISOString().slice(0, 10);
  const openingConfirmedToday = Boolean(
    bizIdForWelcome &&
      (workspace?.openingCashConfirmations || []).some(
        (o) => o.businessId === bizIdForWelcome && o.businessDate === todayIso
      )
  );
  if (bizIdForWelcome && !openingConfirmedToday) {
    return <OpeningWelcomePage onConfirmed={() => navigate('/hub', { replace: true })} />;
  }

  if (path === '/welcome') {
    return <OpeningWelcomePage onConfirmed={() => navigate('/hub', { replace: true })} />;
  }

  const effectiveRolePermissions = resolveRolePermissionsForBusiness(
    workspace?.rolePermissions,
    workspace?.businessRolePermissions,
    activeBusiness?.id
  );
  const allowed = canAccessPath(user.role, effectiveRolePermissions, path);
  if (!allowed) {
    const reqKey = getRequiredPermissionForPath(path);
    const permLabel = reqKey ? PERMISSION_LABELS[reqKey] : 'this module';
    return (
      <WorkspaceShell>
        <div className="mx-auto my-12 max-w-lg rounded-xl border border-border bg-card p-8 text-center shadow-xs space-y-4">
          <div className="mx-auto flex size-12 items-center justify-center rounded-full bg-destructive/10 text-destructive">
            <ShieldAlert className="size-6" />
          </div>
          <div className="space-y-1.5">
            <h1 className="text-xl font-bold text-foreground">Access restricted</h1>
            <p className="text-sm text-muted-foreground">
              Your role (<span className="font-medium capitalize text-foreground">{user.role.replace(/_/g, ' ')}</span>) does not currently have permission to open{' '}
              <span className="font-medium text-foreground">{permLabel}</span>.
            </p>
            <p className="text-xs text-muted-foreground">
              Ask your Administrator / CEO to enable this module in People &amp; Access → Permission matrix.
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-2 pt-2">
            <button
              type="button"
              onClick={() => navigate('/businesses')}
              className="rounded-lg bg-primary px-4 py-2 text-xs font-medium text-primary-foreground hover:opacity-90 cursor-pointer"
            >
              Go to Businesses
            </button>
            <button
              type="button"
              onClick={() => navigate('/payroll/my-payslip')}
              className="rounded-lg border border-border px-4 py-2 text-xs font-medium text-foreground hover:bg-muted cursor-pointer"
            >
              My Payslip
            </button>
          </div>
        </div>
      </WorkspaceShell>
    );
  }

  return (
    <WorkspaceShell>
      {children}
      <NewYearGreetingModal />
    </WorkspaceShell>
  );
}

function AppRouter() {
  const { path, activeBusiness } = useApp();
  const isLaundry = isLaundryBusiness(activeBusiness);
  const isColdStore = isColdStoreBusiness(activeBusiness);
  const isWarehouse = isWarehouseBusiness(activeBusiness);
  const isSachetWater = isSachetWaterBusiness(activeBusiness);

  // Public Corporate Website & Customer Self-Service Routes
  if (path === '/') return <HomePage />;
  if (path === '/about') return <AboutPage />;
  if (path === '/board') return <BoardPage />;
  if (path === '/contact') return <ContactPage />;
  if (path === '/vacancies') return <VacanciesPage />;
  if (path.startsWith('/apply/')) {
    const vacancyId = path.replace('/apply/', '');
    return <ApplyVacancyPage vacancyId={vacancyId} />;
  }
  if (
    path === '/apprenticeship' ||
    path === '/apprenticeship/portal' ||
    path === '/apprenticeship/buy-pin'
  ) {
    return <ApprenticeshipPage />;
  }
  if (path.startsWith('/apprenticeship/application/') || path.startsWith('/apprenticeship/documents/')) {
    const token = path.split('/')[3] || '';
    return <ApprenticeshipDocPage token={token} />;
  }
  if (path === '/advertisement') return <AdvertisementPage />;
  if (path === '/location') return <LocationPage />;
  if (path === '/setup-help' || path === '/setup') return <SetupHelpPage />;
  if (path === '/prices' || path.startsWith('/prices/')) {
    return <ContactPage />;
  }
  if (path.startsWith('/qr-pay/')) {
    const token = path.replace('/qr-pay/', '');
    return <PublicQrPayPage token={token} />;
  }
  if (path.startsWith('/receipt/')) {
    const id = path.replace('/receipt/', '');
    return <PublicReceiptPage id={id} />;
  }
  if (path.startsWith('/pay/') && path.endsWith('/receipt')) {
    const id = path.split('/')[2] || '';
    return <PublicReceiptPage id={id} />;
  }
  if (path.startsWith('/pay/') || path.startsWith('/invoice/')) {
    const id = path.split('/')[2] || '';
    return <PublicPayPage invoiceId={id} />;
  }
  if (path.startsWith('/review/')) {
    const token = path.replace('/review/', '');
    return <PublicReviewPage token={token} />;
  }
  if (path.startsWith('/pickup/')) {
    const token = path.replace('/pickup/', '').split('/')[0] || '';
    return <PublicPickupPage token={token} />;
  }
  if (path.startsWith('/offer/')) {
    const token = path.replace('/offer/', '');
    return <PublicOfferPage token={token} />;
  }
  if (path.startsWith('/quote/') || path.startsWith('/quotation/')) {
    const quoteId = path.split('/')[2] || '';
    return <PublicQuotationPage quoteId={quoteId} />;
  }
  if (path.startsWith('/price-samples/')) {
    const sampleId = path.replace('/price-samples/', '');
    return <PublicPriceSamplePage sampleId={sampleId} />;
  }

  // Auth Routes
  if (path === '/auth' || path === '/login') return <AuthPage />;
  if (path === '/onboarding') return <OnboardingPage />;
  if (path === '/recover') return <RecoverAccessPage />;
  if (path === '/set-password') return <SetPasswordPage />;

  // Protected Multi-Business Workspace Routes
  const renderProtected = () => {
    if (path === '/hub') return <GlobalHubPage />;
    if (path === '/businesses' || path === '/businesses/') return <BusinessesListPage />;
    if (path === '/businesses/new') return <NewBusinessPage />;
    if (path.startsWith('/businesses/')) {
      const segments = path.replace('/businesses/', '').split('/').filter(Boolean);
      const bizId = segments[0] || '';
      const tabParam = segments[1];
      return <BusinessDetailPage businessId={bizId} initialTab={tabParam} />;
    }

    // Sales (dedicated Laundry & Sachet Water suites; Printing Services & others remain untouched)
    if (path === '/sales/customers') {
      if (isSachetWater) return <WaterCustomersPage />;
      return isLaundry ? <LaundryCustomersPage /> : <CustomersPage />;
    }
    if (path === '/sales/suppliers') {
      if (isSachetWater) return <WaterSuppliersPage />;
      return isLaundry ? <LaundrySuppliersPage /> : <SuppliersPage />;
    }
    if (path === '/sales/items') {
      if (isSachetWater) return <WaterItemsPage />;
      return isLaundry ? <LaundryItemsPage /> : <ItemsPage />;
    }
    if (path === '/sales/sample-prices') {
      if (isSachetWater) return <WaterPriceSheetsListPage />;
      return isLaundry ? <LaundrySamplePricesListPage /> : <SamplePricesListPage />;
    }
    if (path === '/sales/sample-prices/new') {
      if (isSachetWater) return <WaterNewPriceSheetPage />;
      return isLaundry ? <LaundryNewSamplePriceListPage /> : <NewSamplePriceListPage />;
    }
    if (path.startsWith('/sales/sample-prices/')) {
      const sampleId = path.replace('/sales/sample-prices/', '');
      if (isSachetWater) return <WaterPriceSheetDetailPage sampleId={sampleId} />;
      return isLaundry ? (
        <LaundrySamplePriceDetailPage sampleId={sampleId} />
      ) : (
        <SamplePriceDetailPage sampleId={sampleId} />
      );
    }
    if (path === '/sales/quotations') {
      if (isSachetWater) return <WaterQuotationsPage />;
      return isLaundry ? <LaundryQuotationsPage /> : <QuotationsPage />;
    }
    if (path === '/sales/quotations/new') {
      if (isSachetWater) return <WaterQuotationFormPage />;
      return isLaundry ? <LaundryQuotationFormPage /> : <NewQuotationPage />;
    }
    if (path.startsWith('/sales/quotations/')) {
      const rest = path.replace('/sales/quotations/', '');
      if (rest.endsWith('/edit')) {
        const quoteId = rest.slice(0, -'/edit'.length);
        if (isSachetWater) return <WaterQuotationFormPage quoteId={quoteId} />;
        return isLaundry ? (
          <LaundryQuotationFormPage quoteId={quoteId} />
        ) : (
          <EditQuotationPage quoteId={quoteId} />
        );
      }
      if (isSachetWater) return <WaterQuotationDetailPage quoteId={rest} />;
      return isLaundry ? (
        <LaundryQuotationDetailPage quoteId={rest} />
      ) : (
        <QuotationDetailPage quoteId={rest} />
      );
    }
    if (path === '/sales/invoices') {
      if (isSachetWater) return <WaterInvoicesPage />;
      return isLaundry ? <LaundryInvoicesPage /> : <InvoicesPage />;
    }
    if (path === '/sales/invoices/new') {
      if (isSachetWater) return <WaterInvoiceFormPage />;
      return isLaundry ? <LaundryInvoiceFormPage /> : <NewInvoicePage />;
    }
    if (path.startsWith('/sales/invoices/')) {
      const rest = path.replace('/sales/invoices/', '');
      if (rest.endsWith('/edit')) {
        const invId = rest.slice(0, -'/edit'.length);
        if (isSachetWater) return <WaterInvoiceFormPage invoiceId={invId} />;
        return isLaundry ? (
          <LaundryInvoiceFormPage invoiceId={invId} />
        ) : (
          <EditInvoicePage invoiceId={invId} />
        );
      }
      if (isSachetWater) return <WaterInvoiceDetailPage invoiceId={rest} />;
      return isLaundry ? (
        <LaundryInvoiceDetailPage invoiceId={rest} />
      ) : (
        <InvoiceDetailPage invoiceId={rest} />
      );
    }
    if (path === '/sales/payments') {
      if (isSachetWater) return <WaterPaymentsPage />;
      return isLaundry ? <LaundryPaymentsPage /> : <PaymentsPage />;
    }
    if (path === '/sales/debtors') {
      if (isSachetWater) return <WaterDebtorsPage />;
      return isLaundry ? <LaundryDebtorsPage /> : <DebtorsPage />;
    }
    if (path === '/sales/statements') {
      if (isSachetWater) return <WaterStatementsPage />;
      return isLaundry ? <LaundryStatementsPage /> : <StatementsPage />;
    }
    if (path === '/sales/messages' || path === '/message-center') {
      if (isSachetWater) return <WaterMessagesPage />;
      return isLaundry ? <LaundryMessagesPage /> : <CustomerMessagesPage />;
    }

    // Inventory & Operations
    if (path === '/industry/laundry-board') return <LaundryBoardPage />;
    if (path === '/laundry/cashout') return <LaundryCashoutPage />;
    if (path === '/laundry/ready-rack') return <LaundryReadyRackPage />;
    if (path === '/laundry/deliveries') return <LaundryDeliveriesPage />;
    if (path === '/laundry/contracts') return <LaundryContractsPage />;
    if (path === '/laundry/claims') return <LaundryClaimsPage />;
    if (path === '/cold-store/dispatch') return <ColdStoreBoardPage />;
    if (path === '/cold-store/rooms') return <ColdStoreRoomsPage />;
    if (path === '/cold-store/wholesale') return <ColdStoreAccountsPage />;
    if (path === '/cold-store/claims') return <ColdStoreClaimsPage />;
    if (path === '/cold-store/cashout') return <ColdStoreCashoutPage />;
    if (path === '/warehouse/dispatch') return <WarehouseDispatchPage />;
    if (path === '/warehouse/yard') return <WarehouseStockPage />;
    if (path === '/warehouse/contractors') return <WarehouseContractorsPage />;
    if (path === '/warehouse/equipment') return <WarehouseFleetPage />;
    if (path === '/warehouse/claims') return <WarehouseClaimsPage />;
    if (path === '/warehouse/cashout') return <WarehouseCashoutPage />;
    if (path === '/water/production') return <WaterProductionPage />;
    if (path === '/water/materials') return <WaterMaterialsPage />;
    if (path === '/water/finished-goods') return <WaterFinishedGoodsPage />;
    if (path === '/water/quality') return <WaterQualityPage />;
    if (path === '/water/deliveries') return <WaterDeliveriesPage />;
    if (path === '/water/distributors') return <WaterDistributorsPage />;
    if (path === '/water/returns') return <WaterReturnsPage />;
    if (path === '/water/maintenance') return <WaterMaintenancePage />;
    if (path === '/water/reports') return <WaterReportsPage />;
    if (path === '/water/settings') return <SachetWaterSettingsPage />;
    if (path === '/industry/print-jobs') return <PrintJobsPage />;
    if (path === '/inventory/stock') {
      if (isLaundry) return <LaundryStockPage />;
      if (isColdStore) return <ColdStoreStockPage />;
      if (isWarehouse) return <WarehouseStockPage />;
      return <StockLevelsPage />;
    }
    if (path === '/inventory/purchases' || path === '/inventory/purchases/new') {
      return isLaundry ? <LaundryPurchaseOrdersPage /> : <PurchaseOrdersPage />;
    }
    if (path.startsWith('/inventory/purchases/')) {
      const poId = path.replace('/inventory/purchases/', '');
      return isLaundry ? (
        <LaundryPurchaseOrderDetailPage poId={poId} />
      ) : (
        <PurchaseOrderDetailPage poId={poId} />
      );
    }
    if (path === '/momo/balances') return <MomoBalancesPage />;

    // Finance & Reports
    if (path === '/finance/expense-entry' || path === '/finance/expenses') return <ExpensesPage />;
    if (path === '/finance/liquidity') return <LiquidityPage />;
    if (path === '/finance/momo-report') return <MomoReportPage />;
    if (path === '/finance/journal') return <JournalPage />;
    if (path === '/finance/accounts') return <ChartOfAccountsPage />;
    if (path === '/finance/ledger') return <LedgerTrialBalancePage />;
    if (path === '/finance/taxes') return <GraTaxesPage />;
    if (path === '/finance/monthly') return <MonthlyReportPage />;
    if (path === '/finance/reports') return <FinancialSummaryPage />;
    if (path === '/reports') {
      if (isSachetWater) return <WaterReportsPage />;
      return isLaundry ? <LaundryReportsCentrePage /> : <ReportsCentrePage />;
    }
    if (path === '/reports/service-reviews' || path === '/service-reviews') {
      return isLaundry ? <LaundryServiceReviewsPage /> : <ServiceReviewsPage />;
    }
    if (path === '/finance/closing') return <DailyClosingPage />;
    if (path === '/finance/assets') return <AssetRegisterPage />;
    if (path === '/finance/loans') return <BusinessLoansPage />;
    if (path === '/finance/insurance') return <InsuranceManagementPage />;
    if (path === '/finance/year-end') return <YearEndClosePage />;
    if (path === '/finance/audit') return <AuditLogPage />;
    if (path === '/accounting' || path.startsWith('/accounting/')) return <PrintingAccountingPage />;

    // Payroll & HR
    if (path === '/payroll/employees') return <EmployeesDirectoryView />;
    if (path === '/payroll/hr') return <HrCentrePage />;
    if (path === '/payroll/runs') return <PayrollRunsPage />;
    if (path.startsWith('/payroll/runs/')) {
      const runId = path.replace('/payroll/runs/', '');
      return <PayrollRunDetailPage runId={runId} />;
    }
    if (path === '/payroll/my-payslip') return <MyPayslipView />;
    if (path === '/payroll/savings') return <EmployeeSavingsView />;
    if (path === '/payroll/components') return <AllowancesDeductionsView />;
    if (path === '/payroll/loans') return <StaffLoansView />;
    if (path === '/payroll/journal') return <PayrollExtrasPage mode="journal" />;
    if (path === '/payroll/recruitment') return <RecruitmentAdminPage />;
    if (path === '/payroll/apprenticeship') return <ApprenticeshipAdminPage />;
    if (path === '/payroll/apprenticeship-free') return <FreeApprenticeshipPage />;

    // Sync, Admin & Profile
    if (path === '/admin/control-access') return <ControlAccessPage />;
    if (path === '/admin/data-restore') return <DataRestoreResetPage />;
    if (path === '/sync') return <SyncOutboxPage />;
    if (path === '/users') return <PeopleAccessPage />;
    if (path === '/settings') return <GlobalSettingsPage />;
    if (path === '/profile') return <ProfilePage />;

    return <GlobalHubPage />;
  };

  return <ProtectedRoute>{renderProtected()}</ProtectedRoute>;
}

export default function App() {
  return (
    <AppProvider>
      <AppRouter />
    </AppProvider>
  );
}
