import React, { Suspense, lazy, useEffect } from 'react';
import { AppProvider, useApp } from './context/AppContext';
import { ShieldAlert } from 'lucide-react';
import {
  PERMISSION_LABELS,
  canAccessPath,
  getRequiredPermissionForPath,
  resolveRolePermissionsForBusiness,
} from './lib/permissions';
import { InitializingScreen } from './components/InitializingScreen';
import { isLaundryBusiness } from './lib/laundryConfig';
import { isColdStoreBusiness } from './lib/coldStoreConfig';
import { isWarehouseBusiness } from './lib/warehouseConfig';
import { isSachetWaterBusiness } from './lib/sachetWaterConfig';

// Typed helper to lazy-load named exports cleanly so each route group splits into its own chunk.
function lazyNamed<T extends Record<string, unknown>, K extends keyof T>(
  loader: () => Promise<T>,
  name: K
): React.LazyExoticComponent<T[K] extends React.ComponentType<infer P> ? React.ComponentType<P> : never> {
  return lazy(() =>
    loader().then((mod) => ({
      default: mod[name] as React.ComponentType<any>,
    }))
  ) as React.LazyExoticComponent<T[K] extends React.ComponentType<infer P> ? React.ComponentType<P> : never>;
}

const loadPublicWebsite = () => import('./components/PublicWebsite');
const AboutPage = lazyNamed(loadPublicWebsite, 'AboutPage');
const AdvertisementPage = lazyNamed(loadPublicWebsite, 'AdvertisementPage');
const ApprenticeshipPage = lazyNamed(loadPublicWebsite, 'ApprenticeshipPage');
const BoardPage = lazyNamed(loadPublicWebsite, 'BoardPage');
const ContactPage = lazyNamed(loadPublicWebsite, 'ContactPage');
const HomePage = lazyNamed(loadPublicWebsite, 'HomePage');
const LocationPage = lazyNamed(loadPublicWebsite, 'LocationPage');
const PublicPayPage = lazyNamed(loadPublicWebsite, 'PublicPayPage');
const SetupHelpPage = lazyNamed(loadPublicWebsite, 'SetupHelpPage');
const VacanciesPage = lazyNamed(loadPublicWebsite, 'VacanciesPage');

const loadPublicExtras = () => import('./components/PublicExtras');
const ApplyVacancyPage = lazyNamed(loadPublicExtras, 'ApplyVacancyPage');
const ApprenticeshipDocPage = lazyNamed(loadPublicExtras, 'ApprenticeshipDocPage');
const PublicOfferPage = lazyNamed(loadPublicExtras, 'PublicOfferPage');
const PublicPriceSamplePage = lazyNamed(loadPublicExtras, 'PublicPriceSamplePage');
const PublicQrPayPage = lazyNamed(loadPublicExtras, 'PublicQrPayPage');
const PublicQuotationPage = lazyNamed(loadPublicExtras, 'PublicQuotationPage');
const PublicReceiptPage = lazyNamed(loadPublicExtras, 'PublicReceiptPage');
const PublicReviewPage = lazyNamed(loadPublicExtras, 'PublicReviewPage');

const PublicPickupPage = lazyNamed(() => import('./components/PublicPickupPage'), 'PublicPickupPage');

const loadAuthViews = () => import('./components/AuthViews');
const AuthPage = lazyNamed(loadAuthViews, 'AuthPage');
const OnboardingPage = lazyNamed(loadAuthViews, 'OnboardingPage');
const RecoverAccessPage = lazyNamed(loadAuthViews, 'RecoverAccessPage');
const SetPasswordPage = lazyNamed(loadAuthViews, 'SetPasswordPage');

const OpeningWelcomePage = lazyNamed(() => import('./components/OpeningWelcomePage'), 'OpeningWelcomePage');
const NewYearGreetingModal = lazyNamed(() => import('./components/NewYearGreetingModal'), 'NewYearGreetingModal');
const YearEndClosePage = lazyNamed(() => import('./components/YearEndClosePage'), 'YearEndClosePage');
const WorkspaceShell = lazyNamed(() => import('./components/WorkspaceShell'), 'WorkspaceShell');

const loadHubAndBusinesses = () => import('./components/HubAndBusinesses');
const BusinessDetailPage = lazyNamed(loadHubAndBusinesses, 'BusinessDetailPage');
const BusinessesListPage = lazyNamed(loadHubAndBusinesses, 'BusinessesListPage');
const GlobalHubPage = lazyNamed(loadHubAndBusinesses, 'GlobalHubPage');
const NewBusinessPage = lazyNamed(loadHubAndBusinesses, 'NewBusinessPage');

const loadSalesModules = () => import('./components/SalesModules');
const CustomerMessagesPage = lazyNamed(loadSalesModules, 'CustomerMessagesPage');
const CustomersPage = lazyNamed(loadSalesModules, 'CustomersPage');
const DebtorsPage = lazyNamed(loadSalesModules, 'DebtorsPage');
const EditInvoicePage = lazyNamed(loadSalesModules, 'EditInvoicePage');
const EditQuotationPage = lazyNamed(loadSalesModules, 'EditQuotationPage');
const InvoiceDetailPage = lazyNamed(loadSalesModules, 'InvoiceDetailPage');
const InvoicesPage = lazyNamed(loadSalesModules, 'InvoicesPage');
const ItemsPage = lazyNamed(loadSalesModules, 'ItemsPage');
const NewInvoicePage = lazyNamed(loadSalesModules, 'NewInvoicePage');
const NewQuotationPage = lazyNamed(loadSalesModules, 'NewQuotationPage');
const PaymentsPage = lazyNamed(loadSalesModules, 'PaymentsPage');
const QuotationDetailPage = lazyNamed(loadSalesModules, 'QuotationDetailPage');
const QuotationsPage = lazyNamed(loadSalesModules, 'QuotationsPage');
const StatementsPage = lazyNamed(loadSalesModules, 'StatementsPage');
const SuppliersPage = lazyNamed(loadSalesModules, 'SuppliersPage');

const loadSamplePricesPage = () => import('./components/SamplePricesPage');
const NewSamplePriceListPage = lazyNamed(loadSamplePricesPage, 'NewSamplePriceListPage');
const SamplePriceDetailPage = lazyNamed(loadSamplePricesPage, 'SamplePriceDetailPage');
const SamplePricesListPage = lazyNamed(loadSamplePricesPage, 'SamplePricesListPage');

const loadOperationsModules = () => import('./components/OperationsModules');
const MomoBalancesPage = lazyNamed(loadOperationsModules, 'MomoBalancesPage');
const PrintJobsPage = lazyNamed(loadOperationsModules, 'PrintJobsPage');
const PurchaseOrderDetailPage = lazyNamed(loadOperationsModules, 'PurchaseOrderDetailPage');
const PurchaseOrdersPage = lazyNamed(loadOperationsModules, 'PurchaseOrdersPage');
const StockLevelsPage = lazyNamed(loadOperationsModules, 'StockLevelsPage');

const loadFinanceModules = () => import('./components/FinanceModules');
const AuditLogPage = lazyNamed(loadFinanceModules, 'AuditLogPage');
const BusinessLoansPage = lazyNamed(loadFinanceModules, 'BusinessLoansPage');
const ChartOfAccountsPage = lazyNamed(loadFinanceModules, 'ChartOfAccountsPage');
const DailyClosingPage = lazyNamed(loadFinanceModules, 'DailyClosingPage');
const ExpensesPage = lazyNamed(loadFinanceModules, 'ExpensesPage');
const GraTaxesPage = lazyNamed(loadFinanceModules, 'GraTaxesPage');
const LedgerTrialBalancePage = lazyNamed(loadFinanceModules, 'LedgerTrialBalancePage');
const ServiceReviewsPage = lazyNamed(loadFinanceModules, 'ServiceReviewsPage');

const AssetRegisterPage = lazyNamed(() => import('./components/AssetRegisterPage'), 'AssetRegisterPage');
const PrintingAccountingPage = lazyNamed(() => import('./components/PrintingAccountingPage'), 'PrintingAccountingPage');
const InsuranceManagementPage = lazyNamed(() => import('./components/InsuranceManagementPage'), 'InsuranceManagementPage');

const loadPayrollAndAdminModules = () => import('./components/PayrollAndAdminModules');
const GlobalSettingsPage = lazyNamed(loadPayrollAndAdminModules, 'GlobalSettingsPage');
const PayrollExtrasPage = lazyNamed(loadPayrollAndAdminModules, 'PayrollExtrasPage');
const PayrollRunDetailPage = lazyNamed(loadPayrollAndAdminModules, 'PayrollRunDetailPage');
const PayrollRunsPage = lazyNamed(loadPayrollAndAdminModules, 'PayrollRunsPage');
const ProfilePage = lazyNamed(loadPayrollAndAdminModules, 'ProfilePage');

const PeopleAccessPage = lazyNamed(() => import('./components/PeopleAccessPage'), 'PeopleAccessPage');
const DataRestoreResetPage = lazyNamed(() => import('./components/DataRestoreResetPage'), 'DataRestoreResetPage');

const loadPayrollPages = () => import('./components/PayrollPages');
const AllowancesDeductionsView = lazyNamed(loadPayrollPages, 'AllowancesDeductionsView');
const EmployeeSavingsView = lazyNamed(loadPayrollPages, 'EmployeeSavingsView');
const EmployeesDirectoryView = lazyNamed(loadPayrollPages, 'EmployeesDirectoryView');
const MyPayslipView = lazyNamed(loadPayrollPages, 'MyPayslipView');
const StaffLoansView = lazyNamed(loadPayrollPages, 'StaffLoansView');

const loadRecruitmentAndApprenticeship = () => import('./components/RecruitmentAndApprenticeship');
const ApprenticeshipAdminPage = lazyNamed(loadRecruitmentAndApprenticeship, 'ApprenticeshipAdminPage');
const RecruitmentAdminPage = lazyNamed(loadRecruitmentAndApprenticeship, 'RecruitmentAdminPage');

const loadAdvancedModules = () => import('./components/AdvancedModules');
const FreeApprenticeshipPage = lazyNamed(loadAdvancedModules, 'FreeApprenticeshipPage');
const HrCentrePage = lazyNamed(loadAdvancedModules, 'HrCentrePage');
const JournalPage = lazyNamed(loadAdvancedModules, 'JournalPage');
const LiquidityPage = lazyNamed(loadAdvancedModules, 'LiquidityPage');
const MomoReportPage = lazyNamed(loadAdvancedModules, 'MomoReportPage');
const SyncOutboxPage = lazyNamed(loadAdvancedModules, 'SyncOutboxPage');

const ControlAccessPage = lazyNamed(() => import('./components/ControlAccessPage'), 'ControlAccessPage');

const loadReportsAndAnalytics = () => import('./components/ReportsAndAnalytics');
const FinancialSummaryPage = lazyNamed(loadReportsAndAnalytics, 'FinancialSummaryPage');
const MonthlyReportPage = lazyNamed(loadReportsAndAnalytics, 'MonthlyReportPage');
const ReportsCentrePage = lazyNamed(loadReportsAndAnalytics, 'ReportsCentrePage');

const loadLaundrySalesPages = () => import('./components/LaundrySalesPages');
const LaundryCustomersPage = lazyNamed(loadLaundrySalesPages, 'LaundryCustomersPage');
const LaundryItemsPage = lazyNamed(loadLaundrySalesPages, 'LaundryItemsPage');
const LaundryNewSamplePriceListPage = lazyNamed(loadLaundrySalesPages, 'LaundryNewSamplePriceListPage');
const LaundrySamplePriceDetailPage = lazyNamed(loadLaundrySalesPages, 'LaundrySamplePriceDetailPage');
const LaundrySamplePricesListPage = lazyNamed(loadLaundrySalesPages, 'LaundrySamplePricesListPage');
const LaundrySuppliersPage = lazyNamed(loadLaundrySalesPages, 'LaundrySuppliersPage');

const loadLaundryOrdersPages = () => import('./components/LaundryOrdersPages');
const LaundryDebtorsPage = lazyNamed(loadLaundryOrdersPages, 'LaundryDebtorsPage');
const LaundryInvoiceDetailPage = lazyNamed(loadLaundryOrdersPages, 'LaundryInvoiceDetailPage');
const LaundryInvoiceFormPage = lazyNamed(loadLaundryOrdersPages, 'LaundryInvoiceFormPage');
const LaundryInvoicesPage = lazyNamed(loadLaundryOrdersPages, 'LaundryInvoicesPage');
const LaundryMessagesPage = lazyNamed(loadLaundryOrdersPages, 'LaundryMessagesPage');
const LaundryPaymentsPage = lazyNamed(loadLaundryOrdersPages, 'LaundryPaymentsPage');
const LaundryQuotationDetailPage = lazyNamed(loadLaundryOrdersPages, 'LaundryQuotationDetailPage');
const LaundryQuotationFormPage = lazyNamed(loadLaundryOrdersPages, 'LaundryQuotationFormPage');
const LaundryQuotationsPage = lazyNamed(loadLaundryOrdersPages, 'LaundryQuotationsPage');
const LaundryStatementsPage = lazyNamed(loadLaundryOrdersPages, 'LaundryStatementsPage');

const loadLaundryOperationsPages = () => import('./components/LaundryOperationsPages');
const LaundryBoardPage = lazyNamed(loadLaundryOperationsPages, 'LaundryBoardPage');
const LaundryPurchaseOrderDetailPage = lazyNamed(loadLaundryOperationsPages, 'LaundryPurchaseOrderDetailPage');
const LaundryPurchaseOrdersPage = lazyNamed(loadLaundryOperationsPages, 'LaundryPurchaseOrdersPage');
const LaundryReportsCentrePage = lazyNamed(loadLaundryOperationsPages, 'LaundryReportsCentrePage');
const LaundryServiceReviewsPage = lazyNamed(loadLaundryOperationsPages, 'LaundryServiceReviewsPage');
const LaundryStockPage = lazyNamed(loadLaundryOperationsPages, 'LaundryStockPage');

const loadLaundryExtraPages = () => import('./components/LaundryExtraPages');
const LaundryCashoutPage = lazyNamed(loadLaundryExtraPages, 'LaundryCashoutPage');
const LaundryClaimsPage = lazyNamed(loadLaundryExtraPages, 'LaundryClaimsPage');
const LaundryContractsPage = lazyNamed(loadLaundryExtraPages, 'LaundryContractsPage');
const LaundryDeliveriesPage = lazyNamed(loadLaundryExtraPages, 'LaundryDeliveriesPage');
const LaundryReadyRackPage = lazyNamed(loadLaundryExtraPages, 'LaundryReadyRackPage');

const loadColdStorePages = () => import('./components/ColdStorePages');
const ColdStoreAccountsPage = lazyNamed(loadColdStorePages, 'ColdStoreAccountsPage');
const ColdStoreBoardPage = lazyNamed(loadColdStorePages, 'ColdStoreBoardPage');
const ColdStoreCashoutPage = lazyNamed(loadColdStorePages, 'ColdStoreCashoutPage');
const ColdStoreClaimsPage = lazyNamed(loadColdStorePages, 'ColdStoreClaimsPage');
const ColdStoreRoomsPage = lazyNamed(loadColdStorePages, 'ColdStoreRoomsPage');
const ColdStoreStockPage = lazyNamed(loadColdStorePages, 'ColdStoreStockPage');

const loadWarehousePages = () => import('./components/WarehousePages');
const WarehouseCashoutPage = lazyNamed(loadWarehousePages, 'WarehouseCashoutPage');
const WarehouseClaimsPage = lazyNamed(loadWarehousePages, 'WarehouseClaimsPage');
const WarehouseContractorsPage = lazyNamed(loadWarehousePages, 'WarehouseContractorsPage');
const WarehouseDispatchPage = lazyNamed(loadWarehousePages, 'WarehouseDispatchPage');
const WarehouseFleetPage = lazyNamed(loadWarehousePages, 'WarehouseFleetPage');
const WarehouseStockPage = lazyNamed(loadWarehousePages, 'WarehouseStockPage');

const SachetWaterSettingsPage = lazyNamed(() => import('./components/SachetWaterPages'), 'SachetWaterSettingsPage');

const loadSachetWaterOpsPages = () => import('./components/SachetWaterOpsPages');
const WaterMaterialsPage = lazyNamed(loadSachetWaterOpsPages, 'WaterMaterialsPage');
const WaterProductionPage = lazyNamed(loadSachetWaterOpsPages, 'WaterProductionPage');

const loadSachetWaterQualityStockPages = () => import('./components/SachetWaterQualityStockPages');
const WaterFinishedGoodsPage = lazyNamed(loadSachetWaterQualityStockPages, 'WaterFinishedGoodsPage');
const WaterQualityPage = lazyNamed(loadSachetWaterQualityStockPages, 'WaterQualityPage');

const loadSachetWaterDistributionPages = () => import('./components/SachetWaterDistributionPages');
const WaterDeliveriesPage = lazyNamed(loadSachetWaterDistributionPages, 'WaterDeliveriesPage');
const WaterDistributorsPage = lazyNamed(loadSachetWaterDistributionPages, 'WaterDistributorsPage');
const WaterReturnsPage = lazyNamed(loadSachetWaterDistributionPages, 'WaterReturnsPage');

const loadSachetWaterMaintenanceReportsPages = () => import('./components/SachetWaterMaintenanceReportsPages');
const WaterMaintenancePage = lazyNamed(loadSachetWaterMaintenanceReportsPages, 'WaterMaintenancePage');
const WaterReportsPage = lazyNamed(loadSachetWaterMaintenanceReportsPages, 'WaterReportsPage');

const loadSachetWaterSalesPages = () => import('./components/SachetWaterSalesPages');
const WaterCustomersPage = lazyNamed(loadSachetWaterSalesPages, 'WaterCustomersPage');
const WaterItemsPage = lazyNamed(loadSachetWaterSalesPages, 'WaterItemsPage');
const WaterNewPriceSheetPage = lazyNamed(loadSachetWaterSalesPages, 'WaterNewPriceSheetPage');
const WaterPriceSheetDetailPage = lazyNamed(loadSachetWaterSalesPages, 'WaterPriceSheetDetailPage');
const WaterPriceSheetsListPage = lazyNamed(loadSachetWaterSalesPages, 'WaterPriceSheetsListPage');
const WaterSuppliersPage = lazyNamed(loadSachetWaterSalesPages, 'WaterSuppliersPage');

const loadSachetWaterOrdersPages = () => import('./components/SachetWaterOrdersPages');
const WaterDebtorsPage = lazyNamed(loadSachetWaterOrdersPages, 'WaterDebtorsPage');
const WaterInvoiceDetailPage = lazyNamed(loadSachetWaterOrdersPages, 'WaterInvoiceDetailPage');
const WaterInvoiceFormPage = lazyNamed(loadSachetWaterOrdersPages, 'WaterInvoiceFormPage');
const WaterInvoicesPage = lazyNamed(loadSachetWaterOrdersPages, 'WaterInvoicesPage');
const WaterMessagesPage = lazyNamed(loadSachetWaterOrdersPages, 'WaterMessagesPage');
const WaterPaymentsPage = lazyNamed(loadSachetWaterOrdersPages, 'WaterPaymentsPage');
const WaterQuotationDetailPage = lazyNamed(loadSachetWaterOrdersPages, 'WaterQuotationDetailPage');
const WaterQuotationFormPage = lazyNamed(loadSachetWaterOrdersPages, 'WaterQuotationFormPage');
const WaterQuotationsPage = lazyNamed(loadSachetWaterOrdersPages, 'WaterQuotationsPage');
const WaterStatementsPage = lazyNamed(loadSachetWaterOrdersPages, 'WaterStatementsPage');

function InlinePageSpinner() {
  return (
    <div className="flex min-h-[40vh] items-center justify-center p-6">
      <div className="flex items-center gap-2.5 text-sm text-muted-foreground">
        <span className="size-4 animate-spin rounded-full border-2 border-primary/25 border-t-primary" />
        <span>Loading page…</span>
      </div>
    </div>
  );
}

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
      <Suspense fallback={<InlinePageSpinner />}>{children}</Suspense>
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
      <Suspense fallback={<InitializingScreen />}>
        <AppRouter />
      </Suspense>
    </AppProvider>
  );
}
